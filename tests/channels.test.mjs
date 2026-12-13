import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import dns from 'node:dns/promises';
import http from 'node:http';
import https from 'node:https';
import {invokeHandler} from '../app/bridge.mjs';
import {createResolver} from '../app/web/api/resolve.js';
import media from '../app/web/api/media.js';
import {mediaURL,publicURL,unticket,SourceError} from '../app/web/server/http.js';
import {rewriteHLS} from '../app/web/server/media.js';
import {rewriteDASH,expandDashTicket} from '../app/web/server/dash.js';
import {channelStreams} from '../app/web/public/content-details.js';

const invoke=(fn,path)=>invokeHandler(fn,new Request('palma://app'+path));
const open=(resolve,kind='channel',tail='')=>invoke(resolve,'/api/resolve?provider=palma&kind='+kind+'&id=63&index=0&target=web'+tail);
const payload=path=>unticket(new URL(path,'palma://app').searchParams.get('t'));
const firstPath=playlist=>playlist.split('\n').find(line=>line.startsWith('/api/media?'));

// No network, device session, real catalogue, or stored channel URL in these fixtures.
function intercept(t,respond){
  const calls=[];
  t.mock.method(dns,'lookup',async host=>{
    assert.match(host,/\.invalid$/);
    return [{address:'192.0.2.10'}];
  });
  const request=(url,options,callback)=>{
    assert.equal(url.pinnedAddress,'192.0.2.10');
    calls.push({url,headers:options.headers});
    const {status=200,headers={},body=''}=respond(url);
    const response=Object.assign(Readable.from([Buffer.from(body)]),{statusCode:status,headers});
    return {on(){},setTimeout(){},end(){callback(response);}};
  };
  t.mock.method(http,'request',request);
  t.mock.method(https,'request',request);
  return calls;
}

test('Channel lookup uses the populated list and follows the latest issued link through a public redirect and HLS segments',async t=>{
  const frames=Buffer.alloc(188*6);
  for(let i=0;i<6;i++)frames[188*i]=0x47;
  const calls=intercept(t,url=>{
    if(url.pathname==='/entry')return {status:302,headers:{location:'https://edge.invalid:8443/list.css?sig=abc%2Bdef'}};
    if(url.pathname==='/list.css')return {body:'#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=200000,RESOLUTION=640x360\nmid/index.m3u8\n'};
    if(url.pathname==='/mid/index.m3u8')return {body:'#EXTM3U\n#EXT-X-TARGETDURATION:2\n#EXTINF:2,\nvideo.ts\n'};
    if(url.pathname==='/mid/video.ts')return {body:frames};
    throw Error('Unexpected request');
  });
  const detail={watch_links:[],streams:[{id:70,deep_link:'https://old.invalid/stale'}]};
  assert.deepEqual(channelStreams(detail),detail.streams);
  const resolve=createResolver({
    getCatalogue:async()=>({data:detail}),
    getPalmaLink:async selection=>{
      assert.deepEqual(selection,{t:'channel',cid:63,k:'watch',lid:70});
      return {url:'https://issued.invalid:8080/entry'};
    }
  });
  const response=await open(resolve),result=await response.json();
  assert.equal(response.status,200);
  assert.equal(result.live,true);
  assert.equal(result.type,'hls');
  assert.equal(payload(result.qualities[0].playable).c,1);
  assert.equal(payload(result.playable).u,'https://edge.invalid:8443/list.css?sig=abc%2Bdef');
  const master=await invoke(media,result.playable);
  assert.equal(master.status,200);
  const variant=await invoke(media,firstPath(await master.text()));
  const segment=await invoke(media,firstPath(await variant.text()));
  assert.equal(segment.headers.get('content-type'),'video/mp2t');
  assert.deepEqual(Buffer.from(await segment.arrayBuffer()),frames);
  assert.deepEqual(calls.map(x=>x.url.port),['8080','8443','8443','8443','8443']);
});

test('An unsupported link chooses a different non-premium server of the same channel and reports the real index',async t=>{
  intercept(t,()=>({body:'#EXTM3U\n#EXTINF:2,\npart.ts\n'}));
  const requested=[];
  const resolve=createResolver({
    getCatalogue:async()=>({data:{streams:[{id:1},{id:2,premium:1},{id:1},{id:3,name:'Alternative'}]}}),
    getPalmaLink:async ({t,cid,lid})=>{
      requested.push([t,cid,lid]);
      return {url:lid===1?'https://one.invalid:12345/watch':'http://other.invalid:25461/list.m3u8'};
    }
  });
  const response=await open(resolve),result=await response.json();
  assert.equal(response.status,200);
  assert.deepEqual(requested,[['channel',63,1],['channel',63,3]]);
  assert.equal(result.switchedServer,true);
  assert.equal(result.selection.index,3);
  assert.equal(result.name,'Alternative');
  assert.equal(result.live,true);
});

test('Only a port number is shown for unsupported channel ports and attempts stop at three',async()=>{
  const attempts=[];
  const resolve=createResolver({
    getCatalogue:async()=>({data:{streams:[{id:1},{id:2},{id:3},{id:4}]}}),
    getPalmaLink:async({lid})=>{attempts.push(lid);return {url:'https://test.invalid:12345/private?sig=secret'};}
  });
  const r=await open(resolve),value=await r.json();
  assert.deepEqual(attempts,[1,2,3]);
  assert.equal(r.status,400);
  assert.equal(value.code,'UNSUPPORTED_CHANNEL_PORT');
  assert.match(value.error,/12345/);
  assert.doesNotMatch(value.error,/test\.invalid|secret|private/);
});

test('No fallback on premium, access controls, private redirects, or rate limiting',async t=>{
  const calls=intercept(t,()=>({status:302,headers:{location:'http://127.0.0.1:8080/blocked'}}));
  for(const reason of ['premium','access','rate','private']){
    let attempts=0;
    const resolve=createResolver({
      getCatalogue:async()=>({data:{streams:[{id:1,premium:reason==='premium'},{id:2}]}}),
      getPalmaLink:async()=>{
        attempts++;
        if(reason==='access')throw new SourceError('Denied',403,'MEDIA_DENIED');
        if(reason==='rate')throw new SourceError('Rate limit',429,'RATE_LIMIT');
        return {url:'https://issued.invalid:8443/live'};
      }
    });
    const r=await open(resolve);
    assert.equal(r.status,{premium:403,access:403,rate:429,private:400}[reason]);
    assert.equal(attempts,reason==='premium'?0:1);
  }
  assert.equal(calls.length,1);
});

test('Alternative ports are channel-only. Query parameters cannot grant the ticket permission',async()=>{
  const url='https://video.invalid:8080/movie.mp4';
  for(const [kind,tail] of [['movie','&channel=1'],['channel','&download=1'],['channel','&episode=22']]){
    const getCatalogue=async()=>({data:{watch_links:[{id:1}],download_links:[{id:1}]}});
    const r=await open(createResolver({getCatalogue,getPalmaLink:async()=>({url})}),kind,tail);
    assert.equal(r.status,400);
    assert.equal((await r.json()).code,'INVALID_URL');
  }
  const forged=await invoke(media,mediaURL(url)+'&channel=true&c=1');
  assert.equal(forged.status,400);
  assert.equal((await forged.json()).code,'INVALID_URL');
});

test('Channel HLS keys, variants and DASH templates only carry channel permission on the hosting server',()=>{
  const base='https://edge.invalid:8443/main/',options={channelHost:'edge.invalid'};
  const lines=rewriteHLS('#EXTM3U\n#EXT-X-KEY:METHOD=AES-128,URI="key"\npart.ts\nhttps://external.invalid:8080/file.ts',base,{},options).split('\n');
  assert.equal(payload(lines[1].split('"')[1]).c,1);
  assert.equal(payload(lines[2]).c,1);
  assert.equal(payload(lines[3]).c,undefined);
  const xml=rewriteDASH('<MPD><SegmentTemplate media="part-$Number$.m4s"/></MPD>',base,{},options);
  const data=payload(xml.match(/media="([^"]+)"/)[1].replaceAll('&amp;','&'));
  assert.equal(data.c,1);
  assert.equal(expandDashTicket(data,new URLSearchParams({v0:'7'})),base+'part-7.m4s');
});

test('Protocol, credentials and private DNS results stay blocked before any channel connection',async t=>{
  t.mock.method(dns,'lookup',async()=>[{address:'192.0.2.10'},{address:'10.0.0.1'}]);
  for(const url of ['http://127.0.0.1:8080','http://[::1]:8000','http://[::ffff:7f00:1]:8443','http://169.254.169.254:8080','http://mixed.invalid:8080','https://user@video.invalid:8443','file:///a','ftp://video.invalid:8080']){
    await assert.rejects(publicURL(url,{channel:true}),{status:400});
  }
});

test('Even allowed streaming ports cannot forward the source cookie to a different origin',async t=>{
  const calls=intercept(t,url=>url.port==='8443'
    ? {status:302,headers:{location:'https://edge.invalid:2083/next'}}
    : {body:'#EXTM3U\n#EXTINF:2,\nsegment.ts\n'});
  const deep_link='tdmvideo://play?'+new URLSearchParams({url:'https://edge.invalid:8443/live',cookies:'ot=fixture-only'});
  const resolve=createResolver({getCatalogue:async()=>({data:{streams:[{id:5}]}}),getPalmaLink:async()=>({deep_link})});
  const r=await open(resolve),result=await r.json();
  assert.equal(r.status,200);
  assert.equal(calls[0].headers.Cookie,'ot=fixture-only');
  assert.equal(calls[1].headers.Cookie,undefined);
  assert.equal(payload(result.playable).h.Cookie,undefined);
});

test('An HTML embed does not inherit the channel port exception',async t=>{
  const calls=intercept(t,()=>({body:'<html><iframe src="https://external.invalid:8080/player"></iframe></html>'}));
  const resolve=createResolver({
    getCatalogue:async()=>({data:{streams:[{id:1}]}}),
    getPalmaLink:async()=>({url:'https://entry.invalid:8443/page'})
  });
  const r=await open(resolve);
  assert.equal(r.status,400);
  assert.equal((await r.json()).code,'INVALID_URL');
  assert.equal(calls.length,1);
});
