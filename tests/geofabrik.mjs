import {readFileSync,renameSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import assert from 'node:assert/strict';
const zip=readFileSync(new URL('fixture.zip',import.meta.url));
const root='https://download.geofabrik.de/asia/vietnam/';
const latest=root+'vietnam-latest-free.shp.zip';
for(const missing of [false,true]){
  const output=process.env.YNMAP_TEST_DIR=mkdtempSync(tmpdir()+'/ynmap-build-');
  const calls=[];
  globalThis.fetch=async(url,options)=>{
    calls.push(url);
    if(url===root) return new Response('vietnam-261211-free.shp.zip vietnam-261212-free.shp.zip');
    if(url!==(missing?root+'vietnam-261212-free.shp.zip':latest)) return new Response(null,{status:404});
    if(!missing) return new Response(zip);
    const range=options.headers.Range.slice(6);
    const [start,end]=range.split('-').map(Number);
    return new Response(zip.subarray(start,end+1),{status:206,headers:{'content-range':'bytes '+range+'/'+zip.length}});
  };
  try{
    await import('../scripts/update.mjs?missing='+missing);
    renameSync(output+'/stations-vn.json',output+'/input.json');
    globalThis.fetch=()=>{throw Error('Build attempted network')};
    await import('../scripts/build.mjs?dir='+output);
    assert.ok(calls.includes(latest));
    assert.equal(calls.includes(root),missing);
    const result=JSON.parse(readFileSync(output+'/stations-vn.json'));
    assert.equal(result.stations.length,120);
    assert.ok(readFileSync(output+'/js/stations.js','utf8').match(/const version = '[a-f0-9]{16}'/));
  } finally {rmSync(output,{recursive:true,force:true})}
}
