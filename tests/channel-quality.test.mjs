import test from 'node:test';
import assert from 'node:assert/strict';
import {invokeHandler} from '../app/bridge.mjs';
import {createResolver} from '../app/web/api/resolve.js';
import {SourceError} from '../app/web/server/http.js';
import {channelQuality,matchingLevel,levelHeight} from '../app/web/public/channel-quality.js';

const fixed={id:41,server_name:'جودة متوسطة 🔸 480p',is_abr:'0'};
const master={id:72,server_name:'الجودة المتعددة',is_abr:'1'};
const levels=[720,240,1080,480,360];
const playlist=heights=>({type:'hls',playable:'/api/media?t=fixture',qualities:heights.map(height=>({quality:height+'p',height}))});
async function resolve({streams=[fixed,master],query='',kind='channel',target='web',lookup,serve}={}){
  const calls=[];
  const handler=createResolver({
    getCatalogue:async()=>({data:{streams}}),
    getPalmaLink:async req=>{
      calls.push(req.lid);
      return lookup?lookup(req.lid):{url:'https://media.invalid/'+req.lid};
    },
    getMedia:async url=>{
      const id=Number(new URL(url).pathname.slice(1));
      return serve?serve(id):playlist(id===master.id?levels:[]);
    }
  });
  const path='palma://app/api/resolve?provider=palma&kind='+kind+'&id=63&target='+target+query;
  const response=await invokeHandler(handler,new Request(path));
  return {calls,status:response.status,media:await response.json()};
}

test('Arabic server names, explicit heights, adaptive flags and labels are distinguished from bitrates',()=>{
  for(const [row,height] of [[fixed,480],[{quality:'٣٦٠p'},360],[{name:'جودة ۲۴۰P'},240],[{quality:'720p60'},720],
    [{quality:480},480],[{resolution:'1920×1080'},1080],[{quality:'FHD'},1080],[{quality:'1200 kbps'},0],[{quality:'60 fps'},0]]){
    assert.equal(channelQuality(row).height,height);
  }
  for(const row of [master,{is_abr:true,quality:'720p'},{name:'متعدد الجودات'},{quality:'Auto'},{name:'Multi_quality'},{quality:'تلقائية'}]){
    assert.deepEqual(channelQuality(row),{adaptive:true,height:0});
  }
  assert.equal(channelQuality({quality:'',is_abr:'0'}).adaptive,false);
});

test('A fixed row uses the master alone with the requested height even when rows reorder',async()=>{
  for(const height of [240,360,480,720,1080]){
    const row={id:41,quality:height+'p'};
    const {calls,status,media}=await resolve({streams:[master,row],query:'&index=0&channelLink=41'});
    assert.equal(status,200);
    assert.deepEqual(calls,[master.id]);
    assert.equal(media.preferredHeight,height);
    assert.equal(media.selection.channelLink,String(master.id));
    assert.equal(media.selection.index,0);
    assert.equal(media.servers[1].channelLink,'41');
    assert.equal(media.playable,'/api/media?t=fixture');
  }
});

test('HLS uses the real player level index, never the displayed sort order or nearest quality',()=>{
  const actual=[{height:240},{attrs:{NAME:'480p'}},{attrs:{RESOLUTION:'640x360'}},{height:720}];
  assert.equal(matchingLevel(actual,480),1);
  assert.equal(matchingLevel(actual,360),2);
  assert.equal(matchingLevel(actual,1080),-1);
  assert.equal(levelHeight({height:360,name:'1080p'}),360);
  assert.equal(matchingLevel(actual,0),-1);
});

test('Automatic selection and channels with only one dedicated stream keep their existing route',async()=>{
  const auto=await resolve({query:'&index=1'});
  assert.deepEqual(auto.calls,[72]);
  assert.equal(auto.media.preferredHeight,undefined);
  const direct=await resolve({streams:[fixed]});
  assert.deepEqual(direct.calls,[41]);
  assert.equal(direct.media.selection.index,0);
  assert.equal(direct.media.preferredHeight,undefined);
  const nested=await resolve({streams:[fixed],serve:()=>playlist(levels)});
  assert.equal(nested.media.preferredHeight,480);
});

test('A missing height tries the dedicated row, retaining the master only as a fallback',async()=>{
  const found=await resolve({serve:id=>playlist(id===72?[360,720]:[])});
  assert.deepEqual(found.calls,[72,41]);
  assert.equal(found.media.selection.index,0);
  const missing=await resolve({serve:id=>{
    if(id===41)throw new SourceError('Gone',410,'CHANNEL_STREAM_MISSING');
    return playlist([360,720]);
  }});
  assert.deepEqual(missing.calls,[72,41]);
  assert.equal(missing.media.selection.index,1);
  assert.equal(missing.media.preferredHeight,480);
  assert.equal(matchingLevel(missing.media.qualities,480),-1);
});

test('An unavailable master does not hide a healthy direct channel, denied sessions are never retried',async()=>{
  const gone=await resolve({serve:id=>{
    if(id===72)throw new SourceError('Missing',404,'CHANNEL_STREAM_MISSING');
    return playlist([]);
  }});
  assert.equal(gone.status,200);
  assert.deepEqual(gone.calls,[72,41]);
  for(const status of [401,403,429]){
    const blocked=await resolve({lookup:()=>{throw new SourceError('Denied',status,'MEDIA_DENIED');}});
    assert.equal(blocked.status,status);
    assert.deepEqual(blocked.calls,[72]);
  }
});

test('Premium rows and unknown channel link IDs cannot be selected through an alternate',async()=>{
  const locked=await resolve({streams:[{...fixed,premium:1},master]});
  assert.equal(locked.status,403);
  assert.deepEqual(locked.calls,[]);
  const noMaster=await resolve({streams:[fixed,{...master,premium:true}]});
  assert.deepEqual(noMaster.calls,[41]);
  const unknown=await resolve({query:'&channelLink=5000'});
  assert.equal(unknown.status,404);
  assert.deepEqual(unknown.calls,[]);
});

test('Movies and external playback do not opt into the channel quality route',async()=>{
  for(const options of [{kind:'movie'},{target:'external'}]){
    const {calls,media}=await resolve({...options,query:options.target?'&index=0':'&index=0&channelLink=72'});
    assert.deepEqual(calls,[41]);
    assert.equal(media.preferredHeight,undefined);
  }
});
