import assert from 'node:assert/strict';
import {speedIndex,roadSpeed,speedDisplay} from '../js/speed.js';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const a=[108,16],b=[108.001,16],p=[108.0005,16],c=[108.002,16];
const first=[1,[60,50,40,30],[a,b]];
const grid=speedIndex([first,[2,[70,70,60,60],[b,c]]]);
assert.equal(roadSpeed(grid,a,b,p,'car'),60);
assert.equal(roadSpeed(grid,b,a,p,'car'),50);
assert.equal(roadSpeed(grid,a,b,p,'scooter'),40);
assert.equal(roadSpeed(grid,b,a,p,'scooter'),30);
assert.equal(roadSpeed(grid,b,c,b,'car'),70);
assert.equal(roadSpeed(grid,a,b,[p[0],16.00005],'car'),null);
assert.equal(roadSpeed(grid,a,b,[108.003,16],'car'),null);
assert.equal(roadSpeed(speedIndex([first,[2,[50,50,50,50],[a,b]]]),a,b,p,'car'),null);
const read=name=>readFileSync('rules/speed/'+name+'.json');
const manifest=JSON.parse(read('index')),ids=new Set();
for(const [key,hash] of Object.entries(manifest.tiles)){
 const raw=read(key);
 assert.equal(createHash('sha256').update(raw).digest('hex').slice(0,12),hash);
 const rows=JSON.parse(raw);
 for(const [id,limits,line,meta] of rows){
   ids.add(id);
   assert.ok(line.length>=2&&limits.length===4&&(limits.some(Boolean)||meta?.lanes||meta?.spec));
 }
 if(['108-16','105-21','106-10'].includes(key)){
   const g=speedIndex(rows);
   const samples=rows.filter(([id,l,[a,b],meta])=>!meta&&l[0]&&l[2]&&Math.hypot(a[0]-b[0],a[1]-b[1])>.0001).slice(0,100);
   let matched=0;
   for(const [id,limits,[a,b]] of samples){
     const q=a.map((n,i)=>(n+b[i])/2);
     const val=roadSpeed(g,a,b,q,'car');
     if(val===null)continue;
     assert.equal(val,limits[0]);matched++;
   }
   assert.ok(matched>50);console.log(key,matched,'matched of',samples.length);
 }
}
assert.equal(ids.size,manifest.count);

const timed=speedIndex([[9,[60,60,50,50],[a,b],{spec:'05:00-07:00,16:00-20:00',speed:40}]]);
assert.equal(roadSpeed(timed,a,b,p,'car',Date.parse('2026-12-16T06:00:00+07:00')),40);
assert.equal(roadSpeed(timed,a,b,p,'car',Date.parse('2026-12-16T07:00:00+07:00')),60);
const lanes=speedIndex([[10,[80,80,60,60],[a,b],{lanes:[60,70,80]}]]);
const view=speedDisplay(roadSpeed(lanes,a,b,p,'car'),40);
assert.equal(view.text,'60–80');assert.equal(view.threshold,undefined);
assert.equal(speedDisplay(60,40).threshold,60);
assert.equal(speedDisplay(null,40).source,'Tự đặt');
assert.equal(speedDisplay(null,null).threshold,undefined);
assert.equal(speedDisplay('loading',40).threshold,undefined);
const {signSvg}=await import('../js/road-types.js');
for(const speedLimit of [5,40,60,100,120,140]){
 const markup=signSvg({type:'maxspeed',speedLimit,approximate:true});
 assert.ok(markup.includes('speed-face')&&markup.includes('>'+speedLimit+' km/h</title>')&&markup.match(/<path /g).length===String(speedLimit).length);
 assert.ok(!markup.includes('OSM '+speedLimit));
}
const {cruisingLimit}=await import('../js/speed.js');
const fix={longitude:p[0],latitude:p[1],accuracy:4,speed:9,heading:90,vehicle:'car'};
assert.equal(cruisingLimit(fix,grid),60);
assert.equal(cruisingLimit({...fix,heading:270,vehicle:'scooter'},grid),30);
assert.equal(cruisingLimit({...fix,accuracy:32},grid),null);
assert.equal(cruisingLimit({...fix,speed:0},grid),null);
assert.equal(cruisingLimit({...fix,speed:0},speedIndex([[1,[50,50,40,40],[a,b]]])),50);
const {dimensionMarkers}=await import('../js/profile.js');
assert.match(signSvg(dimensionMarkers([[1,p,null,'maxheight',3.5]])[0]),/3,5 m/);
const {thinRoads}=await import('../js/drive.js');
assert.equal(thinRoads(['interpolate',['linear'],['zoom'],10,1,15,5])[6][1],5);
const {matchTrip,nextPoint}=await import('../js/drive.js');
const trip={vehicle:'car',line:{geometry:{coordinates:[a,b,c]}},hazards:[{id:1,routeProgressKm:.08,alertMeters:120},{id:2,routeProgressKm:.17,alertMeters:80}]};
const live=matchTrip(trip,fix);
assert.equal(live.segmentIndex,0);
assert.equal(nextPoint(trip,live).h.id,1);
assert.equal(nextPoint(trip,matchTrip(trip,{...fix,longitude:108.0012})).h.id,2);
assert.equal(matchTrip(trip,{...fix,heading:270}),null);
assert.equal(matchTrip(trip,{...fix,latitude:16.01}),null);
assert.equal(matchTrip(trip,{...fix,accuracy:70}),null);
assert.equal(nextPoint(trip,{progressKm:.18,offRouteMeters:0}),null);
