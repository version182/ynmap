import {profile,measures} from './profile.js?v=9170';
import {active,validatePin,vietnamese,headings} from './schedule.js?v=9170';
import {loadCustomHazards} from './storage.js';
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
const bearing=(a,b)=>Math.atan2((b[0]-a[0])*Math.cos(a[1]*Math.PI/180),b[1]-a[1])*180/Math.PI;
const delta=(a,b)=>((a-b+540)%360)-180;
function pinHit(line,i,h,rule){
  const a=line[i-1],v=line[i],pt=[h.lon,h.lat];
  if(rule.turns==='any'){
    const dx=v[0]-a[0],dy=v[1]-a[1],len=dx*dx+dy*dy;
    if(!len)return false;
    const t=((pt[0]-a[0])*dx+(pt[1]-a[1])*dy)/len;
    return t>=0&&t<=1&&dist(pt,[a[0]+dx*t,a[1]+dy*t])<=5&&Math.abs(delta(bearing(a,v),45*rule.heading))<=25?t:false;
  }
  if(!line[i+1]||dist(v,pt)>6)return false;
  let l=i-1,r=i+1;
  while(l>0&&dist(line[l],v)<9)l--;
  while(r<line.length-1&&dist(line[r],v)<9)r++;
  if(dist(line[l],v)<4||dist(line[r],v)<4)return false;
  const incoming=bearing(line[l],v);
  if(Math.abs(delta(incoming,45*rule.heading))>25)return false;
  const turn=delta(bearing(v,line[r]),incoming);
  const kind=Math.abs(turn)>155?'back':Math.abs(turn)<22?'straight':Math.abs(turn)<45?null:turn>0?'right':'left';
  return rule.turns.split(' ').includes(kind)?1:false;
}
export function conflict(line,vehicle,index,depart=Date.now(),minutes=0,pins=[],info=profile(vehicle)){
  const mode=vehicle==='scooter'?2:1;
  const local=pins.map(h=>[h,validatePin(h)]).filter(([,rule])=>rule&&(rule.mask&mode));
  const progress=new Float64Array(line.length);
  for(let i=1;i<line.length;i++)progress[i]=progress[i-1]+dist(line[i-1],line[i]);
  const msPerMeter=(Number(minutes)||0)*60000/(progress.at(-1)||1);
  for(let i=1;i<line.length;i++){
    const arrival=depart+progress[i]*msPerMeter;
    for(const [h,rule] of local){
      if(rule.field&&!(info[rule.field]>rule.limit))continue;
      const ratio=pinHit(line,i,h,rule);
      if(ratio!==false&&active(rule.spec,arrival-(1-ratio)*(progress[i]-progress[i-1])*msPerMeter))return {kind:rule.code,id:h.id,field:rule.field,limit:rule.limit};
    }
    if(!index)continue;
    const key=cell(line[i]);
    for(let x=-1;x<=1;x++)for(let y=-1;y<=1;y++){
      const pool=index.grid.get(key+x*100000+y);
      if(!pool)continue;
      for(const rule of pool){
        const [mask,kind,id,a,v,b,spec,field,limit]=rule;
        if(kind==='limit'||kind==='point'){
          if(!(Number(info[field])>limit)||dist(line[i],v)>1.7)continue;
          if(kind==='limit'&&!follows(line,i,-1,a))continue;
          if(active(spec,kind==='limit'?depart+progress[i-1]*msPerMeter:arrival))return {kind,id,field,limit,at:i,point:line[i]};
          continue;
        }
        if(!(mode&mask)||dist(line[i],v)>1.7||!follows(line,i,-1,a))continue;
        if(spec&&!active(spec,kind==='access'?depart+progress[i-1]*msPerMeter:arrival))continue;
        if(kind==='access')return {kind,id,at:i,point:line[i]};
        if(!line[i+1])continue;
        if(kind.startsWith('only_')){
          // Require clear divergence at the junction. A truncated route isn't evidence.
          const p=line[i+1];
          if(dist(v,p)<5||dist(v,b)<5)continue;
          const dot=(p[0]-v[0])*(b[0]-v[0])+(p[1]-v[1])*(b[1]-v[1]);
          if(dot<.85*Math.hypot(p[0]-v[0],p[1]-v[1])*Math.hypot(b[0]-v[0],b[1]-v[1]))return {kind,id,at:i,point:line[i]};
        }else if(follows(line,i,1,b))return {kind,id,at:i,point:line[i]};
      }
    }
  }
  return null;
}
export function checkedChoices(choices,vehicle,index){
  const depart=Date.now(),pins=loadCustomHazards().filter(h=>h.rule);
  const info=profile(vehicle);
  const reasons=choices.map(c=>conflict(c.geometry.coordinates,vehicle,index,depart,c.durationMin,pins,info));
  const ok=choices.filter((c,i)=>!reasons[i]);
  const size=reasons.find(r=>r?.field);
  if(!ok.length&&vehicle==='scooter'&&reasons[0]?.point){
    const error=new Error('Tuyến xe máy gặp hạn chế. Hãy chọn điểm trung gian khác.');
    error.blocked=reasons[0];
    throw error;
  }
  if(!ok.length&&size)throw Error('Không có tuyến phù hợp. Có tuyến vượt giới hạn '+measures[size.field]+' '+size.limit+'.');
  if(!ok.length)throw Error('Các tuyến trả về đều trùng đoạn cấm hoặc hướng đi bị hạn chế theo OSM hoặc ghim cá nhân. Thử chọn điểm trung gian khác.');
  const removed=choices.length-ok.length;
  return ok.map(c=>({...c,ruleStatus:(removed?'Đã loại '+removed+' tuyến · ':'')+(index?'Giờ đến ước tính · '+Object.keys(info).length+'/5 thông số xe · OSM có thể thiếu':'Chưa tải được hạn chế OSM')}));
}

const turnNames={
  no_left_turn:'Cấm rẽ trái',no_right_turn:'Cấm rẽ phải',no_u_turn:'Cấm quay đầu',
  no_straight_on:'Cấm đi thẳng',no_entry:'Cấm vào',no_exit:'Cấm ra',
  only_left_turn:'Chỉ rẽ trái',only_right_turn:'Chỉ rẽ phải',only_straight_on:'Chỉ đi thẳng'
};
export function turnMarkers(rows){
  return rows.map(([mask,kind,id,[x,y],[lon,lat],,spec])=>{
    const angle=Math.atan2((lon-x)*Math.cos(lat*Math.PI/180),lat-y)*4/Math.PI;
    const heading=headings[(Math.round(angle)+8)%8];
    const vehicle=['','ô tô','xe máy','ô tô và xe máy'][mask];
    return {id:'junction-'+id+'-'+mask,lat,lon,mask,kind,type:'restriction',icon:'↱',
      label:'Nút giao OSM · '+turnNames[kind]+' · '+vehicle+' đi về hướng '+heading+(spec?' · '+vietnamese(spec)+' (giờ VN)':''),spec,alertMeters:0};
  });
}
