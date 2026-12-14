import { catalogue,resolvePalmaLink } from './catalog.js';
import { params, json, fail, SourceError } from '../server/http.js';
import { resolveMedia, witcherSource } from '../server/media.js';
import {channelQuality,matchingLevel,levelHeight} from '../public/channel-quality.js';
import {channelStreams} from '../public/content-details.js';
import {playbackSource} from '../server/source.js';

const array = o => Array.isArray(o) ? o : arrayFind(o);
function arrayFind(o) { if(!o) return []; for(const k of ['items','data','sources','streams','links']) if(Array.isArray(o[k])) return o[k]; return []; }
const body = o => o?.data && !Array.isArray(o.data) ? o.data : o;
const premium=s=>s?.premium && !['0',0,'false',false,'no'].includes(s.premium);
const retryableChannelErrors=new Set(['UNSUPPORTED_CHANNEL_PORT','UNSUPPORTED_PROTOCOL','NATIVE_PLAYER_REQUIRED','EMPTY_PLAYBACK_LINK','UNRESOLVED_MEDIA','CHANNEL_STREAM_MISSING']);
function channelAlternates(servers,index) {
  const seen=new Set([Number(servers[index].id)]);
  const choices=servers.map((entry,i)=>({entry,i})).filter(({entry,i})=>
    i<=300 && entry && !premium(entry) && Number.isSafeInteger(Number(entry.id)) && Number(entry.id)>0
  ).sort((a,b)=>Number(channelQuality(b.entry).adaptive)-Number(channelQuality(a.entry).adaptive));
  const result=[];
  for(const {entry,i} of choices){
    const id=Number(entry.id);
    if(seen.has(id))continue;
    seen.add(id);result.push(i);
    if(result.length===2)break;
  }
  return result;
}
export function createResolver({getCatalogue=catalogue,getMedia=resolveMedia,getPalmaLink=resolvePalmaLink}={}) {
return async function handler(req,res) {
  if(req.method !== 'GET') return json(res,405,{error:'طريقة طلب غير مدعومة.'});
  try {
    const p=params(req), provider=p.get('provider')||'palma',id=p.get('id')||'',episode=p.get('episode')||'',kind=p.get('kind')||'movie',download=p.get('download')==='1';
    let index=Number(p.get('index')||0);
    if(!id || id.length>300 || !Number.isInteger(index) || index<0 || index>300) throw new SourceError('اختيار السيرفر غير صالح.',400);
    const channel=provider==='palma' && kind==='channel' && !episode && !download;
    let source, servers=[];
    if(provider==='witcher') {
      if(!episode || episode.length>80) throw new SourceError('الحلقة غير صالحة.',400);
      source=await getCatalogue('witcher',`anime/${encodeURIComponent(id)}/episodes/${encodeURIComponent(episode)}/servers`,{resolve:index});
      const direct=witcherSource(source);
      const media=await getMedia(direct.url,{},direct.quality,p.get('target')==='external'&&!download);
      const available=await getCatalogue('witcher',`anime/${encodeURIComponent(id)}/episodes/${encodeURIComponent(episode)}/servers`).catch(()=>({items:[]}));
      return json(res,200,{...media,name:direct.name,selection:{provider,kind,id,episode,index},servers:array(available).map((s,index)=>({index,name:s.name||'سيرفر '+(index+1),quality:s.quality||''}))});
    } else if(provider==='drama') {
      if(!/^\d+$/.test(episode||id)) throw new SourceError('العمل غير صالح.',400);
      const value=await getCatalogue('drama',kind==='channel'?`channel/by/${id}/`:`${episode?'episode':'movie'}/source/by/${episode||id}/`);
      source=array(kind==='channel'?body(value)?.sources:value)[index];
    } else if(provider==='palma') {
      if(!/^\d+$/.test(id) || (episode&&!/^\d+$/.test(episode))) throw new SourceError('العمل غير صالح.',400);
      if(kind==='match-video') {
        const matchId=p.get('match_id');
        if(!/^\d+$/.test(matchId||''))throw new SourceError('المباراة غير صالحة.',400);
        const videos=array(await getCatalogue('palma','api/matches/event_videos.php',{match_id:matchId,page:1,limit:100}));
        source=videos.find(video=>String(video.id)===id);
      } else if(episode && kind!=='anime') {
        // The V3 detail gives stable link ids; resolve.php issues playback URLs.
        const value=body(await getCatalogue('palma','api/episodes/show.php',{id:episode}));
        servers=array(download?value.download_links:value.watch_links);source=servers[index];
      }
      else {
        const route={movie:'api/movies/show.php',channel:'api/channels/show.php',anime:episode?'api/anime/episodes/show.php':'api/anime/show.php',wrestling:'api/wrestling/show.php',video:'api/matches/event_videos.php'}[kind];
        if(!route) throw new SourceError('مسار مشاهدة غير صالح.',400);
        const value=body(await getCatalogue('palma',route,{id:episode||id}));
        const list=download?(value.download_links||value.downloadLinks):(value.watch_links||value.watchLinks||value.streams||value.sources);
        servers=channel?channelStreams(value):array(list);
        // List order may change between displaying the picker and resolving a stream.
        if(channel && p.has('channelLink')){
          const key=p.get('channelLink');
          index=servers.findIndex((s,i)=>i<=300 && s?.id!=null && String(s.id)===key);
        }
        source=servers[index];
      }
    } else throw new SourceError('المصدر غير صالح.',400);
    if(!source) throw new SourceError('السيرفر غير متاح حاليًا.',404);
    const requireFree=entry=>{
      if(premium(entry))throw new SourceError('هذا السيرفر يحتاج حسابًا لدى المصدر.',403,'PREMIUM_SOURCE');
    };
    requireFree(source);
    const fixed=channel && p.get('target')!=='external' ? channelQuality(source).height : 0;
    async function prepare(entry,selectedIndex) {
      let selected=entry, playback=entry;
      if(provider==='palma'&&kind!=='anime'){
        const t=episode?'episode':{movie:'movie',channel:'channel',wrestling:'wrestling','match-video':'match_video'}[kind];
        const cid=Number(kind==='match-video'?p.get('match_id'):episode||id),lid=Number(entry.id);
        if(!t||![cid,lid].every(n=>Number.isSafeInteger(n)&&n>0))throw new SourceError('معرّف رابط التشغيل غير صالح.',400);
        const resolved=await getPalmaLink({t,cid,k:download?'download':'watch',lid});
        if(channel)requireFree(resolved);
        if(!resolved||(!resolved.url&&!resolved.deep_link))throw new SourceError('لم يُرجع المصدر رابط تشغيل لهذا السيرفر.',502,'EMPTY_PLAYBACK_LINK');
        selected={...entry,...resolved};
        // A stale deep_link from the listing must never override the issued channel URL.
        const {user_agent,referer,referrer,headers}=entry;
        playback=channel?{user_agent,referer,referrer,headers,...resolved}:selected;
      }
      const {url,headers}=playbackSource(playback,{provider});
      const external=p.get('target')==='external'&&!download;
      const media=await getMedia(url,headers,selected.quality||'',external,{channel});
      const levels=media.qualities||[];
      const pin=fixed && media.type==='hls' && levels.length &&
        (channelQuality(entry).adaptive || levels.length>1 || matchingLevel(levels,fixed)>=0);
      return {
        ...media,live:kind==='channel'||media.live||false,name:selected.server_name||selected.name||'',
        ...(selectedIndex!==index?{switchedServer:true}:{}),
        ...(pin?{preferredHeight:fixed}:{}),
        selection:{provider,kind,id,episode,index:selectedIndex,match_id:p.get('match_id')||'',
          ...(channel?{channelLink:String(entry.id)}:{})},
        servers:servers.map((s,index)=>({index,name:s?.server_name||s?.name||'سيرفر '+(index+1),quality:s?.quality||'',
          ...(channel && s?.id!=null?{channelLink:String(s.id)}:{})}))
      };
    }
    if(!channel)return json(res,200,await prepare(source,index));
    // Prefer the working master for fixed channel rows. Keep its audio groups,
    // signed playlist and CDN routing together and let HLS select by height.
    const alternatives=channelAlternates(servers,index);
    const master=fixed ? alternatives.find(i=>channelQuality(servers[i]).adaptive) : undefined;
    const order=master==null?[index,...alternatives]:[master,index,...alternatives.filter(i=>i!==master)];
    let firstError,backup;
    for(const next of order){
      if(res.destroyed)return;
      if(next!==index && backup)return json(res,200,backup);
      try {
        const media=await prepare(servers[next],next);
        if(next===master){
          const levels=media.qualities||[];
          if(media.type!=='hls'||!levels.length||
              (levels.some(levelHeight) && matchingLevel(levels,fixed)<0)){
            // The direct stream can still supply a height missing from the master.
            backup=media;
            continue;
          }
        }
        return json(res,200,media);
      }catch(error){
        if(!(error instanceof SourceError) || [401,403,429].includes(error.status))throw error;
        if(!retryableChannelErrors.has(error.code) && ![404,410].includes(error.status))throw error;
        if(!firstError||next===index)firstError=error;
      }
    }
    if(backup)return json(res,200,backup);
    throw firstError;
  } catch(e) { fail(res,e); }
}
}
export default createResolver();
