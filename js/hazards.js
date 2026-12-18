import {dimensionMarkers} from './profile.js?v=9110';
import {turnMarkers} from './restrictions.js?v=9110';
import {signInfo} from './road-types.js?v=9110';
import { alongRoute } from './corridor.js?v=9110';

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
  const m = String(raw || '').trim().match(/^(?:maxspeed[:= ]|VN:P\.127\[)?(\d{2,3})(?:\]|\s*km\/h)?$/i);
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) && n >= 15 && n <= 140 ? n : null;
}

export function parseHazardElements(elements) {
  const list = [];
  for (const el of elements || []) {
    const lat = Number(el.lat ?? el.center?.lat);
    const lon = Number(el.lon ?? el.center?.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    const t = el.tags || {};

    const sign=String(t.traffic_sign||t['traffic_sign:forward']||t['traffic_sign:backward']||'').trim();
    if(el.type==='way'&&sign==='VN:W.245'){list.push({id:'slow-'+el.id,type:'warning',icon:'!',label:'Đi chậm · vị trí ước tính trên đoạn OSM',speech:'Phía trước có đoạn cần đi chậm.',alertMeters:120,lat,lon});continue}
    const add=(type,icon,label,alertMeters)=>list.push({id:type+'-'+el.id,type,icon,label,
      speech:'Phía trước có '+label+'.',alertMeters,lat,lon,speedLimit:null});
    if(t.junction==='roundabout'||t.highway==='mini_roundabout'){
      add('roundabout','↺','Vòng xuyến',0);
      continue;
    }
    const parts=sign.replace(/^VN:401,127\[(\d+)\]$/i,'I.401;VN:P.127[$1]').replace(/([RS]\.[EGH]),(\d)/gi,'$1~$2').split(/[;,]/).map(x=>x.replace('~',',')).map(x=>x.trim().replace(/^(?:VN:)?P\.?(127|128|130)(?=\[|$)/i,'VN:P.$1'));
    if(sign==='yes'&&!t.maxspeed&&!t.highway)add('sign','?','Có biển báo · chưa rõ loại',0);
    const named=[...new Set(parts.map(signInfo).filter(item=>item && !(item.code==='P.127' && parseMaxSpeedValue(t.maxspeed))))];
    const signedLimit=parts.map(parseMaxSpeedValue).find(Boolean);
    if(t.enforcement==='average_speed')add('traffic_camera','📷','Camera tốc độ trung bình',300);
    else if(t.enforcement==='red_light_camera')add('traffic_camera','📷','Camera vượt đèn đỏ',250);
    else if(t.enforcement==='traffic_signals')
      add('traffic_camera','📷','Camera tại đèn tín hiệu',250);
    else if(['camera','ALPR'].includes(t['surveillance:type']) && (t['surveillance:zone']==='traffic'||t.surveillance==='traffic') && t.highway!=='speed_camera' && t.enforcement!=='maxspeed')
      add('traffic_camera','📷',t['surveillance:type']==='ALPR'?'Camera nhận diện biển số':'Camera giao thông',230);
    if(t.name&&list.at(-1)?.id==='traffic_camera-'+el.id)list.at(-1).label+=' · '+t.name;
    if(t.man_made==='surveillance')continue;
    if(named.length)named.forEach(item=>list.push({...item,id:'sign-'+el.type+'-'+el.id+'-'+item.label,lat,lon}));
    else if(t.highway==='stop'||/^(stop|VN:R\.122)$/i.test(sign))add('stop','🛑','Biển dừng lại',130);
    else if(t.highway==='give_way'||/^give_way$/i.test(sign))add('yield','▽','Biển nhường đường',120);
    else if(sign&&sign.toLowerCase()!=='yes'&&!signedLimit&&!t.maxspeed)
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

    const limit = parseMaxSpeedValue(t.maxspeed) || signedLimit;
    const approximate=el.type==='way';
    if (limit) {
      list.push({
        id: `spd-${el.type}-${el.id}`,
        type: 'maxspeed',
        icon: String(limit),
        label: (approximate?'Đoạn đường OSM · ':'')+`Giới hạn tốc độ ${limit} km/h`,
        speech: `Đoạn đường giới hạn tốc độ ${limit} ki lô mét giờ.`,
        alertMeters: approximate?0:180,
        approximate, speedLimit: limit,
        lat,
        lon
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
