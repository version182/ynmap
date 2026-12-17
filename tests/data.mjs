import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {normalizeStation} from '../js/geo.js';
const {stations,stats}=JSON.parse(readFileSync('stations-vn.json'));
const ids=new Set();
for(const item of stations){
 const s=normalizeStation(item);
 assert.ok(s.lat>7.7&&s.lat<23.7&&s.lon>101.7&&s.lon<111.8);
 assert.ok(!ids.has(s.id));
 ids.add(s.id);
 if(item.tags['addr:full'])assert.equal(s.address,item.tags['addr:full']);
}
for(const [key,v] of Object.entries(stats)){
 assert.equal(stations.filter(s=>s.type===key).length,v.added);
 assert.equal(stations.filter(s=>s.tags.source_key==='osm+'+key).length,v.matched);
}
console.log(ids.size,'unique station IDs');
assert.equal(new Set(stations.map(s=>[s.lat,s.lon].join(','))).size,stations.length);
