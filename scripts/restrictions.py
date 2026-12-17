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
def timed(raw):
    match=re.fullmatch(r'([a-z_]+)\s*@\s*\(([^()]+)\)',raw.strip())
    if not match:return None,None
    # Only accept complete, recurring weekly schedules. Never discard unknown qualifiers.
    time=r'(?:[01]\d|2[0-3]):[0-5]\d'
    span=time+'-(?:'+time+'|24:00)'
    day='(?:Mo|Tu|We|Th|Fr|Sa|Su)'
    block='(?:'+day+'(?:-'+day+')?(?:,'+day+'(?:-'+day+')?)* )?'+span+'(?:,'+span+')*'
    spec=re.sub(r'\s*,\s*',',',match[2].strip())
    special=r'(?:PH|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) (?:0[1-9]|[12]\d|3[01])) '+span+'(?:,'+span+')*'
    if not all(re.fullmatch(block,x.strip()) or re.fullmatch(special,x.strip()) or x.strip()=='PH off' for x in spec.split(';')):return None,None
    return match[1],spec
time_edges=[]
base=['restriction:'+m for m in ('motorcar','motorcycle','motor_vehicle','vehicle')]+['restriction']
for r in osmium.FileProcessor(src,osmium.osm.RELATION).with_filter(osmium.filter.KeyFilter(*base,*[k+':conditional' for k in base])):
    t=dict(r.tags)
    if t.get('type')!='restriction' or len(r.members)!=3 or any(k in t for k in ('day_on','day_off','hour_on','hour_off','opening_hours')):continue
    a,v,b=member(r,'from','w'),member(r,'via','n'),member(r,'to','w')
    if not (a and v and b):continue
    excluded=set(re.split('[;, ]+',t.get('except','')))
    for mode,bit in modes:
        if excluded.intersection([mode,'motor_vehicle','vehicle']):continue
        keys=['restriction:'+mode,'restriction:motor_vehicle','restriction:vehicle','restriction']
        value=spec=None
        for key in keys:
            if key+':conditional' in t:
                value,spec=timed(t[key+':conditional'])
                break
            if key in t:
                value=t[key]
                break
        if value in ('no_left_turn','no_right_turn','no_u_turn','no_straight_on','no_entry','no_exit','only_left_turn','only_right_turn','only_straight_on'):
            turns.append((r.id,bit,value,a,v,b,spec));wanted.update([a,b])
signkeys=['traffic_sign','traffic_sign:forward','traffic_sign:backward']
access=['motorcar','motorcycle','motor_vehicle','vehicle','access']
filterkeys=signkeys+access+[k+':'+d for k in access for d in ('forward','backward')]
filterkeys += [k+':conditional' for k in filterkeys if not k.startswith('traffic_sign')]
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
    if conditional(t):
        if any(k in t for k in ('day_on','day_off','hour_on','hour_off','opening_hours')):continue
        for mode,bit in modes:
            for d in ('forward','backward'):
                order=[tag for k in (mode,'motor_vehicle','vehicle','access') for tag in (k+':'+d,k)]
                key=next((k for k in order if k in t or k+':conditional' in t),None)
                if not key:continue
                raw=t.get(key+':conditional')
                if not raw:continue
                value,spec=timed(raw)
                if not spec:continue
                if value=='yes' and denied(t,mode,d):spec='!'+spec
                elif value!='no':continue
                path=ids if d=='forward' else ids[::-1]
                for a,b in zip(path,path[1:]):time_edges.append((w.id,bit,'access',spec,a,b))
        continue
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
for rid,mask,kind,a,v,b,spec in turns:
    x,y=neighbor(a,v),neighbor(b,v)
    if x and y and spec:time_edges.append((rid,mask,kind,spec,x,v,y))
    elif x and y:edges.append((rid,mask,kind,x,v,y))
need={n for e in edges for n in e[3:]}|{n for e in time_edges for n in e[4:]}
coords={n.id:[round(n.location.lon,6),round(n.location.lat,6)] for n in osmium.FileProcessor(src,osmium.osm.NODE).with_filter(osmium.filter.IdFilter(list(need)))}
rules={}
for rid,mask,kind,*nodes in edges:
    if not all(n in coords for n in nodes):continue
    key=(rid,kind,*nodes)
    rules[key]=rules.get(key,0)|mask
rows=[[mask,k,rid,*[coords[n] for n in nodes]] for (rid,k,*nodes),mask in rules.items()]
timed_rules={}
for rid,mask,kind,spec,*nodes in time_edges:
    if not all(n in coords for n in nodes):continue
    key=(rid,kind,spec,*nodes)
    timed_rules[key]=timed_rules.get(key,0)|mask
for (rid,kind,spec,*nodes),mask in timed_rules.items():
    points=[coords[n] for n in nodes]
    if len(points)==2:points.append(None)
    rows.append([mask,kind,rid,*points,spec])
print(len(timed_rules),'timed rules')
# Road attributes are not surveyed positions of physical signs.
fields=['maxweight','maxaxleload','maxheight','maxwidth','maxlength']
tags=[k+s for k in fields for s in ('',':forward',':backward')]
dimfilter=osmium.filter.KeyFilter(*tags,*[k+':conditional' for k in tags])
def number(field,raw):
    unit='t' if field in fields[:2] else 'm'
    m=re.fullmatch(r'(\d+(?:\.\d+)?)\s*'+unit+'?',raw.strip())
    if m and 0<float(m[1])<1000:return float(m[1])
def limits(tags,d=''):
    for k in fields:
        name=k+d if d and (k+d in tags or k+d+':conditional' in tags) else k
        raw=tags.get(name+':conditional','')
        if raw:
            m=re.fullmatch(r'([\d.]+)\s*@\s*\(([^()]+)\)',raw)
            if not m:continue
            _,spec=timed('no @ ('+m[2]+')')
            n=number(k,m[1])
            if not spec or not n:continue
            yield k,n,spec
            if name in tags and (base:=number(k,tags[name])):yield k,base,'!'+spec
        elif name in tags and (n:=number(k,tags[name])):yield k,n,None
extra=[]; refs=set()
for w in osmium.FileProcessor(src,osmium.osm.WAY).with_filter(dimfilter):
    t=dict(w.tags)
    if t.get('highway','').removesuffix('_link') not in valid or len(w.nodes)<2:continue
    ids=[n.ref for n in w.nodes]
    for d,path in [(':forward',ids),(':backward',ids[::-1])]:
        for k,n,spec in limits(t,d):
            refs.update(path)
            for a,b in zip(path,path[1:]):extra.append((w.id,a,b,spec,k,n))
xy={n.id:[round(n.location.lon,6),round(n.location.lat,6)] for n in osmium.FileProcessor(src,osmium.osm.NODE).with_filter(osmium.filter.IdFilter(list(refs)))}
physical=[]
for wid,a,b,spec,k,n in extra:
    if a in xy and b in xy:rows.append([3,'limit',wid,xy[a],xy[b],None,spec,k,n])
for node in osmium.FileProcessor(src,osmium.osm.NODE).with_filter(osmium.filter.KeyFilter(*fields)):
    t=dict(node.tags)
    if t.get('direction') or t.get('traffic_sign:direction') or t.get('railway') or t.get('waterway'):continue
    pt=[round(node.location.lon,6),round(node.location.lat,6)]
    for k,n,spec in limits(t):
        if t.get(k+':signed')=='no':continue
        rows.append([3,'point',node.id,pt,pt,None,spec,k,n])
        physical.append([node.id,pt,spec,k,n])
print(len(extra),'limit edges',len(physical),'node limits')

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
(folder/'turns.json').write_text(json.dumps([row for row in rows if len(row)>5 and row[5] is not None],separators=(',',':')))

(folder/'dimensions.json').write_text(json.dumps(physical,separators=(',',':')))
