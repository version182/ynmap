import assert from 'node:assert/strict';
import handler from '../api/osrm.js';
import {compareTrips} from '../js/api.js';
import {combine} from '../js/segments.js';
const start=[16,108],mid=[14.5,108],end=[13.5,108];
function encode(points){
 let prev=[0,0],str='';
 for(const p of points)p.forEach((v,i)=>{
  let n=(v-prev[i])*1e6;prev[i]=v;
  n=n<0?~(n<<1):n<<1;
  while(n>=32){str+=String.fromCharCode((n&31)+95);n>>>=5}
  str+=String.fromCharCode(n+63);
 });
 return str;
}
const seen=[];
global.fetch=async url=>{
 if(url.startsWith('/api/')){
   const res={setHeader(){},status(code){this.code=code;return this},json(data){this.body=data}};
   await handler({method:'GET',headers:{'sec-fetch-site':'same-origin'},query:Object.fromEntries(new URL(url,'https://localhost').searchParams)},res);
   return Response.json(res.body,{status:res.code});
 }
 const q=JSON.parse(new URL(url).searchParams.get('json'));
 seen.push(q.costing);
 if(q.costing==='auto')return Response.json({trip:{legs:[{shape:encode([start,mid,end])}]}});
 if(q.alternates)return Response.json({code:'DistanceExceeded'},{status:400});
 return Response.json({code:'Ok',routes:[{distance:150000,duration:10000,geometry:{type:'LineString',coordinates:q.locations.map(p=>[p.lon,p.lat])},legs:[{steps:[{maneuver:{type:'depart'}},{maneuver:{type:'arrive'}}]}]}]});
};
const [r]=await compareTrips(start,end,null,'scooter');
assert.deepEqual(seen,['motor_scooter','auto','motor_scooter','motor_scooter']);
assert.equal(r.distanceKm,300);
assert.equal(r.steps.length,2);
assert.equal(r.geometry.coordinates.length,3);
assert.throws(()=>combine([r,r]),/Không nối/);
console.log('DistanceExceeded and scooter-only joins OK');
let exclude;
global.fetch=async url=>{
 const q=JSON.parse(new URL(url).searchParams.get('json'));
 exclude=q.exclude_locations;
 assert.equal(q.costing,'motor_scooter');
 return Response.json({code:'Ok',routes:[]});
};
const out={setHeader(){},status(code){this.code=code;return this},json(data){this.body=data}};
await handler({method:'GET',headers:{'sec-fetch-site':'same-origin'},query:{vehicle:'scooter',coords:'108,16;108,13.5',avoid:'108,14.5'}},out);
assert.deepEqual(exclude,[{lon:108,lat:14.5}]);
