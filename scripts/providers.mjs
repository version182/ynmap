import {createHash} from 'node:crypto';
const text=x=>String(x||'').replace(/<[^>]*>/g,'').replaceAll('&amp;','&').replace(/\s+/g,' ').trim().replace(/, Việt Nam$/,'');
const norm=x=>text(x).toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').replaceAll('đ','d');
const request=async(url,ms=25000)=>{
  const res=await fetch(url,{signal:AbortSignal.timeout(ms)});
  if(!res.ok)throw Error('HTTP '+res.status);
  return res;
};
function shop(type,id,lat,lon,name,addr,opening_hours){
 const tags={amenity:'fuel',name:text(name),source_key:type,brand:{plx:'Petrolimex',pv:'PVOIL',sg:'Saigon Petro'}[type]};
 if(text(addr))tags['addr:full']=text(addr);
 if(opening_hours)tags.opening_hours=opening_hours;
 return {id,type,lat:+lat,lon:+lon,tags};
}
function hours(value){
 const s=text(value).toUpperCase().replaceAll(' ','');
 if(/^24\/(24|7)H?$|^24H$/.test(s))return '24/7';
 const m=s.match(/^(\d{1,2}):(\d\d)(?:SA|AM)?[-–](\d{1,2}):(\d\d)(CH|PM)?$/);
 if(!m)return;
 let [,a,b,c,d]=m;
 if(m[5]&&+c>0&&+c<12)c=String(+c+12);
 if(+a<+c&&+c<=24&&+b<60&&+d<60&&(+c!==24||+d===0))return a.padStart(2,'0')+':'+b+'-'+c.padStart(2,'0')+':'+d;
}
export async function plx(){
 const rows=new Map();
 const ids={SystemID:'6783dc1271ff449e95b74a9520964169',RepositoryID:'a95451e23b474fe5886bfb7cf843f53c',RepositoryEntityID:'fc001e95204947538c944d3e8195d2dd',Status:'Published'};
 for(let n=1;n<=20;n++){
   const query={FilterBy:{And:Object.entries(ids).map(([k,Equals])=>({[k]:{Equals}}))},SortBy:{Created:'Ascending'},Pagination:{TotalRecords:-1,TotalPages:0,PageSize:500,PageNumber:n}};
   const data=await (await request('https://portals.petrolimex.com.vn/~apis/portals/cms.item/search?x-request='+Buffer.from(JSON.stringify(query)).toString('base64url'))).json();
   for(const r of data.Objects){
     const name=norm(r.Title);
     if(!/chxd|cua hang|quay xang dau/.test(name)||/\bgas\b|\bdmn\b|tong hop|vat tu|kdth|hoa dau|kdtmdv|kd tmdv|chuyen doanh|dau nhon|dau mo nhon/.test(name))continue;
     const coords=text(r.GPSLocation).match(/^(\d+\.\d+)[, ]+?(\d+\.\d+)$/);
     if(!coords)continue;
     const addr=[...new Set([r.Address,r.County,r.District,r.Province].map(text).filter(Boolean))].join(', ');
     rows.set(r.ID,shop('plx',r.ID,coords[1],coords[2],r.Title,addr,hours(r.WorkingTimes)));
   }
   if(n>=data.Pagination.TotalPages)break;
 }
 return [...rows.values()];
}
export async function osm(){
 const q='[out:json][timeout:55];area["ISO3166-1"="VN"]["admin_level"="2"]->.vn;nwr["amenity"="fuel"](area.vn);out center;';
 for(const host of ['overpass-api.de','overpass.private.coffee']){
  try{
   const data=await (await request('https://'+host+'/api/interpreter?data='+encodeURIComponent(q),65000)).json();
   if(data.remark||!data.elements?.length)continue;
   return data.elements.filter(r=>!['no','private'].includes(r.tags?.access)).map(r=>({
     type:r.type,id:String(r.id),lat:r.lat??r.center?.lat,lon:r.lon??r.center?.lon,
     tags:Object.fromEntries(Object.entries(r.tags||{}).filter(([k])=>/^(name|brand|amenity|operator|opening_hours|phone|addr:(street|city|district|housenumber|province|suburb|town))$/.test(k)))
   }));
  }catch{}
 }
 throw Error('Overpass không trả dữ liệu');
}
async function batches(items,fn){
 const out=[];
 for(let i=0;i<items.length;i+=3){
   const done=await Promise.allSettled(items.slice(i,i+3).map(fn));
   for(const r of done)if(r.status==='fulfilled')out.push(...r.value);
 }
 return out;
}
export async function pv(){
 const root='https://bizmap.live/thuong-hieu/pvoil';
 const page=await (await request(root)).text();
 const slugs=[...new Set([...page.matchAll(/href="\/thuong-hieu\/pvoil\/([a-z-]+)"/g)].map(m=>m[1]))];
 const rows=await batches(slugs,async slug=>{
   const html=await (await request(root+'/'+slug,14000)).text();
   const s=[...html.matchAll(/self\.__next_f\.push\((\[1,.*?\])\)<\/script>/g)].map(m=>JSON.parse(m[1])[1]).join('');
   const start=s.indexOf('"stores":[');
   if(start<0)return [];
   const out=[];
   for(const m of s.slice(start).matchAll(/\["[a-f\d-]{36}",(?:[^\]"\\]|\\.|"(?:[^"\\]|\\.)*")*\]/g)){
    const [id,name,addr,,lon,lat]=JSON.parse(m[0]);
    const n=norm(name);
    if(/\bchxd|xang|fuel|gas station|petrol station|cua hang so|\bch\s*\d+/.test(n)&&!/tram sac|van phong|\bkho\b|lube|noi bo|dau nhon|cong ty|chi nhanh|dong cua/.test(n))out.push(shop('pv',id,lat,lon,name,addr));
   }
   return out;
 });
 return [...new Map(rows.map(r=>[r.id,r])).values()];
}
export async function sg(){
 const html=await (await request('https://saigonpetro.com.vn/dai-ly-xang-dau')).text();
 const rows=[...html.matchAll(/class="name">([^<]+)<\/td>\s*<td class="address">([^<]*)<\/td>[^]*?class="link"><a href="([^"]*)"/g)];
 return batches(rows,async ([,name,addr,url])=>{
   if(!url.startsWith('https://maps.app.goo.gl/'))return [];
   const res=await fetch(url,{redirect:'manual',signal:AbortSignal.timeout(9000)});
   const target=decodeURIComponent(res.headers.get('location')||'');
   const pair=target.match(/!3d([.\d]+)!4d([.\d]+)/)||target.match(/search\/([.\d]+),\+?([.\d]+)/);
   if(!pair)return [];
   const id=createHash('sha1').update(name+addr).digest('hex').slice(0,16);
   return [shop('sg',id,pair[1],pair[2],name,addr)];
 });
}
