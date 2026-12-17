import {readFileSync,writeFileSync,renameSync,appendFileSync} from 'node:fs';
import {isDeepStrictEqual} from 'node:util';
import * as providers from './providers.mjs';
const file='stations-vn.json';
const data=JSON.parse(readFileSync(file));
const polygon=readFileSync(new URL('./vietnam.poly',import.meta.url),'utf8').trim().split('\n').filter(s=>s.includes('E+')).map(s=>s.trim().split(/\s+/).map(Number));
function valid(r){
 const {lat:y,lon:x}=r;
 if(!r.id||!Number.isFinite(x)||!Number.isFinite(y)||x<101.8||x>110||y<8||y>23.6||r.tags?.amenity!=='fuel')return false;
 let inside=false;
 for(let i=1;i<polygon.length;i++){
   const [u,v]=polygon[i-1],[a,b]=polygon[i];
   if((v>y)!==(b>y)&&x<(a-u)*(y-v)/(b-v)+u)inside=!inside;
 }
 return inside;
}
function log(msg){
 console.log(msg);
 if(process.env.GITHUB_STEP_SUMMARY)appendFileSync(process.env.GITHUB_STEP_SUMMARY,'- '+msg+'\n');
}
const stations=data.stations;
const id=r=>r.type+'-'+r.id;
const ids=new Map(stations.map(r=>[id(r),r]));
const matched=JSON.parse(readFileSync(new URL('./matches.json',import.meta.url)));
const key=(a,b)=>a*10000+b;
const cell=x=>Math.floor(x*200);
const grid=new Map();
function index(r){
 const k=key(cell(r.lat),cell(r.lon));
 if(!grid.has(k))grid.set(k,[]);
 grid.get(k).push(r);
}
stations.forEach(index);
function nearest(r){
 const a=cell(r.lat),b=cell(r.lon);
 let best=null,d=110;
 for(let i=a-1;i<=a+1;i++)for(let j=b-1;j<=b+1;j++){
  for(const s of grid.get(key(i,j))||[]){
    const m=111195*Math.hypot(s.lat-r.lat,(s.lon-r.lon)*Math.cos(r.lat*Math.PI/180));
    if(m<d){best=s;d=m}
  }
 }
 return {best,d};
}
const min={plx:1500,pv:450,sg:35,osm:2500};
const labels={plx:'Petrolimex',pv:'PVOIL (Bizmap)',sg:'Saigon Petro',osm:'OpenStreetMap'};
const results=await Promise.allSettled(Object.keys(min).map(k=>providers[k]()));
let success=0,total=0;
for(const [i,k] of Object.keys(min).entries()){
 const rows=(results[i].value||[]).filter(valid);
 if(rows.length<min[k]){
  log(labels[k]+' — giữ bản cũ, nguồn lỗi hoặc chưa đủ bản ghi ('+rows.length+').');
  continue;
 }
 success++;
 let added=0,changed=0,skipped=0;
 for(const r of rows){
   let s=ids.get(id(r))||ids.get(matched[id(r)]);
   if(!s){
     const {best,d}=nearest(r);
     if(best&&d<100){
       skipped++;continue;
     }else{
       stations.push(r);ids.set(id(r),r);index(r);added++;continue;
     }
   }
   if(Math.hypot(s.lat-r.lat,s.lon-r.lon)>.001){skipped++;continue}
   const tags={...s.tags};
   if(k==="osm"&&(tags.source_key||s.conflictingOperators))continue;
   for(const [field,value] of Object.entries(r.tags)){
     if(field==='source_key'||typeof value!=='string'||!value.trim()||value.length>350)continue;
     if(s.type!==k&&k!=='osm'&&field==='name'&&tags.name)continue;
     tags[field]=value;
   }
   if(!isDeepStrictEqual(tags,s.tags)){s.tags=tags;changed++}
 }
 total+=added+changed;
 log(labels[k]+' — thêm '+added+', cập nhật '+changed+', bỏ qua điểm gần hoặc cần kiểm tra '+skipped+'.');
}
if(!success)throw Error('Tất cả nguồn đều lỗi. Giữ nguyên dữ liệu.');
if(!total){log('Không có thay đổi.');process.exit(0)}
if(total>2200||stations.length>ids.size)throw Error('Biến động bất thường. Cần kiểm tra thủ công.');
for(const [k,v] of Object.entries(data.stats)){
 v.added=stations.filter(s=>s.type===k).length;
 v.matched=stations.filter(s=>s.tags.source_key==='osm+'+k).length;
}
data.date=new Date(Date.now()+7*3600000).toISOString().slice(0,10);
writeFileSync(file+'.tmp',JSON.stringify(data));
renameSync(file+'.tmp',file);
log('Tổng cộng '+stations.length+' vị trí. Ngày '+data.date);
