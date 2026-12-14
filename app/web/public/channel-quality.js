// A channel row can carry its resolution in the quality field or in its label.
// Only match video dimensions, never a row number, frame rate or bandwidth.
const digits=value=>String(value??'').replace(/[٠-٩۰-۹]/g,d=>String(d.charCodeAt(0)&15));
const adaptiveLabel=/متعدد|جميع الجودات|تلقائي|(?:^|[^a-z])(?:multi(?:ple)?|abr|auto|adaptive)(?![a-z])/i;
function heightFrom(value,numeric=false) {
  const text=digits(value).trim();
  const dimensions=text.match(/(?:^|\D)\d{3,4}\s*[x×]\s*(\d{3,4})(?!\d)/i);
  const label=text.match(/(?:^|\D)(\d{3,4})\s*p(?:\d{2,3})?(?![a-z0-9])/i);
  const height=Number(dimensions?.[1]||label?.[1]||(numeric&&/^\d{3,4}$/.test(text)?text:0));
  return height>=100 && height<=4320?height:0;
}
export function channelQuality(entry={}) {
  const label=[entry.server_name,entry.name,entry.title].filter(Boolean).join(' ');
  if(/^(?:1|yes|true)$/i.test(String(entry.is_abr))||adaptiveLabel.test(label)||adaptiveLabel.test(entry.stream_type))return {adaptive:true,height:0};
  const height=heightFrom(entry.height,true)||heightFrom(entry.resolution,true)||
    heightFrom(entry.quality,true)||heightFrom(label,true);
  if(height)return {adaptive:false,height};
  if(adaptiveLabel.test(entry.quality))return {adaptive:true,height:0};
  const text=digits([entry.quality,label].join(' '));
  const hd=/\b(?:UHD|4K)\b/i.test(text)?2160:/\b(?:FHD|FULL[ -]?HD)\b/i.test(text)?1080:/\bHD\b/i.test(text)?720:0;
  // The channel picker labels a row without quality as multi when the API
  // supplies no flag. A specific title or an explicit false flag takes priority.
  const implicit=!hd && entry.is_abr==null && !String(entry.quality??'').trim();
  return {adaptive:implicit,height:hd};
}

export function levelHeight(level) {
  return heightFrom(level?.height,true)||heightFrom(level?.attrs?.RESOLUTION)||
    heightFrom(level?.attrs?.NAME,true)||heightFrom(level?.name,true)||heightFrom(level?.quality,true);
}
export function matchingLevel(levels,height) {
  if(!height)return -1;
  return levels.findIndex(level=>levelHeight(level)===height);
}
