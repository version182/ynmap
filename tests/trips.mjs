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
