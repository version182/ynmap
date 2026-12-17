import {strict as assert} from 'node:assert';
import {uniqueRoutes,alternatives,roadName} from '../js/routes.js';
import {catalog,signInfo} from '../js/road-types.js';
import {roadSnapshot} from '../js/hazards.js';
import {readFileSync} from 'node:fs';
import handler from '../api/osrm.js';
const make=(distanceKm,y)=>({distanceKm,durationMin:6,geometry:{type:'LineString',coordinates:[[108,16],[108.01,y],[108.02,16]]},steps:[{name:'Đường A',distance:500}]});
const a=make(2.2,16),b=make(3,16.01),c=make(4,15.99);
const choices=uniqueRoutes([b,c,a,structuredClone(b)]);
assert.deepEqual(choices,[a,b,c]);
assert.deepEqual(alternatives({choices,selected:b}).map(x=>x.properties.index),[0,2]);
assert.equal(roadName(a),'A');
assert.equal(signInfo('VN:P.102').type,'ban');
assert.ok(catalog.length>=59);
global.fetch=async url=>Response.json(JSON.parse(readFileSync('.'+url)));
const markers=await roadSnapshot();
assert.ok(markers.filter(h=>h.type.includes('camera')).length>=300);
assert.ok(markers.filter(h=>h.type==='traffic_signals').length>=8000);
for(const vehicle of ['car','scooter']){
 let body;
 global.fetch=async url=>{
  body=JSON.parse(new URL(url).searchParams.get('json'));
  return Response.json({code:'Ok',routes:[a,b,c]});
 };
 const res={status(code){this.code=code;return this},setHeader(){},json(d){this.data=d}};
 await handler({headers:{'sec-fetch-site':'same-origin'},method:'GET',query:{vehicle,engine:'valhalla',alternatives:'true',coords:'108,16;108.02,16'}},res);
 assert.equal(res.code,200);
 assert.equal(body.costing,vehicle==='car'?'auto':'motor_scooter');
 assert.equal(body.alternates,2);
}
console.log('Vehicle profiles, route selection, traffic snapshot OK');
