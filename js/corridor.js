// Grid the points once per search, then check only cells touched by each segment.
export function alongRoute(coords,candidates,radius){
  const grid=new Map(),hits=new Map();
  const scale=50,km=6371.0088*Math.PI/180;
  const cell=n=>Math.floor(n*scale);
  for(const s of candidates){
    const key=cell(s.lon)*10000+cell(s.lat);
    if(!grid.has(key))grid.set(key,[]);
    grid.get(key).push(s);
  }
  let travelled=0;
  for(let i=1;i<coords.length;i++){
    const [x,y]=coords[i-1],[u,v]=coords[i];
    const k=km*Math.cos((y+v)*Math.PI/360);
    const dx=(u-x)*k,dy=(v-y)*km,len=Math.hypot(dx,dy);
    if(!len)continue;
    const w=cell(Math.min(x,u)-radius/k),e=cell(Math.max(x,u)+radius/k);
    const south=cell(Math.min(y,v)-radius/km),north=cell(Math.max(y,v)+radius/km);
    for(let a=w;a<=e;a++)for(let b=south;b<=north;b++){
      const pool=grid.get(a*10000+b);
      if(!pool)continue;
      for(const s of pool){
        const px=(s.lon-x)*k,py=(s.lat-y)*km;
        const t=Math.max(0,Math.min(1,(px*dx+py*dy)/(len*len)));
        const d=Math.hypot(px-t*dx,py-t*dy);
        if(d>radius||d>=(hits.get(s.id)?.routeOffsetKm??Infinity))continue;
        hits.set(s.id,{...s,routeProgressKm:travelled+t*len,routeOffsetKm:d,
          ...(s.liveFix?{segmentIndex:i-1,snappedLatLon:[y+t*(v-y),x+t*(u-x)]}:{}),
          routeSide:d<.025?'on-road':dx*py-dy*px<0?'right':'left',detour:null});
      }
    }
    travelled+=len;
  }
  return [...hits.values()].sort((a,b)=>a.routeProgressKm-b.routeProgressKm||a.routeOffsetKm-b.routeOffsetKm);
}
export function numbered(list){
  return list.map((s,i)=>({...s,routeNumber:i+1}));
}

// Use the same segment lengths as alongRoute, even without the Turf CDN.
// Prefer a direction-compatible edge only when GPS distances nearly tie.
export function projectFix(coords,[lat,lon],heading=null){
  const km=6371.0088*Math.PI/180;
  let total=0,best=null,aligned=null;
  const directed=Number.isFinite(heading)&&heading>=0;
  for(let i=1;i<coords.length;i++){
    const [x,y]=coords[i-1],[u,v]=coords[i];
    const k=km*Math.cos((y+v)*Math.PI/360);
    const dx=(u-x)*k,dy=(v-y)*km,len=Math.hypot(dx,dy);
    if(!len)continue;
    const px=(lon-x)*k,py=(lat-y)*km;
    const t=Math.max(0,Math.min(1,(px*dx+py*dy)/(len*len)));
    const d=1000*Math.hypot(px-t*dx,py-t*dy);
    const progressKm=total+t*len;
    total+=len;
    if(best&&d>best.offRouteMeters+3)continue;
    const headingOK=!directed||Math.cos(Math.atan2(dx,dy)-heading*Math.PI/180)>=.5;
    const p={progressKm,segmentIndex:i-1,offRouteMeters:d,headingOK,snappedLatLon:[y+t*(v-y),x+t*(u-x)]};
    if(!best||d<best.offRouteMeters)best=p;
    if(headingOK&&(!aligned||d<aligned.offRouteMeters))aligned=p;
  }
  if(!best)return null;
  const hit=aligned&&aligned.offRouteMeters<=best.offRouteMeters+3?aligned:best;
  return {...hit,totalKm:total,remainingMeters:Math.max(0,total-hit.progressKm)*1000};
}
