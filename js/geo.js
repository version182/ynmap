import { VIETNAM_BOUNDS_COORDS, DETOUR_TOP_K } from './config.js';

const DAY_CODES = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];

export function escapeText(value) {
  return String(value ?? '').trim();
}

function getStationCoords(element) {
  const lat = Number(element.lat ?? element.center?.lat);
  const lon = Number(element.lon ?? element.center?.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || (lat === 0 && lon === 0)) return null;
  return { lat, lon };
}

function buildAddress(tags) {
  if(tags['addr:full'])return escapeText(tags['addr:full']);
  const street = [tags['addr:housenumber'], tags['addr:street']].filter(Boolean).join(' ');
  const parts = [
    street,
    tags['addr:suburb'] || tags['addr:quarter'],
    tags['addr:city'] || tags['addr:town'] || tags['addr:district'],
    tags['addr:province'] || tags['addr:state']
  ].filter(Boolean);
  return parts.length ? [...new Set(parts)].join(', ') : 'Chưa có dữ liệu địa chỉ';
}

function expandDaySpec(spec) {
  if (!spec) return [0, 1, 2, 3, 4, 5, 6];
  const result = new Set();
  const chunks = spec.match(/(?:Mo|Tu|We|Th|Fr|Sa|Su)(?:-(?:Mo|Tu|We|Th|Fr|Sa|Su))?/g) || [];
  for (const chunk of chunks) {
    const [startCode, endCode] = chunk.split('-');
    const start = DAY_CODES.indexOf(startCode);
    const end = DAY_CODES.indexOf(endCode || startCode);
    if (start < 0 || end < 0) continue;
    let day = start;
    for (let guard = 0; guard < 7; guard++) {
      result.add(day);
      if (day === end) break;
      day = (day + 1) % 7;
    }
  }
  return [...result];
}

function parseTimeRanges(value) {
  const ranges = [];
  const regex = /(\d{1,2}:\d{2})\s*-\s*(\d{1,2}:\d{2})/g;
  let match;
  while ((match = regex.exec(value)) !== null) {
    const toMinutes = (time) => {
      const [h, m] = time.split(':').map(Number);
      if (h > 24 || m > 59 || (h === 24 && m !== 0)) return NaN;
      return h * 60 + m;
    };
    const start = toMinutes(match[1]);
    const end = toMinutes(match[2]);
    if (Number.isFinite(start) && Number.isFinite(end) && start !== end) ranges.push({ start, end });
  }
  return ranges;
}

export function evaluateOpeningHours(raw, now = new Date()) {
  if (!raw || !String(raw).trim()) return { state: 'unknown', text: 'Chưa có dữ liệu giờ mở cửa', is247: false };
  const value = String(raw).trim();
  if (/^(24\/7|24h|24 hours)$/i.test(value)) return { state: 'open', text: 'Mở cửa 24/7', is247: true };
  if (/^(off|closed)$/i.test(value)) return { state: 'closed', text: value, is247: false };

  const day = (now.getDay() + 6) % 7;
  const minute = now.getHours() * 60 + now.getMinutes();
  const clauses = value.split(';').map(s => s.trim()).filter(Boolean);
  if (!clauses.length) return { state: 'unknown', text: value, is247: false };

  let openNow = false;
  let hasUnsupported = false;
  let hasRecognizedRule = false;

  for (const clause of clauses) {
    const dayMatch = clause.match(/^((?:(?:Mo|Tu|We|Th|Fr|Sa|Su)(?:-(?:Mo|Tu|We|Th|Fr|Sa|Su))?)(?:,(?:Mo|Tu|We|Th|Fr|Sa|Su)(?:-(?:Mo|Tu|We|Th|Fr|Sa|Su))?)*)\s+(.+)$/);
    const daySpec = dayMatch ? dayMatch[1] : '';
    const timeSpec = dayMatch ? dayMatch[2] : clause;
    const days = expandDaySpec(daySpec);
    const lower = timeSpec.toLowerCase();
    const ranges = parseTimeRanges(timeSpec);

    if (lower.includes('24/7')) {
      hasRecognizedRule = true;
      if (days.includes(day)) openNow = true;
      continue;
    }
    if (/\b(off|closed)\b/.test(lower) && ranges.length === 0) {
      hasRecognizedRule = true;
      continue;
    }
    if (!ranges.length) { hasUnsupported = true; continue; }
    hasRecognizedRule = true;

    for (const range of ranges) {
      if (days.includes(day)) {
        if (range.end > range.start) {
          if (minute >= range.start && minute < range.end) openNow = true;
        } else if (minute >= range.start || minute < range.end) {
          openNow = true;
        }
      }
      const yesterday = (day + 6) % 7;
      if (range.end < range.start && days.includes(yesterday) && minute < range.end) {
        openNow = true;
      }
    }
  }

  if (hasUnsupported || !hasRecognizedRule) return { state: 'unknown', text: value, is247: false };
  return { state: openNow ? 'open' : 'closed', text: value, is247: false };
}

export function normalizeStation(element) {
  const coords = getStationCoords(element);
  if (!coords) return null;
  const tags = element.tags || {};
  const name = escapeText(tags.name || tags.brand || tags.operator || 'Cây xăng');
  const brand = escapeText(tags.brand || tags.operator || '');
  const hoursRaw = tags.opening_hours || '';
  return {
    id: `${element.type || 'osm'}-${element.id}`,
    osmId: element.id,
    osmType: element.type || 'node',
    name,
    brand,
    operator: escapeText(tags.operator || ''),
    address: buildAddress(tags),
    phone: escapeText(tags.phone || tags['contact:phone'] || ''),
    lat: coords.lat,
    lon: coords.lon,
    openingHoursRaw: hoursRaw,
    openingHours: evaluateOpeningHours(hoursRaw),
    tags
  };
}

export function haversineKm(a, b) {
  if (!a || !b) return null;
  const lat1 = Number(a[0]), lon1 = Number(a[1]);
  const lat2 = Number(b[0]), lon2 = Number(b[1]);
  if (![lat1, lon1, lat2, lon2].every(Number.isFinite)) return null;
  const R = 6371.0088;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const p1 = (lat1 * Math.PI) / 180;
  const p2 = (lat2 * Math.PI) / 180;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function lineLengthKm(lineOrGeo) {
  const coords = lineOrGeo?.geometry?.coordinates || lineOrGeo?.coordinates;
  if (!Array.isArray(coords) || coords.length < 2) return 0;
  let total = 0;
  for (let i = 1; i < coords.length; i++) {
    const a = coords[i - 1], b = coords[i];
    const seg = haversineKm([a[1], a[0]], [b[1], b[0]]);
    if (Number.isFinite(seg)) total += seg;
  }
  return total;
}

export function pointAlongLine(lineOrGeo, targetKm) {
  const coords = lineOrGeo?.geometry?.coordinates || lineOrGeo?.coordinates;
  if (!Array.isArray(coords) || !coords.length) return null;
  if (coords.length === 1 || targetKm <= 0) return coords[0];
  let acc = 0;
  for (let i = 1; i < coords.length; i++) {
    const a = coords[i - 1], b = coords[i];
    const seg = haversineKm([a[1], a[0]], [b[1], b[0]]) || 0;
    if (acc + seg >= targetKm && seg > 0) {
      const t = (targetKm - acc) / seg;
      return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    }
    acc += seg;
  }
  return coords[coords.length - 1];
}

export function distanceKm(a, b) {
  if (!a || !b) return null;
  if (typeof window !== 'undefined' && typeof window.turf?.distance === 'function' && typeof window.turf?.point === 'function') {
    return window.turf.distance(window.turf.point([a[1], a[0]]), window.turf.point([b[1], b[0]]), { units: 'kilometers' });
  }
  return haversineKm(a, b);
}

export function distanceLabel(km) {
  if (!Number.isFinite(km)) return 'Chưa rõ khoảng cách';
  if (km < 1) return `${Math.round(km * 1000)} m`;
  return `${km.toFixed(1)} km`;
}

export function formatSignedDistance(km) {
  if (!Number.isFinite(km)) return '';
  const sign = km >= 0 ? '+' : '-';
  const absKm = Math.abs(km);
  if (absKm < 1) return `${sign}${Math.round(absKm * 1000)} m`;
  return `${sign}${absKm.toFixed(1)} km`;
}

export function formatSignedDuration(minutes) {
  if (!Number.isFinite(minutes)) return '';
  const sign = minutes >= 0 ? '+' : '-';
  const absMin = Math.max(0, Math.round(Math.abs(minutes)));
  if (absMin < 60) return `${sign}${absMin} phút`;
  const h = Math.floor(absMin / 60);
  const m = absMin % 60;
  return `${sign}${h}g${m > 0 ? ` ${m}p` : ''}`;
}

export function detectSideOfRoute(line, progressKm, routeLengthKm, station, offsetKm) {
  if (offsetKm < 0.025) return 'on-road';
  const delta = Math.min(0.03, Math.max(0.005, routeLengthKm / 10));
  const hasAlong = typeof window !== 'undefined' && typeof window.turf?.along === 'function';
  const p1 = hasAlong
    ? window.turf.along(line, Math.max(0, progressKm - delta), { units: 'kilometers' }).geometry.coordinates
    : pointAlongLine(line, Math.max(0, progressKm - delta));
  const p2 = hasAlong
    ? window.turf.along(line, Math.min(routeLengthKm, progressKm + delta), { units: 'kilometers' }).geometry.coordinates
    : pointAlongLine(line, Math.min(routeLengthKm, progressKm + delta));
  if (!p1 || !p2) return 'on-road';
  const cosLat = Math.cos((station.lat * Math.PI) / 180);
  const dx = (p2[0] - p1[0]) * cosLat;
  const dy = p2[1] - p1[1];
  const sx = (station.lon - (p1[0] + p2[0]) / 2) * cosLat;
  const sy = station.lat - (p1[1] + p2[1]) / 2;
  const cross = dx * sy - dy * sx;
  return cross < 0 ? 'right' : 'left';
}

export function sideLabel(side) {
  if (side === 'right') return 'bên phải';
  if (side === 'left') return 'bên trái';
  return 'sát mặt đường';
}

export function formatDetourBadge(station) {
  if (station.detour && Number.isFinite(station.detour.extraDistanceKm) && Number.isFinite(station.detour.extraDurationMin)) {
    const distPart = formatSignedDistance(Math.max(0, station.detour.extraDistanceKm));
    const timePart = formatSignedDuration(Math.max(0, station.detour.extraDurationMin));
    return `Rẽ thêm ${distPart} (${timePart})`;
  }
  return `Lệch ${Math.round((station.routeOffsetKm || 0) * 1000)} m (${sideLabel(station.routeSide)})`;
}

export function statusInfo(station) {
  if (station.openingHours.is247) return { label: 'Mở cửa 24/7', cls: 'status-247', marker: 'open' };
  if (station.openingHours.state === 'open') return { label: 'Đang mở', cls: 'status-open', marker: 'open' };
  if (station.openingHours.state === 'closed') return { label: 'Đã đóng', cls: 'status-closed', marker: 'closed' };
  return { label: 'Chưa rõ giờ', cls: 'status-unknown', marker: 'unknown' };
}

export function pickRecommendedNextStop(stationsList) {
  if (!stationsList.length) return null;
  const topOpen = stationsList.slice(0, DETOUR_TOP_K).filter(s => s.openingHours.state !== 'closed');
  if (topOpen.length) return topOpen[0];

  const ahead = stationsList.filter(s => s.routeProgressKm >= 0.05);
  const pool1 = ahead.length ? ahead : stationsList;
  const notClosed = pool1.filter(s => s.openingHours.state !== 'closed');
  return (notClosed.length ? notClosed : pool1)[0];
}

export function buildBboxQuery(box) {
  const latPad = (box.north - box.south) * 0.15;
  const lonPad = (box.east - box.west) * 0.15;
  const s = Math.max(box.south - latPad, VIETNAM_BOUNDS_COORDS.south).toFixed(4);
  const w = Math.max(box.west - lonPad, VIETNAM_BOUNDS_COORDS.west).toFixed(4);
  const n = Math.min(box.north + latPad, VIETNAM_BOUNDS_COORDS.north).toFixed(4);
  const e = Math.min(box.east + lonPad, VIETNAM_BOUNDS_COORDS.east).toFixed(4);
  return {
    paddedBox: { south: Number(s), west: Number(w), north: Number(n), east: Number(e) },
    query: `[out:json][timeout:15];(node["amenity"="fuel"](${s},${w},${n},${e});way["amenity"="fuel"](${s},${w},${n},${e}););out body center;`
  };
}

export function buildRouteOverpassQueries(line) {
  const coords = line?.geometry?.coordinates || [];
  if (coords.length < 2) return [];

  const pad = 0.008;
  const maxSpan = 0.25;
  const boxes = [];

  let cur = null;
  for (const [lon, lat] of coords) {
    if (!cur) {
      cur = { south: lat, north: lat, west: lon, east: lon };
      continue;
    }
    const nextSouth = Math.min(cur.south, lat);
    const nextNorth = Math.max(cur.north, lat);
    const nextWest = Math.min(cur.west, lon);
    const nextEast = Math.max(cur.east, lon);

    if (nextNorth - nextSouth > maxSpan || nextEast - nextWest > maxSpan) {
      boxes.push(cur);
      cur = { south: lat, north: lat, west: lon, east: lon };
    } else {
      cur.south = nextSouth;
      cur.north = nextNorth;
      cur.west = nextWest;
      cur.east = nextEast;
    }
  }
  if (cur) boxes.push(cur);

  const clauses = [];
  for (const b of boxes) {
    const s = Math.max(b.south - pad, VIETNAM_BOUNDS_COORDS.south).toFixed(4);
    const w = Math.max(b.west - pad, VIETNAM_BOUNDS_COORDS.west).toFixed(4);
    const n = Math.min(b.north + pad, VIETNAM_BOUNDS_COORDS.north).toFixed(4);
    const e = Math.min(b.east + pad, VIETNAM_BOUNDS_COORDS.east).toFixed(4);
    if (Number(s) >= Number(n) || Number(w) >= Number(e)) continue;
    clauses.push(`node["amenity"="fuel"](${s},${w},${n},${e});way["amenity"="fuel"](${s},${w},${n},${e});`);
  }

  const queries = [];
  for (let i = 0; i < clauses.length; i += 4) {
    const batch = clauses.slice(i, i + 4).join('');
    queries.push(`[out:json][timeout:15];(${batch});out body center;`);
  }
  return queries;
}

export function evaluateArrivalStatus(openingHoursRaw, etaMinutes, now = new Date()) {
  if (!openingHoursRaw || !Number.isFinite(etaMinutes) || etaMinutes < 0) return null;
  const arrivalDate = new Date(now.getTime() + etaMinutes * 60000);
  const atArrival = evaluateOpeningHours(openingHoursRaw, arrivalDate);
  if (atArrival.state === 'unknown') return null;

  const hh = String(arrivalDate.getHours()).padStart(2, '0');
  const mm = String(arrivalDate.getMinutes()).padStart(2, '0');
  const clock = `${hh}:${mm}`;

  if (atArrival.state === 'closed') {
    return {
      state: 'closed_on_arrival',
      clock,
      label: `⚠ Đóng cửa lúc bạn tới (~${clock})`
    };
  }

  if (atArrival.is247) {
    return {
      state: 'open_on_arrival',
      clock,
      label: `✓ Mở 24/7 khi tới (~${clock})`
    };
  }

  const bufferDate = new Date(arrivalDate.getTime() + 20 * 60000);
  const after20m = evaluateOpeningHours(openingHoursRaw, bufferDate);
  if (after20m.state === 'closed') {
    return {
      state: 'closing_soon',
      clock,
      label: `⏳ Sắp đóng cửa lúc bạn tới (~${clock})`
    };
  }

  return {
    state: 'open_on_arrival',
    clock,
    label: `✓ Còn mở khi tới (~${clock})`
  };
}

export function estimateStationEtaMin(station, routeDistanceKm, routeDurationMin) {
  if (Number.isFinite(station?.detour?.legToStationMin)) return station.detour.legToStationMin;
  if (Number.isFinite(station?.routeProgressKm) && routeDistanceKm > 0 && routeDurationMin > 0) {
    return (station.routeProgressKm / routeDistanceKm) * routeDurationMin;
  }
  return null;
}

export function pickBestStationInRange(stationsList, rangeKm, routeDistanceKm, routeDurationMin, now = new Date()) {
  if (!Array.isArray(stationsList) || !Number.isFinite(rangeKm) || rangeKm <= 0) return null;
  const reachable = stationsList.filter((s) => Number.isFinite(s.routeProgressKm) && s.routeProgressKm <= rangeKm);
  if (!reachable.length) return null;

  const openReachable = reachable.filter((s) => {
    const eta = estimateStationEtaMin(s, routeDistanceKm, routeDurationMin);
    const arrival = evaluateArrivalStatus(s.openingHoursRaw, eta, now);
    if (arrival) return arrival.state !== 'closed_on_arrival';
    return s.openingHours?.state !== 'closed';
  });

  const pool = openReachable.length ? openReachable : reachable;
  const idealKm = rangeKm * 0.82;
  return [...pool].sort((a, b) => Math.abs(a.routeProgressKm - idealKm) - Math.abs(b.routeProgressKm - idealKm))[0];
}
