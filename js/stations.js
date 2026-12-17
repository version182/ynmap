const version = 'dev';
let pending;
function openDB(){
  return new Promise((resolve,reject)=>{
    const req=indexedDB.open('ynmap-vn',1);
    req.onupgradeneeded=()=>req.result.createObjectStore('stations');
    req.onerror=()=>reject(req.error);
    req.onblocked=()=>reject(Error('Blocked'));
    req.onsuccess=()=>resolve(req.result);
  });
}
async function cache(value){
  const db=await openDB();
  try{
    return await new Promise((resolve,reject)=>{
      const tx=db.transaction('stations',value?'readwrite':'readonly');
      const store=tx.objectStore('stations');
      const req=value?store.put(value,'vn'):store.get('vn');
      tx.oncomplete=()=>resolve(req.result);
      tx.onabort=()=>reject(tx.error);
    });
  }finally{db.close()}
}
function valid(data){
  return Array.isArray(data?.stations)&&data.stations.length>0&&data.stations.every(s=>Number.isFinite(s.lat)&&Number.isFinite(s.lon));
}
async function load(){
  if(!version) return null;
  const old=await cache().catch(()=>null);
  if(version!=='dev' && old?.version===version && valid(old.data)) return old.data;
  try{
    const res=await fetch('/stations-vn.json?v='+version,{signal:AbortSignal.timeout(20000)});
    if(!res.ok) throw Error(String(res.status));
    const data=await res.json();
    if(!valid(data)) throw Error('Invalid snapshot');
    await cache({version,data}).catch(()=>{});
    return data;
  }catch{
    return valid(old?.data)?old.data:null;
  }
}
export function getSnapshot(){
  if(!pending) pending=load().then(data=>{
    const label=globalThis.document?.getElementById('snapshot-date');
    if(data && label) label.textContent=' · V7.6.1 · '+data.stations.length.toLocaleString('vi-VN')+' trạm · '+new Date(data.date).toLocaleDateString('vi-VN');
    if(!data) pending=undefined;
    return data;
  });
  return pending;
}
if(typeof document!=='undefined') void getSnapshot();
export async function localStations(query,signal){
  const boxes=Array.from(query.matchAll(/node\["amenity"="fuel"\]\(([^)]+)\)/g),m=>m[1].split(',').map(Number));
  if(!boxes.length || boxes.some(b=>b.length!==4||!b.every(Number.isFinite))) return null;
  const snapshot=await getSnapshot();
  signal?.throwIfAborted();
  if(!snapshot) return null;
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
  if(label) label.textContent=' · V7.6.1 · Dữ liệu đã lưu '+new Date(oldest).toLocaleDateString('vi-VN');
  return [...found.values()];
}
