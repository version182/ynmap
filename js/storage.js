import { STORAGE_FAV_KEY, STORAGE_HISTORY_KEY, MAX_ROUTE_HISTORY } from './config.js';
import { evaluateOpeningHours } from './geo.js';

function safeRead(key, fallback) {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return parsed ?? fallback;
  } catch (_) {
    return fallback;
  }
}

function safeWrite(key, value) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch (_) {}
}

export function loadFavorites() {
  const data = safeRead(STORAGE_FAV_KEY, {});
  const mapObj = new Map();
  if (data && typeof data === 'object') {
    for (const [id, item] of Object.entries(data)) {
      if (!item || typeof item.lat !== 'number' || typeof item.lon !== 'number') continue;
      mapObj.set(id, {
        ...item,
        id,
        openingHours: evaluateOpeningHours(item.openingHoursRaw || '')
      });
    }
  }
  return mapObj;
}

export function saveFavorites(favoritesMap) {
  const plain = {};
  for (const [id, station] of favoritesMap.entries()) {
    plain[id] = {
      id: station.id,
      osmId: station.osmId,
      osmType: station.osmType,
      name: station.name,
      brand: station.brand,
      operator: station.operator,
      address: station.address,
      phone: station.phone,
      lat: station.lat,
      lon: station.lon,
      openingHoursRaw: station.openingHoursRaw || ''
    };
  }
  safeWrite(STORAGE_FAV_KEY, plain);
}

export function loadRouteHistory() {
  const list = safeRead(STORAGE_HISTORY_KEY, []);
  if (!Array.isArray(list)) return [];
  return list
    .filter(item => item && Number.isFinite(Number(item.lat)) && Number.isFinite(Number(item.lon)) && item.name)
    .slice(0, MAX_ROUTE_HISTORY);
}

export function addRouteHistory(currentList, destination, summary = {}) {
  if (!destination || !Number.isFinite(Number(destination.lat)) || !Number.isFinite(Number(destination.lon))) {
    return currentList;
  }
  const lat = Number(destination.lat);
  const lon = Number(destination.lon);
  const name = String(destination.name || 'Điểm đến').trim();

  const filtered = currentList.filter(item => {
    const sameName = item.name.toLowerCase() === name.toLowerCase();
    const nearSameCoords = Math.abs(item.lat - lat) < 0.001 && Math.abs(item.lon - lon) < 0.001;
    return !(sameName && nearSameCoords);
  });

  filtered.unshift({
    name,
    lat,
    lon,
    distanceKm: Number.isFinite(summary.distanceKm) ? Number(summary.distanceKm) : null,
    durationMin: Number.isFinite(summary.durationMin) ? Number(summary.durationMin) : null,
    visitedAt: Date.now()
  });

  const next = filtered.slice(0, MAX_ROUTE_HISTORY);
  safeWrite(STORAGE_HISTORY_KEY, next);
  return next;
}

export function clearRouteHistoryStorage() {
  safeWrite(STORAGE_HISTORY_KEY, []);
}
