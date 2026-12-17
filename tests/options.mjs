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

import {parseHazardElements} from '../js/hazards.js';
import {signSvg} from '../js/road-types.js';
for(const traffic_sign of ['VN:P.127[60];VN:P.130;VN:P.128','VN:P.127[60],P.130,P.128,P.128']){
  const triple=parseHazardElements([{lat:16,lon:108,type:'node',id:1,tags:{traffic_sign}}]);
  assert.equal(new Set(triple.map(h=>h.id)).size,3);
  assert.equal(triple.length,3);
  assert.equal(triple.find(h=>h.type==='maxspeed').speedLimit,60);
  assert.ok(triple.every(h=>signSvg(h).includes('<svg')));
  assert.equal(new Set(triple.map(signSvg)).size,3);
}
assert.equal(signSvg({type:'maxspeed',speedLimit:'<script>'}),'');
import {book} from '../js/road-types.js';
assert.equal(new Set(book.map(h=>h.code)).size,392);
for(const h of book){
  assert.ok(readFileSync('icons/signs/'+h.file).length>500,h.code);
  assert.equal(signInfo('VN:'+h.code),h);
  const pins=parseHazardElements([{type:'node',id:20,lat:16,lon:108,tags:{traffic_sign:'VN:'+h.code}}]);
  assert.equal(pins.length,1,h.code);
  assert.equal(pins[0].code,h.code);
  assert.ok(signSvg(pins[0]));
}
console.log('392 signs OK');
import {plate} from '../js/road-types.js';
const variants=new Set();
for(const item of book){
  const html=plate(item);
  assert.ok(html.includes(item.file));
  assert.ok(!variants.has(html),item.code);
  variants.add(html);
  assert.match(signSvg(item),/<svg|<img/);
  assert.ok(!signSvg(item).includes('sign-code'));
}
console.log('392 distinct sign views OK');
