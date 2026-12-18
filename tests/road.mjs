import {routeScore} from '../api/_score.js';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {chooseTrip} from '../js/api.js';
import {parseHazardElements,filterHazardsAlongRoute,parseMaxSpeedValue} from '../js/hazards.js';
import {NavigationController} from '../js/navigation.js';
const route=(distanceKm,durationMin,steps=[])=>({distanceKm,durationMin,steps,routeScore:routeScore(distanceKm,steps)});
const direct=route(2,5),slow=route(1.7,10),good=route(1.8,6);
const turn=route(1.95,5,[{maneuver:{modifier:'uturn'}}]);
assert.equal(chooseTrip([turn,direct,slow],true),direct);
assert.equal(chooseTrip([slow,direct,good],true),good);
assert.equal(chooseTrip([slow,direct,good],false),direct);
assert.equal(parseMaxSpeedValue('VN:P.102'),null);
assert.equal(parseMaxSpeedValue('50 mph'),null);
const points=parseHazardElements(['stop','traffic_signals','traffic_signals','speed_camera','give_way'].map((highway,i)=>({
 id:i+1,lat:i===4?16.001:16,lon:108+[.001,.002,.0021,.003,.004][i],tags:{highway}
})));
const hits=filterHazardsAlongRoute(points,{geometry:{coordinates:[[108,16],[108.01,16]]}});
assert.deepEqual(hits.map(x=>x.type),['stop','traffic_signals','speed_camera']);
const strip={},ctx={_el:id=>id==='nav-alert-strip'?strip:null,voice:{speak(){}},spokenHazards:new Set()};
const alerts=progressKm=>NavigationController.prototype._checkRoadAlerts.call(ctx,[16,108],{hazards:hits},{progressKm,offRouteMeters:2});
alerts(.15);assert.match(strip.textContent,/Đèn/);
alerts(.25);assert.match(strip.textContent,/Camera/);
alerts(.4);assert.equal(strip.hidden,true);
const raw=JSON.parse(readFileSync('road-vn.json')).elements;
const categories=Object.groupBy(parseHazardElements(raw),h=>h.type);
for(const k of ['speed_camera','traffic_camera','traffic_signals','sign','stop','maxspeed'])assert.ok(categories[k].length);
console.log(Object.fromEntries(Object.entries(categories).map(([k,v])=>[k,v.length])));

const {inView,describe}=await import('../js/nearby.js');
const junction=inView(parseHazardElements(raw),[],{contains:([x,y])=>Math.hypot((x-108.217)*106800,(y-16.06076)*111200)<200});
assert.ok(junction.some(h=>h.type==='traffic_signals'));
assert.match(describe(junction),/điểm đèn/);
console.log('Hoàng Diệu',describe(junction));

const {placeholder}=await import('../js/imagery.js');
const {groupSignals,ringTurns}=await import('../js/nearby.js');
assert.equal(placeholder([204,204,204,255]),true);
assert.equal(placeholder([204,204,204,0]),false);
assert.equal(placeholder([73,98,54,255]),false);
const ring=ringTurns([{name:'Hoàng Diệu',maneuver:{type:'roundabout',location:[108.216912,16.060662],exit:3}}],junction);
assert.equal(ring[0].exit,3);
const cluster=groupSignals([...junction,...ring]);
assert.equal(cluster.filter(x=>x.type==='roundabout').length,1);
assert.equal(cluster.find(x=>x.type==='roundabout').signals,junction.filter(h=>h.type==='traffic_signals').length);
import {navPoints} from '../js/nearby.js';
const frame=x=>({getWest:()=>x,getEast:()=>x+.009,getSouth:()=>16,getNorth:()=>16.01,contains:([lon,lat])=>lon>=x&&lon<x+.009&&lat>=16&&lat<=16.01});
const p1={id:'a',type:'ban',label:'Cấm',lat:16.001,lon:108.003},p2={...p1,lon:108.013,id:'b'},p3={...p1,type:'restriction',id:'c',mask:1};
const nearby=[p1,p2,p3];
assert.deepEqual(navPoints([p1],nearby,frame(108),2,true),[p1]);
assert.deepEqual(navPoints([p1],nearby,frame(108.01),2,true),[p2]);
assert.deepEqual(navPoints([p1],nearby,frame(108),1,true),[p1,p3]);
assert.deepEqual(navPoints([p1],nearby,frame(108),1,false),[p1]);
console.log('Moving navigation viewport OK');
const {parkingMarkers}=await import('../js/hazards.js');
const curbs=parkingMarkers(JSON.parse(readFileSync('rules/parking.json')));
const {signSvg:graphic,signInfo:lookupSign}=await import('../js/road-types.js');
assert.ok(curbs.length>0&&curbs.every(h=>Number.isFinite(h.lat)&&Number.isFinite(h.lon)&&h.approximate&&graphic(h)));
assert.ok(curbs.filter(h=>h.timed).every(h=>!h.alertMeters));
assert.equal(lookupSign('no_parking').code,'P.131a');
assert.equal(lookupSign('VN:P.131').code,'P.131a');
assert.equal(lookupSign('no_stopping').code,'P.130');
assert.equal(groupSignals([...junction,...ring],18).find(h=>h.type==='roundabout').signals,junction.filter(h=>h.type==='traffic_signals').length);
const turns912=(await import('../js/restrictions.js')).turnMarkers(JSON.parse(readFileSync('rules/turns.json')));
assert.ok(turns912.every(h=>graphic(h).includes('<svg')));
console.log(curbs.length,'curb rules',turns912.length,'junction symbols');
const speedPins=raw.filter(e=>e.tags.traffic_sign==='maxspeed').flatMap(e=>parseHazardElements([e])).filter(h=>h.type==='maxspeed');
assert.ok(speedPins.length&&speedPins.every(h=>h.osmNode&&h.speedLimit>0));
for(const [type,tags] of [['way',{maxspeed:'60'}],['node',{maxspeed:'60'}],['node',{traffic_sign:'yes',maxspeed:'60'}],['node',{traffic_sign:'maxspeed',maxspeed:'implicit'}],['node',{traffic_sign:'VN:P.127[40]',maxspeed:'60'}]]){
 const list=parseHazardElements([{id:7,type,lat:16,lon:108,tags}]);
 assert.ok(!list.some(h=>h.type==='maxspeed'));
}

// Nguyễn Văn Linh, divided carriageways. Each pair has one signal and one crossing.
for(const [west,east,south,north] of [
 [6530229490,6530229491,6530229492,6530229489],
 [6512003603,6512003607,6512003606,6512003604],
 [6530363594,6530363597,6530363596,6530363595]
]){
 const nodes=[west,east,south,north].map(id=>raw.find(e=>e.id===id));
 const signals=parseHazardElements(nodes).filter(p=>p.type==='traffic_signals');
 assert.deepEqual(signals.map(h=>h.id),['sig-'+east,'sig-'+north]);
 const route={geometry:{coordinates:[nodes[1],nodes[0]].map(e=>[e.lon,e.lat])}};
 assert.deepEqual(filterHazardsAlongRoute(signals,route).map(h=>h.id),['sig-'+east]);
}
for(const tags of [{highway:'crossing',crossing:'traffic_signals'},{highway:'crossing','crossing:signals':'yes'}]){
 assert.equal(parseHazardElements([{id:1,type:'node',lat:16,lon:108,tags}]).some(h=>h.type==='traffic_signals'),false);
}
console.log('Vehicle signals separated from pedestrian crossings and nearby lanes OK');
