import {cpSync,mkdirSync,readFileSync,writeFileSync,existsSync,rmSync} from 'node:fs';
import {createHash} from 'node:crypto';
const output=process.env.YNMAP_TEST_DIR || 'dist';
mkdirSync(output,{recursive:true});
for(const path of ['index.html','js','css','manifest.webmanifest','sw.js','icons']){
  if(existsSync(path)) cpSync(path,output+'/'+path,{recursive:true});
}
const file=output+'/js/stations.js';
const source=process.env.YNMAP_TEST_DIR ? output+'/input.json' : 'stations-vn.json';
rmSync(output+'/stations-vn.json',{force:true});
let snapshot=null;
if(existsSync(source)){
  try{
    const data=JSON.parse(readFileSync(source,'utf8'));
    if(!Array.isArray(data.stations)||!data.stations.length||!data.stations.every(s=>Number.isFinite(s.lat)&&Number.isFinite(s.lon))) throw Error('Dữ liệu sai định dạng');
    snapshot=data;
  }catch(error){console.warn(error.message)}
}
if(snapshot){
  const payload=JSON.stringify(snapshot);
  writeFileSync(output+'/stations-vn.json',payload);
  const version=createHash('sha256').update(payload).digest('hex').slice(0,16);
  writeFileSync(file,readFileSync(file,'utf8').replace("const version = 'dev';","const version = '"+version+"';"));
  console.log('YNMAP V7.6.1 ·',snapshot.stations.length,'trạm',version);
}else if(process.env.YNMAP_TEST_DIR){
  writeFileSync(file,readFileSync(file,'utf8').replace("const version = 'dev';","const version = '';"));
}else{
  throw Error('Thiếu stations-vn.json trong thư mục gốc');
}
