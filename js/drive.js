import {alongRoute} from './corridor.js?v=9130';
import {active} from './schedule.js?v=9130';

export function matchTrip(trip,c){
  const line=trip?.line?.geometry?.coordinates;
  if(!line||!c||!(c.accuracy>=0&&c.accuracy<=20))return null;
  const [hit]=alongRoute(line,[{id:1,liveFix:true,lon:c.longitude,lat:c.latitude}],.012);
  if(!hit)return null;
  const a=line[hit.segmentIndex],b=line[hit.segmentIndex+1];
  if(c.speed>=2&&Number.isFinite(c.heading)&&c.heading>=0){
    const angle=Math.atan2((b[0]-a[0])*Math.cos(a[1]*Math.PI/180),b[1]-a[1]);
    if(Math.cos(angle-c.heading*Math.PI/180)<.5)return null;
  }
  return {...hit,progressKm:hit.routeProgressKm,offRouteMeters:hit.routeOffsetKm*1000};
}
export function nextPoint(trip,progress){
  if(!Number.isFinite(progress?.progressKm)||progress.offRouteMeters>12)return null;
  let best=null;
  for(const h of trip.hazards||[]){
    const meters=(h.routeProgressKm-progress.progressKm)*1000;
    if(!(meters>0&&meters<=1000&&h.alertMeters>0)||meters>=best?.meters)continue;
    if(h.rule&&(!(h.rule.mask&(trip.vehicle==='scooter'?2:1))||!active(h.rule.spec)))continue;
    best={h,meters};
  }
  return best;
}
import {cruisingLimit,currentSpeedLimit,speedDisplay} from './speed.js?v=9130';
import {reminder} from './profile.js?v=9130';
import {signSvg} from './road-types.js?v=9130';

export function thinRoads(width){
  if(Array.isArray(width)&&['interpolate','step'].includes(width[0])&&width.some(v=>v?.[0]==='zoom')){
    const first=width[0]==='step'?2:4;
    return width.map((v,i)=>i>=first&&(i-first)%2===0?thinRoads(v):v);
  }
  if(typeof width!=='number'&&!Array.isArray(width))return width;
  return ['*',width,['match',['get','class'],['minor','residential','unclassified'],.74,['service','track','path','living_street'],.55,1]];
}
export function setupDrive(map,getTrip=()=>null,move=()=>{}){
  const card=document.getElementById('route-watch');
  let previous,geometry,matched;
  function showPoint(trip,progress){
    const next=trip&&nextPoint(trip,progress);
    card.hidden=!next;
    if(!next)return;
    const {h,meters}=next;
    const dist=document.createElement('b');
    dist.textContent='Còn '+Math.ceil(meters)+' m';
    card.innerHTML=signSvg(h);
    card.append(dist,document.createTextNode(h.label));
    if(h.rule){
      const details=document.createElement('small');
      details.textContent=[h.rule.limit?h.rule.limit+(['maxweight','maxaxleload'].includes(h.rule.field)?' t':' m'):'',h.rule.spec].filter(Boolean).join(' · ');
      card.append(details);
    }
  }
  document.addEventListener('yn-progress',e=>{
    if(navigating())showPoint(e.detail.trip,e.detail.progress);
  });
  map.on('style.load',()=>{
    for(const layer of map.getStyle().layers){
      if(layer.type!=='line'||layer['source-layer']!=='transportation')continue;
      const w=layer.paint?.['line-width']??1;
      if(JSON.stringify(w).includes('["service","track","path","living_street"]'))continue;
      const next=thinRoads(w);
      if(next!==w)map.setPaintProperty(layer.id,'line-width',next);
    }
  });
  const el=id=>document.getElementById(id);
  const gauges=el('gauges'),speed=el('nav-speed-val'),limit=el('nav-speed-limit');
  const hud=el('drive-hud'),strip=el('nav-alert-strip'),panel=document.querySelector('.panel');
  const more=el("nav-more");
  more.onclick=()=>more.setAttribute("aria-expanded",String(more.getAttribute("aria-expanded")!=="true"));
  el("drive-actions").addEventListener("click",()=>more.setAttribute("aria-expanded","false"));
  const navigating=()=>document.body.classList.contains('nav-active');
  let watch,fix,mode;
  function position(){
    const top=navigating()?el('nav-top'):panel;
    const bottom=top.getBoundingClientRect().bottom;
    gauges.style.top=(!navigating()&&!matchMedia('(max-width: 700px), (max-width: 940px) and (max-height: 500px) and (pointer: coarse)').matches?16:Math.max(10,bottom+10))+'px';
  }
  const resize=new ResizeObserver(position);
  resize.observe(panel);resize.observe(el('nav-top'));
  window.addEventListener('resize',position);
  function sync(){
    if(!hud.open)return;
    el('readings').replaceChildren(...[limit,speed.parentNode].map(node=>{
      const copy=node.cloneNode(true);
      copy.removeAttribute('id');
      copy.querySelectorAll('[id]').forEach(n=>n.removeAttribute('id'));
      return copy;
    }));
    el('next-turn').textContent=navigating()?['nav-turn-icon','nav-turn-dist','nav-turn-title','nav-turn-road'].map(id=>el(id).textContent).join(' '):'Không dẫn đường';
    el('upcoming').replaceChildren();
    if(!card.hidden&&(!navigating()||strip.hidden))el('upcoming').append(...Array.from(card.childNodes,n=>n.cloneNode(true)));
    else if(navigating()&&!strip.hidden)el('upcoming').append(...Array.from(strip.childNodes,n=>n.cloneNode(true)));
  }
  const observer=new MutationObserver(sync);
  for(const node of [gauges,el('nav-top')])observer.observe(node,{attributes:true,childList:true,subtree:true,characterData:true});
  el('open-hud').onclick=()=>{hud.showModal();sync()};
  el('close-hud').onclick=()=>hud.close();
  el('mirror').onclick=()=>hud.classList.toggle('mirror');
  function render(){
    if(navigating()){
      if(Date.now()-Number(speed.dataset.fix||0)<15000)return;
      strip.hidden=true;
    }
    const c=fix&&Date.now()-fix.timestamp<15000?fix.coords:null;
    const trip=navigating()?null:getTrip();
    if(c!==previous||geometry!==trip?.line?.geometry){
      previous=c;geometry=trip?.line?.geometry;
      matched=matchTrip(trip,c);
      if(trip&&c&&c.accuracy<=20)move(c);
    }
    showPoint(trip,matched);
    const vehicle=trip?.vehicle||el('vehicle').value;
    const value=matched?currentSpeedLimit(trip,matched):c&&cruisingLimit({longitude:c.longitude,latitude:c.latitude,heading:c.heading,speed:c.speed,accuracy:c.accuracy,vehicle});
    const view=speedDisplay(value,c?reminder(vehicle):null);
    const kmh=Number.isFinite(c?.speed)&&c.speed>=0?Math.round(c.speed*3.6):null;
    speed.textContent=kmh??'–';
    limit.hidden=false;
    limit.dataset.source=view.source;
    delete limit.dataset.face;
    limit.title=view.title;
    limit.setAttribute('aria-label',view.title);
    limit.classList.toggle('speeding',!!view.threshold&&kmh>view.threshold);
    if(view.source==='OSM')limit.innerHTML=signSvg({type:'maxspeed',speedLimit:view.threshold});
    else limit.textContent=view.text;
  }
  function stop(){
    if(watch!=null)navigator.geolocation.clearWatch(watch);
    watch=null;fix=null;
  }
  function update(){
    const next=navigating()?'nav':document.hidden?'hidden':'free';
    if(next===mode)return;
    mode=next;stop();position();
    if(mode!=='nav'||!speed.dataset.fix)card.hidden=true;
    more.setAttribute("aria-expanded","false");
    if(mode!=='nav')delete speed.dataset.fix;
    render();
    if(mode==='free'&&navigator.geolocation){
      watch=navigator.geolocation.watchPosition(p=>{
        if(mode==='free'){fix=p;render()}
      },()=>{fix=null;render()},{enableHighAccuracy:true,maximumAge:3000,timeout:15000});
    }
  }
  new MutationObserver(update).observe(document.body,{attributes:true,attributeFilter:['class']});
  document.addEventListener('visibilitychange',update);
  window.addEventListener('pagehide',()=>{stop();mode=null});
  window.addEventListener('pageshow',update);
  setInterval(()=>{if(!document.hidden)render()},1000);
  update();
}
