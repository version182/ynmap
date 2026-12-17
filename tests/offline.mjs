import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import assert from 'node:assert/strict';
import {buildBboxQuery,buildRouteOverpassQueries} from '../js/geo.js';
const output=process.env.YNMAP_TEST_DIR=mkdtempSync(tmpdir()+'/ynmap-offline-');
try{
  let calls=0;
  global.fetch=async()=>{calls++;throw Error('Timeout')};
  await import('../scripts/build.mjs');
  assert.equal(calls,0);
  const {queryOverpass}=await import(output+'/js/api.js');
  const store=new Map();
  global.localStorage={getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)};
  const query=buildBboxQuery({south:16,west:108.15,north:16.1,east:108.3}).query;
  const [route]=buildRouteOverpassQueries({geometry:{coordinates:[[108.2,16.05],[108.24,16.05]]}});
  const elements=[{id:42,type:'node',lat:16.05,lon:108.22}];
  global.fetch=async url=>{assert.equal(url,'/api/overpass');return Response.json({elements})};
  assert.deepEqual(await queryOverpass(query),elements);
  global.fetch=async()=>{throw Error('Timeout')};
  assert.deepEqual(await queryOverpass(route),elements);
  store.clear();
  await assert.rejects(queryOverpass(route),/Overpass/);
  console.log('Offline build, regional cache and cold failure OK');
}finally{rmSync(output,{recursive:true,force:true})}
