// GeoJSON order [longitude, latitude]. Require a directed match, not a radius around a sign.
const cell=([x,y])=>Math.floor(x*1000)*100000+Math.floor(y*1000);
const dist=(a,b)=>Math.hypot((a[0]-b[0])*105000,(a[1]-b[1])*111000);
export function buildIndex({rules,signs,date}){
  const grid=new Map();
  for(const rule of rules){
    const key=cell(rule[4]);
    if(!grid.has(key))grid.set(key,[]);
    grid.get(key).push(rule);
  }
  return {grid,signs,date};
}
const files=new Map();
function load(path){
  if(!files.has(path)){
    const request=fetch('/rules/'+path,{signal:AbortSignal.timeout(12000),cache:'no-cache'})
      .then(r=>{if(!r.ok)throw Error('rules');return r.json()})
      .catch(err=>{files.delete(path);throw err});
    files.set(path,request);
    if(files.size>24)files.delete(files.keys().next().value);
  }
  return files.get(path);
}
export async function nationalRules(choices){
  if(typeof window==='undefined')return null;
  try{
    const {tiles,date}=await load('index.json');
    const names=new Set();
    for(const c of choices)for(const [x,y] of c.geometry.coordinates){
      for(let a=Math.floor(x-.00003);a<=Math.floor(x+.00003);a++)
        for(let b=Math.floor(y-.00003);b<=Math.floor(y+.00003);b++){
          const name=a+'-'+b;
          if(tiles[name])names.add(name);
        }
    }
    const packs=await Promise.all([...names].map(k=>load(k+'.json?v='+tiles[k])));
    return buildIndex({rules:packs.flat(),date});
  }catch{return null}
}
function follows(line,i,delta,target){
  const start=line[i],length=dist(start,target);
  if(length<4)return false;
  for(let j=i+delta;line[j];j+=delta){
    const p=line[j];
    if(dist(p,target)<1.7)return true;
    if(dist(start,p)>length+2)return false;
    const t=dist(start,p)/length;
    const expected=start.map((x,k)=>x+t*(target[k]-x));
    if(dist(p,expected)>1.7)return false;
  }
  return false;
}
export function conflict(line,vehicle,index){
  const mode=vehicle==='scooter'?2:1;
  for(let i=1;i<line.length;i++){
    const key=cell(line[i]);
    for(let x=-1;x<=1;x++)for(let y=-1;y<=1;y++){
      const pool=index.grid.get(key+x*100000+y);
      if(!pool)continue;
      for(const rule of pool){
        const [mask,kind,id,a,v,b]=rule;
        if(!(mode&mask)||dist(line[i],v)>1.7||!follows(line,i,-1,a))continue;
        if(kind==='access')return {kind,id};
        if(!line[i+1])continue;
        if(kind.startsWith('only_')){
          // Require clear divergence at the junction. A truncated route isn't evidence.
          const p=line[i+1];
          if(dist(v,p)<5||dist(v,b)<5)continue;
          const dot=(p[0]-v[0])*(b[0]-v[0])+(p[1]-v[1])*(b[1]-v[1]);
          if(dot<.85*Math.hypot(p[0]-v[0],p[1]-v[1])*Math.hypot(b[0]-v[0],b[1]-v[1]))return {kind,id};
        }else if(follows(line,i,1,b))return {kind,id};
      }
    }
  }
  return null;
}
export function checkedChoices(choices,vehicle,index){
  if(!index)return choices.map(c=>({...c,ruleStatus:'Chưa tải được dữ liệu hạn chế đường'}));
  const ok=choices.filter(c=>!conflict(c.geometry.coordinates,vehicle,index));
  if(!ok.length)throw Error('Các tuyến trả về đều trùng đoạn cấm hoặc hướng đi bị hạn chế theo OSM. Thử chọn điểm trung gian khác.');
  const removed=choices.length-ok.length;
  return ok.map(c=>({...c,ruleStatus:removed?'Đã loại '+removed+' tuyến vướng hạn chế OSM':'Đã đối chiếu hạn chế OSM · dữ liệu có thể thiếu'}));
}

const turnNames={
  no_left_turn:'Cấm rẽ trái',no_right_turn:'Cấm rẽ phải',no_u_turn:'Cấm quay đầu',
  no_straight_on:'Cấm đi thẳng',no_entry:'Cấm vào',no_exit:'Cấm ra',
  only_left_turn:'Chỉ rẽ trái',only_right_turn:'Chỉ rẽ phải',only_straight_on:'Chỉ đi thẳng'
};
export function turnMarkers(rows){
  return rows.map(([mask,kind,id,[x,y],[lon,lat]])=>{
    const angle=Math.atan2((lon-x)*Math.cos(lat*Math.PI/180),lat-y)*4/Math.PI;
    const heading=['Bắc','Đông Bắc','Đông','Đông Nam','Nam','Tây Nam','Tây','Tây Bắc'][(Math.round(angle)+8)%8];
    const vehicle=['','ô tô','xe máy','ô tô và xe máy'][mask];
    return {id:'junction-'+id+'-'+mask,lat,lon,mask,type:'restriction',icon:'↱',
      label:'Nút giao OSM · '+turnNames[kind]+' · '+vehicle+' đi về hướng '+heading,alertMeters:0};
  });
}
