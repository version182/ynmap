import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {chooseTrip} from '../js/api.js';
import {parseHazardElements,filterHazardsAlongRoute,parseMaxSpeedValue} from '../js/hazards.js';
import {NavigationController} from '../js/navigation.js';
const route=(distanceKm,durationMin,steps=[])=>({distanceKm,durationMin,steps});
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
