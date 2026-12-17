const labels={left:'Rẽ trái',right:'Rẽ phải','slight left':'Chếch trái','slight right':'Chếch phải','sharp left':'Rẽ gắt trái','sharp right':'Rẽ gắt phải',straight:'Đi thẳng',uturn:'Quay đầu'};
const symbols={left:'←',right:'→','slight left':'↖','slight right':'↗','sharp left':'↙','sharp right':'↘',straight:'↑',uturn:'↶'};
export function guidance(map,steps){
  const list=document.getElementById('turn-list');
  const panel=document.getElementById('directions');
  panel.open=false;
  map.closePopup();
  panel.hidden=!steps.length;
  list.replaceChildren();
  function add(label,location,lanes){
    const btn=document.createElement('button');
    btn.type='button';
    btn.textContent=label;
    if(location)btn.onclick=()=>{
      const pos=[location[1],location[0]];
      map.setView(pos,18,{animate:false});
      const content=document.createElement('div');
      content.append(label);
      if(btn.querySelector('.lane-strip'))content.append(btn.querySelector('.lane-strip').cloneNode(true));
      const mobile=window.innerWidth<=700;
      L.popup({autoPanPaddingTopLeft:mobile?[10,document.querySelector('.panel').offsetHeight+18]:[420,20],maxWidth:240})
        .setLatLng(pos).setContent(content).openOn(map);
    };
    if(lanes?.some(l=>l.valid)){
      const strip=document.createElement('div');
      strip.className='lane-strip';
      strip.append('Làn phù hợp ');
      for(const [i,l] of lanes.entries()){
        const cell=document.createElement('b');
        cell.className=l.valid?'usable':'';
        cell.textContent=l.indications.map(d=>symbols[d]||(l.valid?'✓':'–')).join('');
        cell.title='Làn '+(i+1)+(l.valid?' · phù hợp':'');
        cell.setAttribute('aria-label',cell.title);
        strip.append(cell);
      }
      btn.append(strip);
    }
    list.append(btn);
  }
  steps.forEach((step,i)=>{
    const m=step.maneuver;
    if(!m)return;
    let label=labels[m.modifier]||'Đi tiếp';
    if(m.type==='depart')label=i?'Rời trạm':'Xuất phát';
    if(m.type==='arrive')label=i===steps.length-1?'Đến nơi':'Ghé trạm';
    if(['roundabout','rotary'].includes(m.type))label='Vào vòng xuyến'+(m.exit?' · lối ra '+m.exit:'');
    if(m.type==='fork')label=m.modifier?.includes('left')?'Giữ trái':m.modifier?.includes('right')?'Giữ phải':'Đi thẳng';
    if(m.type==='merge')label='Nhập làn';
    const dist=step.distance>=1000?(step.distance/1000).toFixed(1)+' km':Math.round(step.distance)+' m';
    const [first,...others]=step.intersections||[];
    add(label+(step.name&&m.type!=='arrive'?' · '+step.name:'')+(step.distance?' — '+dist:''),m.location,first?.lanes);
    for(const cross of others)if(cross.lanes?.some(l=>l.valid))add('Qua giao lộ'+(step.name?' · '+step.name:''),cross.location,cross.lanes);
  });
}
export function routePainter(map){
  const arrows=L.layerGroup().addTo(map);
  let line=null;
  function refresh(){
    arrows.clearLayers();
    if(!line)return;
    const bounds=map.getBounds().pad(.08);
    let prev,remaining=46;
    for(const [lon,lat] of line.coordinates){
      const ll=L.latLng(lat,lon);
      if(!prev){prev=ll;continue}
      const a=prev;prev=ll;
      if(!bounds.contains(ll)&&!bounds.contains(a)&&!bounds.intersects(L.latLngBounds(a,ll)))continue;
      const p=map.latLngToLayerPoint(a), q=map.latLngToLayerPoint(ll),len=p.distanceTo(q);
      if(!len)continue;
      const angle=Math.atan2(q.y-p.y,q.x-p.x)*180/Math.PI;
      for(;remaining<len;remaining+=85){
        if(len<5){remaining=len;break}
        const pos=map.layerPointToLatLng(p.add(q.subtract(p).multiplyBy(remaining/len)));
        if(!bounds.contains(pos))continue;
        const icon=L.divIcon({className:'road-arrow',iconSize:[18,18],html:'<svg viewBox="0 0 18 18" style="transform:rotate('+angle+'deg)"><path d="M6 4 L12 9 L6 14" fill="none" stroke="white" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>'});
        L.marker(pos,{icon,interactive:false,keyboard:false,pane:'shadowPane'}).addTo(arrows);
      }
      remaining-=len;
    }
  }
  map.on('moveend zoomend',refresh);
  return (geometry,steps=[])=>{
    line=geometry;
    refresh();
    guidance(map,steps);
    if(!line)return null;
    return L.featureGroup(['#fff','#103eaa','#1765ef'].map((color,i)=>L.geoJSON(line,{interactive:false,style:{color,weight:[15,11,8][i],lineCap:'round',lineJoin:'round'}}))).addTo(map);
  };
}
