import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {buildIndex,checkedChoices,conflict,nationalRules} from '../js/restrictions.js';
const a=[108,16],b=[108.001,16],c=[108.001,16.001],d=[108.002,16];
const trip=(...coordinates)=>({geometry:{coordinates}});
const index=buildIndex({rules:[[1,'no_left_turn',15,a,b,c],[2,'access',16,b,d]]});
assert.equal(conflict([a,b,c],'car',index).id,15);
assert.equal(conflict([a,b,c],'scooter',index),null);
assert.equal(conflict([a,b,d],'scooter',index).id,16);
assert.equal(conflict([d,b,a],'scooter',index),null);
assert.equal(conflict([a,b,d].map(([x,y])=>[x,y+.0001]),'scooter',index),null);
assert.equal(checkedChoices([trip(a,b,c),trip(a,b,d)],'car',index).length,1);
assert.throws(()=>checkedChoices([trip(a,b,d)],'scooter',index),/hạn chế/);
const only=buildIndex({rules:[[3,'only_straight_on',9,a,b,d]]});
assert.equal(conflict([a,b,c],'scooter',only).id,9);
assert.equal(conflict([a,b,d],'car',only),null);
assert.equal(conflict([a,b],'car',only),null);
const manifest=JSON.parse(readFileSync('rules/index.json'));
let count=0,turns=0;
for(const [name,hash] of Object.entries(manifest.tiles)){
 const bytes=readFileSync('rules/'+name+'.json');
 assert.equal(createHash('sha256').update(bytes).digest('hex').slice(0,12),hash);
 for(const [mode,type,id,start,via,end] of JSON.parse(bytes)){
   assert.ok([1,2,3].includes(mode)&&id&&start&&via);
   assert.equal(name,Math.floor(via[0])+'-'+Math.floor(via[1]));
   count++;if(end)turns++;
 }
}
assert.equal(count,manifest.count);
assert.ok(turns>1000);
global.window={};
global.fetch=async url=>Response.json(JSON.parse(readFileSync('.'+url.split('?')[0])));
for(const tile of ['105-21','108-16','106-10']){
 const candidates=JSON.parse(readFileSync('rules/'+tile+'.json'));
 const rule=candidates.find(([m,k,id,x,v,y])=>m===3&&k.startsWith('no_')&&y&&[x,y].every(p=>Math.hypot(p[0]-v[0],p[1]-v[1])>.0001));
 const line=rule.slice(3);
 const loaded=await nationalRules([trip(...line)]);
 for(const mode of ['car','scooter'])assert.ok(conflict(line,mode,loaded));
}
console.log(count,turns,'OSM routing tests passed');
const {turnMarkers}=await import('../js/restrictions.js');
const markers=turnMarkers(JSON.parse(readFileSync('rules/turns.json')));
assert.equal(markers.length,turns);
assert.ok(markers.every(h=>h.type==='restriction'&&!h.label.includes('undefined')));
const {fetchOsrmLeg}=await import('../js/api.js');
const sample=JSON.parse(readFileSync('rules/106-10.json')).find(([m,k,id,x,v,y])=>m===3&&k==='no_left_turn'&&[x,y].every(p=>Math.hypot(p[0]-v[0],p[1]-v[1])>.0001));
const loadFile=global.fetch;
const response=coords=>({distance:100,duration:20,geometry:{coordinates:coords}});
global.fetch=async url=>url.startsWith('/api/')?Response.json({code:'Ok',routes:[response(sample.slice(3)),response([a,b])]}):loadFile(url);
const result=await fetchOsrmLeg([16,108],[16,108.001],null,{vehicle:'scooter',includeGeometry:true});
assert.equal(result.choices.length,1);
assert.match(result.ruleStatus,/Đã loại 1/);
