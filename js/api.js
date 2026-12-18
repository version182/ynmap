import {nationalRules,checkedChoices} from './restrictions.js?v=9160';
import {checkpoints,combine,km} from './segments.js?v=9160';
import {localStations,rememberRegion,cachedRegion} from './stations.js?v=9160';
import {
  OVERPASS_PROXY_URL,
  OSRM_PROXY_URL,
  NOMINATIM_PROXY_URL,
  CACHE_TTL_MS,
  DETOUR_TOP_K
} from './config.js';
import { normalizeStation, evaluateOpeningHours } from './geo.js';

const DIRECT_OVERPASS_MIRRORS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.private.coffee/api/interpreter'
];

const stationPool = new Map();
const fetchedAreas = [];
const placeSearchCache = new Map();

export async function fetchWithTimeout(url, options = {}, timeoutMs = 15000, parentSignal = null) {
  if (parentSignal?.aborted) throw new DOMException('Request aborted', 'AbortError');
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(new Error('Quá thời gian chờ máy chủ')), timeoutMs);
  const onParentAbort = () => controller.abort(parentSignal.reason || new DOMException('Request aborted', 'AbortError'));
  parentSignal?.addEventListener('abort', onParentAbort, { once: true });
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timeoutId);
    parentSignal?.removeEventListener('abort', onParentAbort);
  }
}

export function parseOverpassElements(elements) {
  const unique = new Map();
  for (const element of elements || []) {
    const station = normalizeStation(element);
    if (station) {
      unique.set(station.id, station);
      stationPool.set(station.id, station);
    }
  }
  return [...unique.values()];
}

export function isAreaCached(box) {
  const now = Date.now();
  return fetchedAreas.some(area =>
    now - area.ts < CACHE_TTL_MS &&
    area.south <= box.south && area.west <= box.west &&
    area.north >= box.north && area.east >= box.east
  );
}

export function recordCachedArea(box) {
  const now = Date.now();
  for (let i = fetchedAreas.length - 1; i >= 0; i--) {
    if (now - fetchedAreas[i].ts >= CACHE_TTL_MS) fetchedAreas.splice(i, 1);
  }
  fetchedAreas.push({ ...box, ts: now });
  if (fetchedAreas.length > 40) fetchedAreas.shift();
}

export function getCachedStationsInBox(box) {
  const list = [];
  for (const station of stationPool.values()) {
    if (station.lat >= box.south && station.lat <= box.north &&
        station.lon >= box.west && station.lon <= box.east) {
      list.push({
        ...station,
        openingHours: evaluateOpeningHours(station.openingHoursRaw || ''),
        routeOffsetKm: undefined,
        routeProgressKm: undefined,
        routeSide: undefined,
        detour: null,
        isNextStop: false
      });
    }
  }
  return list;
}

async function queryOverpassDirect(query, parentSignal) {
  const controllers = DIRECT_OVERPASS_MIRRORS.map(() => new AbortController());
  const onParentAbort = () => controllers.forEach(c => c.abort());
  parentSignal?.addEventListener('abort', onParentAbort, { once: true });

  const tasks = DIRECT_OVERPASS_MIRRORS.map(async (endpoint, idx) => {
    const ctrl = controllers[idx];
    const timer = setTimeout(() => ctrl.abort(new Error('Timeout')), 20000);
    try {
      const res = await fetch(endpoint + '?data=' + encodeURIComponent(query), {
        signal: ctrl.signal
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      if (json.remark || !Array.isArray(json.elements)) throw new Error('Dữ liệu không hợp lệ');
      controllers.forEach((c, i) => { if (i !== idx) c.abort(); });
      return json.elements;
    } finally {
      clearTimeout(timer);
    }
  });

  try {
    return await Promise.any(tasks);
  } catch {
    if (parentSignal?.aborted) throw new DOMException('Request aborted', 'AbortError');
    throw new Error('Không nhận được dữ liệu từ Overpass, vui lòng kiểm tra kết nối và thử lại');
  } finally {
    parentSignal?.removeEventListener('abort', onParentAbort);
  }
}

export async function queryOverpass(query, parentSignal) {
  if (parentSignal?.aborted) throw new DOMException('Request aborted', 'AbortError');
  try {
    const local = await localStations(query,parentSignal);
    if (local !== null) return local;
    const response = await fetchWithTimeout(
      OVERPASS_PROXY_URL,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ query })
      },
      20000,
      parentSignal
    );

    if (response.ok) {
      const data = await response.json();
      if (!data.remark && Array.isArray(data.elements)) return rememberRegion(query,data.elements);
    }
    if ([400,403,429].includes(response.status)) {
      const errJson = await response.json().catch(() => ({}));
      const reason = response.status === 429 ? 'Quá nhiều yêu cầu, vui lòng thử lại sau một phút'
        : response.status === 403 ? 'Tên miền chưa được phép truy cập API' : 'Truy vấn cây xăng không hợp lệ';
      throw Object.assign(new Error(reason), {status:response.status, cause:errJson});
    }
  } catch (err) {
    if (parentSignal?.aborted) throw new DOMException('Request aborted', 'AbortError');
    if (err.status) {const cached=cachedRegion(query); if(cached) return cached; throw err;}
  }

  const cached=cachedRegion(query);
  if(cached) return cached;
  return rememberRegion(query,await queryOverpassDirect(query,parentSignal));
}

async function splitRide(from,to,via,signal,progress){
  const parts=[];
  let stationIndex=-1;
  const targets=via?[via,to]:[to];
  for(const end of targets){
    signal?.throwIfAborted();
    let path=[from,end];
    if(km(from,end)>125||!via){
      progress?.('Đang chia chặng xe máy…');
      const coords=[from,end].map(([a,b])=>b+','+a).join(';');
      const response=await fetchWithTimeout(OSRM_PROXY_URL+'?vehicle=scooter&engine=checkpoints&coords='+encodeURIComponent(coords),{},40000,signal);
      if(!response.ok)throw Error('Chưa thể chia chặng xe máy. Thử lại hoặc chọn điểm gần hơn.');
      path=checkpoints((await response.json()).shape,from,end);
    }
    for(let i=1;i<path.length;i++){
      signal?.throwIfAborted();
      progress?.('Đang tìm đường xe máy · chặng '+i+'/'+(path.length-1));
      const start=parts.length?parts.at(-1).geometry.coordinates.at(-1).slice().reverse():path[i-1];
      const part=await fetchOsrmLeg(start,path[i],signal,{vehicle:'scooter',includeGeometry:true,segment:true});
      parts.push(part);
    }
    if(end===via)stationIndex=parts.length;
    from=end;
  }
  const avoided=new Map();
  for(let retry=0;;retry++){
    const ride=combine(parts,stationIndex);
    const rules=await nationalRules(ride.choices);
    signal?.throwIfAborted();
    try{
      const choices=checkedChoices(ride.choices,'scooter',rules);
      return {...choices[0],choices};
    }catch(err){
      if(!err.blocked||retry>=6)throw err;
      let pos=err.blocked.at;
      const i=parts.findIndex(p=>(pos-=p.geometry.coordinates.length-1)<=0);
      if(i<0)throw err;
      const avoid=avoidMore(avoided.get(i)||[],err);
      avoided.set(i,avoid);
      const line=parts[i].geometry.coordinates;
      progress?.('Đang tìm đường tránh cho chặng '+(i+1)+'…');
      parts[i]=await fetchOsrmLeg([...line[0]].reverse(),[...line.at(-1)].reverse(),signal,
        {vehicle:'scooter',includeGeometry:true,segment:true,avoid});
    }
  }
}

function avoidMore(previous,error){
  const key=error.blocked.point.join(',');
  if(previous.length>=4||previous.includes(key))throw error;
  return [...previous,key];

}

export async function fetchOsrmLeg(fromLatLon, toLatLon, signal, { vehicle = "car", avoid=[], segment=false, progress, engine="default", includeGeometry = false, preferShorter = false, via = null, shape = false, alternatives = preferShorter } = {}) {
  const overview = includeGeometry ? 'full' : 'false';
  const geometries = includeGeometry ? 'geojson' : 'polyline';
  const coords = [fromLatLon,via,toLatLon].filter(Boolean).map(([lat,lon])=>lon+','+lat).join(';');
  const url = `${OSRM_PROXY_URL}?engine=${engine}&vehicle=${vehicle}&coords=${encodeURIComponent(coords)}&overview=${overview}&geometries=${geometries}&alternatives=${alternatives}&steps=${includeGeometry}&shape=${shape}`+(avoid.length?"&avoid="+encodeURIComponent(avoid.join(";")):"");

  const bike=vehicle==='scooter';
  const canSplit=bike&&!segment;
  const split=()=>splitRide(fromLatLon,toLatLon,via,signal,progress);
  let data;
  for(let attempt=0;attempt<(bike?2:1);attempt++){
    signal?.throwIfAborted();
    const request=attempt?url.replace('alternatives=true','alternatives=false'):url;
    let res;
    try{
      res=await fetchWithTimeout(request,{headers:{Accept:'application/json'}},shape?3500:40000,signal);
      data=await res.json().catch(()=>null);
    }catch(error){
      if(!bike||signal?.aborted||error.name==='AbortError')throw error;
    }
    signal?.throwIfAborted();
    if(res?.status===429)throw Error('Dịch vụ chỉ đường đang giới hạn lượt tìm. Vui lòng thử lại sau.');
    if(data?.code==='DistanceExceeded'&&canSplit)return split();
    if(res?.ok&&data?.code==='Ok'&&Array.isArray(data.routes)&&data.routes.length)break;
    const temporary=!res||res.status>=500||res.status===408||(res.ok&&!data);
    if(!bike||!temporary){
      if(canSplit&&via&&data?.code==='NoRoute')return split();
      throw Error(bike?'Không tìm được tuyến xe máy phù hợp. Kiểm tra điểm đi và điểm đến.':'Không tìm được tuyến ô tô.');
    }
    if(attempt){
      if(canSplit&&(via||km(fromLatLon,toLatLon)>125))return split();
      throw Error('Chưa kết nối được dịch vụ xe máy'+(res?' (HTTP '+res.status+')':'')+'. Vui lòng thử lại.');
    }
    progress?.('Đang thử lại với một tuyến xe máy…');
    await new Promise(resolve=>setTimeout(resolve,350));
  }

  let choices=data.routes.filter(r=>Number.isFinite(r.distance)&&r.distance>0&&Number.isFinite(r.duration)&&r.duration>0
    && (!includeGeometry || (Array.isArray(r.geometry?.coordinates)&&r.geometry.coordinates.length>=2&&r.geometry.coordinates.every(p=>Array.isArray(p)&&Number.isFinite(p[0])&&Number.isFinite(p[1]))))
    && (!shape || r.legs?.length===1)).map(route=>({
      distanceKm: route.distance/1000, durationMin:route.duration/60,
      steps:(route.legs||[]).flatMap(l=>l.steps||[]),firstLeg:route.legs?.[0],
      geometry:includeGeometry?route.geometry:null
    }));
  if(!choices.length)throw Error('Không có tuyến đường hợp lệ.');
  if(includeGeometry && !segment){
    const rules=await nationalRules(choices);
    signal?.throwIfAborted();
    try{choices=checkedChoices(choices,vehicle,rules)}
    catch(error){
      if(!bike||!error.blocked)throw error;
      return fetchOsrmLeg(fromLatLon,toLatLon,signal,{vehicle,via,includeGeometry,preferShorter,progress,avoid:avoidMore(avoid,error)});
    }
    signal?.throwIfAborted();
  }
  return {...chooseTrip(choices,preferShorter),choices};
}

export function chooseTrip(choices,short){
  const fastest=choices.reduce((a,b)=>b.durationMin<a.durationMin ||
    (b.durationMin===a.durationMin && b.distanceKm<a.distanceKm)?b:a);
  if(!short)return fastest;
  // Only trade a small amount of time for distance. Compare near-ties by maneuvers.
  const budget=fastest.durationMin+Math.min(10,Math.max(.75,fastest.durationMin*.25));
  const pool=choices.filter(r=>r.durationMin<=budget);
  const minKm=Math.min(...pool.map(r=>r.distanceKm));
  function score(r){
    let cost=r.distanceKm;
    for(const step of r.steps||[]){
      const m=step.maneuver;
      if(m?.modifier==='uturn')cost+=.30;
      else if(['turn','fork','end of road'].includes(m?.type)){
        cost+=.018;
        if(step.distance<65)cost+=.035;
        if(/^(kiệt|hẻm|ngõ|ngách)\s/i.test(step.name||''))cost+=.06;
      }
    }
    return cost;
  }
  return pool.filter(r=>r.distanceKm<=minKm+Math.min(.35,minKm*.10))
    .reduce((a,b)=>score(b)<score(a)||(score(b)===score(a)&&b.durationMin<a.durationMin)?b:a);
}

export async function compareTrips(from,to,signal,vehicle="car",progress){
  const opts={vehicle,progress,includeGeometry:true,alternatives:true};
  if(vehicle==='car'){
    try{
      const auto=await fetchOsrmLeg(from,to,signal,{...opts,engine:'valhalla'});
      if(auto.choices.length>1)return auto.choices;
      // Preserve a valid single route if the other provider is unavailable.
      opts.fallback=auto.choices;
    }catch(e){if(signal?.aborted)throw e}
  }
  let initial;
  try{initial=await fetchOsrmLeg(from,to,signal,opts)}
  catch(e){if(opts.fallback&&!signal?.aborted)return opts.fallback;throw e}
  if(opts.fallback && initial.choices[0].distanceKm!==opts.fallback[0].distanceKm)
    initial.choices.push(...opts.fallback);
  const choices=initial.choices;
  if(vehicle==="scooter")return choices;
  const lat=(from[0]+to[0])/2,lon=(from[1]+to[1])/2;
  const cos=Math.cos(lat*Math.PI/180);
  const dx=(to[1]-from[1])*cos,dy=to[0]-from[0],len=Math.hypot(dx,dy);
  if(!len)return choices;
  const shortest=chooseTrip(choices,true);

  // Try the middle of the corridor and the side opposite the current bend.
  const bend=shortest.geometry.coordinates.reduce((sum,[x,y])=>sum+(x-lon)*cos*dy-(y-lat)*dx,0);
  // Scale the separation on intercity routes without moving short trips far off course.
  const shift=(bend>0?-1:1)*Math.min(len*.12,Math.max(.002*cos,Math.min(.08,len*.025)));
  const probes=[[lat,lon],[lat-shift*dx/len,lon+shift*dy/(len*cos)]];
  // For long crossings, also try a point near the actual road corridor.
  if(len>.32){
    let nearest=Infinity,point;
    for(const [x,y] of shortest.geometry.coordinates){
      const delta=Math.abs(((x-lon)*cos*dx+(y-lat)*dy)/len);
      if(delta<nearest){nearest=delta;point=[y,x]}
    }
    if(point && Math.hypot(point[0]-lat,(point[1]-lon)*cos)>.08){
      probes[1]=[point[0]*.85+lat*.15,point[1]*.85+lon*.15];
    }
  }
  const results=await Promise.allSettled(probes.map(via=>fetchOsrmLeg(from,to,signal,{via,shape:true,includeGeometry:true})));
  signal?.throwIfAborted();
  for(const result of results){
    if(result.status!=='fulfilled')continue;
    const r=result.value.choices[0];
    if(r.steps.some(s=>s.maneuver?.modifier==='uturn'))continue;
    if(r.distanceKm<=shortest.distanceKm*1.35 && r.durationMin<=initial.durationMin*1.5)choices.push(r);
  }
  return choices;
}

export async function computeStationDetour(station, originLatLon, destLatLon, baseRoute, signal) {
  const stationLatLon = [station.lat, station.lon];
  const trip=await fetchOsrmLeg(originLatLon,destLatLon,signal,{vehicle:baseRoute.vehicle,includeGeometry:true,via:stationLatLon});
  if(!trip.firstLeg || !trip.geometry?.coordinates?.length) throw Error('Thiếu dữ liệu đường ghé trạm');
  return {
    viaDistanceKm:trip.distanceKm,viaDurationMin:trip.durationMin,
    legToStationKm:trip.firstLeg.distance/1000,legToStationMin:trip.firstLeg.duration/60,
    extraDistanceKm:trip.distanceKm-baseRoute.distanceKm,
    extraDurationMin:trip.durationMin-baseRoute.durationMin,
    geometry:trip.geometry,steps:trip.steps,
    source: baseRoute.vehicle==='scooter'?'valhalla':'osrm'
  };
}

export async function enrichTopStationsWithDetour(candidates, originLatLon, destination, baseRoute, signal) {
  if (!candidates.length) return [];

  const ahead = candidates.filter(s => s.routeProgressKm >= 0.05);
  const pool = ahead.length ? ahead : candidates;
  const prioritized = [
    ...pool.filter(s => s.openingHours.state !== 'closed'),
    ...pool.filter(s => s.openingHours.state === 'closed')
  ];
  const topK = prioritized.slice(0, baseRoute.vehicle==='scooter'?2:DETOUR_TOP_K);
  const rest = candidates.filter(s => !topK.some(t => t.id === s.id));
  const destLatLon = [destination.lat, destination.lon];

  for (let i = 0; i < topK.length; i += 2) {
    if (signal?.aborted) throw new DOMException('Request aborted', 'AbortError');
    const batch = topK.slice(i, i + 2);
    await Promise.all(batch.map(async (station) => {
      try {
        station.detour = await computeStationDetour(station, originLatLon, destLatLon, baseRoute, signal);
      } catch (err) {
        if (err?.name === 'AbortError' || signal?.aborted) throw err;
        station.detour = null;
      }
    }));
  }

  topK.sort((a, b) => {
    const aTime = a.detour ? a.detour.extraDurationMin : Infinity;
    const bTime = b.detour ? b.detour.extraDurationMin : Infinity;
    if (aTime !== bTime) return aTime - bTime;
    const aDist = a.detour ? a.detour.extraDistanceKm : Infinity;
    const bDist = b.detour ? b.detour.extraDistanceKm : Infinity;
    if (aDist !== bDist) return aDist - bDist;
    return a.routeProgressKm - b.routeProgressKm;
  });

  return [...topK, ...rest];
}

export async function searchPlacesApi(query, refPos, signal) {
  const cleaned = query.trim();
  if (cleaned.length < 2) return [];

  const [refLat, refLon] = refPos;
  const viewbox = `${(refLon - 0.6).toFixed(2)},${(refLat + 0.6).toFixed(2)},${(refLon + 0.6).toFixed(2)},${(refLat - 0.6).toFixed(2)}`;
  const localKey = `${cleaned.toLowerCase()}|${viewbox}`;
  if (placeSearchCache.has(localKey)) return placeSearchCache.get(localKey);

  const params = new URLSearchParams({ q: cleaned, limit: '6', viewbox });
  const response = await fetchWithTimeout(
    `${NOMINATIM_PROXY_URL}?${params.toString()}`,
    { headers: { Accept: 'application/json' } },
    10000,
    signal
  );

  if (!response.ok) throw new Error(`Dịch vụ tìm địa điểm lỗi (HTTP ${response.status})`);
  const items = await response.json();
  if (!Array.isArray(items)) throw new Error('Kết quả tìm kiếm không hợp lệ.');

  if (placeSearchCache.size >= 50) {
    const oldest = placeSearchCache.keys().next().value;
    if (oldest) placeSearchCache.delete(oldest);
  }
  placeSearchCache.set(localKey, items);
  return items;
}
