"""Extract directed OSM edges and simple via-node turns. No inferred sign positions."""
import json,sys,osmium,re
from pathlib import Path
src,date=sys.argv[1:3]
modes=[('motorcar',1),('motorcycle',2)]
turns=[]; wanted=set(); ways={}; edges=[]
def conditional(t):
    return any('conditional' in k or k in ('day_on','day_off','hour_on','hour_off','opening_hours') for k in t)
def member(r,role,kind):
    ids=[m.ref for m in r.members if m.role==role and m.type==kind]
    return ids[0] if len(ids)==1 else None
for r in osmium.FileProcessor(src,osmium.osm.RELATION).with_filter(osmium.filter.KeyFilter('restriction','restriction:motorcar','restriction:motorcycle','restriction:motor_vehicle')):
    t=dict(r.tags)
    if not t.get('type','').startswith('restriction') or conditional(t) or len(r.members)!=3:continue
    a,v,b=member(r,'from','w'),member(r,'via','n'),member(r,'to','w')
    if not (a and v and b):continue
    excluded=set(re.split('[;, ]+',t.get('except','')))
    for mode,bit in modes:
        if excluded.intersection([mode,'motor_vehicle','vehicle']):continue
        value=next((t['restriction:'+k] for k in (mode,'motor_vehicle','vehicle') if 'restriction:'+k in t),t.get('restriction') if t.get('type')=='restriction' else None)
        if value in ('no_left_turn','no_right_turn','no_u_turn','no_straight_on','no_entry','no_exit','only_left_turn','only_right_turn','only_straight_on'):
            turns.append((r.id,bit,value,a,v,b));wanted.update([a,b])
signkeys=['traffic_sign','traffic_sign:forward','traffic_sign:backward']
access=['motorcar','motorcycle','motor_vehicle','vehicle','access']
filterkeys=signkeys+access+[k+':'+d for k in access for d in ('forward','backward')]
valid={'motorway','trunk','primary','secondary','tertiary','residential','living_street','service','unclassified','road','track','pedestrian'}
def denied(t,mode,d):
    for k in (mode,'motor_vehicle','vehicle','access'):
        for tag in (k+':'+d,k):
            if tag in t:return t[tag]=='no'
    return False
for w in osmium.FileProcessor(src,osmium.osm.WAY).with_filter(osmium.filter.IdFilter(list(wanted))):
    ways[w.id]=[n.ref for n in w.nodes]
for w in osmium.FileProcessor(src,osmium.osm.WAY).with_filter(osmium.filter.KeyFilter(*filterkeys)):
    t=dict(w.tags)
    if len(w.nodes)<2 or t.get('highway','').removesuffix('_link') not in valid:continue
    ids=[n.ref for n in w.nodes]
    if conditional(t):continue
    for d in ('forward','backward'):
        mask=sum(bit for mode,bit in modes if denied(t,mode,d))
        key='traffic_sign:'+d
        code=t.get(key,'').upper().removeprefix('VN:')
        if not any(k in t for k in access) and not any(k+':'+d in t for k in access):
            mask|={'P.101':3,'P.102':3,'P.103A':1,'P.104':2,'P.105':3}.get(code,0)
        if not mask:continue
        path=ids if d=='forward' else ids[::-1]
        for a,b in zip(path,path[1:]):edges.append((w.id,mask,'access',a,b))
def neighbor(w,v):
    seq=ways.get(w,[])
    if len(seq)<2 or seq[0]==seq[-1]:return None
    return seq[1] if seq[0]==v else seq[-2] if seq[-1]==v else None
for rid,mask,kind,a,v,b in turns:
    x,y=neighbor(a,v),neighbor(b,v)
    if x and y:edges.append((rid,mask,kind,x,v,y))
need={n for e in edges for n in e[3:]}
coords={n.id:[round(n.location.lon,6),round(n.location.lat,6)] for n in osmium.FileProcessor(src,osmium.osm.NODE).with_filter(osmium.filter.IdFilter(list(need)))}
rules={}
for rid,mask,kind,*nodes in edges:
    if not all(n in coords for n in nodes):continue
    key=(rid,kind,*nodes)
    rules[key]=rules.get(key,0)|mask
rows=[[mask,k,rid,*[coords[n] for n in nodes]] for (rid,k,*nodes),mask in rules.items()]
folder=Path('rules')
folder.mkdir(exist_ok=True)
tiles={}
for row in rows:
    lon,lat=row[4]
    tiles.setdefault(f'{int(lon)}-{int(lat)}',[]).append(row)
file=folder/'index.json'
old=json.loads(file.read_text()) if file.exists() else {}
if len(rows)<max(100,len(old.get('tiles',{})) and old['count']*.85):raise ValueError('Incomplete restrictions')
manifest=dict(count=len(rows),tiles={},license='© OpenStreetMap contributors, ODbL 1.0, Geofabrik Vietnam')
import hashlib
for name,items in sorted(tiles.items()):
    content=json.dumps(items,separators=(',',':'))
    manifest['tiles'][name]=hashlib.sha256(content.encode()).hexdigest()[:12]
    (folder/(name+'.json')).write_text(content)
for name in old.get('tiles',{}):
    if name not in tiles:(folder/(name+'.json')).unlink(missing_ok=True)
if old.get('tiles')!=manifest['tiles']:
    file.write_text(json.dumps(dict(manifest,date=date),ensure_ascii=False))
print(len(rows),'rules',len(tiles),'tiles')
(folder/'turns.json').write_text(json.dumps([row for row in rows if row[1]!='access'],separators=(',',':')))
