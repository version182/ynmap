import {readFileSync,writeFileSync} from 'node:fs';
import {parseHazardElements} from '../js/hazards.js';
import {book,signSvg} from '../js/road-types.js';
import assert from 'node:assert/strict';

const {elements,date}=JSON.parse(readFileSync('road-vn.json'));
const counts=Object.fromEntries(book.map(h=>[h.code,0]));
const unknown={},features={};
let tagged=0,missing=0;
for(const row of elements){
  const pins=parseHazardElements([row]);
  for(const h of pins)if(h.feature)features[h.feature]=(features[h.feature]||0)+1;
  const tags=Object.keys(row.tags).filter(k=>/^traffic_sign(?::(left|right|forward|backward|both))?$/.test(k));
  if(!tags.length)continue;
  tagged++;
  if(!pins.length)missing++;
  const codes=new Set(pins.map(h=>h.code).filter(Boolean));
  if(pins.some(h=>h.type==='maxspeed')&&row.tags.traffic_sign==='maxspeed')codes.add('P.127');
  for(const code of codes)if(Object.hasOwn(counts,code))counts[code]++;
  if(!codes.size){
    const raw=tags.map(k=>row.tags[k]).join(';');
    unknown[raw]=(unknown[raw]||0)+1;
  }
}
for(const key of ['traffic_sign:forward','traffic_sign:backward','traffic_sign:left','traffic_sign:right','traffic_sign:both']){
  for(const h of book){
    const pins=parseHazardElements([{type:'node',id:42,lat:16,lon:108,tags:{[key]:'VN:'+h.code}}]);
    assert.ok(pins.some(p=>p.code===h.code&&signSvg(p)),key+' '+h.code);
  }
}
console.log({tagged,missing,features,matchedCodes:Object.values(counts).filter(Boolean).length,unknown});
assert.ok(tagged>0&&missing===0,'Missing traffic_sign records');
writeFileSync('rules/sign-audit.json',JSON.stringify({date,tagged,counts,features,unknown},null,2));
