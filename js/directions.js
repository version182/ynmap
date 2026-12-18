const layer='yn-road-flow';
const cell=(lon,lat)=>'x='+Math.floor(lon*100)+'&y='+Math.floor(lat*100);
const mode=v=>v==='scooter'?'bike':'car';

export function features(roads,vehicle){
  const list=[];
  for(const road of roads){
    const d=road[mode(vehicle)];
    if(d==null)continue;
    list.push({type:'Feature',properties:{icon:d===0?'yn-both':'yn-single'},
      geometry:{type:'LineString',coordinates:d===-1?[...road.line].reverse():road.line}});
  }
  return {type:'FeatureCollection',features:list};
}

// Compare the raw GPS course against the nearest unambiguous OSM segment.
export function opposite(roads,vehicle,c){
  if(![c.longitude,c.latitude,c.heading,c.speed,c.accuracy].every(Number.isFinite)||
     c.heading<0||c.heading>=360||c.speed<3||c.accuracy<0||c.accuracy>12)return null;
  const rad=Math.PI/180,scale=111195*Math.cos(c.latitude*rad);
  const hits=[];
  for(const road of roads){
    const line=road.line;
    for(let i=1;i<line.length;i++){
      const a=line[i-1],b=line[i];
      const x=(a[0]-c.longitude)*scale,y=(a[1]-c.latitude)*111195;
      const dx=(b[0]-a[0])*scale,dy=(b[1]-a[1])*111195,len=Math.hypot(dx,dy);
      if(len<.1)continue;
      const t=Math.max(0,Math.min(1,-(x*dx+y*dy)/(len*len)));
      const distance=Math.hypot(x+t*dx,y+t*dy);
      if(distance>24)continue;
      const dot=(dx*Math.sin(c.heading*rad)+dy*Math.cos(c.heading*rad))/len;
      hits.push({id:road.id,distance,against:dot*road[mode(vehicle)]<-.87});
    }
  }
  hits.sort((a,b)=>a.distance-b.distance);
  const first=hits[0];
  if(!first?.against||first.distance>9)return null;
  if(hits.some(h=>h.distance<=first.distance+Math.max(6,c.accuracy)&&(h.id!==first.id||!h.against)))return null;
  return first.id;
}

export function monitor(warn){
  let last,start,count=0,cooldown=0;
  return (roads,vehicle,p)=>{
    const t=p.timestamp, c=p.coords;
    if(!Number.isFinite(t)||t<=last?.t)return;
    const id=opposite(roads,vehicle,c);
    if(id==null){last=null;return}
    if(!last||last.id!==id||vehicle!==last.vehicle||t-last.t>4500){
      start={t,c};count=0;
    }
    last={id,vehicle,t};count++;
    const moved=111195*Math.hypot((c.longitude-start.c.longitude)*Math.cos(c.latitude*Math.PI/180),c.latitude-start.c.latitude);
    if(count>=3&&t-start.t>=3000&&moved>=15&&t>=cooldown){
      cooldown=t+30000;warn();
    }
  };
}

function icon(two){
  const canvas=document.createElement('canvas');
  canvas.width=56;canvas.height=36;
  const g=canvas.getContext('2d');
  g.scale(2,2);g.lineCap='round';g.lineJoin='round';
  g.beginPath();g.moveTo(4,9);g.lineTo(24,9);
  g.moveTo(18,4);g.lineTo(24,9);g.lineTo(18,14);
  if(two){g.moveTo(10,4);g.lineTo(4,9);g.lineTo(10,14)}
  for(const [width,color] of [[5.6,'white'],[2.8,two?'#126458':'#512496']]){
    g.strokeStyle=color;g.lineWidth=width;g.stroke();
  }
  return g.getImageData(0,0,56,36);
}

export function installDirections(map,selector,toast){
  const cells=new Map(),pending=new Map(),retry=new Map();
  const check=monitor(()=>toast('⛔ Có thể đang đi ngược chiều · Kiểm tra biển báo thực tế'));
  const current=()=>{const p=map.getCenter();return cell(p.lng,p.lat)};
  function read(key){
    const item=cells.get(key);
    return item&&Date.now()<item.until?item.data:null;
  }
  function draw(){
    if(!map.isStyleLoaded()&&!map.getSource(layer)){
      if(!waiting){waiting=true;map.once('idle',()=>{waiting=false;refresh(true)})}
      return;
    }
    const data=features(read(current())||[],selector.value);
    if(map.getSource(layer)){map.getSource(layer).setData(data);return}
    for(const [name,two] of [['yn-single',false],['yn-both',true]]){
      if(!map.hasImage(name))map.addImage(name,icon(two),{pixelRatio:2});
    }
    map.addSource(layer,{type:'geojson',data});
    map.addLayer({id:layer,type:'symbol',source:layer,minzoom:16,
      layout:{'symbol-placement':'line','symbol-spacing':120,'icon-image':['get','icon'],
        'icon-rotation-alignment':'map','icon-keep-upright':false,'icon-padding':6,
        'icon-size':['interpolate',['linear'],['zoom'],16,.7,18,1]}});
  }
  function load(key){
    if(read(key)||pending.has(key)||retry.get(key)>Date.now()||pending.size>=3)return;
    pending.set(key,true);
    fetch('/api/directions?'+key,{signal:AbortSignal.timeout(21000)})
      .then(r=>{if(!r.ok)throw Error();return r.json()})
      .then(data=>{
        if(!Array.isArray(data))throw Error();
        if(cells.size>=8)cells.delete(cells.keys().next().value);
        cells.set(key,{data,until:Date.now()+900000});
        retry.delete(key);
        if(key===current())draw();
      }).catch(()=>{
        retry.set(key,Date.now()+60000);
        if(key===current()&&map.getZoom()>=16&&!document.body.classList.contains('nav-active'))toast('Chưa tải được chiều đường ở khu vực này');
      }).finally(()=>pending.delete(key));
  }
  let timer,shown,waiting=false;
  function refresh(force=false){
    if(map.getZoom()<16)return;
    const key=current();
    if(force||shown!==key||!read(key)){draw();shown=key}
    load(key);
  }
  map.on('style.load',()=>{shown=null;map.once('idle',()=>refresh(true))});
  map.on('load',()=>refresh(true));
  map.on('moveend',()=>{clearTimeout(timer);timer=setTimeout(()=>refresh(),220)});
  setInterval(()=>{if(!document.hidden)refresh()},60000);
  selector.addEventListener('change',()=>refresh(true));
  return p=>{
    if(!p||Date.now()-p.timestamp>5000)return;
    const key=cell(p.coords.longitude,p.coords.latitude);
    load(key);
    check(read(key)||[],selector.value,p);
  };
}
