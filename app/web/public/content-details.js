export function matchGroups(value) {
  const data=value?.data ?? value;
  if (Array.isArray(data?.leagues)) return data.leagues;
  const matches=Array.isArray(data)?data:data?.matches||data?.items||[];
  return matches.length?[{league_name:'المباريات',matches}]:[];
}

export function matchChannel(value) {
  // MatchChannel.id identifies the association, not the playable Channel.
  return {...value,id:value.channel_id ?? (value.is_own_channel ? null : value.id),name:value.channel_name||value.name,logo:value.channel_logo||value.logo};
}

export function people(value) {
  return (Array.isArray(value)?value:[]).filter(x=>x&&x.id).sort((a,b)=>(a.order_index||0)-(b.order_index||0));
}

export function artwork(value) {
  const values=Array.isArray(value)?value:[...(value?.backdrops||[]),...(value?.posters||[])];
  return values.map(x=>typeof x==='string'?x:x.url||x.file_path||x.image).filter(Boolean);
}

// Keep the same source indexes in the channel picker and in the resolver.
// Some responses have an empty watch_links array alongside populated streams.
export function channelStreams(detail) {
  for (const value of [detail.watch_links,detail.watchLinks,detail.streams,detail.sources]) {
    if (Array.isArray(value) && value.length) return value;
    for (const key of ['items','data','streams','sources','links']) {
      if (Array.isArray(value?.[key]) && value[key].length) return value[key];
    }
  }
  return [];
}
