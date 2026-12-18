import {dimensionMarkers} from './profile.js?v=9140';
import {turnMarkers} from './restrictions.js?v=9140';
import {signInfo} from './road-types.js?v=9140';
import { alongRoute } from './corridor.js?v=9140';

export const HAZARDS_PROXY_URL = '/api/hazards';

export function sampleRouteCoords(lineCoords, maxPoints = 45) {
  if (!Array.isArray(lineCoords) || lineCoords.length < 2) return [];
  const step = Math.max(1, Math.ceil((lineCoords.length - 1) / Math.max(2, maxPoints - 1)));
  const out = [];
  for (let i = 0; i < lineCoords.length; i += step) {
    const [lon, lat] = lineCoords[i];
    if (Number.isFinite(lat) && Number.isFinite(lon)) out.push([lat, lon]);
  }
  const [lastLon, lastLat] = lineCoords[lineCoords.length - 1];
  const prev = out[out.length - 1];
  if (!prev || prev[0] !== lastLat || prev[1] !== lastLon) {
    out.push([lastLat, lastLon]);
  }
  return out;
}

export function parseMaxSpeedValue(raw) {
  const m = String(raw || '').trim().match(/^(?:maxspeed[:= ]|VN:P\.127\[)?(\d{1,3})(?:\]|\s*km\/h)?$/i);
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) && n >= 1 && n <= 140 ? n : null;
}

export function parseHazardElements(elements) {
  const list = [];
  for (const el of elements || []) {
    const lat = Number(el.lat ?? el.center?.lat);
    const lon = Number(el.lon ?? el.center?.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    const t = el.tags || {};

    const values=Object.entries(t).filter(([k])=>/^traffic_sign(?::(?:forward|backward|left|right|both))?$/.test(k)).map(([,v])=>v);
    if(values.length&&t.code&&signInfo(t.code))values.push(t.code);
    if(values.length&&t.overtaking==='no')values.push('P.125');
    const sign=values.join(';').trim();
    const feature=(kind,label,code,alertMeters=0)=>{
      const item=code&&signInfo(code);
      list.push({id:'feature-'+kind+'-'+el.id,lat,lon,feature:kind,type:item?.type||'warning',
        icon:'⚠',symbol:code,label:label+' · Đặc điểm đường OSM',alertMeters,
        speech:'Phía trước có '+label});
    };
    if(t.traffic_calming&&!['bump','hump','table','no'].includes(t.traffic_calming)){
      const kind=t.traffic_calming;
      const label=({rumble_strip:'Vạch rung',island:'Đảo giảm tốc',mini_bumps:'Gờ giảm tốc nhỏ',choker:'Đoạn thu hẹp giảm tốc',cushion:'Đệm giảm tốc'})[kind]||'Điểm giảm tốc';
      feature('calming',label,kind==='mini_bumps'?'W.221b':'W.233',100);
    }
    if(t.highway==='crossing'&&t['crossing:signals']!=='yes'&&t.crossing!=='traffic_signals'&&(['marked','zebra'].includes(t.crossing)||['yes','zebra','lines'].includes(t['crossing:markings'])))
      feature('crosswalk','Lối sang đường có vạch','I.423a');
    if(t.ford==='stepping_stones')feature('stones','Lối đi bộ qua suối',null);
    if(t.ford==='yes')feature('ford','Điểm qua dòng nước','W.216a',180);
    if(t.barrier==='toll_booth')feature('toll','Trạm thu phí',null,220);
    if(t.barrier==='height_restrictor')feature('height','Thanh hạn chế chiều cao'+(t.maxheight?' · '+t.maxheight+' m':''),null,160);
    if(t.barrier==='border_control')feature('border','Điểm kiểm soát biên giới',null,150);
    const danger=({slippery:['Đường trơn','W.222a'],school_zone:['Khu vực trường học','W.225'],bump:['Mặt đường gồ','W.233'],contamination:['Khu vực ô nhiễm','W.233']})[t.hazard];
    if(Array.isArray(danger))feature('danger',...danger,160);
    if(el.type==='way'&&sign==='VN:W.245'){list.push({id:'slow-'+el.id,type:'warning',icon:'!',label:'Đi chậm · vị trí ước tính trên đoạn OSM',speech:'Phía trước có đoạn cần đi chậm.',alertMeters:120,lat,lon});continue}
    const add=(type,icon,label,alertMeters)=>list.push({id:type+'-'+el.id,type,icon,label,
      speech:'Phía trước có '+label+'.',alertMeters,lat,lon,speedLimit:null});
    if(t.junction==='roundabout'||t.highway==='mini_roundabout'){
      add('roundabout','↺','Vòng xuyến',0);
      if(!sign)continue;
    }
    const parts=sign.replace(/^VN:401,127\[(\d+)\]$/i,'I.401;VN:P.127[$1]').replace(/([RS]\.[EGH]),(\d)/gi,'$1~$2').split(/[;,]/).map(x=>x.replace('~',',')).map(x=>x.trim().replace(/^(?:VN:)?P\.?(127|128|130)(?=\[|$)/i,'VN:P.$1'));
    if(sign==='yes'||sign==='residential')add('sign','?','Có biển báo · chưa rõ loại',0);
    const named=[...new Set(parts.map(signInfo).filter(item=>item && !(item.code==='P.127' && parseMaxSpeedValue(t.maxspeed))))];
    const signedLimit=parts.filter(x=>/^(?:VN:P\.127\[|maxspeed[:= ])/i.test(x)).map(parseMaxSpeedValue).find(Boolean);
    if(sign==='maxspeed'&&!parseMaxSpeedValue(t.maxspeed)){
      add('sign','?','Biển tốc độ chưa rõ trị số',0);
      list.at(-1).sourceId=el.id;
    }
    if(t.enforcement==='average_speed')add('traffic_camera','📷','Camera tốc độ trung bình',300);
    else if(t.enforcement==='red_light_camera')add('traffic_camera','📷','Camera vượt đèn đỏ',250);
    else if(t.enforcement==='traffic_signals')
      add('traffic_camera','📷','Camera tại đèn tín hiệu',250);
    else if(['camera','ALPR'].includes(t['surveillance:type']) && (t['surveillance:zone']==='traffic'||t.surveillance==='traffic') && t.highway!=='speed_camera' && t.enforcement!=='maxspeed')
      add('traffic_camera','📷',t['surveillance:type']==='ALPR'?'Camera nhận diện biển số':'Camera giao thông',230);
    if(t.name&&list.at(-1)?.id==='traffic_camera-'+el.id)list.at(-1).label+=' · '+t.name;
    if(t.man_made==='surveillance'&&!sign)continue;
    if(named.length)named.forEach(item=>{
      const field=({'P.115':'maxweight','P.116':'maxaxleload','P.117':'maxheight','P.118':'maxwidth','P.119':'maxlength'})[item.code];
      const dimensionValue=field?Number(t[field]):undefined;
      list.push({...item,dimensionValue,approximate:el.type==='way',id:'sign-'+el.type+'-'+el.id+'-'+item.label,lat,lon});
    });
    else if(t.highway==='stop'||/^(stop|VN:R\.122)$/i.test(sign))add('stop','🛑','Biển dừng lại',130);
    else if(t.highway==='give_way'||/^give_way$/i.test(sign))add('yield','▽','Biển nhường đường',120);
    else if(sign&&sign!=='residential'&&sign!=='maxspeed'&&sign.toLowerCase()!=='yes'&&!signedLimit&&!t.maxspeed)
      add('sign','⚠',({
        city_limit:'Ranh giới khu dân cư',hazard:'Biển cảnh báo nguy hiểm',
        maxspeed:'Biển tốc độ chưa rõ trị số','VN:102':'Biển cấm đi ngược chiều','VN:P.102':'Biển cấm đi ngược chiều',
        'P.102: Wrong way':'Biển cấm đi ngược chiều','W.245a: Slow down':'Biển đi chậm',
        'W.227: Construction site ahead':'Biển công trường'
      })[sign] || 'Biển báo '+sign.slice(0,32),120);
    if (t.highway === 'speed_camera' || t.enforcement==='maxspeed') {
      const limit = parseMaxSpeedValue(t.maxspeed);
      list.push({
        id: `cam-${el.id}`,
        type: 'speed_camera',
        icon: '📷',
        label: limit ? `Camera tốc độ (${limit} km/h)` : 'Camera tốc độ',
        speech: limit ? `Phía trước có camera tốc độ, giới hạn ${limit} ki lô mét giờ.` : 'Phía trước có camera tốc độ.',
        alertMeters: 320,
        speedLimit: limit,
        lat,
        lon
      });
      continue;
    }

    if (t.railway === 'level_crossing') {
      list.push({
        id: `rail-${el.id}`,
        symbol:t['crossing:barrier']==='no'?'W.211':['full','half','double_half','yes'].includes(t['crossing:barrier'])?'W.210':null,
        type: 'level_crossing',
        icon: '🚆',
        label: 'Giao cắt đường sắt',
        speech: 'Phía trước có đường sắt cắt ngang, chú ý giảm tốc.',
        alertMeters: 260,
        speedLimit: null,
        lat,
        lon
      });
      continue;
    }

    const crossing=t.crossing==='traffic_signals'||t['crossing:signals']==='yes';
    if (t.highway === 'traffic_signals'||crossing) {
      list.push({
        id: `sig-${el.id}`,
        type: 'traffic_signals',
        icon: '🚦',
        label: crossing?'Đèn tín hiệu tại lối qua đường':'Đèn giao thông',
        speech: 'Phía trước có đèn giao thông.',
        alertMeters: 160,
        speedLimit: null,
        lat,
        lon
      });
      continue;
    }

    if (t.traffic_calming && /^(bump|hump|table)$/.test(t.traffic_calming)) {
      list.push({
        id: `bump-${el.id}`,
        type: 'bump',
        icon: '⚠',
        label: 'Gờ giảm tốc',
        speech: 'Phía trước có gờ giảm tốc.',
        alertMeters: 110,
        speedLimit: null,
        lat,
        lon
      });
      continue;
    }

    // A road attribute alone is not evidence of a roadside sign.
    const posted=parts.some(x=>/^maxspeed$/i.test(x)||signInfo(x)?.code==='P.127')||!!signedLimit;
    const tagLimit=parseMaxSpeedValue(t.maxspeed);
    const limit=signedLimit||tagLimit;
    if(el.type==='node'&&posted&&limit&&(!tagLimit||tagLimit===limit)){
      list.push({
        id:'spd-node-'+el.id,type:'maxspeed',icon:String(limit),
        label:`Giới hạn tốc độ ${limit} km/h · OSM node ${el.id}`,
        speech:`Phía trước có biển tốc độ ${limit} ki lô mét giờ.`,
        alertMeters:180,speedLimit:limit,osmNode:el.id,lat,lon
      });
    }
  }
  return list;
}

export function filterHazardsAlongRoute(hazards,routeFeature){
  const coords=routeFeature?.geometry?.coordinates;
  if(!coords?.length||!hazards?.length)return [];
  const last=new Map();
  return alongRoute(coords,hazards.filter(h=>h.type!=='restriction'),.045).filter(h=>{
    const maxOffset = h.type.includes('camera') ? .042 : (h.type === 'traffic_signals' || h.type === 'maxspeed' ? .036 : .026);
    if(h.routeOffsetKm > (h.approximate ? .004 : maxOffset)) return false;
    const key=h.type==='traffic_signals'||h.type==='traffic_camera'?h.type:h.type+'|'+h.label;
    const minSpacing = h.type === 'traffic_signals' ? .032 : (h.type === 'maxspeed' ? .12 : .045);
    if(!h.custom&&h.routeProgressKm-(last.get(key)??-1)<minSpacing)return false;
    last.set(key,h.routeProgressKm);
    return true;
  });
}

let snapshot;
export function roadSnapshot() {
  snapshot??=fetch('/road-vn.json').then(async r=>{
    if(!r.ok)throw Error('No snapshot');
    const data=await r.json();
    if(!data.elements?.length)throw Error('Empty snapshot');
    const all=parseHazardElements(data.elements);
    try{
      const parking=await fetch('/rules/parking.json');
      if(parking.ok)all.push(...parkingMarkers(await parking.json()));
    }catch{ /* Other hazard sources remain available offline. */ }
    const baseCams=all.filter(h=>h.type==='traffic_camera');
    for(const camFile of ['/cameras-hcm.json','/cameras-danang.json']){
      try{
        const res=await fetch(camFile);
        if(res.ok){
          for(const h of parseHazardElements((await res.json()).elements)){
            if(!baseCams.some(p=>Math.hypot(p.lat-h.lat,p.lon-h.lon)<.00008)){
              all.push(h);
              baseCams.push(h);
            }
          }
        }
      }catch{ /* Keep the national snapshot available. */ }
    }
    try{
      const r=await fetch('/rules/turns.json');
      if(r.ok)all.push(...turnMarkers(await r.json()));
    }catch{ /* The sign layer remains usable without junction overlays. */ }
    try{
      const data=await fetch('/rules/dimensions.json');
      if(data.ok)all.push(...dimensionMarkers(await data.json()));
    }catch{ /* Preserve other layers when a file is unavailable. */ }
    return all;
  }).catch(()=>null);
  return snapshot;
}
export async function fetchRouteHazards(lineCoords, signal) {
  const saved = await roadSnapshot();
  signal?.throwIfAborted();
  const sampled = sampleRouteCoords(lineCoords, 58);
  let live = [];
  if (sampled.length >= 2) {
    try {
      const coordsParam = sampled.map(([lat, lon]) => `${lat.toFixed(4)},${lon.toFixed(4)}`).join(',');
      const res = await fetch(`${HAZARDS_PROXY_URL}?coords=${encodeURIComponent(coordsParam)}`, {
        headers: { Accept: 'application/json' },
        signal
      });
      if (res.ok) {
        const data = await res.json();
        live = parseHazardElements(data?.elements || []);
      }
    } catch {
      if (!saved) throw Error('Cảnh báo chưa tải được');
    }
  }
  if (!saved) return live;
  // Gộp biển tốc độ / biển báo trực tiếp từ Overpass (bao gồm WAY maxspeed) vào dữ liệu offline
  const seen = new Set(saved.map((h) => h.id));
  const merged = saved.slice();
  for (const h of live) {
    if (seen.has(h.id)) continue;
    if (h.code || h.type === 'ban' || h.type === 'maxspeed' || h.type === 'speed_camera' || h.type === 'traffic_camera' || h.type === 'stop' || h.type === 'yield' || h.type === 'sign') {
      seen.add(h.id);
      merged.push(h);
    }
  }
  return merged;
}

export function buildShareRouteUrl(baseUrl, { destination, vehicle, stopStationId } = {}) {
  const url = new URL(baseUrl);
  url.search = '';
  if (destination && Number.isFinite(destination.lat) && Number.isFinite(destination.lon)) {
    url.searchParams.set('to', `${Number(destination.lat).toFixed(5)},${Number(destination.lon).toFixed(5)}`);
    if (destination.name) url.searchParams.set('name', destination.name);
  }
  if (vehicle) url.searchParams.set('v', vehicle);
  if (stopStationId) url.searchParams.set('stop', stopStationId);
  return url.toString();
}

export function parseSharedRouteParams(searchStr) {
  const params = new URLSearchParams(searchStr || '');
  const toRaw = params.get('to');
  if (!toRaw) return null;
  const parts = toRaw.split(',').map(Number);
  if (parts.length !== 2 || !parts.every(Number.isFinite)) return null;
  const [lat, lon] = parts;
  const name = params.get('name') || `Điểm chia sẻ (${lat.toFixed(4)}, ${lon.toFixed(4)})`;
  const vehicle = params.get('v') === 'car' ? 'car' : 'scooter';
  const stopStationId = params.get('stop') || null;
  return { destination: { lat, lon, name }, vehicle, stopStationId };
}

// A curb restriction describes a way. Place its marker halfway along the
// geometry and retain the side relative to the OSM drawing direction.
export function parkingMarkers(rows){
  return rows.flatMap(([id,side,value,condition,name,line])=>{
    const cos=Math.cos(line[0][1]*Math.PI/180);
    const lengths=line.slice(1).map(([x,y],i)=>Math.hypot((x-line[i][0])*cos,y-line[i][1]));
    let left=lengths.reduce((a,b)=>a+b,0)/2;
    if(!left)return [];
    let i=0;
    while(left>lengths[i])left-=lengths[i++];
    const [x,y]=line[i],dx=line[i+1][0]-x,dy=line[i+1][1]-y;
    const direction=['Bắc','Đông Bắc','Đông','Đông Nam','Nam','Tây Nam','Tây','Tây Bắc'][(Math.round(Math.atan2(dx*cos,dy)*4/Math.PI)+8)%8];
    const curb=side==='both'?'Hai bên':(side==='left'?'Bên trái':'Bên phải')+' theo hướng '+direction;
    const kind=value||condition.split('@')[0].trim();
    const code=kind==='no_stopping'?'P.130':kind==='no_parking'?'P.131a':null;
    const description=condition?'Hạn chế theo giờ':code?signInfo(code).name:'Hạn chế theo giờ';
    const note=condition.replaceAll('no_stopping','Cấm dừng và đỗ').replaceAll('no_parking','Cấm đỗ');
    const label=[description,curb,name,note,'Đoạn OSM · vị trí ước tính'].filter(Boolean).join(' · ');
    return [{type:'ban',id:'curb-'+id+'-'+side,lat:y+dy*left/lengths[i],lon:x+dx*left/lengths[i],
      label,icon:'◷',curbCode:code,curbLine:line,timed:!!condition,curb:true,approximate:true,alertMeters:condition?0:180,
      speech:'Kiểm tra biển '+description+' phía trước. '+curb}];
  });
}
