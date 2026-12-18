"""Extract curb rules separately from surveyed sign locations."""
import json,sys,osmium
from pathlib import Path

def extract(tags):
    for side in ('left','right','both'):
        for key in ('parking:'+side+':restriction','parking:condition:'+side,'parking:lane:'+side,'parking:'+side):
            value=tags.get(key,'')
            cond=tags.get(key+':conditional','')
            if value in ('no_parking','no_stopping') or any(v in cond for v in ('no_parking','no_stopping')):
                yield side,value,cond
                break

ways=[]
ids=set()
keys=['parking:'+s+suffix for s in ('left','right','both') for suffix in ('',':restriction',':restriction:conditional',':conditional')]
keys += ['parking:'+k+':'+s+suffix for k in ('lane','condition') for s in ('left','right','both') for suffix in ('',':conditional')]
for w in osmium.FileProcessor(sys.argv[1],osmium.osm.WAY).with_filter(osmium.filter.KeyFilter(*keys)):
    if not w.tags.get('highway') or len(w.nodes)<2:continue
    for side,v,c in extract(w.tags):
        refs=[n.ref for n in w.nodes]
        ids.update(refs)
        ways.append((w.id,side,v,c,w.tags.get('name',''),refs))
coords={}
if ids:
    for n in osmium.FileProcessor(sys.argv[1],osmium.osm.NODE).with_filter(osmium.filter.IdFilter(list(ids))):
        coords[n.id]=[n.location.lon,n.location.lat]
rows=[[i,s,v,c,name,[coords[r] for r in refs]] for i,s,v,c,name,refs in ways if all(r in coords for r in refs)]
if not rows:raise ValueError('No curb rules found')
Path('rules/parking.json').write_text(json.dumps(rows,ensure_ascii=False,separators=(',',':')))
print(len(rows),'curb rules from',len(set(r[0] for r in rows)),'ways')
