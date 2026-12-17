"""Offline extraction for GitHub Actions only. Never run on Vercel."""
from pathlib import Path
import json
import sys
import osmium

target = Path('road-vn.json')
old = json.loads(target.read_text(encoding='utf-8'))
keys = ('traffic_sign','traffic_sign:forward','traffic_sign:backward','highway',
        'enforcement','surveillance:zone','surveillance','railway','traffic_calming',
        'maxspeed','crossing','crossing:signals','railway:crossing:light')
keep = keys + ('direction','traffic_sign:direction','surveillance:type','man_made')
nodes = osmium.FileProcessor(sys.argv[1], osmium.osm.NODE).with_filter(osmium.filter.KeyFilter(*keys))
rows = []
for n in nodes:
    t = n.tags
    if not (t.get('highway') in ('speed_camera','traffic_signals','stop','give_way','mini_roundabout')
            or t.get('railway') == 'level_crossing'
            or t.get('traffic_calming') in ('hump','bump','table')
            or any(k in t for k in keys[:3])
            or t.get('enforcement') in ('traffic_signals','red_light_camera','maxspeed','average_speed')
            or (t.get('surveillance:type') in ('camera','ALPR') and
                'traffic' in (t.get('surveillance:zone'),t.get('surveillance')))
            or ('maxspeed' in t and 'highway' in t)
            or t.get('crossing') == 'traffic_signals' or t.get('crossing:signals') == 'yes'
            or t.get('railway:crossing:light') == 'yes'):
        continue
    rows.append(dict(type='node',id=n.id,lat=n.location.lat,lon=n.location.lon,
                     tags={k:t[k] for k in keep if k in t}))
# One intersection may be split into separate OSM ways at every entrance.
ways = osmium.FileProcessor(sys.argv[1], osmium.osm.WAY).with_filter(
    osmium.filter.TagFilter(('junction','roundabout'),('junction','circular')))
parent = {}
def root(n):
    while parent[n] != n:
        parent[n] = parent[parent[n]]
        n = parent[n]
    return n

for way in ways:
    if not way.tags.get('highway') or way.tags.get('highway') in ('footway','cycleway','path','construction'):
        continue
    ids = [node.ref for node in way.nodes]
    for key in ids:
        parent.setdefault(key,key)
        a,b=root(key),root(ids[0])
        parent[max(a,b)] = min(a,b)
groups={}
for n in osmium.FileProcessor(sys.argv[1],osmium.osm.NODE).with_filter(osmium.filter.IdFilter(list(parent))):
    groups.setdefault(root(n.id),[]).append((n.location.lat,n.location.lon))
for key,points in sorted(groups.items()):
    if len(points)<4:
        continue
    ys,xs=zip(*points)
    if max(max(xs)-min(xs),max(ys)-min(ys))>.005:
        continue
    rows.append(dict(type='node',id='ring-'+str(key),lat=round((max(ys)+min(ys))/2,7),
                     lon=round((max(xs)+min(xs))/2,7),tags={'junction':'roundabout'}))
print(len(groups),'roundabout groups')

if len(rows) < max(14000,len(old['elements'])*.90):
    raise ValueError('Incomplete snapshot')
def camera_count(items):
    def matches(t):
        return (t.get('highway') == 'speed_camera' or
                t.get('enforcement') in ('traffic_signals','red_light_camera','maxspeed','average_speed') or
                (t.get('surveillance:type') in ('camera','ALPR') and
                 'traffic' in (t.get('surveillance:zone'),t.get('surveillance'))))
    return sum(matches(item['tags']) for item in items)

count = camera_count(rows)
if count < max(1, camera_count(old['elements'])*.90):
    raise ValueError('Camera count dropped unexpectedly')
print(count, 'camera points in Vietnam OSM extract')
if rows != old['elements']:
    data = dict(date=sys.argv[2],license=old['license'],elements=rows)
    tmp = target.with_suffix('.tmp')
    tmp.write_text(json.dumps(data,ensure_ascii=False,separators=(',',':')),encoding='utf-8')
    tmp.replace(target)
print(len(rows),'road points')
