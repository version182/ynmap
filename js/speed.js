import {active} from './schedule.js?v=9170';
// OSM attributes belong to a directed road geometry, not a circle around the sign.
const cell=([x,y])=>Math.floor(x*1000)*100000+Math.floor(y*1000);
export function speedIndex(rows){
  const grid=new Map();
  for(const [id,limits,line,meta] of rows){
    for(let i=1;i<line.length;i++){
      const a=line[i-1],b=line[i];
      const edge={id,limits,a,b,meta};
      const steps=Math.ceil(Math.max(Math.abs(a[0]-b[0]),Math.abs(a[1]-b[1]))*1000);
      let prev;
      for(let j=0;j<=steps&&steps;j++){
        const k=cell(a.map((n,m)=>n+(b[m]-n)*j/steps));
        if(k===prev)continue;
        if(!grid.has(k))grid.set(k,[]);
        grid.get(k).push(edge);prev=k;
      }
    }
  }
  return grid;
}
export function roadSpeed(grid,from,to,point,vehicle,epoch=Date.now(),undirected=false){
  if(!grid||!from||!to||!point)return null;
  const x=111195*Math.cos(point[1]*Math.PI/180);
  const dx=(to[0]-from[0])*x,dy=(to[1]-from[1])*111195;
  const len=Math.hypot(dx,dy);
  if(len<1)return null;
  const key=cell(point),values=new Set();
  for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++){
    const edges=grid.get(key+i*100000+j);
    if(!edges)continue;
    for(const {limits,a,b,meta} of edges){
      const u=(b[0]-a[0])*x,v=(b[1]-a[1])*111195;
      const size=Math.hypot(u,v),dot=dx*u+dy*v;
      if(size<1||(!undirected&&Math.abs(dot)<.985*len*size))continue;
      const px=(point[0]-a[0])*x,py=(point[1]-a[1])*111195;
      const along=(px*u+py*v)/size;
      if(along<0||along>size||Math.abs(px*v-py*u)/size>2)continue;
      // Use the downstream segment at a shared endpoint.
      if(!undirected&&(dot>0?size-along<.025:along<.025))continue;
      if(meta?.lanes)values.add(meta.lanes.join('|'));
      else if(meta?.spec&&active(meta.spec,epoch))values.add(meta.speed);
      else {
        const base=vehicle==='scooter'?2:0;
        if(undirected){values.add(limits[base]);values.add(limits[base+1])}
        else values.add(limits[base+(dot<0?1:0)]);
      }
    }
  }
  return values.size===1?[...values][0]:null;
}
const cache=new Map();
let manifest;
async function read(file){
  const r=await fetch('/rules/speed/'+file,{cache:'no-cache',signal:AbortSignal.timeout(12000)});
  if(!r.ok)throw Error('speed');
  return r.json();
}
function tile(k){
  const cached=cache.get(k);
  if(cached?.retry<Date.now())cache.delete(k);
  if(!cache.has(k)){
    const state={};
    cache.set(k,state);
    if(cache.size>6)cache.delete(cache.keys().next().value);
    manifest??=read('index.json').catch(err=>{manifest=null;throw err});
    manifest.then(async ({tiles})=>{
      state.grid=tiles[k]?speedIndex(await read(k+'.json?v='+tiles[k])):new Map();
    }).catch(()=>{state.retry=Date.now()+30000}).finally(()=>{
      if(typeof document!=='undefined')document.dispatchEvent(new Event('yn-speed-ready'));
    });
  }
  return cache.get(k);
}
export function currentSpeedLimit(trip,progress){
  const line=trip.line?.geometry?.coordinates,i=progress.segmentIndex;
  if(!line?.[i+1]||!progress.snappedLatLon||progress.offRouteMeters>12)return null;
  const [y,x]=progress.snappedLatLon;
  const {grid,retry}=tile(Math.floor(x)+'-'+Math.floor(y));
  if(!grid)return retry?null:'loading';
  return roadSpeed(grid,line[i],line[i+1],[x,y],trip.vehicle);
}

export function speedDisplay(value,personal){
  if(value==='loading')return {text:'…',source:'Đang tải',title:'Đang tải dữ liệu tốc độ'};
  if(typeof value==='string'&&value.includes('|')){
    const lanes=value.split('|');
    return {text:lanes[0]+'–'+lanes.at(-1),source:'Theo làn',title:'Xem biển từng làn · OSM ghi nhận '+lanes.join(', ')+' km/h'};
  }
  if(Number.isFinite(value)&&value>0)return {text:String(value),source:'OSM',threshold:value,title:'OSM · Giới hạn tham khảo '+value+' km/h'};
  if(Number.isInteger(personal)&&personal>=5&&personal<=140)return {text:String(personal),source:'Tự đặt',threshold:personal,title:'Chưa rõ giới hạn đường · Ngưỡng nhắc cá nhân '+personal+' km/h'};
  return {text:'?',source:'Chưa rõ',title:'Chưa xác định được giới hạn. Xem biển thực tế.'};
}

// Without a route only accept precise fixes and consistent directed limits.
export function cruisingLimit(c,grid){
  if(!c||!(c.accuracy>=0&&c.accuracy<=10))return null;
  const {longitude:x,latitude:y,heading,speed,vehicle}=c;
  if(!grid){
    const state=tile(Math.floor(x)+'-'+Math.floor(y));
    if(!state.grid)return state.retry?null:'loading';
    grid=state.grid;
  }
  const point=[x,y];
  if(Number.isFinite(heading)&&heading>=0&&speed>=1.5){
    const r=heading*Math.PI/180;
    return roadSpeed(grid,point,[x+.001*Math.sin(r)/Math.cos(y*Math.PI/180),y+.001*Math.cos(r)],point,vehicle);
  }
  return roadSpeed(grid,point,[x,y+.001],point,vehicle,Date.now(),true);
}
