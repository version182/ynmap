export function inView(source,custom,bounds){
  return [...custom,...source].filter(p=>bounds.contains([p.lon,p.lat]));
}
export function describe(points){
  let lights=0,cameras=0,signs=0;
  for(const h of points){
    if(h.type==='traffic_signals')lights++;
    else if(h.type.includes('camera'))cameras++;
    else if(!['bump','level_crossing'].includes(h.type))signs++;
  }
  const other=points.length-lights-cameras-signs;
  return [lights+' điểm đèn',signs+' biển',cameras+' camera',...(other?[other+' khác']:[])].join(' · ');
}
