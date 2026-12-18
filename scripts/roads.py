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
sign_keys=keys[:3]+('traffic_sign:left','traffic_sign:right','traffic_sign:both')
keys+=sign_keys[3:]+('hazard','ford','barrier','crossing:markings','railway:crossing:barrier','crossing:barrier')
keep = keys + ('maxheight','maxwidth','maxlength','maxweight','maxaxleload','overtaking','code') + ('direction','traffic_sign:direction','surveillance:type','man_made')
nodes = osmium.FileProcessor(sys.argv[1], osmium.osm.NODE).with_filter(osmium.filter.KeyFilter(*keys))
rows = []
for n in nodes:
    t = n.tags
    if not (t.get('highway') in ('speed_camera','traffic_signals','stop','give_way','mini_roundabout')
            or t.get('railway') == 'level_crossing'
            or t.get('traffic_calming') not in (None,'no')
            or t.get('ford') in ('yes','stepping_stones')
            or t.get('hazard') not in (None,'no')
            or t.get('barrier') in ('toll_booth','height_restrictor','border_control')
            or (t.get('highway')=='crossing' and (t.get('crossing') in ('marked','zebra') or t.get('crossing:markings') in ('yes','zebra','lines')))
            or any(k in t for k in sign_keys)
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

# Also extract road WAY segments carrying maxspeed (in VN OSM, speed limits live on WAYs, not NODEs)
maxspeed_ways = []
speed_node_ids = set()
for way in osmium.FileProcessor(sys.argv[1], osmium.osm.WAY).with_filter(osmium.filter.KeyFilter('maxspeed')):
    hw = way.tags.get('highway')
    ms = way.tags.get('maxspeed')
    if not hw or not ms or hw in ('footway','cycleway','path','steps','pedestrian','construction','proposed'):
        continue
    if len(way.nodes) < 2:
        continue
    mid_ref = way.nodes[len(way.nodes)//2].ref
    speed_node_ids.add(mid_ref)
    maxspeed_ways.append((way.id, mid_ref, hw, ms))

for w in osmium.FileProcessor(sys.argv[1],osmium.osm.WAY).with_filter(osmium.filter.KeyFilter(*sign_keys)):
    if len(w.nodes):speed_node_ids.add(w.nodes[0].ref)
speed_coords = {}
if speed_node_ids:
    for n in osmium.FileProcessor(sys.argv[1], osmium.osm.NODE).with_filter(osmium.filter.IdFilter(list(speed_node_ids))):
        speed_coords[n.id] = (n.location.lat, n.location.lon)

added_speed = 0
for wid, mid_ref, hw, ms in maxspeed_ways:
    pos = speed_coords.get(mid_ref)
    if not pos:
        continue
    rows.append(dict(type='way', id=wid, lat=round(pos[0], 7), lon=round(pos[1], 7),
                     tags={'highway': hw, 'maxspeed': ms}))
    added_speed += 1
print(added_speed, 'way maxspeed points in Vietnam OSM extract')

# A sign on a way has an approximate location. Keep it distinguishable from surveyed nodes.
for w in osmium.FileProcessor(sys.argv[1],osmium.osm.WAY).with_filter(osmium.filter.KeyFilter(*sign_keys)):
    if not len(w.nodes):continue
    ref=w.nodes[0].ref
    if ref not in speed_coords:
        continue
    lat,lon=speed_coords[ref]
    rows.append(dict(type='way',id='sign-'+str(w.id),lat=lat,lon=lon,tags={k:w.tags[k] for k in sign_keys+('maxheight','maxwidth','maxlength','maxweight','maxaxleload') if k in w.tags}))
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
