import {cpSync,mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {execFileSync} from 'node:child_process';
const output=process.env.YNMAP_TEST_DIR || 'dist';
mkdirSync(output,{recursive:true});
for(const path of ['index.html','js','css']) cpSync(path,output+'/'+path,{recursive:true});
const dir=mkdtempSync(tmpdir()+'/ynmap-');
function save(elements,source){
  const stations=elements.map(e=>({...e,...e.center})).filter(e=>Number.isFinite(e.lat)&&Number.isFinite(e.lon));
  if(stations.length<100 || ![10,16,21].every(y=>stations.some(s=>Math.abs(s.lat-y)<1))) throw Error('Thiếu dữ liệu vùng');
  writeFileSync(output+'/stations-vn.json',JSON.stringify({source,date:new Date().toISOString(),stations}));
  console.log('Trạm xăng:',stations.length,source);
}
async function build(){
  const query='[out:json][timeout:90];area["ISO3166-1"="VN"]["admin_level"="2"]->.vn;(node["amenity"="fuel"](area.vn);way["amenity"="fuel"](area.vn););out body center;';
  for(const host of ['overpass-api.de','overpass.private.coffee']){
    try{
      const r=await fetch('https://'+host+'/api/interpreter?data='+encodeURIComponent(query),{signal:AbortSignal.timeout(95000)});
      if(!r.ok) throw Error(String(r.status));
      const data=await r.json();
      if(data.remark) throw Error(data.remark);
      return save(data.elements,host);
    }catch(e){console.warn(host,e.message)}
  }
  const run=(args,timeout)=>execFileSync('python3',args,{stdio:'inherit',timeout,env:{...process.env,PYTHONPATH:dir}});
  run(['-m','pip','install','--target',dir,'--only-binary=:all:','osmium>=4,<5'],90000);
  run(['scripts/stations.py',dir],600000);
  save(JSON.parse(readFileSync(dir+'/stations.json','utf8')),'Geofabrik');
}
try{await build()}catch(e){console.error('Không tạo được dữ liệu trạm xăng:',e.message);process.exitCode=1}
finally{rmSync(dir,{recursive:true,force:true})}
