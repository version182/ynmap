import {validatePin} from './schedule.js?v=9140';
import {
  STORAGE_FAV_KEY,
  STORAGE_HISTORY_KEY,
  STORAGE_PLACES_KEY,
  STORAGE_NOTES_KEY,
  STORAGE_THEME_KEY,
  STORAGE_CUSTOM_HAZARDS_KEY,
  MAX_ROUTE_HISTORY
} from './config.js';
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
    .filter((item) => item && Number.isFinite(Number(item.lat)) && Number.isFinite(Number(item.lon)) && item.name)
    .slice(0, MAX_ROUTE_HISTORY);
}

export function addRouteHistory(currentList, destination, summary = {}) {
  if (!destination || !Number.isFinite(Number(destination.lat)) || !Number.isFinite(Number(destination.lon))) {
    return currentList;
  }
  const lat = Number(destination.lat);
  const lon = Number(destination.lon);
  const name = String(destination.name || 'Điểm đến').trim();

  const filtered = currentList.filter((item) => {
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

export function loadSavedPlaces() {
  const data = safeRead(STORAGE_PLACES_KEY, {});
  return {
    home: data?.home && Number.isFinite(Number(data.home.lat)) && Number.isFinite(Number(data.home.lon)) ? data.home : null,
    work: data?.work && Number.isFinite(Number(data.work.lat)) && Number.isFinite(Number(data.work.lon)) ? data.work : null
  };
}

export function saveSavedPlace(slot, place) {
  const current = loadSavedPlaces();
  current[slot] = place
    ? { name: String(place.name || (slot === 'home' ? 'Nhà' : 'Công ty')).trim(), lat: Number(place.lat), lon: Number(place.lon) }
    : null;
  safeWrite(STORAGE_PLACES_KEY, current);
  return current;
}

export function loadStationNotes() {
  const data = safeRead(STORAGE_NOTES_KEY, {});
  return data && typeof data === 'object' ? data : {};
}

export function saveStationNote(stationId, text) {
  const notes = loadStationNotes();
  const clean = String(text || '').trim().slice(0, 240);
  if (clean) notes[stationId] = clean;
  else delete notes[stationId];
  safeWrite(STORAGE_NOTES_KEY, notes);
  return notes;
}

export function loadThemePreference() {
  const raw = safeRead(STORAGE_THEME_KEY, null);
  return ['dark', 'light', 'satellite'].includes(raw) ? raw : null;
}

export function saveThemePreference(theme) {
  safeWrite(STORAGE_THEME_KEY, ['dark', 'light', 'satellite'].includes(theme) ? theme : 'light');
}

export function loadCustomHazards() {
  const list = safeRead(STORAGE_CUSTOM_HAZARDS_KEY, []);
  return Array.isArray(list)
    ? list.filter((h) => h && h.id && Number.isFinite(Number(h.lat)) && Number.isFinite(Number(h.lon)))
    : [];
}

export function addCustomHazard(hazard) {
  const list = loadCustomHazards();
  const item = {
    rule:validatePin(hazard),
    id: hazard.id || `custom-${Date.now()}`,
    type: hazard.type || 'speed_camera',
    icon: hazard.icon || '📷',
    label: hazard.label || 'Camera tốc độ (bạn ghim)',
    speech: hazard.speech || 'Phía trước có điểm camera tốc độ bạn đã ghim.',
    alertMeters: Number(hazard.alertMeters) || 320,
    speedLimit: hazard.speedLimit!=null&&Number.isFinite(Number(hazard.speedLimit)) ? Number(hazard.speedLimit) : null,
    lat: Number(hazard.lat),
    lon: Number(hazard.lon),
    custom: true
  };
  list.push(item);
  safeWrite(STORAGE_CUSTOM_HAZARDS_KEY, list);
  return list;
}

export function deleteCustomHazard(id) {
  const next = loadCustomHazards().filter((h) => h.id !== id);
  safeWrite(STORAGE_CUSTOM_HAZARDS_KEY, next);
  return next;
}

export function exportUserBackup() {
  return {
    version: 'ynmap-v7.0',
    exportedAt: new Date().toISOString(),
    favorites: safeRead(STORAGE_FAV_KEY, {}),
    places: loadSavedPlaces(),
    notes: loadStationNotes(),
    customHazards: loadCustomHazards(),
    history: loadRouteHistory()
  };
}

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const ALLOWED_HAZARD_TYPES = new Set(['speed_camera', 'level_crossing', 'traffic_signals', 'bump', 'maxspeed','traffic_camera','ban','warning','mandatory','info','yield','stop','sign']);

export function sanitizeBackupPayload(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error('Tệp sao lưu không hợp lệ');
  }
  const clean = {};

  if (payload.favorites && typeof payload.favorites === 'object' && !Array.isArray(payload.favorites)) {
    const favs = {};
    for (const [k, v] of Object.entries(payload.favorites).slice(0, 500)) {
      if (FORBIDDEN_KEYS.has(k) || !v || typeof v !== 'object') continue;
      if (!Number.isFinite(Number(v.lat)) || !Number.isFinite(Number(v.lon))) continue;
      favs[String(k).slice(0, 80)] = {
        id: String(v.id || k).slice(0, 80),
        name: String(v.name || 'Cây xăng').slice(0, 140),
        address: String(v.address || '').slice(0, 220),
        brand: String(v.brand || '').slice(0, 80),
        lat: Number(v.lat),
        lon: Number(v.lon)
      };
    }
    clean.favorites = favs;
  }

  if (payload.places && typeof payload.places === 'object' && !Array.isArray(payload.places)) {
    const places = {};
    for (const slot of ['home', 'work']) {
      const p = payload.places[slot];
      if (p && typeof p === 'object' && Number.isFinite(Number(p.lat)) && Number.isFinite(Number(p.lon))) {
        places[slot] = { name: String(p.name || slot).slice(0, 100), lat: Number(p.lat), lon: Number(p.lon) };
      }
    }
    clean.places = places;
  }

  if (payload.notes && typeof payload.notes === 'object' && !Array.isArray(payload.notes)) {
    const notes = {};
    for (const [k, v] of Object.entries(payload.notes).slice(0, 500)) {
      if (FORBIDDEN_KEYS.has(k)) continue;
      const text = String(v || '').trim().slice(0, 240);
      if (text) notes[String(k).slice(0, 80)] = text;
    }
    clean.notes = notes;
  }

  if (Array.isArray(payload.customHazards)) {
    clean.customHazards = payload.customHazards
      .filter((h) => h && typeof h === 'object' && Number.isFinite(Number(h.lat)) && Number.isFinite(Number(h.lon)))
      .slice(0, 200)
      .map((h, i) => ({
        rule:validatePin(h),
        id: String(h.id || `custom-${i}`).slice(0, 80),
        type: ALLOWED_HAZARD_TYPES.has(h.type) ? h.type : 'speed_camera',
        icon: String(h.icon || '📷').slice(0, 4),
        label: String(h.label || 'Camera tốc độ (bạn ghim)').slice(0, 120),
        speech: String(h.speech || 'Phía trước có điểm cảnh báo bạn đã ghim.').slice(0, 180),
        alertMeters: Math.max(50, Math.min(1000, Number(h.alertMeters) || 320)),
        speedLimit: h.speedLimit!=null && Number.isFinite(Number(h.speedLimit)) ? Math.max(10, Math.min(140, Number(h.speedLimit))) : null,
        lat: Number(h.lat),
        lon: Number(h.lon),
        custom: true
      }));
  }

  if (Array.isArray(payload.history)) {
    clean.history = payload.history
      .filter((item) => item && typeof item === 'object' && Number.isFinite(Number(item.lat)) && Number.isFinite(Number(item.lon)))
      .slice(0, 30)
      .map((item) => ({
        name: String(item.name || '').slice(0, 140),
        display_name: String(item.display_name || item.name || '').slice(0, 220),
        lat: Number(item.lat),
        lon: Number(item.lon),
        distanceKm: Number.isFinite(Number(item.distanceKm)) ? Number(item.distanceKm) : 0,
        durationMin: Number.isFinite(Number(item.durationMin)) ? Number(item.durationMin) : 0,
        savedAt: Number(item.savedAt) || Date.now()
      }));
  }

  return clean;
}

export function importUserBackup(payload) {
  const clean = sanitizeBackupPayload(payload);
  if (clean.favorites) safeWrite(STORAGE_FAV_KEY, clean.favorites);
  if (clean.places) safeWrite(STORAGE_PLACES_KEY, clean.places);
  if (clean.notes) safeWrite(STORAGE_NOTES_KEY, clean.notes);
  if (clean.customHazards) safeWrite(STORAGE_CUSTOM_HAZARDS_KEY, clean.customHazards);
  if (clean.history) safeWrite(STORAGE_HISTORY_KEY, clean.history);
}
