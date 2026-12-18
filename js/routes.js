import {chooseTrip} from './api.js?v=9150';
const colors=['#a13c00','#7335b8','#00745d','#b21c60','#4a617c'];
export function uniqueRoutes(routes){
  const seen=new Set();
  return routes.filter(r=>{
    const key=r.geometry.coordinates.map(([x,y])=>x.toFixed(5)+','+y.toFixed(5)).join(';');
    if(seen.has(key))return false;
    seen.add(key);
    return true;
  }).sort((a,b)=>a.distanceKm-b.distanceKm||a.durationMin-b.durationMin);
}
export function alternatives(route){
  return route.choices.flatMap((leg,i)=>leg===route.selected?[]:[{
    type:'Feature',geometry:leg.geometry,properties:{index:i,color:colors[i%colors.length]}
  }]);
}
export function roadName(leg){
  const roads=new Map();
  for(const s of leg.steps||[])if(s.name)roads.set(s.name,(roads.get(s.name)||0)+(s.distance||0));
  return [...roads].sort((a,b)=>b[1]-a[1]).slice(0,2).map(([n])=>n.replace(/^Đường /i,'')).join(' · ')||leg.firstLeg?.summary||'Xem đường trên bản đồ';
}
export function driveTime(minutes){
  const total=Math.max(1,Math.round(minutes));
  return total<60?total+' phút':Math.floor(total/60)+' giờ'+(total%60?' '+total%60+' phút':'');
}
export function renderChoices(route,pick){
  const {choices,selected}=route;
  const best=chooseTrip(choices,true),fast=chooseTrip(choices,false);
  const picker=document.getElementById("route-choice");
  picker.options[0].textContent="Ngắn hợp lý · "+best.distanceKm.toFixed(2)+" km";
  picker.options[1].textContent="Nhanh · "+driveTime(fast.durationMin);
  picker.value=selected===best&&selected!==fast?"short":selected===fast&&selected!==best?"fast":selected!==fast?"manual":picker.value==="fast"?"fast":"short";
  const box=document.getElementById('trip-options');
  box.replaceChildren();
  box.hidden=false;
  document.getElementById('road-summary').textContent=(route.vehicle==='car'?'Ô tô':'Xe máy')+' · '+choices.length+' tuyến · Đang chọn tuyến '+(choices.indexOf(selected)+1)+(selected.ruleStatus?' · '+selected.ruleStatus:'');
  choices.forEach((leg,i)=>{
    const b=document.createElement('button');
    b.type='button';
    b.setAttribute('aria-pressed',String(leg===selected));
    b.style.setProperty('--path',leg===selected?'#1765ef':colors[i%colors.length]);
    const title=document.createElement('b'),metric=document.createElement('strong'),road=document.createElement('small');
    title.textContent=(leg===selected?'✓ ':'')+'Tuyến '+(i+1)+(leg===best?' · Đề xuất':leg===fast?' · Nhanh nhất':i===0?' · Ngắn nhất':'');
    metric.textContent=leg.distanceKm.toFixed(2)+' km · '+driveTime(leg.durationMin);
    road.textContent=roadName(leg);
    b.title=road.textContent;
    b.append(title,metric,road);
    b.onclick=()=>pick(i);
    box.append(b);
    if(leg===selected)box.scrollLeft=b.offsetLeft-box.offsetLeft;
  });
}
