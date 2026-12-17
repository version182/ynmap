import json, os, sys, urllib.request, shutil
import osmium as osm

path = os.path.join(sys.argv[1], 'vn.pbf')
with urllib.request.urlopen('https://download.geofabrik.de/asia/vietnam-latest.osm.pbf', timeout=90) as src, open(path,'wb') as out:
    shutil.copyfileobj(src,out)

stations = []
ways = {}
refs = {}
def tags(obj):
    return {k:v for k,v in obj.tags if k in ('name','brand','operator','opening_hours','phone','contact:phone') or k.startswith('addr:')}

class Fuel(osm.SimpleHandler):
    def way(self,w):
        if w.tags.get('amenity') == 'fuel':
            ids = [n.ref for n in w.nodes]
            refs.update(dict.fromkeys(ids))
            ways[w.id] = (ids,tags(w))

class Locations(osm.SimpleHandler):
    def node(self,n):
        if n.id in refs:
            refs[n.id] = (n.location.lat,n.location.lon)
        if n.tags.get('amenity') == 'fuel':
            stations.append(dict(type='node',id=n.id,lat=n.location.lat,lon=n.location.lon,tags=tags(n)))

Fuel().apply_file(path)
Locations().apply_file(path)
for key,(ids,info) in ways.items():
    points = [refs[i] for i in ids if refs[i]]
    if points:
        lat,lon = [(min(a)+max(a))/2 for a in zip(*points)]
        stations.append(dict(type='way',id=key,lat=lat,lon=lon,tags=info))
with open(os.path.join(sys.argv[1],'stations.json'),'w') as out:
    json.dump(stations,out,ensure_ascii=False)
