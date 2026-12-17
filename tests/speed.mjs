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
 assert.ok(markup.includes('speed-face')&&markup.includes('>'+speedLimit+'</text>'));
 assert.ok(!markup.includes('OSM '+speedLimit));
}
