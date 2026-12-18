import assert from 'node:assert/strict';
import {compareTrips,chooseTrip} from '../js/api.js';
for(const [a,b,meters] of [
  [[16.06,108.22],[16.061,108.221],165],
  [[21.03,105.84],[21.04,105.84],1150],
  [[10.78,106.7],[10.35,107.08],93000],
  [[21.03,105.84],[10.78,106.7],1650000]
]){
  const viaPoints=new Set();
  globalThis.fetch=async url=>{
    const params=new URL(url,'http://localhost').searchParams;
    const points=params.get('coords').split(';').map(p=>p.split(',').map(Number));
    const shape=params.get('shape')==='true';
    if(shape){
      assert.equal(points.length,3);
      assert.ok(points[1].every(Number.isFinite));
      viaPoints.add(points[1].join(','));
    }
    return Response.json({code:'Ok',routes:[{distance:meters-(shape?1:0),duration:shape?110:100,
      geometry:{type:'LineString',coordinates:points},legs:[{steps:[]}]}]});
  };
  const choices=await compareTrips(a,b);
  assert.equal(viaPoints.size,2);
  assert.equal(chooseTrip(choices,true).distanceKm,(meters-1)/1000);
  assert.equal(chooseTrip(choices,false).durationMin,100/60);
  const original=globalThis.fetch;
  globalThis.fetch=url=>url.includes('shape=true')?Promise.reject(Error('Timeout')):original(url);
  assert.equal((await compareTrips(a,b)).length,1);
}
console.log('Short, city, intercity, nationwide, fallback OK');

const {computeStationDetour}=await import('../js/api.js');
const from=[16.05945,108.21384],to=[16.0775,108.2132];
const requests=[];
globalThis.fetch=async url=>{
  const params=new URL(url,'http://localhost').searchParams;
  requests.push(params.get('vehicle'));
  const points=params.get('coords').split(';').map(p=>p.split(',').map(Number));
  return Response.json({code:'Ok',routes:[{distance:2600,duration:450,
    geometry:{type:'LineString',coordinates:points},legs:[{distance:2000,duration:300,steps:[]}]}]});
};
const [main]=await compareTrips(from,to,undefined,'scooter');
const via=await computeStationDetour({lat:16.0739234,lon:108.214361},from,to,{...main,vehicle:'scooter'});
assert.equal(via.geometry.coordinates.length,3);
assert.deepEqual(requests,['scooter','scooter']);
globalThis.fetch=async()=>new Response('',{status:502});
await assert.rejects(compareTrips(from,to,undefined,'scooter'),/xe máy/);
console.log('Scooter and stop OK');

// Motorcycle recovery must never silently switch to a driving route.
const calls=[];
const respond=async url=>{
  const q=new URL(url,'https://localhost').searchParams;
  calls.push(q);
  assert.equal(q.get('vehicle'),'scooter');
  const coordinates=q.get('coords').split(';').map(v=>v.split(',').map(Number));
  return Response.json({code:'Ok',routes:[{distance:1500,duration:200,geometry:{coordinates},legs:[{distance:1500,duration:200,steps:[]}]}]});
};
global.fetch=async url=>{
 if(!calls.length){calls.push(new URL(url,'https://localhost').searchParams);return new Response('busy',{status:502})}
 return respond(url);
};
assert.equal((await compareTrips(from,to,null,'scooter'))[0].distanceKm,1.5);
assert.deepEqual(calls.map(q=>q.get('alternatives')),['true','false']);
global.fetch=async url=>new URL(url,'https://localhost').searchParams.get('coords').split(';').length===3?Response.json({code:'NoRoute'},{status:422}):respond(url);
const joined=await computeStationDetour({lat:16.07,lon:108.214},from,to,{...main,vehicle:'scooter'});
assert.equal(joined.legToStationKm,1.5);
assert.equal(joined.viaDistanceKm,3);
let n=0;
global.fetch=async()=>{n++;return new Response(null,{status:429})};
await assert.rejects(compareTrips(from,to,null,'scooter'),/giới hạn/);
assert.equal(n,1);
const ctrl=new AbortController();
global.fetch=async()=>{n++;ctrl.abort();return new Response(null,{status:503})};
await assert.rejects(compareTrips(from,to,ctrl.signal,'scooter'),{name:'AbortError'});
assert.equal(n,2);
console.log('Scooter retry, station join, rate limit and abort OK');
