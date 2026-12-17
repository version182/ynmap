const embedded = null;
let pending;
async function getSnapshot(){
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
  if(label) label.textContent=' · V3.1 · '+snapshot.stations.length+' trạm toàn quốc · '+new Date(snapshot.date).toLocaleDateString('vi-VN');
  return snapshot.stations.filter(({lat,lon})=>boxes.some(([s,w,n,e])=>lat>=s&&lat<=n&&lon>=w&&lon<=e));
}
