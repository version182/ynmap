const embedded = null;
let pending;
async function getSnapshot(){
  if(embedded===false) return null;
  if(embedded) return embedded;
  if(!pending) pending=fetch('/stations-vn.json',{signal:AbortSignal.timeout(12000)})
    .then(async res=>{
      if(!res.ok) return null;
      const data=await res.json();
      return data.stations?.length && Array.isArray(data.stations) ? data : null;
    }).catch(()=>null);
  const data=await pending;
  if(!data) pending=undefined;
  return data;
}
export async function localStations(query,signal){
  const boxes=Array.from(query.matchAll(/node\["amenity"="fuel"\]\(([^)]+)\)/g),m=>m[1].split(',').map(Number));
  if(!boxes.length || boxes.some(b=>b.length!==4||!b.every(Number.isFinite))) return null;
  const snapshot=await getSnapshot();
  signal?.throwIfAborted();
  if(!snapshot) return null;
  const label=globalThis.document?.getElementById('snapshot-date');
  if(label) label.textContent=' · V3.2 · '+snapshot.stations.length+' trạm toàn quốc · '+new Date(snapshot.date).toLocaleDateString('vi-VN');
  return snapshot.stations.filter(({lat,lon})=>boxes.some(([s,w,n,e])=>lat>=s&&lat<=n&&lon>=w&&lon<=e));
}

const cacheKey='ynmap.regions.32';
const day=86400000;
function regions(){
  try{
    const data=JSON.parse(localStorage.getItem(cacheKey)||'[]');
    return data.filter(r=>Date.now()-r.time<7*day && Array.isArray(r.elements));
  }catch{return []}
}
function bounds(query){
  return Array.from(query.matchAll(/node\["amenity"="fuel"\]\(([^)]+)\)/g),m=>m[1].split(',').map(Number));
}
export function rememberRegion(query,elements){
  const boxes=bounds(query);
  if(!boxes.length || !elements.length) return elements;
  try{
    const records=[{boxes,elements,time:Date.now()},...regions()].slice(0,16);
    while(records.length){
      const value=JSON.stringify(records);
      if(value.length<900000){localStorage.setItem(cacheKey,value);break}
      records.pop();
    }
  }catch{}
  return elements;
}
export function cachedRegion(query){
  const boxes=bounds(query);
  if(!boxes.length) return null;
  const records=regions(), found=new Map();
  let oldest=Date.now();
  for(const [s,w,n,e] of boxes){
    const hit=records.find(r=>r.boxes.some(([a,b,c,d])=>a<=s&&b<=w&&c>=n&&d>=e));
    if(!hit) return null;
    oldest=Math.min(oldest,hit.time);
    for(const x of hit.elements){
      const {lat,lon}=x.center||x;
      if(lat>=s&&lat<=n&&lon>=w&&lon<=e) found.set(x.type+'-'+x.id,x);
    }
  }
  const label=globalThis.document?.getElementById('snapshot-date');
  if(label) label.textContent=' · V3.2 · Dữ liệu đã lưu '+new Date(oldest).toLocaleDateString('vi-VN');
  return [...found.values()];
}
