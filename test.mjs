import assert from 'node:assert/strict';
import overpass from './api/overpass.js';
import osrm from './api/osrm.js';
import {buildBboxQuery,buildRouteOverpassQueries} from './js/geo.js';
import {fetchOsrmLeg,parseOverpassElements,queryOverpass} from './js/api.js';
const headers={'sec-fetch-site':'same-origin'};
async function request(handler,req){
 const res={setHeader(){},status(n){this.code=n;return this},json(data){this.data=data}};
 await handler({headers,...req},res);
 return Response.json(res.data,{status:res.code});
}
const box=buildBboxQuery({south:16.04,west:108.18,north:16.08,east:108.24}).query;
const [route]=buildRouteOverpassQueries({geometry:{coordinates:[[108.21,16.05],[108.22,16.08]]}});
const post=query=>request(overpass,{method:'POST',body:{query}});
globalThis.fetch=async(url,opts)=>{
 if(url.startsWith('/stations-vn.json')) return new Response(null,{status:404});
 if(url==='/api/overpass')return post(JSON.parse(opts.body).query);
 if(url.startsWith('/api/osrm'))return request(osrm,{method:'GET',query:Object.fromEntries(new URL(url,'http://localhost').searchParams)});
 if(url.includes('router.project-osrm.org')){
 assert.match(url,/alternatives=true/);
 return Response.json({code:'Ok',routes:[3300,2900].map(distance=>({distance,duration:distance===3300?400:600,geometry:{type:'LineString',coordinates:[[108.21,16.05],[108.22,16.08]]}}))});
 }
 assert.match(new URL(url).searchParams.get('data'),/out body center;/);
 return Response.json({elements:[{type:'node',id:1,lat:16.05,lon:108.21},{type:'way',id:2,center:{lat:16.07,lon:108.22}}]});
};
for(const query of [box,route]){
 const response=await post(query);
 assert.equal(response.status,200,JSON.stringify(await response.json()));
 assert.equal(parseOverpassElements(await queryOverpass(query)).length,2);
}
assert.equal((await post(box.replaceAll('fuel','cafe'))).status,400);
assert.equal((await post(box.replaceAll('16.0340','-50'))).status,400);
const leg=await fetchOsrmLeg([16.05,108.21],[16.08,108.22],null,{includeGeometry:true,preferShorter:true});
assert.equal(leg.distanceKm,3.3, "Reject 50% slower shortcut");
let calls=0;
globalThis.fetch=async url=>{if(url.startsWith('/stations-vn.json'))return new Response(null,{status:404});calls++;return Response.json({error:'invalid'},{status:400})};
await assert.rejects(queryOverpass(route),{status:400});
assert.equal(calls,1);
globalThis.fetch=async url=>url==='/api/overpass'
 ? new Response(null,{status:502})
 : Response.json({elements:[{id:7}]});
assert.equal((await queryOverpass(route))[0].id,7);
console.log('OK');
globalThis.fetch=async()=>Response.json({code:"Ok",routes:[{distance:2900,duration:600,geometry:{coordinates:[[108,16],[108.1,16]]}},{distance:3300,duration:400,geometry:{coordinates:[[108,16],[108.1,16]]}}]});
const fast=await fetchOsrmLeg([16.05,108.21],[16.08,108.22],null,{includeGeometry:true,alternatives:true});
assert.equal(fast.distanceKm,3.3);
