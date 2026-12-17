import fs from 'node:fs';
const url='https://raw.githubusercontent.com/MeoPaoo/camera-giao-thong-data/main/docs/cameras.json';
const data=process.argv[2]?JSON.parse(fs.readFileSync(process.argv[2])):await (await fetch(url,{signal:AbortSignal.timeout(30000)})).json();
const results=new Map();
for(const {latitude:lat,longitude:lon,name} of data.cameras){
 if(!Number.isFinite(lat)||!Number.isFinite(lon)||lat<9||lat>12||lon<105||lon>108)continue;
 const id=lat.toFixed(5)+'-'+lon.toFixed(5);
 if(!results.has(id))results.set(id,{id:'hcm-'+id,lat,lon,tags:{'surveillance:type':'camera','surveillance:zone':'traffic',name:String(name).slice(0,90)}});
}
const file='cameras-hcm.json';
const old=fs.existsSync(file)?JSON.parse(fs.readFileSync(file)).elements.length:0;
if(results.size<Math.max(300,old*.9))throw Error('Dữ liệu camera chưa đủ, giữ tệp cũ');
fs.writeFileSync(file,JSON.stringify({source:url,updatedAt:data.updatedAt,elements:[...results.values()]}));
console.log(results.size,'vị trí camera TP.HCM');
