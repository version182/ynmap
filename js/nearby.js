export function inView(source,custom,bounds){
  return [...custom,...source].filter(p=>bounds.contains([p.lon,p.lat]));
}
export function describe(points){
  let lights=0,cameras=0,signs=0,rings=0,limits=0;
  for(const h of points){
    if(h.feature)continue;
    if(h.type==='restriction'||h.approximate)limits++;
    else if(h.type==='roundabout')rings++;
    else if(h.type==='traffic_signals')lights++;
    else if(h.type.includes('camera'))cameras++;
    else if(!['bump','level_crossing'].includes(h.type))signs++;
  }
  const other=points.length-limits-lights-cameras-signs-rings;
  return [...(rings?[rings+' vòng xuyến']:[]),...(limits?[limits+' hạn chế OSM']:[]),lights+' điểm đèn',signs+' biển',cameras+' camera',...(other?[other+' khác']:[])].join(' · ');
}

const gap=(a,b)=>Math.hypot((a.lat-b.lat)*111195,(a.lon-b.lon)*111195*Math.cos(a.lat*Math.PI/180));
export function ringTurns(steps,features){
  const turns=[];
  const circles=features.filter(p=>p.type==='roundabout');
  for(const [index,s] of steps.entries()){
    const m=s.maneuver;
    if(!['rotary','roundabout'].includes(m?.type)||!m.location)continue;
    const [lon,lat]=m.location;
    let best=null,distance=85;
    for(const c of circles){
      const d=gap(c,{lat,lon});
      if(d<distance){best=c;distance=d}
    }
    const exit=Number.isInteger(m.exit)&&m.exit>0?m.exit:null;
    const road=steps[index+1]?.maneuver?.type?.startsWith('exit')?steps[index+1].name:s.name;
    const label='Vòng xuyến'+(exit?' · Lối ra '+exit:'')+(road?' · '+road:'');
    turns.push({type:'roundabout',id:'turn-'+index,lat,lon,markerLat:best?.lat??lat,
      markerLon:best?.lon??lon,icon:'↺',label,exit,alertMeters:0});
  }
  return turns;
}
export function groupSignals(points, zoom = 0){
  const lights=[];
  const rings=points.filter(p=>p.type==='roundabout').sort((a,b)=>Number(b.id.startsWith('turn-'))-Number(a.id.startsWith('turn-')));
  const kept=[];
  for(const p of rings){
    const ring={...p,lat:p.markerLat??p.lat,lon:p.markerLon??p.lon,signals:0};
    if(!kept.some(k=>gap(k,ring)<20))kept.push(ring);
  }
  const rest=[];
  for(const p of points){
    if(p.type==='roundabout')continue;
    if(p.type==='traffic_signals'&&!p.custom){
      const near=kept.find(k=>gap(k,p)<52);
      if(near){
        // Keep signal positions independent of the roundabout and its exit label.
        
        if(!rest.some(q=>q.ringLight && gap(q,p)<1)){ near.signals++;
          rest.push({...p,ringLight:true}); }
        continue;
      }
      const close=lights.find(q=>gap(p,q)<(zoom>=18?9:24));
      if(close){close.signals++;continue}
      const light={...p,signals:1};
      lights.push(light);rest.push(light);continue;
    }
    rest.push(p);
  }
  return [...rest,...kept];
}

// Cache the national snapshot by cell. Moving the camera only visits nearby cells.
const grids=new WeakMap();
export function navPoints(route,source,bounds,mask,nearby){
  const seen=new Map();
  function add(h){
    if(!bounds.contains([h.lon,h.lat])||(h.type==='restriction'&&!(h.mask&mask)))return;
    const key=h.type+'|'+h.lat+'|'+h.lon+'|'+h.label;
    if(!seen.has(key))seen.set(key,h);
  }
  route.forEach(add);
  if(nearby&&source){
    let grid=grids.get(source);
    const cell=n=>Math.floor(n*100);
    if(!grid){
      grid=new Map();
      for(const h of source){
        const key=cell(h.lon)*10000+cell(h.lat);
        if(!grid.has(key))grid.set(key,[]);
        grid.get(key).push(h);
      }
      grids.set(source,grid);
    }
    const e=cell(bounds.getEast()),n=cell(bounds.getNorth());
    for(let i=cell(bounds.getWest());i<=e;i++)for(let j=cell(bounds.getSouth());j<=n;j++)
      grid.get(i*10000+j)?.forEach(add);
  }
  return [...seen.values()];
}
