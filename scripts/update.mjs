import {extract} from './geofabrik.mjs';
import {writeFileSync,renameSync,mkdirSync} from 'node:fs';
const output=process.env.YNMAP_TEST_DIR || 'osm-update';
mkdirSync(output,{recursive:true});
function save(elements,source){
  const stations=elements.map(e=>({...e,...e.center})).filter(e=>Number.isFinite(e.lat)&&Number.isFinite(e.lon));
  if(stations.length<100 || ![10,16,21].every(y=>stations.some(s=>Math.abs(s.lat-y)<1))) throw Error('Thiếu dữ liệu vùng');
  const payload=JSON.stringify({source,date:new Date().toISOString(),stations:stations.map(({type,id,lat,lon,tags})=>({type,id,lat,lon,tags}))});
  writeFileSync(output+'/stations-vn.json.tmp',payload);
  renameSync(output+'/stations-vn.json.tmp',output+'/stations-vn.json');
  console.log('Đã lưu',stations.length,'trạm từ',source);
}
async function build(){
  const query='[out:json][timeout:40];area["ISO3166-1"="VN"]["admin_level"="2"]->.vn;(node["amenity"="fuel"](area.vn);way["amenity"="fuel"](area.vn););out body center;';
  for(const host of ['overpass-api.de','overpass.private.coffee']){
    try{
      const r=await fetch('https://'+host+'/api/interpreter?data='+encodeURIComponent(query),{signal:AbortSignal.timeout(45000)});
      if(!r.ok) throw Error(String(r.status));
      const data=await r.json();
      if(data.remark) throw Error(data.remark);
      return save(data.elements,host);
    }catch(e){console.warn(host,e.message)}
  }
  await loadGeofabrik();
}
await build();

async function loadGeofabrik(){
  const root='https://download.geofabrik.de/asia/vietnam/';
  const latest=root+'vietnam-latest-free.shp.zip';
  try {
    return save(await extract(latest),'Geofabrik');
  } catch(error) {
    console.warn(latest,error.message);
  }
  const listing=await fetch(root,{signal:AbortSignal.timeout(15000)});
  if(!listing.ok) throw Error('Geofabrik index HTTP '+listing.status);
  const names=[...new Set((await listing.text()).match(/vietnam-\d{6}-free\.shp\.zip/g)||[])].sort().reverse();
  for(const name of names.slice(0,2)){
    try{
      console.log('Geofabrik',name);
      return save(await extract(root+name),'Geofabrik '+name);
    } catch(error) {
      console.warn(name,error.message);
    }
  }
  throw Error('Không tải được dữ liệu Việt Nam từ Overpass và Geofabrik');
}
