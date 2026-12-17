import assert from 'node:assert/strict';
import {buildRouteOverpassQueries,buildBboxQuery} from './js/geo.js';

import {renameSync,mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
const output=process.env.YNMAP_TEST_DIR=mkdtempSync(tmpdir()+'/test-ynmap-');
process.on('exit',()=>rmSync(output,{recursive:true,force:true}));
const cities=[[105.84,21.03],[108.23,16.06],[106.7,10.78],[105.78,10.03]];
const elements=cities.flatMap(([lon,lat],i)=>Array.from({length:30},(_,j)=>({type:'way',id:i*30+j,center:{lat,lon:lon+j/10000},tags:{name:'Test'}})));
globalThis.fetch=async()=>Response.json({elements});
await import('./scripts/update.mjs');
    renameSync(output+'/stations-vn.json',output+'/input.json');
    globalThis.fetch=()=>{throw Error('Build attempted network')};
    await import('./scripts/build.mjs?dir='+output);
rmSync(output+'/stations-vn.json');
const {queryOverpass,parseOverpassElements}=await import(output+'/js/api.js');
let requests=[];
globalThis.fetch=async url=>{
 requests.push(url);
 if(url==='/stations-vn.json') return new Response(readFileSync(output+'/stations-vn.json'));
 throw Error('Overpass unavailable');
};
for(const [lon,lat] of cities){
 const [route]=buildRouteOverpassQueries({geometry:{coordinates:[[lon-.02,lat],[lon+.02,lat]]}});
 const box=buildBboxQuery({south:lat-.01,north:lat+.01,west:lon-.01,east:lon+.01}).query;
 for(const q of [box,route]) assert.equal(parseOverpassElements(await queryOverpass(q)).length,30);
}
assert.deepEqual(requests,[]);
console.log('Snapshot OK');
