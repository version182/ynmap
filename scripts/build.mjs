import {cpSync,mkdirSync,readFileSync,writeFileSync,existsSync,rmSync} from 'node:fs';
const output=process.env.YNMAP_TEST_DIR || 'dist';
mkdirSync(output,{recursive:true});
for(const path of ['index.html','js','css']) cpSync(path,output+'/'+path,{recursive:true});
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
  writeFileSync(file,readFileSync(file,'utf8').replace('const embedded = null;',()=> 'const embedded = '+payload+';'));
  console.log('YNMAP V3.2 ·',snapshot.stations.length,'trạm');
}else{
  writeFileSync(file,readFileSync(file,'utf8').replace('const embedded = null;', 'const embedded = false;'));
  console.log('YNMAP V3.2 · API theo vùng');
}
