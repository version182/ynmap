import { distanceKm } from './geo.js';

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
  const m = String(raw || '').match(/(\d{2,3})/);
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

    if (t.highway === 'speed_camera') {
      const limit = parseMaxSpeedValue(t.maxspeed);
      list.push({
        id: `cam-${el.id}`,
        type: 'speed_camera',
        icon: '📷',
        label: limit ? `Camera tốc độ (${limit} km/h)` : 'Camera tốc độ / phạt nguội',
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

    if (t.highway === 'traffic_signals') {
      list.push({
        id: `sig-${el.id}`,
        type: 'traffic_signals',
        icon: '🚦',
        label: 'Đèn giao thông',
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

    const limit = parseMaxSpeedValue(t.maxspeed || t.traffic_sign);
    if (limit) {
      list.push({
        id: `spd-${el.type}-${el.id}`,
        type: 'maxspeed',
        icon: String(limit),
        label: `Giới hạn tốc độ ${limit} km/h`,
        speech: `Đoạn đường giới hạn tốc độ ${limit} ki lô mét giờ.`,
        alertMeters: 180,
        speedLimit: limit,
        lat,
        lon
      });
    }
  }
  return list;
}

export function filterHazardsAlongRoute(hazards, routeFeature, turfLib) {
  const hasTurf = typeof turfLib?.point === 'function' && typeof turfLib?.nearestPointOnLine === 'function' && typeof turfLib?.lineSlice === 'function' && typeof turfLib?.length === 'function';
  if (!Array.isArray(hazards) || !hazards.length || !routeFeature?.geometry?.coordinates?.length || !hasTurf) {
    return [];
  }
  const startCoord = routeFeature.geometry.coordinates[0];
  const startPt = turfLib.point(startCoord);
  const kept = [];

  for (const h of hazards) {
    const pt = turfLib.point([h.lon, h.lat]);
    const nearest = turfLib.nearestPointOnLine(routeFeature, pt, { units: 'kilometers' });
    const distM = (nearest?.properties?.dist ?? Infinity) * 1000;
    const maxOffset = h.type === 'speed_camera' ? 55 : 35;
    if (distM > maxOffset) continue;

    // Gộp các đèn giao thông / biển giống nhau nằm cùng 1 giao lộ (dưới 55 m)
    const duplicate = kept.some(
      (k) => k.type === h.type && k.speedLimit === h.speedLimit && distanceKm([k.lat, k.lon], [h.lat, h.lon]) * 1000 < 55
    );
    if (duplicate) continue;

    let progressKm = 0;
    try {
      const sliced = turfLib.lineSlice(startPt, nearest, routeFeature);
      progressKm = turfLib.length(sliced, { units: 'kilometers' });
    } catch {
      progressKm = distanceKm([startCoord[1], startCoord[0]], [h.lat, h.lon]);
    }
    kept.push({ ...h, routeProgressKm: progressKm });
  }

  return kept.sort((a, b) => a.routeProgressKm - b.routeProgressKm);
}

export async function fetchRouteHazards(lineCoords, signal) {
  const sampled = sampleRouteCoords(lineCoords, 45);
  if (sampled.length < 2) return [];
  const coordsParam = sampled.map(([lat, lon]) => `${lat.toFixed(4)},${lon.toFixed(4)}`).join(',');
  const res = await fetch(`${HAZARDS_PROXY_URL}?coords=${encodeURIComponent(coordsParam)}`, {
    headers: { Accept: 'application/json' },
    signal
  });
  if (!res.ok) return [];
  const data = await res.json();
  return parseHazardElements(data?.elements || []);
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
