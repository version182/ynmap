"""Store OSM speed attributes with road geometry, separate from observed signs."""
import sys,osmium,json,re,hashlib
from pathlib import Path
src=sys.argv[1]
keys=['maxspeed'+v+d for v in ('',':motor_vehicle',':motorcar',':motorcycle') for d in ('',':forward',':backward')]
def limit(t,vehicle,d):
    for v in (vehicle,':motor_vehicle',''):
        for k in ('maxspeed'+v+d,'maxspeed'+v):
            if k not in t:continue
            m=re.fullmatch(r'(\d{1,3})(?:\s*km/h)?',t[k].strip(),re.I)
            return int(m[1]) if m and 5<=int(m[1])<=140 else None
ways=[];needed=set()
for w in osmium.FileProcessor(src,osmium.osm.WAY).with_filter(osmium.filter.KeyFilter(*keys,"maxspeed:lanes","maxspeed:conditional")):
    t=dict(w.tags)
    if not t.get('highway') or t['highway'] in ('footway','path','cycleway','construction','proposed','steps','pedestrian'):continue
    extra={k for k in t if k.startswith('maxspeed:') and ('conditional' in k or 'lanes' in k)}
    limits=[limit(t,v,d) for v in (':motorcar',':motorcycle') for d in (':forward',':backward')]
    meta={}
    if extra:
        if any(k in t for k in keys[1:]):continue
        if extra=={'maxspeed:conditional'}:
            raw=re.sub(r'\s+','',t['maxspeed:conditional'])
            m=re.fullmatch(r'(\d{1,3})@\((.+)\)',raw)
            if not m or not 5<=int(m[1])<=140:continue
            if not all(re.fullmatch(r'(?:[01]\d|2[0-3]):[0-5]\d-(?:(?:[01]\d|2[0-3]):[0-5]\d|24:00)',x) for x in m[2].split(',')):continue
            meta={'spec':m[2],'speed':int(m[1])}
        elif extra=={'maxspeed:lanes'}:
            lanes=t['maxspeed:lanes'].split('|')
            if not all(x.isdigit() and 5<=int(x)<=140 for x in lanes):continue
            values=sorted(set(map(int,lanes)))
            if len(values)==1:limits=values*4
            else:meta={'lanes':values}
        else:continue
    if not any(limits) and not meta:continue
    ids=[p.ref for p in w.nodes]
    needed.update(ids)
    ways.append((w.id,limits,ids,meta))
coords={n.id:[round(n.location.lon,6),round(n.location.lat,6)] for n in osmium.FileProcessor(src,osmium.osm.NODE).with_filter(osmium.filter.IdFilter(list(needed)))}
folder=Path('rules/speed')
folder.mkdir(exist_ok=True)
tiles={};total=0
for wid,limits,ids,meta in ways:
    if not all(i in coords for i in ids) or len(ids)<2:continue
    line=[coords[i] for i in ids]
    for key in sorted({f'{int(x)}-{int(y)}' for x,y in line}):
        tiles.setdefault(key,[]).append([wid,limits,line,meta] if meta else [wid,limits,line])
    total+=1
file=folder/'index.json'
old=json.loads(file.read_text()) if file.exists() else {}
if total<max(10000,old.get('count',0)*.9):raise ValueError('Incomplete speed geometry')
manifest=dict(count=total,tiles={},license='© OpenStreetMap contributors, ODbL 1.0, Geofabrik Vietnam')
for key,rows in sorted(tiles.items()):
    raw=json.dumps(rows,separators=(',',':'))
    manifest['tiles'][key]=hashlib.sha256(raw.encode()).hexdigest()[:12]
    (folder/(key+'.json')).write_text(raw)
for k in old.get('tiles',{}):
    if k not in tiles:(folder/(k+'.json')).unlink(missing_ok=True)
file.write_text(json.dumps(manifest,ensure_ascii=False))
print(total,'ways with usable limits')
