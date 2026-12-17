import {localStations,rememberRegion,cachedRegion} from './stations.js?v=42';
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

export async function fetchOsrmLeg(fromLatLon, toLatLon, signal, { includeGeometry = false, preferShorter = false, via = null, alternatives = preferShorter } = {}) {
  const overview = includeGeometry ? 'full' : 'false';
  const geometries = includeGeometry ? 'geojson' : 'polyline';
  const coords = [fromLatLon,via,toLatLon].filter(Boolean).map(([lat,lon])=>lon+','+lat).join(';');
  const url = `${OSRM_PROXY_URL}?coords=${encodeURIComponent(coords)}&overview=${overview}&geometries=${geometries}&alternatives=${alternatives}&steps=${includeGeometry}`;

  const res = await fetchWithTimeout(url, { headers: { Accept: 'application/json' } }, 15000, signal);
  if (!res.ok) throw new Error(`Proxy OSRM lỗi (HTTP ${res.status})`);
  const data = await res.json();
  if (data.code !== 'Ok' || !data.routes?.length) throw new Error('Không tìm được tuyến đường bằng ô tô.');

  const route = preferShorter
    ? data.routes.reduce((best, item) => item.distance < best.distance && (!includeGeometry || item.geometry?.coordinates?.length >= 2) ? item : best)
    : data.routes.reduce((a,b)=>b.duration<a.duration?b:a);
  return {
    distanceKm: route.distance / 1000,
    durationMin: route.duration / 60,
    steps: (route.legs||[]).flatMap(l=>l.steps||[]),
    firstLeg: route.legs?.[0],
    geometry: includeGeometry ? route.geometry : null
  };
}

export async function computeStationDetour(station, originLatLon, destLatLon, baseRoute, signal) {
  const stationLatLon = [station.lat, station.lon];
  const trip=await fetchOsrmLeg(originLatLon,destLatLon,signal,{includeGeometry:true,via:stationLatLon});
  if(!trip.firstLeg || !trip.geometry?.coordinates?.length) throw Error('Thiếu dữ liệu đường ghé trạm');
  return {
    viaDistanceKm:trip.distanceKm,viaDurationMin:trip.durationMin,
    legToStationKm:trip.firstLeg.distance/1000,legToStationMin:trip.firstLeg.duration/60,
    extraDistanceKm:trip.distanceKm-baseRoute.distanceKm,
    extraDurationMin:trip.durationMin-baseRoute.durationMin,
    geometry:trip.geometry,steps:trip.steps,
    source: 'osrm'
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
  const topK = prioritized.slice(0, DETOUR_TOP_K);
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
