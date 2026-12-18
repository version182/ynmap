import {installDirections} from "./directions.js";
import {setupDrive} from './drive.js?v=9170';
import {openProfile} from './profile.js?v=9170';
import {nationalRules,checkedChoices} from './restrictions.js?v=9170';
import {configurePin,headings,vietnamese,active} from './schedule.js?v=9170';
import {openSignBook} from './sign-book.js?v=9170';
import {installImagery} from './imagery.js?v=9170';
import {navPoints,inView,describe,ringTurns,groupSignals} from './nearby.js?v=9170';
import {catalog,pinSelector,signSvg} from './road-types.js?v=9170';
import {driveTime,uniqueRoutes,alternatives,renderChoices} from './routes.js?v=9170';
import { alongRoute, numbered } from './corridor.js?v=9170';
import { getSnapshot } from './stations.js?v=9170';
import { routePainter } from './guidance.js?v=9170';
import { NavigationController } from './navigation.js?v=9170';
import { parseDirectLocationInput } from './places.js?v=9170';
import {
  roadSnapshot, fetchRouteHazards,
  filterHazardsAlongRoute,
  buildShareRouteUrl,
  parseSharedRouteParams
} from './hazards.js?v=9170';
import {
  DEFAULT_CENTER,
  VIETNAM_BOUNDS_COORDS,
  MIN_STATION_ZOOM,
  ROUTE_BUFFER_KM,
  MAX_ROUTE_HISTORY,
  MAP_STYLE_LIGHT,
  MAP_STYLE_DARK,
  FUEL_ICON
} from './config.js?v=9170';
import {
  evaluateOpeningHours,
  evaluateArrivalStatus,
  estimateStationEtaMin,
  pickBestStationInRange,
  distanceKm,
  lineLengthKm,
  distanceLabel,
  formatSignedDistance,
  formatSignedDuration,
  sideLabel,
  formatDetourBadge,
  statusInfo,
  pickRecommendedNextStop,
  buildBboxQuery,
  buildRouteOverpassQueries
} from './geo.js?v=9170';
import {
  parseOverpassElements,
  isAreaCached,
  recordCachedArea,
  getCachedStationsInBox,
  queryOverpass,
  fetchOsrmLeg,
  chooseTrip,
  compareTrips,
  computeStationDetour,
  enrichTopStationsWithDetour,
  searchPlacesApi
} from './api.js?v=9170';
import {
  loadFavorites,
  saveFavorites,
  loadRouteHistory,
  addRouteHistory,
  clearRouteHistoryStorage,
  loadSavedPlaces,
  saveSavedPlace,
  loadStationNotes,
  saveStationNote,
  loadThemePreference,
  saveThemePreference,
  loadCustomHazards,
  addCustomHazard,
  deleteCustomHazard,
  exportUserBackup,
  importUserBackup
} from './storage.js?v=9170';

const $ = (id) => document.getElementById(id);

const VIETNAM_BOUNDS_ARR = [
  [VIETNAM_BOUNDS_COORDS.west, VIETNAM_BOUNDS_COORDS.south],
  [VIETNAM_BOUNDS_COORDS.east, VIETNAM_BOUNDS_COORDS.north]
];

function isInVietnamLatLon(lat, lon) {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lon) &&
    lat >= VIETNAM_BOUNDS_COORDS.south &&
    lat <= VIETNAM_BOUNDS_COORDS.north &&
    lon >= VIETNAM_BOUNDS_COORDS.west &&
    lon <= VIETNAM_BOUNDS_COORDS.east
  );
}

const FALLBACK_OSM_STYLE = {
  version: 8,
  sources: {
    osm: {
      type: 'raster',
      tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
      tileSize: 256,
      attribution: '&copy; OpenStreetMap contributors'
    }
  },
  layers: [{ id: 'osm-tiles', type: 'raster', source: 'osm' }]
};

installImagery(maplibregl);
const SATELLITE_STYLE = {
  version: 8,
  sources: {
    sat: {
      type: 'raster',
      tiles: ['ynsat://image/{z}/{y}/{x}'], maxzoom: 18,
      tileSize: 256,
      attribution: '&copy; Esri World Imagery · &copy; OpenStreetMap contributors'
    },
    labels: {
      type: 'raster',
      tiles: ['ynsat://labels/{z}/{y}/{x}'], maxzoom: 17,
      tileSize: 256
    }
  },
  layers: [
    { id: 'sat-tiles', type: 'raster', source: 'sat' },
    { id: 'sat-roads', type: 'raster', source: 'labels', paint: { 'raster-opacity': 0.85 } }
  ]
};

// ===== CHẾ ĐỘ BẢN ĐỒ: SÁNG / TỐI / VỆ TINH =====
const savedTheme = loadThemePreference();
const currentHour = new Date().getHours();
let mapTheme = savedTheme === 'dark' ? 'dark' : 'light';
let styleFallbackUsed = false;

function getMapStyleForTheme(theme) {
  if (theme === 'dark') return MAP_STYLE_DARK;
  if (theme === 'satellite') return SATELLITE_STYLE;
  return MAP_STYLE_LIGHT;
}

function syncThemeUI() {
  const darkUi = mapTheme === 'dark' || mapTheme === 'satellite';
  document.body.classList.toggle('dark-theme', darkUi);
  const btn = $('btn-theme-toggle');
  if (btn) {
    btn.textContent = mapTheme === 'light' ? '🌙' : mapTheme === 'dark' ? '🛰️' : '☀️';
    btn.title = mapTheme === 'light' ? 'Đang xem Sáng · bấm chuyển Tối' : mapTheme === 'dark' ? 'Đang xem Tối · bấm chuyển Vệ tinh' : 'Đang xem Vệ tinh · bấm chuyển Sáng';
  }
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) metaTheme.setAttribute('content', darkUi ? '#0f172a' : '#2563eb');
}
syncThemeUI();

// ===== KHỞI TẠO BẢN ĐỒ MAPLIBRE GL JS =====
const map = new maplibregl.Map({
  container: 'map',
  style: getMapStyleForTheme(mapTheme),
  center: [DEFAULT_CENTER[1], DEFAULT_CENTER[0]],
  zoom: 5.4,
  minZoom: 4.5,
  maxZoom: 19,
  maxPitch: 0, touchPitch: false,
  maxBounds: VIETNAM_BOUNDS_ARR,
  attributionControl: true
});

map.on('error', (e) => {
  if (!styleFallbackUsed && e?.error?.message && /style|openfreemap|fetch/i.test(e.error.message)) {
    styleFallbackUsed = true;
    map.setStyle(FALLBACK_OSM_STYLE);
  }
});

// ===== LỚP VẼ NHÁNH ĐƯỜNG TỚI CÂY XĂNG (WEBGL VECTOR) =====
const BRANCH_SOURCE_ID = 'ynmap-route-branch';
let currentBranchGeo = null;
let currentBranchDashed = false;

function applyBranchLayer() {
  if (!map.isStyleLoaded()) return;
  const data = currentBranchGeo
    ? { type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: currentBranchGeo }] }
    : { type: 'FeatureCollection', features: [] };

  const existing = map.getSource(BRANCH_SOURCE_ID);
  if (existing) {
    existing.setData(data);
    if (map.getLayer('ynmap-branch-fill')) {
      map.setPaintProperty('ynmap-branch-fill', 'line-dasharray', currentBranchDashed ? [2.2, 2.2] : [1, 0]);
    }
    return;
  }

  map.addSource(BRANCH_SOURCE_ID, { type: 'geojson', data });
  map.addLayer({
    id: 'ynmap-branch-casing',
    type: 'line',
    source: BRANCH_SOURCE_ID,
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': '#ffffff', 'line-width': 9, 'line-opacity': 0.9 }
  });
  map.addLayer({
    id: 'ynmap-branch-fill',
    type: 'line',
    source: BRANCH_SOURCE_ID,
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: {
      'line-color': '#ea580c',
      'line-width': 5,
      'line-opacity': 0.96,
      'line-dasharray': currentBranchDashed ? [2.2, 2.2] : [1, 0]
    }
  });
}

map.on('style.load', applyBranchLayer);

function setBranchGeometry(geometry, { dashed = false } = {}) {
  currentBranchGeo = geometry || null;
  currentBranchDashed = dashed;
  applyBranchLayer();
}

// ===== TRẠNG THÁI ỨNG DỤNG =====
let userPos = null;
let userMarker = null;
let destinationMarker = null;
let activeContextPopup = null;
let currentRouteGeometry = null;
function selectRoute(index){
  const route=currentRoute;
  if(!route?.choices[index]||getActiveStopStation()||document.body.classList.contains('nav-active'))return;
  if(route.selected===route.choices[index])return fitTrip();
  triggerHaptic(12);
  findGasAlongRoute(route.destination,route,index);
}
const paintRoute = routePainter(map,{onSelectAlternative:selectRoute});
let stationMarkers = [];
let hazardMarkers = [];
let routeHazards = [];
let showHazards = true;
let hazardsController = null;

let stations = [];
let visibleStations = [];
let selectedStationId = null;
let selectedStopStationId = null;
let currentFilter = 'all';
let currentRoute = null;
let routeMode = false;
let routeFailed=false;
let lastLoadError = null;
let fuelRangeKm = null;
let bestRangeStationId = null;

const favoriteStationsMap = loadFavorites();
let routeHistoryList = loadRouteHistory();
let savedPlaces = loadSavedPlaces();
let stationNotes = loadStationNotes();
let customHazards = loadCustomHazards();

let bboxTimer = null;
let searchTimer = null;
let toastTimer = null;
let bboxController = null;
let routeController = null;
let searchController = null;
let detourController = null;
let bboxRequestId = 0;
let searchRequestId = 0;
let routeRequestId = 0;
let detourRequestId = 0;

function setMapStatus(message, state = 'idle') {
  $('status-text').textContent = message;
  $('status-dot').className = 'status-dot' + (state === 'loading' ? ' loading' : state === 'ok' ? ' ok' : state === 'error' ? ' error' : '');
}

function showToast(message) {
  const toast = $('toast');
  toast.textContent = message;
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), 3400);
}

function setBusy(button, busy, busyText) {
  if (!button) return;
  if (busy) {
    if (!button.dataset.originalText) button.dataset.originalText = button.textContent;
    button.textContent = busyText || 'Đang xử lý...';
    button.disabled = true;
  } else {
    if (button.dataset.originalText) button.textContent = button.dataset.originalText;
    delete button.dataset.originalText;
    button.disabled = false;
  }
}

function getReferencePosition() {
  if (userPos) return userPos;
  if (map.getZoom() >= 11) {
    const center = map.getCenter();
    if (isInVietnamLatLon(center.lat, center.lng)) return [center.lat, center.lng];
  }
  return DEFAULT_CENTER;
}

function updateStationDistances() {
  const origin = getReferencePosition();
  stations.forEach((station) => {
    station.distance = distanceKm(origin, [station.lat, station.lon]);
  });
}

function clampBoundsToVietnam(bounds) {
  const south = Math.max(bounds.getSouth(), VIETNAM_BOUNDS_COORDS.south);
  const west = Math.max(bounds.getWest(), VIETNAM_BOUNDS_COORDS.west);
  const north = Math.min(bounds.getNorth(), VIETNAM_BOUNDS_COORDS.north);
  const east = Math.min(bounds.getEast(), VIETNAM_BOUNDS_COORDS.east);
  if (south >= north || west >= east) return null;
  return { south, west, north, east };
}

// ===== YÊU THÍCH, ĐỊA ĐIỂM QUEN & GHI CHÚ =====
function isFavoriteStation(stationId) {
  return favoriteStationsMap.has(stationId);
}

function syncFavoriteButtonUI(station) {
  const btn = $('btn-toggle-fav');
  if (!btn || !station) return;
  const fav = isFavoriteStation(station.id);
  btn.classList.toggle('active', fav);
  btn.textContent = fav ? '♥ Đã lưu' : '♡ Lưu';
}

function syncSavedPlacesUI() {
  const homeBtn = $('btn-place-home');
  const workBtn = $('btn-place-work');
  if (homeBtn) homeBtn.textContent = savedPlaces.home ? `🏠 ${savedPlaces.home.name}` : '🏠 Đặt Nhà';
  if (workBtn) workBtn.textContent = savedPlaces.work ? `🏢 ${savedPlaces.work.name}` : '🏢 Đặt Công ty';
}

function refreshFavoriteSourceStations() {
  const ref = getReferencePosition();
  stations = [...favoriteStationsMap.values()].map((s) => ({
    ...s,
    openingHours: evaluateOpeningHours(s.openingHoursRaw || ''),
    distance: distanceKm(ref, [s.lat, s.lon]),
    routeOffsetKm: undefined,
    routeProgressKm: undefined,
    routeSide: undefined,
    detour: null,
    isNextStop: false
  }));
}

function toggleFavoriteStation(station) {
  if (!station) return;
  if (isFavoriteStation(station.id)) {
    favoriteStationsMap.delete(station.id);
    saveFavorites(favoriteStationsMap);
    showToast(`Đã xóa "${station.name}" khỏi trạm yêu thích.`);
  } else {
    favoriteStationsMap.set(station.id, {
      ...station,
      openingHours: evaluateOpeningHours(station.openingHoursRaw || '')
    });
    saveFavorites(favoriteStationsMap);
    showToast(`Đã lưu "${station.name}" vào trạm yêu thích.`);
  }
  syncFavoriteButtonUI(station);
  if (currentFilter === 'favorite' && !routeMode) refreshFavoriteSourceStations();
  renderMarkers();
}

function renderRouteHistorySuggestions() {
  const box = $('suggest-box');
  box.replaceChildren();
  if (!routeHistoryList.length) {
    box.classList.remove('show');
    return;
  }

  const header = document.createElement('div');
  header.className = 'suggest-group-title';
  const titleSpan = document.createElement('span');
  titleSpan.textContent = `Lộ trình gần đây (${routeHistoryList.length}/${MAX_ROUTE_HISTORY})`;
  const clearBtn = document.createElement('button');
  clearBtn.type = 'button';
  clearBtn.className = 'suggest-clear-btn';
  clearBtn.textContent = 'Xóa lịch sử';
  clearBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    routeHistoryList = [];
    clearRouteHistoryStorage();
    box.classList.remove('show');
    showToast('Đã xóa lịch sử lộ trình.');
  });
  header.append(titleSpan, clearBtn);
  box.append(header);

  routeHistoryList.forEach((item) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'suggest-item';
    const icon = document.createElement('span');
    icon.className = 'suggest-pin';
    icon.textContent = '↺';

    const copy = document.createElement('span');
    const main = document.createElement('span');
    main.className = 'suggest-main';
    main.textContent = item.name;

    const sub = document.createElement('span');
    sub.className = 'suggest-sub';
    const meta = [];
    if (Number.isFinite(item.distanceKm)) meta.push(`${item.distanceKm.toFixed(1)} km`);
    if (Number.isFinite(item.durationMin)) meta.push(`~${Math.max(1, Math.round(item.durationMin))} phút`);
    meta.push(`${item.lat.toFixed(4)}, ${item.lon.toFixed(4)}`);
    sub.textContent = meta.join(' · ');

    copy.append(main, sub);
    button.append(icon, copy);
    button.addEventListener('click', () => {
      chooseDestination({ name: item.name, display_name: item.name, lat: item.lat, lon: item.lon });
    });
    box.append(button);
  });

  box.classList.add('show');
}

// ===== VẼ ĐƯỜNG RẼ, TẦM CHẠY & ĐIỂM DỪNG =====
function clearDetourLayer({ abort = true } = {}) {
  if (abort && detourController) {
    detourController.abort();
    detourController = null;
  }
  detourRequestId++;
  setBranchGeometry(null);
}

function fitTrip() {
  if (!currentRouteGeometry?.coordinates?.length) return;
  const bounds = new maplibregl.LngLatBounds();
  for (const coord of currentRouteGeometry.coordinates) bounds.extend(coord);
  if(!getActiveStopStation())for(const alt of currentRoute?.choices||[])
    for(const coord of alt.geometry.coordinates)bounds.extend(coord);
  const mobile = window.matchMedia('(max-width: 700px), (max-width: 940px) and (max-height: 500px) and (pointer: coarse)').matches;
  if(mobile && mobilePanelExpanded)compactMap();
  const panelHeight = document.querySelector('.panel')?.offsetHeight || 64;
  map.fitBounds(bounds, {
    padding: mobile
      ? { top: panelHeight + 18, right: 28, bottom: 72, left: 28 }
      : { top: 72, right: 90, bottom: 72, left: 430 },
    maxZoom: 16,
    duration: 400
  });
}

function updateFuelRangeBanner() {
  const bestBtn = $('btn-range-best');
  if (!routeMode || !currentRoute || !Number.isFinite(fuelRangeKm) || fuelRangeKm <= 0) {
    bestRangeStationId = null;
    if (bestBtn) bestBtn.hidden = true;
    return;
  }
  const best = pickBestStationInRange(stations, fuelRangeKm, currentRoute.distanceKm, currentRoute.durationMin);
  bestRangeStationId = best?.id || null;
  if (best && bestBtn) {
    bestBtn.textContent = `★ Gợi ý #${best.routeNumber} · ${best.routeProgressKm.toFixed(1)} km`;
    bestBtn.hidden = false;
    bestBtn.onclick = () => {
      map.easeTo({ center: [best.lon, best.lat], zoom: Math.max(map.getZoom(), 15), duration: 350 });
      selectStation(best);
    };
  } else if (bestBtn) {
    bestBtn.textContent = `Không có trạm ≤ ${fuelRangeKm} km`;
    bestBtn.hidden = false;
    bestBtn.onclick = null;
  }
}

function showTrip(stop) {
  const d = stop?.detour;
  loadRouteHazards(d?.geometry ? {type:'Feature',properties:{},geometry:d.geometry} : currentRoute.line);
  $('trip-options').hidden=!!d;
  $('route-choice').disabled=!!d;
  currentRouteGeometry = paintRoute(d?.geometry || currentRoute.line.geometry, d?.steps || currentRoute.steps,d?null:alternatives(currentRoute));
  $('remove-stop').hidden = !stop;
  $('road-summary').style.display = stop ? 'none' : '';
  $('route-subtitle').textContent = d
    ? d.viaDistanceKm.toFixed(1) + ' km · ' + Math.max(1, Math.round(d.viaDurationMin)) + ' phút · qua ' + stop.name
    : currentRoute.summary;
  stations = currentRoute.mainStations;
  if (d) {
    const matches = alongRoute(d.geometry.coordinates, currentRoute.candidates, ROUTE_BUFFER_KM);
    const active = matches.find((s) => s.id === stop.id);
    if (active) active.detour = d;
    else matches.push({ ...stop, routeProgressKm: d.legToStationKm });
    stations = numbered(matches.sort((a, b) => a.routeProgressKm - b.routeProgressKm));
    $('route-subtitle').textContent += ' · ' + stations.length + ' trạm';
  }
  resetFilterToAll();
  updateStationDistances();
  updateFuelRangeBanner();
  setMapStatus(stations.length + ' trạm dọc tuyến', 'ok');
  if(!document.body.classList.contains('nav-active'))fitTrip();
}

let routeTarget = null;
$('vehicle-profile').onclick=()=>openProfile($('vehicle').value,()=>{
  showToast('Đã lưu thông số xe và lịch ngày lễ trên thiết bị.');
  if(routeTarget)findGasAlongRoute(routeTarget.destination,{origin:routeTarget.origin});
});
$('vehicle').onchange = () => {
  clearDetourLayer();
  if(!routeTarget && areaVisible)refreshAreaRoads();
  if (routeTarget) findGasAlongRoute(routeTarget.destination, { origin: routeTarget.origin });
  else $('detail-card').classList.remove('show');
};
$('fit-trip').onclick = fitTrip;
$('route-choice').onchange = () => { if (currentRoute) findGasAlongRoute(currentRoute.destination, currentRoute); };
$('remove-stop').onclick = () => toggleStopStation(getActiveStopStation());
$('range-km-input')?.addEventListener('input', (e) => {
  const val = Number(e.target.value);
  fuelRangeKm = Number.isFinite(val) && val > 0 ? val : null;
  updateFuelRangeBanner();
  renderMarkers();
});

function getActiveStopStation() {
  if (!routeMode || !selectedStopStationId) return null;
  return stations.find((s) => s.id === selectedStopStationId) || null;
}

function buildGoogleMapsNavUrl(station) {
  const origin = (routeMode && currentRoute?.origin) || userPos || getReferencePosition();
  const originParam = origin ? `&origin=${encodeURIComponent(`${origin[0]},${origin[1]}`)}` : '';

  if (routeMode && currentRoute?.destination) {
    const dest = currentRoute.destination;
    const stopStation = getActiveStopStation();
    const waypointsParam = stopStation
      ? `&waypoints=${encodeURIComponent(`${stopStation.lat},${stopStation.lon}`)}`
      : '';
    return `https://www.google.com/maps/dir/?api=1${originParam}&destination=${encodeURIComponent(`${dest.lat},${dest.lon}`)}${waypointsParam}&travelmode=${$('vehicle').value === 'scooter' ? 'two-wheeler' : 'driving'}`;
  }

  return `https://www.google.com/maps/dir/?api=1${originParam}&destination=${encodeURIComponent(`${station.lat},${station.lon}`)}&travelmode=${$('vehicle').value === 'scooter' ? 'two-wheeler' : 'driving'}`;
}

function syncStopButtonUI(station) {
  const btn = $('btn-toggle-stop');
  if (!btn) return;
  if (!routeMode || !currentRoute?.destination) {
    btn.style.display = 'none';
    return;
  }
  btn.style.display = 'flex';
  const isStop = Boolean(station && station.id === selectedStopStationId);
  btn.classList.toggle('active', isStop);
  btn.textContent = isStop ? 'Bỏ điểm dừng' : '+ Ghé trạm';
}

async function toggleStopStation(station) {
  if (!routeMode || !station) return;
  clearDetourLayer();
  const req = detourRequestId;
  const next = station.id === selectedStopStationId ? null : station;
  if (next && !next.detour) {
    const ctrl = detourController = new AbortController();
    const { origin, destination } = currentRoute;
    showToast('Đang tính tuyến ghé trạm…');
    try {
      const trip = await computeStationDetour(next, origin, [destination.lat, destination.lon], currentRoute, ctrl.signal);
      if (req !== detourRequestId) return;
      next.detour = trip;
    } catch {
      if (req === detourRequestId) showToast('Không tính được đường ghé trạm. Giữ nguyên tuyến hiện tại.');
      return;
    }
  }
  selectedStopStationId = next?.id || null;
  showTrip(next);
  closeDetail();
  showToast(next ? 'Đã thêm điểm dừng tại ' + next.name : 'Đã trở về tuyến chính');
}

// ===== LỌC & RENDER DANH SÁCH / MARKER =====
function resetFilterToAll() {
  currentFilter = 'all';
  document.querySelectorAll('.chip').forEach((chip) => {
    chip.classList.toggle('active', chip.dataset.filter === 'all');
  });
}

function stationMatchesFilter(station) {
  if (currentFilter === 'right') return !routeMode || station.routeSide === 'right';
  if (currentFilter === 'open') return station.openingHours.state === 'open';
  if (currentFilter === 'closed') return station.openingHours.state === 'closed';
  if (currentFilter === '247') return station.openingHours.is247;
  if (currentFilter === 'pvoil') return /pv[ .-]*oil/i.test([station.brand, station.operator, station.name].join(' '));
  if (currentFilter === 'saigon') return /s[aà]i\s*g[oò]n\s*petro/i.test([station.brand, station.operator, station.name].join(' '));
  if (currentFilter === 'petrolimex') return /petrolimex/i.test(`${station.brand} ${station.operator} ${station.name}`);
  if (currentFilter === 'favorite') return isFavoriteStation(station.id);
  return true;
}

function filteredAndSortedStations() {
  const result = stations.filter(stationMatchesFilter);
  if ($('sort-select').value === 'name') {
    result.sort((a, b) => a.name.localeCompare(b.name, 'vi'));
  } else if (routeMode) {
    result.sort((a, b) => (a.routeProgressKm ?? Infinity) - (b.routeProgressKm ?? Infinity));
  } else {
    result.sort((a, b) => (a.distance ?? Infinity) - (b.distance ?? Infinity));
  }
  return result;
}

function updateCounts() {
  visibleStations = filteredAndSortedStations();
  const total = stations.length;
  const shown = visibleStations.length;
  $('filter-section').style.display = '';
  $('sort-select').style.display = '';

  if (routeMode) {
    $('list-title').textContent = 'Cây xăng dọc lộ trình';
    if (lastLoadError && !total) {
      $('result-count').textContent = 'Lỗi tải dữ liệu trên tuyến';
    } else {
      $('result-count').textContent = total
        ? (shown === total ? `${total} trạm sát tuyến (≤ ${Math.round(ROUTE_BUFFER_KM * 1000)} m)` : `${shown}/${total} trạm phù hợp trên tuyến`)
        : 'Không có trạm phù hợp trên tuyến';
    }
  } else if (currentFilter === 'favorite') {
    $('list-title').textContent = 'Trạm xăng yêu thích';
    $('result-count').textContent = `${shown} trạm đã lưu`;
  } else {
    $('list-title').textContent = routeFailed?'Tìm đường':'Danh sách cây xăng';
    if (lastLoadError && !total) {
      $('result-count').textContent = routeFailed?'Lỗi dịch vụ chỉ đường':'Lỗi tải dữ liệu';
    } else {
      $('result-count').textContent = total === shown ? `${total} trạm được tìm thấy` : `${shown}/${total} trạm phù hợp`;
    }
  }
  syncMobilePanelToggle();
}

function createStationRow(station) {
  const outOfRange = Boolean(routeMode && fuelRangeKm && Number.isFinite(station.routeProgressKm) && station.routeProgressKm > fuelRangeKm);
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'station-row' + (station.id === selectedStationId ? ' selected' : '') + (outOfRange ? ' out-of-range' : '');

  const status = statusInfo(station);
  const symbol = document.createElement('span');
  const isPetrolimex = /petrolimex/i.test(`${station.brand} ${station.operator} ${station.name}`);
  symbol.className = `station-symbol${isPetrolimex ? ' petrol' : status.marker === 'closed' ? ' closed' : status.marker === 'unknown' ? ' unknown' : ''}`;
  symbol.innerHTML = FUEL_ICON;
  if (routeMode) symbol.textContent = station.routeNumber;

  const copy = document.createElement('span');
  copy.className = 'station-copy';
  const name = document.createElement('span');
  name.className = 'station-name';
  const isStop = routeMode && station.id === selectedStopStationId;
  const favMark = isFavoriteStation(station.id) ? '♥ ' : '';
  const noteMark = stationNotes[station.id] ? '📝 ' : '';
  name.textContent = isStop ? `★ ${favMark}${noteMark}${station.name}` : `${favMark}${noteMark}${station.name}`;

  const address = document.createElement('span');
  address.className = 'station-address';
  address.textContent = stationNotes[station.id] ? `${stationNotes[station.id]} · ${station.address}` : station.address;

  const meta = document.createElement('span');
  meta.className = 'station-meta';
  const pill = document.createElement('span');
  pill.className = `status-pill ${status.cls}`;
  pill.textContent = status.label;
  meta.append(pill);

  if (isStop) {
    const stopTag = document.createElement('span');
    stopTag.className = 'status-pill status-247';
    stopTag.textContent = 'Điểm dừng';
    meta.append(stopTag);
  }

  if (routeMode && currentRoute) {
    const etaMin = estimateStationEtaMin(station, currentRoute.distanceKm, currentRoute.durationMin);
    const arrival = evaluateArrivalStatus(station.openingHoursRaw, etaMin);
    if (arrival && (arrival.state === 'closed_on_arrival' || arrival.state === 'closing_soon')) {
      const warn = document.createElement('span');
      warn.className = `status-pill ${arrival.state === 'closed_on_arrival' ? 'status-closed' : 'status-warn'}`;
      warn.textContent = arrival.label;
      meta.append(warn);
    }
    if (fuelRangeKm && Number.isFinite(station.routeProgressKm) && station.routeProgressKm <= fuelRangeKm) {
      const rTag = document.createElement('span');
      rTag.className = 'status-pill status-range';
      rTag.textContent = station.id === bestRangeStationId ? '★ Gợi ý đổ xăng' : 'Trong tầm';
      meta.append(rTag);
    }
  }

  const distance = document.createElement('span');
  distance.className = 'station-distance';
  distance.textContent = routeMode && Number.isFinite(station.routeProgressKm)
    ? `Dọc tuyến ${distanceLabel(station.routeProgressKm)} · ${formatDetourBadge(station)}`
    : distanceLabel(station.distance);

  meta.append(distance);
  copy.append(name, address, meta);
  button.append(symbol, copy);
  button.addEventListener('click', () => {
    map.easeTo({ center: [station.lon, station.lat], zoom: Math.max(map.getZoom(), 15), duration: 350 });
    selectStation(station);
  });

  const rowWrap = document.createElement('div');
  rowWrap.className = 'station-row-wrap' + (station.id === selectedStationId ? ' selected' : '');
  const quickBtn = document.createElement('button');
  quickBtn.type = 'button';
  quickBtn.className = 'station-quick-go' + (isStop ? ' active' : '');
  quickBtn.textContent = routeMode ? (isStop ? '✓' : '+') : '▶';
  quickBtn.title = routeMode ? (isStop ? 'Bỏ điểm dừng ghé' : 'Ghé trạm này dọc tuyến') : 'Dẫn đường tới trạm này ngay';
  quickBtn.setAttribute('aria-label', quickBtn.title);
  quickBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    triggerHaptic(12);
    if (routeMode) {
      toggleStopStation(station);
    } else {
      chooseDestination({ lat: station.lat, lon: station.lon, name: station.name, display_name: station.name });
    }
  });
  rowWrap.append(button, quickBtn);
  return rowWrap;
}

function renderList() {
  updateCounts();
  const list = $('station-list');
  list.replaceChildren();

  if (visibleStations.length === 0) {
    const state = document.createElement('div');
    state.className = 'state-box';
    const icon = document.createElement('div');
    icon.className = 'state-icon';
    icon.textContent = lastLoadError ? '!' : (currentFilter === 'favorite' ? '♡' : (currentFilter === 'all' ? '⌕' : '◌'));

    const title = document.createElement('p');
    title.className = 'state-title';
    const text = document.createElement('p');
    text.className = 'state-text';

    if (lastLoadError) {
      title.textContent = routeFailed?'Chưa tìm được đường':'Không tải được dữ liệu cây xăng';
      text.textContent = `${lastLoadError}. Bấm nút tải lại (↻) ở góc trên để thử lại.`;
    } else if (currentFilter === 'favorite') {
      title.textContent = 'Chưa có trạm xăng yêu thích';
      text.textContent = 'Bấm chọn một cây xăng rồi nhấn "♡ Lưu" để truy cập nhanh sau này.';
    } else if (routeMode) {
      title.textContent = stations.length ? 'Không có trạm khớp bộ lọc trên tuyến' : 'Không tìm thấy cây xăng gần tuyến';
      text.textContent = stations.length ? 'Thử chọn lại bộ lọc "Tất cả" để xem toàn bộ trạm dọc tuyến.' : 'Không có trạm trong phạm vi 500 m quanh tuyến đường này.';
    } else {
      title.textContent = stations.length ? 'Không có trạm phù hợp' : 'Chưa có dữ liệu cây xăng';
      text.textContent = stations.length ? 'Thử đổi bộ lọc hoặc di chuyển bản đồ đến khu vực khác.' : 'Phóng to hơn (mức 12+) hoặc tải lại dữ liệu.';
    }

    state.append(icon, title, text);
    if (lastLoadError) {
      const retryBtn = document.createElement('button');
      retryBtn.type = 'button';
      retryBtn.className = 'state-action-btn';
      retryBtn.textContent = '↻ Thử tải lại';
      retryBtn.onclick = () => {
        triggerHaptic(10);
        if (routeFailed && routeTarget) findGasAlongRoute(routeTarget.destination,routeTarget);
        else if (routeMode && currentRoute) findGasAlongRoute(currentRoute.destination);
        else loadGasStationsInBbox({ force: true });
      };
      state.append(retryBtn);
    } else if (currentFilter !== 'all' && stations.length) {
      const resetBtn = document.createElement('button');
      resetBtn.type = 'button';
      resetBtn.className = 'state-action-btn';
      resetBtn.textContent = 'Xem tất cả trạm';
      resetBtn.onclick = () => {
        triggerHaptic(10);
        resetFilterToAll();
        renderMarkers();
      };
      state.append(resetBtn);
    }
    list.append(state);
    return;
  }

  const fragment = document.createDocumentFragment();
  visibleStations.forEach((station) => fragment.append(createStationRow(station)));
  list.append(fragment);
}

async function previewStationRoute(station) {
  if (!station) return;
  setBranchGeometry(null);
  const isStop = routeMode && station.id === selectedStopStationId;
  if (isStop) return;

  const req = detourRequestId;
  const ctrl = detourController = new AbortController();

  if (routeMode && currentRoute?.line && currentRoute?.destination) {
    if (station.detour?.geometry) {
      setBranchGeometry(station.detour.geometry, { dashed: true });
      return;
    }

    try {
      const { origin, destination } = currentRoute;
      const trip = await computeStationDetour(station, origin, [destination.lat, destination.lon], currentRoute, ctrl.signal);
      if (req !== detourRequestId || selectedStationId !== station.id) return;
      station.detour = trip;
      setBranchGeometry(trip.geometry, { dashed: true });
      const extraDist = formatSignedDistance(Math.max(0, trip.extraDistanceKm));
      const extraTime = formatSignedDuration(Math.max(0, trip.extraDurationMin));
      const legDist = distanceLabel(trip.legToStationKm);
      $('detail-distance').textContent =
        `Cách điểm đi ~${legDist} (mốc tuyến ${distanceLabel(station.routeProgressKm)}) · Rẽ thực tế: ${extraDist}, ${extraTime} (${sideLabel(station.routeSide)}).`;
     } catch (error) {
      if(req===detourRequestId&&!ctrl.signal.aborted){
        clearDetourLayer();
        $('detail-distance').textContent='Chưa xác định được đường ghé trạm. '+error.message;
      }
    }
    return;
  }

  const origin = userPos || getReferencePosition();
  if (!origin) return;
  try {
    const leg = await fetchOsrmLeg(origin, [station.lat, station.lon], ctrl.signal, {
      vehicle: $('vehicle').value,
      includeGeometry: true,
      alternatives: true, preferShorter: $("route-choice").value === "short"
    });
    if (req !== detourRequestId || selectedStationId !== station.id) return;
    if (leg?.geometry) {
      setBranchGeometry(leg.geometry, { dashed: false });
      const mins = Math.max(1, Math.round(leg.durationMin));
      $('detail-distance').textContent =
        `${userPos ? 'Đường từ bạn tới trạm' : 'Đường tới trạm'}: ${leg.distanceKm.toFixed(2)} km · ~${mins} phút`;
    }
  } catch { /* ignore */ }
}

function createStationMarkerElement(station) {
  const info = statusInfo(station);
  const petrol = /petrolimex/i.test(`${station.brand} ${station.operator} ${station.name}`);
  const markerType = petrol ? 'petrol' : info.marker;
  const selected = station.id === selectedStationId ? ' selected' : '';
  const isStop = routeMode && station.id === selectedStopStationId;
  const nextStop = isStop ? ' next-stop stop-selected' : '';
  const outOfRange = routeMode && fuelRangeKm && Number.isFinite(station.routeProgressKm) && station.routeProgressKm > fuelRangeKm ? ' out-of-range' : '';
  const inRangeBest = routeMode && station.id === bestRangeStationId ? ' in-range-best' : '';

  const wrap = document.createElement('div');
  if (routeMode) {
    wrap.className = 'route-pin' + (station.routeNumber > 99 ? ' wide' : '');
    wrap.innerHTML = `<div class="gas-marker ${markerType}${selected}${nextStop}${outOfRange}${inRangeBest}">${station.routeNumber}</div>`;
  } else {
    wrap.innerHTML = `<div class="gas-marker ${markerType}${selected}${nextStop}">${FUEL_ICON}</div>`;
  }
  const noteSuffix = stationNotes[station.id] ? ` · 📝 ${stationNotes[station.id]}` : '';
  wrap.title = (routeMode ? `${station.routeNumber} · ${station.name} · ${distanceLabel(station.routeProgressKm)}` : station.name) + noteSuffix;
  wrap.addEventListener('click', (e) => {
    e.stopPropagation();
    selectStation(station);
  });
  return wrap;
}

function addSingleStationMarker(station) {
  const el = createStationMarkerElement(station);
  const marker = new maplibregl.Marker({ element: el, anchor: 'center' })
    .setLngLat([station.lon, station.lat])
    .addTo(map);
  stationMarkers.push(marker);
}

function renderMarkers() {
  stationMarkers.forEach((m) => m.remove());
  stationMarkers = [];
  visibleStations = filteredAndSortedStations();

  const shouldCluster = routeMode && map.getZoom() < 12.8 && visibleStations.length > 14;
  if (!shouldCluster) {
    visibleStations.forEach(addSingleStationMarker);
    renderList();
    return;
  }

  const radiusPx = 38;
  const clusters = [];

  for (const station of visibleStations) {
    if (station.id === selectedStationId || station.id === selectedStopStationId || station.id === bestRangeStationId) {
      addSingleStationMarker(station);
      continue;
    }
    const pt = map.project([station.lon, station.lat]);
    let target = null;
    for (const c of clusters) {
      if (Math.hypot(pt.x - c.pt.x, pt.y - c.pt.y) <= radiusPx) {
        target = c;
        break;
      }
    }
    if (target) target.items.push(station);
    else clusters.push({ pt, items: [station] });
  }

  for (const cluster of clusters) {
    if (cluster.items.length === 1) {
      addSingleStationMarker(cluster.items[0]);
      continue;
    }
    const avgLat = cluster.items.reduce((s, x) => s + x.lat, 0) / cluster.items.length;
    const avgLon = cluster.items.reduce((s, x) => s + x.lon, 0) / cluster.items.length;
    const el = document.createElement('div');
    el.className = 'station-cluster-pin';
    el.innerHTML = `<div class="station-cluster">${cluster.items.length}</div>`;
    el.title = `${cluster.items.length} trạm xăng gần nhau — bấm để phóng to`;
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      const b = new maplibregl.LngLatBounds();
      cluster.items.forEach((s) => b.extend([s.lon, s.lat]));
      map.fitBounds(b, { padding: 70, maxZoom: 15, duration: 400 });
    });
    const marker = new maplibregl.Marker({ element: el, anchor: 'center' })
      .setLngLat([avgLon, avgLat])
      .addTo(map);
    stationMarkers.push(marker);
  }
  renderList();
}

function selectStation(station) {
  clearDetourLayer();
  selectedStationId = station.id;
  $('detail-name').textContent = station.name;
  $('detail-address').textContent = station.address;
  $('detail-brand').textContent = station.brand ? `Thương hiệu/đơn vị: ${station.brand}` : 'Chưa có thông tin thương hiệu';

  const sources = {
    osm: ['OpenStreetMap', 'https://www.openstreetmap.org/copyright'],
    plx: ['Petrolimex', 'https://www.petrolimex.com.vn/stations.html'],
    pv: ['Bizmap · PVOIL', 'https://bizmap.live/thuong-hieu/pvoil'],
    sg: ['Saigon Petro', 'https://saigonpetro.com.vn/dai-ly-xang-dau']
  };
  const sourceBox = $('detail-source');
  sourceBox.replaceChildren('Nguồn · ');
  for (const key of (station.tags?.source_key || 'osm').split('+')) {
    if (!Object.hasOwn(sources, key)) continue;
    const link = document.createElement('a');
    [link.textContent, link.href] = sources[key];
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    if (sourceBox.childElementCount) sourceBox.append(' + ');
    sourceBox.append(link);
  }
  $('detail-hours').textContent = `Giờ hoạt động: ${station.openingHours.text}`;

  // Cảnh báo giờ mở cửa theo ETA
  const arrivalPill = $('detail-arrival');
  if (arrivalPill) {
    const etaMin = routeMode && currentRoute
      ? estimateStationEtaMin(station, currentRoute.distanceKm, currentRoute.durationMin)
      : null;
    const arrival = etaMin !== null ? evaluateArrivalStatus(station.openingHoursRaw, etaMin) : null;
    if (arrival) {
      arrivalPill.hidden = false;
      arrivalPill.className = `status-pill ${arrival.state === 'closed_on_arrival' ? 'status-closed' : arrival.state === 'closing_soon' ? 'status-warn' : 'status-open'}`;
      arrivalPill.textContent = arrival.label;
    } else {
      arrivalPill.hidden = true;
    }
  }

  if (routeMode && Number.isFinite(station.routeProgressKm)) {
    if (station.detour) {
      const extraDist = formatSignedDistance(Math.max(0, station.detour.extraDistanceKm));
      const extraTime = formatSignedDuration(Math.max(0, station.detour.extraDurationMin));
      const legDist = distanceLabel(station.detour.legToStationKm);
      $('detail-distance').textContent =
        `Cách điểm đi ~${legDist} (mốc tuyến ${distanceLabel(station.routeProgressKm)}) · Rẽ thực tế: ${extraDist}, ${extraTime} (${sideLabel(station.routeSide)}).`;
    } else {
      $('detail-distance').textContent =
        `Dọc tuyến sau ${distanceLabel(station.routeProgressKm)} · cách tim đường ${Math.round((station.routeOffsetKm || 0) * 1000)} m (${sideLabel(station.routeSide)}) · Đang tính đường rẽ...`;
    }
  } else {
    $('detail-distance').textContent = `${userPos ? 'Cách vị trí của bạn' : 'Cách điểm tham chiếu'}: ${distanceLabel(station.distance)}`;
  }

  const isStop = routeMode && station.id === selectedStopStationId;
  const status = statusInfo(station);
  $('detail-status').className = `status-pill ${status.cls}`;
  $('detail-status').textContent = isStop ? `${status.label} · Điểm dừng ghé` : status.label;

  // Nạp ghi chú cá nhân của trạm
  const noteInput = $('detail-note-input');
  if (noteInput) noteInput.value = stationNotes[station.id] || '';

  syncStopButtonUI(station);
  syncFavoriteButtonUI(station);
  const routeStationBtn = $('btn-route-station');
  if (routeStationBtn) routeStationBtn.style.display = routeMode ? 'none' : 'flex';
  $('btn-nav-gmaps').textContent = routeMode && !isStop ? '↗ Google Maps' : '↗ Google Maps';
  $('btn-nav-gmaps').href = buildGoogleMapsNavUrl(station);
  const card = $('detail-card');
  if (card) {
    card.style.transform = '';
    card.scrollTop = 0;
    card.classList.add('show');
  }
  if (typeof mobileQuery !== 'undefined' && mobileQuery.matches) {
    if (typeof mobilePanelExpanded !== 'undefined' && mobilePanelExpanded) {
      mobilePanelExpanded = false;
      syncMobilePanelToggle();
    }
    if (document.activeElement && ['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)) {
      document.activeElement.blur();
    }
    map.easeTo({
      center: [station.lon, station.lat],
      zoom: Math.max(map.getZoom(), 15),
      padding: { top: 115, bottom: Math.min(280, Math.round(window.innerHeight * 0.42)), left: 12, right: 12 },
      duration: 360
    });
  }
  triggerHaptic(10);
  renderMarkers();
  previewStationRoute(station);
}

function closeDetail() {
  selectedStationId = null;
  clearDetourLayer();
  const card = $('detail-card');
  if (card) {
    card.classList.remove('show', 'dragging');
    card.style.transform = '';
  }
  renderMarkers();
}

// ===== TẢI TRẠM THEO KHUNG BẢN ĐỒ =====
async function loadGasStationsInBbox({ force = false } = {}) {
  if ((routeMode || routeTarget) && !force) return;
  routeFailed=false;
  lastLoadError = null;

  if (!routeMode && currentFilter === 'favorite') {
    refreshFavoriteSourceStations();
    renderMarkers();
    setMapStatus(`Đang xem ${stations.length} trạm xăng yêu thích`, 'ok');
    return;
  }

  if (map.getZoom() < MIN_STATION_ZOOM) {
    stations = [];
    renderMarkers();
    setMapStatus(`Phóng to bản đồ (mức ${MIN_STATION_ZOOM}+) để tải cây xăng`, 'idle');
    return;
  }

  const box = clampBoundsToVietnam(map.getBounds());
  if (!box) {
    stations = [];
    renderMarkers();
    setMapStatus('Di chuyển bản đồ vào phạm vi Việt Nam để tìm cây xăng', 'idle');
    return;
  }

  if (!force && isAreaCached(box)) {
    stations = getCachedStationsInBox(box);
    updateStationDistances();
    if (selectedStationId && !stations.some((s) => s.id === selectedStationId)) closeDetail();
    renderMarkers();
    setMapStatus(`Hiển thị ${stations.length} trạm (từ bộ nhớ đệm)`, 'ok');
    return;
  }

  if (bboxController) bboxController.abort();
  const controller = new AbortController();
  bboxController = controller;
  const requestId = ++bboxRequestId;
  setMapStatus('Đang tải cây xăng trong khu vực...', 'loading');

  try {
    const { paddedBox, query } = buildBboxQuery(box);
    const elements = await queryOverpass(query, controller.signal);
    if (requestId !== bboxRequestId || controller.signal.aborted || routeMode || currentFilter === 'favorite') return;

    lastLoadError = null;
    parseOverpassElements(elements);
    recordCachedArea(paddedBox);
    stations = getCachedStationsInBox(box);
    updateStationDistances();
    if (selectedStationId && !stations.some((s) => s.id === selectedStationId)) closeDetail();
    renderMarkers();
    setMapStatus(`Đã tải ${stations.length} trạm trong khu vực`, 'ok');
    if (!stations.length) showToast('Chưa tìm thấy cây xăng tại khu vực này.');
  } catch (error) {
    if (error.name === 'AbortError' || requestId !== bboxRequestId) return;
    lastLoadError = error.message || 'Lỗi kết nối dữ liệu cây xăng';
    setMapStatus('Không tải được dữ liệu cây xăng', 'error');
    showToast(`${lastLoadError}. Thử lại sau ít phút.`);
    renderList();
  }
}

function scheduleBboxLoad(delay = 550) {
  if (routeMode || currentFilter === 'favorite') return;
  clearTimeout(bboxTimer);
  bboxTimer = setTimeout(() => loadGasStationsInBbox(), delay);
}

// ===== GPS =====
function setUserPosition(lat, lon, { recenter = false } = {}) {
  userPos = [lat, lon];
  if (!userMarker) {
    const el = document.createElement('div');
    el.className = 'user-marker';
    el.title = 'Vị trí của bạn';
    userMarker = new maplibregl.Marker({ element: el, anchor: 'center' })
      .setLngLat([lon, lat])
      .addTo(map);
  } else {
    userMarker.setLngLat([lon, lat]);
  }
  if (recenter) map.easeTo({ center: [lon, lat], zoom: 15, duration: 400 });
  updateStationDistances();
  renderMarkers();
}

function requestUserLocation({ recenter = true, silent = false } = {}) {
  if (!navigator.geolocation) {
    if (!silent) showToast('Trình duyệt này không hỗ trợ định vị GPS.');
    return;
  }
  setMapStatus('Đang xác định vị trí của bạn...', 'loading');
  navigator.geolocation.getCurrentPosition(
    (position) => {
      setUserPosition(position.coords.latitude, position.coords.longitude, { recenter });
      setMapStatus('Đã xác định vị trí của bạn', 'ok');
      if (!routeMode) loadGasStationsInBbox();
      if (!silent) showToast('Đã cập nhật vị trí hiện tại.');
    },
    (error) => {
      const messages = {
        1: 'Bạn chưa cấp quyền vị trí. Hãy bật quyền định vị trong trình duyệt.',
        2: 'Không xác định được vị trí. Kiểm tra GPS hoặc kết nối mạng.',
        3: 'Định vị quá thời gian chờ. Hãy thử lại.'
      };
      setMapStatus('Chưa có GPS · đang xem bản đồ Việt Nam', 'idle');
      if (!silent) showToast(messages[error.code] || 'Không thể lấy vị trí hiện tại.');
      if (!stations.length && !routeMode) loadGasStationsInBbox();
    },
    { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 }
  );
}

// ===== TÌM ĐƯỜNG & CÀO TRẠM DỌC TUYẾN =====
function clearRoute({ keepSearchText = false } = {}) {
  navController?.stop({ silent: true });
  routeFailed=false;
  routeTarget = null;
  routeRequestId++;
  setBusy($('btn-search'), false);
  routeMode = false;
  currentRoute = null;
  currentRouteGeometry = null;
  selectedStopStationId = null;
  bestRangeStationId = null;
  lastLoadError = null;
  clearDetourLayer();
  if (routeController) routeController.abort();
  routeController = null;
  paintRoute(null);
  clearRouteHazards();
  if(areaVisible)refreshAreaRoads();
  $('remove-stop').hidden = true;
  if ($('btn-range-best')) $('btn-range-best').hidden = true;
  if (destinationMarker) { destinationMarker.remove(); destinationMarker = null; }
  $('route-banner').classList.remove('show');
  if (!keepSearchText) $('search-input').value = '';
  $('btn-clear').style.display = $('search-input').value ? 'block' : 'none';
  $('suggest-box').classList.remove('show');
  closeDetail();

  if (userPos) map.easeTo({ center: [userPos[1], userPos[0]], zoom: 15, bearing: 0, pitch: 0, duration: 400 });
  else map.fitBounds(VIETNAM_BOUNDS_ARR, { padding: 24, duration: 400 });
  if (bboxController) bboxController.abort();
  loadGasStationsInBbox();
}

function createDestinationMarkerElement(title) {
  const wrap = document.createElement('div');
  wrap.innerHTML = '<div class="destination-marker"><span>●</span></div>';
  wrap.title = title || 'Điểm đến';
  return wrap;
}

async function findGasAlongRoute(destination, previous = null, chosen = -1) {
  // Tính độ dài tuyến luôn hoạt động kể cả khi Turf.js chưa tải hoặc thiếu hàm

  const origin = previous?.origin || getReferencePosition();
  const vehicle = $('vehicle').value;
  routeFailed=false;
  clearTimeout(bboxTimer);
  routeTarget = { origin, destination };
  if (!userPos) {
    showToast('Chưa có GPS: lộ trình tạm tính từ điểm tham chiếu hiện tại. Bật GPS để chính xác hơn.');
  }

  $('route-choice').disabled=false;
  if (routeController) routeController.abort();
  if (bboxController) bboxController.abort();
  clearDetourLayer();

  const controller = new AbortController();
  routeController = controller;
  const requestId = ++routeRequestId;

  resetFilterToAll();
  lastLoadError = null;
  routeMode = false;
  currentRoute = null;
  currentRouteGeometry = null;
  stations = [];
  selectedStationId = null;
  selectedStopStationId = null;

  $("area-roads").setAttribute("aria-pressed","false");
  clearRouteHazards();
  paintRoute(null);
  $('remove-stop').hidden = true;
  if (destinationMarker) { destinationMarker.remove(); destinationMarker = null; }
  $('route-banner').classList.remove('show');
  $('detail-card').classList.remove('show');
  renderMarkers();

  setMapStatus('Đang tính toán lộ trình...', 'loading');
  setBusy($('btn-search'), true, 'Đang tìm...');

  try {
    const choices = (previous?.vehicle===vehicle&&previous?.choices) || uniqueRoutes(await compareTrips(origin, [destination.lat, destination.lon], controller.signal, vehicle,msg=>{if(requestId===routeRequestId)setMapStatus(msg,"loading")}));
    if (requestId !== routeRequestId || controller.signal.aborted) return;
    $('road-summary').style.display = '';
    const picker = $('route-choice');
    picker.disabled=false;
    const short = chooseTrip(choices, true);
    const fast = chooseTrip(choices, false);
    const mainLeg = choices[chosen] || (picker.value !== 'fast' ? short : fast);
    picker.options[0].textContent = 'Ngắn hợp lý · ' + short.distanceKm.toFixed(2) + ' km';
    picker.options[1].textContent = 'Nhanh · ' + Math.max(1, Math.round(fast.durationMin)) + ' phút';
    const line = { type: 'Feature', properties: {}, geometry: mainLeg.geometry };
    const routeLengthKm = (typeof window.turf?.length === 'function') ? window.turf.length(line, { units: 'kilometers' }) : lineLengthKm(line);
    if (!Number.isFinite(routeLengthKm) || routeLengthKm <= 0) {
      throw new Error('Tuyến đường không có dữ liệu tọa độ hợp lệ.');
    }

    const baseRoute = {
      vehicle,
      distanceKm: mainLeg.distanceKm,
      durationMin: mainLeg.durationMin,
      routeLengthKm
    };

    routeHistoryList = addRouteHistory(routeHistoryList, destination, baseRoute);
    routeMode = true;
    currentRoute = { origin, line, destination, choices, ...baseRoute, steps: mainLeg.steps };
    currentRoute.selected=mainLeg;
    renderChoices(currentRoute,selectRoute);
    currentRouteGeometry=paintRoute(line.geometry,mainLeg.steps,alternatives(currentRoute));

    destinationMarker = new maplibregl.Marker({ element: createDestinationMarkerElement(destination.name), anchor: 'bottom' })
      .setLngLat([destination.lon, destination.lat])
      .addTo(map);
    loadRouteHazards(line);

    compactMap();
    const seconds = Math.max(1, Math.round(baseRoute.durationMin * 60));
    const eta = seconds < 600 ? (Math.floor(seconds / 60) + ' phút ' + (seconds % 60) + ' giây') : driveTime(baseRoute.durationMin);
    const distText = (mainLeg.segments ? mainLeg.segments+' chặng · ' : '') + baseRoute.distanceKm.toFixed(2) + ' km · khoảng ' + eta;
    $('route-title').textContent = `Đường đến ${destination.name}`;
    $('route-subtitle').textContent = `${distText} · đang quét trạm xăng dọc tuyến...`;
    $('route-banner').classList.add('show');
    fitTrip();
    setMapStatus('Đang tìm cây xăng bám sát tuyến đường...', 'loading');

    const snapshot = await getSnapshot();
    if (requestId !== routeRequestId || controller.signal.aborted) return;
    const elements = snapshot?.stations || [];
    if (!snapshot) {
      for (const query of buildRouteOverpassQueries(line)) {
        const part = await queryOverpass(query, controller.signal);
        if (requestId !== routeRequestId || controller.signal.aborted) return;
        elements.push(...part);
      }
    }
    const candidates = parseOverpassElements(elements);
    const onRoute = numbered(alongRoute(line.geometry.coordinates, candidates, ROUTE_BUFFER_KM));
    currentRoute.candidates = candidates;
    currentRoute.mainStations = stations = onRoute;
    lastLoadError = null;
    updateStationDistances();
    updateFuelRangeBanner();
    fitTrip();

    const nextStop = pickRecommendedNextStop(stations);
    if (nextStop) {
      $('route-subtitle').textContent = `${distText} · ${onRoute.length} trạm sát tuyến`;
      currentRoute.summary = $('route-subtitle').textContent;
      renderMarkers();
      setMapStatus(`Tìm thấy ${onRoute.length} cây xăng dọc tuyến`, 'ok');
      if (vehicle === 'car'||baseRoute.distanceKm<=125) {
        enrichTopStationsWithDetour(onRoute, origin, destination, baseRoute, controller.signal).then((ranked) => {
          if (requestId !== routeRequestId || controller.signal.aborted || stations !== onRoute) return;
          const best = pickRecommendedNextStop(ranked);
          if (best && best.detour) setMapStatus(onRoute.length + ' trạm · Gợi ý số ' + best.routeNumber + ' · ' + best.name, 'ok');
          renderList();
        }).catch(() => {});
      }
    } else {
      renderMarkers();
      $('route-subtitle').textContent = `${distText} · không có trạm trong phạm vi ${Math.round(ROUTE_BUFFER_KM * 1000)} m`;
      currentRoute.summary = $('route-subtitle').textContent;
      setMapStatus('Không tìm thấy cây xăng sát tuyến đường', 'error');
      showToast('Không tìm thấy cây xăng cách tuyến dưới 500 m.');
    }
  } catch (error) {
    if (error.name === 'AbortError' || requestId !== routeRequestId) return;
    lastLoadError = error.message || 'Lỗi kết nối dữ liệu cây xăng';
    routeFailed=!currentRoute;
    if (!currentRoute) routeMode = false;
    else $('route-subtitle').textContent = `${currentRoute.distanceKm.toFixed(1)} km · lỗi tải trạm xăng (bấm ↻ để thử lại)`;
    setMapStatus(routeFailed?'Không tìm được đường đến điểm đã chọn':'Không thể hoàn tất tìm cây xăng dọc tuyến', 'error');
    showToast(lastLoadError);
    renderMarkers();
  } finally {
    if (requestId === routeRequestId) setBusy($('btn-search'), false);
  }
}

// ===== GỢI Ý, TỌA ĐỘ & LINK GOOGLE MAPS =====
async function searchPlaces(query) {
  if (searchController) searchController.abort();
  const controller = new AbortController();
  searchController = controller;
  const requestId = ++searchRequestId;
  const items = await searchPlacesApi(query, getReferencePosition(), controller.signal);
  if (controller.signal.aborted || requestId !== searchRequestId) return null;
  return items;
}

function renderSuggestions(items) {
  const box = $('suggest-box');
  box.replaceChildren();
  if (!items.length) {
    box.classList.remove('show');
    return;
  }
  items.forEach((item) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'suggest-item';
    const icon = document.createElement('span');
    icon.className = 'suggest-pin';
    icon.textContent = item.direct ? '📍' : '⌖';
    const copy = document.createElement('span');
    const main = document.createElement('span');
    main.className = 'suggest-main';
    main.textContent = item.name || item.display_name?.split(',')[0] || 'Địa điểm';
    const sub = document.createElement('span');
    sub.className = 'suggest-sub';
    sub.textContent = item.display_name || '';
    copy.append(main, sub);
    button.append(icon, copy);
    button.addEventListener('click', () => chooseDestination(item));
    box.append(button);
  });
  box.classList.add('show');
}

async function chooseDestination(item) {
  const lat = Number(item.lat);
  const lon = Number(item.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
    showToast('Địa điểm này không có tọa độ hợp lệ.');
    return;
  }
  if (!isInVietnamLatLon(lat, lon)) {
    showToast('Ứng dụng hiện chỉ hỗ trợ tìm địa điểm trong khu vực Việt Nam.');
    return;
  }
  const name = item.name || item.display_name?.split(',')[0] || 'Điểm đến';
  $('search-input').value = name;
  $('suggest-box').classList.remove('show');
  $('btn-clear').style.display = 'block';
  await findGasAlongRoute({ lat, lon, name });
}

async function submitSearch() {
  const query = $('search-input').value.trim();
  if (query.length < 2) {
    showToast('Nhập tên địa điểm, tọa độ hoặc dán link Google Maps.');
    $('search-input').focus();
    return;
  }
  $('suggest-box').classList.remove('show');
  clearTimeout(searchTimer);

  const direct = parseDirectLocationInput(query);
  if (direct?.shortLink) {
    showToast(direct.error);
    return;
  }
  if (direct && Number.isFinite(direct.lat) && Number.isFinite(direct.lon)) {
    await chooseDestination({ ...direct, display_name: direct.name });
    return;
  }

  try {
    const items = await searchPlaces(query);
    if (!items?.length) throw new Error('Không tìm thấy địa điểm. Thử thêm tên quận/tỉnh hoặc bấm "📍 Chọn bản đồ".');
    await chooseDestination(items[0]);
  } catch (error) {
    if (error.name !== 'AbortError') showToast(error.message || 'Không thể tìm địa điểm.');
  }
}

// ===== SỰ KIỆN GIAO DIỆN =====
$('btn-theme-toggle')?.addEventListener('click', () => {
  mapTheme = mapTheme === 'light' ? 'dark' : mapTheme === 'dark' ? 'satellite' : 'light';
  saveThemePreference(mapTheme);
  syncThemeUI();
  styleFallbackUsed = false;
  map.setStyle(getMapStyleForTheme(mapTheme));
  const msg = mapTheme === 'dark' ? 'Đã bật bản đồ tối đi đêm.' : mapTheme === 'satellite' ? 'Đã chuyển sang bản đồ vệ tinh.' : 'Đã chuyển sang bản đồ sáng.';
  showToast(msg);
});

$('btn-recenter').addEventListener('click', () => {
  if (userPos) {
    map.easeTo({ center: [userPos[1], userPos[0]], zoom: 16, duration: 400 });
    if (!routeMode) loadGasStationsInBbox();
  } else {
    requestUserLocation({ recenter: true });
  }
});
function exposedMap(){
  const rect=document.querySelector('.panel').getBoundingClientRect();
  const mobile=mobileQuery.matches;
  const top=mobile?Math.min(innerHeight*.72,Math.max(0,rect.bottom)):0;
  const left=mobile?0:Math.max(0,rect.right);
  return {top,left};
}
function zoomVisible(delta){
  const {top,left}=exposedMap();
  const around=map.unproject([(innerWidth+left)/2,(innerHeight+top-45)/2]);
  map.zoomTo(map.getZoom()+delta,{around,duration:250});
}
$('btn-zoom-in').addEventListener('click',()=>zoomVisible(1));
$('btn-zoom-out').addEventListener('click',()=>zoomVisible(-1));
$('btn-refresh').addEventListener('click', () => {
  roadSnapshot(true);
  if(!routeMode&&areaVisible)refreshAreaRoads();
  if(routeFailed&&routeTarget)findGasAlongRoute(routeTarget.destination,routeTarget);
  else if (routeMode && currentRoute?.destination) findGasAlongRoute(currentRoute.destination);
  else loadGasStationsInBbox({ force: true });
});
$('btn-close-detail').addEventListener('click', closeDetail);
$('btn-zoom-station').addEventListener('click', () => {
  const station = stations.find((s) => s.id === selectedStationId) || favoriteStationsMap.get(selectedStationId);
  if (station) map.easeTo({ center: [station.lon, station.lat], zoom: 17, duration: 400 });
});
$('btn-route-station')?.addEventListener('click', () => {
  const station = stations.find((s) => s.id === selectedStationId) || favoriteStationsMap.get(selectedStationId);
  if (!station) return;
  closeDetail();
  chooseDestination({ lat: station.lat, lon: station.lon, name: station.name, display_name: station.address || station.name });
});
$('btn-toggle-stop').addEventListener('click', () => {
  const station = stations.find((s) => s.id === selectedStationId);
  if (station) toggleStopStation(station);
});
$('btn-toggle-fav').addEventListener('click', () => {
  const station = stations.find((s) => s.id === selectedStationId) || favoriteStationsMap.get(selectedStationId);
  if (station) toggleFavoriteStation(station);
});
$('btn-clear-route').addEventListener('click', () => clearRoute());

// Ghi chú cá nhân cho cây xăng
document.querySelectorAll('.note-tag').forEach((tagBtn) => {
  tagBtn.addEventListener('click', () => {
    const input = $('detail-note-input');
    if (!input) return;
    const tag = tagBtn.dataset.tag;
    const parts = input.value.split(',').map((s) => s.trim()).filter(Boolean);
    if (!parts.includes(tag)) parts.push(tag);
    input.value = parts.join(', ');
    input.focus();
  });
});
$('btn-save-note')?.addEventListener('click', () => {
  if (!selectedStationId) return;
  const val = $('detail-note-input')?.value || '';
  stationNotes = saveStationNote(selectedStationId, val);
  renderMarkers();
  showToast(val.trim() ? 'Đã lưu ghi chú cho trạm xăng này.' : 'Đã xóa ghi chú trạm xăng.');
});

// Địa điểm quen: Nhà / Công ty
function handleQuickPlaceClick(slot) {
  const saved = savedPlaces[slot];
  if (saved) {
    chooseDestination({ lat: saved.lat, lon: saved.lon, name: saved.name, display_name: saved.name });
  } else {
    setPickOnMapMode(true, slot);
  }
}
$('btn-place-home')?.addEventListener('click', () => handleQuickPlaceClick('home'));
$('btn-place-work')?.addEventListener('click', () => handleQuickPlaceClick('work'));
$('btn-edit-home')?.addEventListener('click', () => setPickOnMapMode(true, 'home'));
$('btn-edit-work')?.addEventListener('click', () => setPickOnMapMode(true, 'work'));
syncSavedPlacesUI();

document.querySelectorAll('.chip').forEach((button) => {
  button.addEventListener('click', () => {
    currentFilter = button.dataset.filter;
    document.querySelectorAll('.chip').forEach((chip) => chip.classList.toggle('active', chip === button));
    if (!routeMode && currentFilter === 'favorite') {
      lastLoadError = null;
      refreshFavoriteSourceStations();
      renderMarkers();
      setMapStatus(`Đang xem ${stations.length} trạm xăng yêu thích`, 'ok');
    } else if (!routeMode) {
      loadGasStationsInBbox();
    } else {
      renderMarkers();
    }
  });
});

$('sort-select').addEventListener('change', renderMarkers);

$('search-input').addEventListener('focus', () => {
  if (!$('search-input').value.trim()) renderRouteHistorySuggestions();
});

$('search-input').addEventListener('input', () => {
  const value = $('search-input').value.trim();
  $('btn-clear').style.display = value ? 'block' : 'none';
  clearTimeout(searchTimer);
  if (searchController) searchController.abort();
  if (!value) {
    renderRouteHistorySuggestions();
    return;
  }

  const direct = parseDirectLocationInput(value);
  if (direct && Number.isFinite(direct.lat) && Number.isFinite(direct.lon)) {
    renderSuggestions([{ ...direct, display_name: `Dẫn đường tới ${direct.lat.toFixed(5)}, ${direct.lon.toFixed(5)}`, direct: true }]);
    return;
  }

  if (value.length < 3) {
    $('suggest-box').classList.remove('show');
    return;
  }
  searchTimer = setTimeout(async () => {
    try {
      const items = await searchPlaces(value);
      if (items) renderSuggestions(items);
    } catch (error) {
      if (error.name !== 'AbortError') $('suggest-box').classList.remove('show');
    }
  }, 400);
});

$('search-input').addEventListener('keydown', (event) => {
  if (event.key === 'Enter') {
    event.preventDefault();
    submitSearch();
  }
  if (event.key === 'Escape') $('suggest-box').classList.remove('show');
});
$('btn-search').addEventListener('click', submitSearch);
$('btn-clear').addEventListener('click', () => {
  if (routeMode || routeTarget) {
    clearRoute();
  } else {
    $('search-input').value = '';
    $('btn-clear').style.display = 'none';
    $('suggest-box').classList.remove('show');
    $('search-input').focus();
  }
});
document.addEventListener('click', (event) => {
  if (!event.target.closest('.search-wrap') && !event.target.closest('.suggest-box')) {
    $('suggest-box').classList.remove('show');
  }
});

map.on('moveend', () => {
  if (!userPos && !routeMode && stations.length) {
    updateStationDistances();
    renderMarkers();
  }
  scheduleBboxLoad();
});
map.on('zoomend', () => {
  if (routeMode) renderMarkers();
  else scheduleBboxLoad(250);
});

// ===== ĐIỀU HƯỚNG TURN-BY-TURN 2D & TỰ TÌM LẠI ĐƯỜNG =====
function getActiveTripForNav() {
  if (!routeMode || !currentRoute) return null;
  const stop = getActiveStopStation();
  const d = stop?.detour;
  if (d?.geometry?.coordinates?.length) {
    return {
      line: { type: 'Feature', properties: {}, geometry: d.geometry },
      steps: d.steps || currentRoute.steps || [],
      distanceKm: d.viaDistanceKm ?? currentRoute.distanceKm,
      durationMin: d.viaDurationMin ?? currentRoute.durationMin,
      destinationName: currentRoute.destination?.name || '',
      vehicle:currentRoute.vehicle, hazards: routeHazards,
      alertStations: stop ? [stop] : []
    };
  }
  const stopStation = getActiveStopStation();
  const rangeStation = bestRangeStationId ? stations.find((s) => s.id === bestRangeStationId) : null;
  const alertStations = [stopStation, rangeStation].filter(Boolean);
  return {
    line: currentRoute.line,
    steps: currentRoute.steps || [],
    distanceKm: currentRoute.distanceKm,
    durationMin: currentRoute.durationMin,
    destinationName: currentRoute.destination?.name || '',
    vehicle:currentRoute.vehicle, hazards: routeHazards,
    alertStations
  };
}

let liveReroute;
async function rerouteDuringNavigation(newOrigin) {
  if (!routeMode || !currentRoute?.destination) return;
  const vehicle = currentRoute.vehicle;
  const target=currentRoute;
  const dest = target.destination;
  const stop = getActiveStopStation();
  liveReroute?.abort();
  const ctrl = liveReroute = new AbortController();

  if (stop) {
    const baseChoices = await compareTrips(newOrigin, [dest.lat, dest.lon], ctrl.signal, vehicle);
    const preferShort = $('route-choice').value !== 'fast';
    const baseMain = chooseTrip(baseChoices, preferShort);
    const baseRoute = { vehicle, distanceKm: baseMain.distanceKm, durationMin: baseMain.durationMin };
    const detour = await computeStationDetour(stop, newOrigin, [dest.lat, dest.lon], baseRoute, ctrl.signal);
    if(ctrl.signal.aborted||target!==currentRoute||getActiveStopStation()!==stop)return;
    currentRoute.origin = newOrigin;
    if(routeTarget)routeTarget.origin=newOrigin;
    currentRoute.choices = uniqueRoutes(baseChoices);
    Object.assign(currentRoute,{selected:baseMain,line:{type:'Feature',geometry:baseMain.geometry,properties:{}},
      steps:baseMain.steps,distanceKm:baseMain.distanceKm,durationMin:baseMain.durationMin,
      summary:baseMain.distanceKm.toFixed(2)+' km · '+Math.round(baseMain.durationMin)+' phút'});
    currentRoute.mainStations=numbered(alongRoute(baseMain.geometry.coordinates,currentRoute.candidates||[],ROUTE_BUFFER_KM));
    renderChoices(currentRoute,selectRoute);
    $('trip-options').hidden=true;
    stop.detour = detour;
    showTrip(stop);
    navController.notifyRouteUpdated();
    return;
  }

  const choices = uniqueRoutes(await compareTrips(newOrigin, [dest.lat, dest.lon], ctrl.signal, vehicle));
  const preferShort = $('route-choice').value !== 'fast';
  const mainLeg = chooseTrip(choices, preferShort);
  const line = { type: 'Feature', properties: {}, geometry: mainLeg.geometry };

  if(ctrl.signal.aborted||target!==currentRoute||getActiveStopStation()!==stop)return;
  currentRoute.origin = newOrigin;
  if(routeTarget)routeTarget.origin=newOrigin;
  currentRoute.choices = choices;
  currentRoute.line = line;
  currentRoute.steps = mainLeg.steps;
  currentRoute.distanceKm = mainLeg.distanceKm;
  currentRoute.durationMin = mainLeg.durationMin;

  loadRouteHazards(line);
  currentRoute.selected=mainLeg;
  renderChoices(currentRoute,selectRoute);
  currentRouteGeometry = paintRoute(line.geometry, mainLeg.steps,alternatives(currentRoute));
  currentRoute.summary=mainLeg.distanceKm.toFixed(2)+' km · '+Math.round(mainLeg.durationMin)+' phút';
  $('route-subtitle').textContent=currentRoute.summary;
  if (currentRoute.candidates?.length) {
    const onRoute = numbered(alongRoute(line.geometry.coordinates, currentRoute.candidates, ROUTE_BUFFER_KM));
    currentRoute.mainStations = stations = onRoute;
    updateFuelRangeBanner();
    renderMarkers();
  }
  navController.notifyRouteUpdated();
}

const navController = new NavigationController({
  map,
  getActiveTrip: getActiveTripForNav,
  onReroute: rerouteDuringNavigation,
  onUserPosition: (lat, lon, fix) => {
    if(fix)checkDirection(fix);
    userPos = [lat, lon];
    if (userMarker) userMarker.setLngLat([lon, lat]);
  },
  onPinCamera: (latLon) => {
    customHazards = addCustomHazard({ lat: latLon[0], lon: latLon[1] });
    if (routeMode && currentRoute?.line) {
      routeHazards = filterHazardsAlongRoute([...customHazards, ...routeHazards.filter((h) => !h.custom)], getActiveTripForNav()?.line, window.turf);
      renderHazardMarkers();
    }
    showToast('Đã ghim điểm camera tốc độ tại vị trí hiện tại!');
  },
  onToast: showToast,
  onStop: () => {
    liveReroute?.abort();
    if (routeMode){displayPoints();fitTrip()}
  }
});

document.addEventListener('yn-speed-ready',()=>navController.refreshAlerts());
$('btn-start-nav')?.addEventListener('click', async () => {
  setPickOnMapMode(false);
  const trip=getActiveTripForNav(),target=currentRoute;
  if(!trip)return;
  const choices=[{geometry:trip.line.geometry,durationMin:trip.durationMin}];
  const index=await nationalRules(choices);
  if(currentRoute!==target||trip.line.geometry!==getActiveTripForNav()?.line.geometry||navController.active)return;
  try{checkedChoices(choices,target.vehicle,index)}
  catch{
    showToast('Tuyến đang chọn có hạn chế. Đang tìm lại đường.');
    if(!getActiveStopStation())findGasAlongRoute(target.destination,{origin:target.origin});
    else showToast('Đường ghé trạm có hạn chế. Hãy đổi trạm hoặc bỏ điểm dừng.');
    return;
  }
  if(!index)showToast('Chưa thể kiểm tra hạn chế đường OSM.');
  navController.start();
  if(navController.active){showHazards=true;renderHazardMarkers()}
});
$('btn-sim-nav')?.addEventListener('click', () => {
  setPickOnMapMode(false);
  navController.startSimulation();
  if(navController.active){showHazards=true;renderHazardMarkers()}
});

// ===== PWA SERVICE WORKER & CÀI ĐẶT ỨNG DỤNG =====
let deferredInstallPrompt = null;
window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  deferredInstallPrompt = event;
  const installBtn = $('btn-install-pwa');
  if (installBtn) installBtn.hidden = false;
});
$('btn-install-pwa')?.addEventListener('click', async () => {
  if (!deferredInstallPrompt) return;
  deferredInstallPrompt.prompt();
  try {
    const choice = await deferredInstallPrompt.userChoice;
    if (choice?.outcome === 'accepted') showToast('Đang cài đặt YNMap lên màn hình chính.');
  } finally {
    deferredInstallPrompt = null;
    $('btn-install-pwa').hidden = true;
  }
});
window.addEventListener('appinstalled', () => {
  deferredInstallPrompt = null;
  if ($('btn-install-pwa')) $('btn-install-pwa').hidden = true;
  showToast('Đã cài đặt YNMap thành ứng dụng!');
});
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}

// ===== THU GỌN / MỞ RỘNG BẢNG TRÊN ĐIỆN THOẠI =====
const mobileQuery = window.matchMedia('(max-width: 700px), (max-width: 940px) and (max-height: 500px) and (pointer: coarse)');
let mobilePanelExpanded = false;

function syncMobilePanelToggle() {
  const panel = document.querySelector('.panel');
  const btn = $('btn-panel-toggle');
  const label = $('panel-toggle-label');
  const arrow = $('panel-toggle-arrow');
  if (!panel || !btn) return;

  const isMobile = mobileQuery.matches;
  panel.classList.toggle('mobile-collapsed', isMobile && !mobilePanelExpanded);
  btn.setAttribute('aria-expanded', String(mobilePanelExpanded));
  btn.setAttribute('aria-label',mobilePanelExpanded?'Thu gọn về bản đồ':'Mở tìm kiếm, tuyến đường, danh sách trạm và bộ lọc');
  if (arrow) arrow.textContent = '▾';
  if (label) {
    const count = visibleStations.length;
    const activeChipText = currentFilter !== 'all'
      ? (document.querySelector(`.chip[data-filter="${currentFilter}"]`)?.textContent?.trim() || '')
      : '';
    const filterTag = activeChipText ? ` · Lọc: ${activeChipText}` : '';
    if (mobilePanelExpanded) {
      label.textContent = count ? `Thu gọn danh sách (${count} trạm)${filterTag}` : `Thu gọn${filterTag}`;
    } else {
      label.textContent = count ? `Xem ${count} trạm${filterTag || ' & bộ lọc'}` : `Mở bộ lọc & danh sách${filterTag}`;
    }
  }
}

$('btn-panel-toggle')?.addEventListener('click', () => {
  mobilePanelExpanded = !mobilePanelExpanded;
  document.querySelector('.panel').scrollTop=0;
  syncMobilePanelToggle();
});
function compactMap(){
  if(!mobileQuery.matches)return;
  if(document.activeElement=== $('search-input')) $('search-input').blur();
  mobilePanelExpanded=false;
  syncMobilePanelToggle();
}
const miniTrip=$('mini-trip');
function renderMiniTrip(){
  miniTrip.firstElementChild.textContent=$('route-title').textContent.replace(/^Đường đến /,'');
  miniTrip.lastElementChild.textContent=$('route-subtitle').textContent.replace(/^\d+ chặng · /,'').replace('khoảng ','').split(' · ').slice(0,2).join(' · ');
}
const summaryObserver=new MutationObserver(renderMiniTrip);
for(const id of ['route-title','route-subtitle'])summaryObserver.observe($(id),{childList:true,subtree:true,characterData:true});
miniTrip.onclick=()=>{
  $('btn-panel-toggle').click();
  $('route-banner').scrollIntoView({block:'start'});
};
document.addEventListener('keydown',event=>{
  if(event.key==='Escape'&&mobilePanelExpanded&&!document.querySelector('dialog[open]')&&event.target!==$('search-input'))compactMap();
});
mobileQuery.addEventListener?.('change', syncMobilePanelToggle);
syncMobilePanelToggle();

// ===== CHỌN VỊ TRÍ TRÊN BẢN ĐỒ LÀM ĐIỂM ĐẾN HOẶC LƯU NHÀ / CÔNG TY =====
let pickOnMapMode = false;
let pickTargetSlot = null; // null | 'home' | 'work'

function setPickOnMapMode(enabled, slot = null) {
  pickOnMapMode = Boolean(enabled);
  pickTargetSlot = pickOnMapMode ? slot : null;
  document.body.classList.toggle('pick-map-mode', pickOnMapMode);
  $('btn-pick-map')?.classList.toggle('active', pickOnMapMode && !pickTargetSlot);
  $('pick-map-bar')?.classList.toggle('show', pickOnMapMode);
  const textEl = $('pick-map-text');
  if (textEl) {
    if (pickTargetSlot === 'home') textEl.textContent = '🏠 Chạm vào bản đồ để lưu vị trí Nhà';
    else if (pickTargetSlot === 'work') textEl.textContent = '🏢 Chạm vào bản đồ để lưu vị trí Công ty';
    else textEl.textContent = '📍 Chạm vị trí bất kỳ trên bản đồ để làm điểm đến';
  }
  if (pickOnMapMode) {
    $('suggest-box')?.classList.remove('show');
    closeDetail();
    if (mobileQuery.matches && mobilePanelExpanded) {
      mobilePanelExpanded = false;
      syncMobilePanelToggle();
    }
  }
}

function handlePickedMapPoint(lngLat) {
  const lat = Number(lngLat.lat);
  const lon = Number(lngLat.lng);
  if (!isInVietnamLatLon(lat, lon)) {
    showToast('Vị trí này nằm ngoài phạm vi Việt Nam.');
    return;
  }
  if (pickTargetSlot) {
    const slot = pickTargetSlot;
    const label = slot === 'home' ? 'Nhà' : 'Công ty';
    savedPlaces = saveSavedPlace(slot, { name: label, lat, lon });
    syncSavedPlacesUI();
    setPickOnMapMode(false);
    showToast(`Đã lưu vị trí ${label} (${lat.toFixed(4)}, ${lon.toFixed(4)}).`);
    return;
  }
  const name = `Điểm trên bản đồ (${lat.toFixed(4)}, ${lon.toFixed(4)})`;
  setPickOnMapMode(false);
  chooseDestination({ lat, lon, name, display_name: name });
}

$('btn-pick-map')?.addEventListener('click', () => {
  if (navController.active) return;
  setPickOnMapMode(!pickOnMapMode);
});
$('btn-cancel-pick')?.addEventListener('click', () => setPickOnMapMode(false));
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && pickOnMapMode) setPickOnMapMode(false);
});

map.on('click', (event) => {
  if (pickOnMapMode) {
    handlePickedMapPoint(event.lngLat);
    return;
  }
  if (mobileQuery.matches && mobilePanelExpanded) {
    mobilePanelExpanded = false;
    syncMobilePanelToggle();
  }
});

function openMapContextPopup(lngLat) {
  if (navController.active) return;
  if (!isInVietnamLatLon(lngLat.lat, lngLat.lng)) {
    showToast('Vị trí này nằm ngoài phạm vi Việt Nam.');
    return;
  }
  triggerHaptic(18);
  if (activeContextPopup) activeContextPopup.remove();
  const wrap = document.createElement('div');
  wrap.className = 'map-pick-popup';
  const coordsText = document.createElement('small');
  coordsText.textContent = `${lngLat.lat.toFixed(5)}, ${lngLat.lng.toFixed(5)}`;
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'map-pick-popup-btn';
  btn.textContent = '↗ Chọn làm điểm đến';
  btn.onclick = () => {
    activeContextPopup?.remove();
    handlePickedMapPoint(lngLat);
  };
  const camBtn = document.createElement('button');
  camBtn.type = 'button';
  camBtn.className = 'map-pick-popup-btn warn';
  const pinType=pinSelector();
  const browse=document.createElement('button');
  browse.type='button';
  browse.className='map-pick-popup-btn';
  browse.textContent='Tra cứu và ghim biển báo';
  browse.onclick=()=>openSignBook(item=>configurePin(item,h=>pinItems([h])));
  camBtn.textContent='Ghim cảnh báo cá nhân';
  const trio=[catalog.find(h=>h.speedLimit===60),...['Cấm dừng và đỗ xe','Cấm sử dụng còi'].map(label=>catalog.find(h=>h.label===label))];
  const quick=document.createElement('button');
  quick.type='button';
  quick.className='map-pick-popup-btn';
  quick.title=trio.map(h=>h.label).join(' · ');
  quick.innerHTML=trio.map(signSvg).join('')+' Ghim cả 3 biển';
  quick.onclick=()=>pinItems(trio);
  camBtn.onclick=()=>configurePin(catalog[Number(pinType.value)],h=>pinItems([h]));
  function pinItems(items){
    activeContextPopup?.remove();
    for(const item of items){
      if(!item.rule&&customHazards.some(h=>h.label===item.label && h.lat===lngLat.lat && h.lon===lngLat.lng))continue;
      customHazards=addCustomHazard({...item,id:'custom-'+crypto.randomUUID(),lat:lngLat.lat,lon:lngLat.lng});
    }
    if(items.some(h=>h.rule)&&currentRoute&&routeMode&&!getActiveStopStation()){
      showToast('Đã lưu hạn chế cá nhân. Đang tính lại tuyến…');
      findGasAlongRoute(currentRoute.destination,{origin:currentRoute.origin});
      return;
    }
    if (routeMode && currentRoute?.line) {
      routeHazards = filterHazardsAlongRoute([...customHazards, ...routeHazards.filter((h) => !h.custom)], getActiveTripForNav()?.line, window.turf);
      renderHazardMarkers();
    }
    triggerHaptic(14);
    if(!routeMode){areaVisible=true;refreshAreaRoads()}
    showToast('Đã ghim '+items.map(h=>h.label).join(' · '));
  };
  const shareLocBtn = document.createElement('button');
  shareLocBtn.type = 'button';
  shareLocBtn.className = 'map-pick-popup-btn subtle';
  shareLocBtn.textContent = '📍 Sao chép / gửi vị trí';
  shareLocBtn.onclick = async () => {
    activeContextPopup?.remove();
    const coordStr = `${lngLat.lat.toFixed(5)}, ${lngLat.lng.toFixed(5)}`;
    const link = `${location.origin}${location.pathname}?to=${lngLat.lat.toFixed(5)},${lngLat.lng.toFixed(5)}&name=${encodeURIComponent('Vị trí đã ghim')}`;
    try {
      if (navigator.share) await navigator.share({ title: 'Vị trí trên YNMap', text: coordStr, url: link });
      else if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(link);
      triggerHaptic(10);
      showToast(`Đã sao chép vị trí (${coordStr})!`);
    } catch { /* ignore */ }
  };
  const curbPins=document.createElement('div');
  curbPins.className='curb-pins';
  for(const code of ['P.130','P.131a']){
    const item=catalog.find(h=>h.code===code);
    const pin=document.createElement('button');
    pin.type='button';
    pin.innerHTML=signSvg(item);
    pin.append(item.name);
    pin.title='Ghim '+item.label;
    pin.onclick=()=>pinItems([item]);
    curbPins.append(pin);
  }
  wrap.append(coordsText, btn, curbPins, pinType, camBtn, browse, quick, shareLocBtn);
  activeContextPopup = new maplibregl.Popup({ closeButton: true, maxWidth: '220px' })
    .setLngLat(lngLat)
    .setDOMContent(wrap)
    .addTo(map);
}

map.on('contextmenu', (event) => {
  openMapContextPopup(event.lngLat);
});

// ===== BIỂN BÁO GIAO THÔNG, ĐÈN ĐỎ & CHIA SẺ LINK LỘ TRÌNH (V6.1) =====
let areaVisible=true,includeNearby=true,trafficData=null,turnPins=[];
function withTurns(raw){
  return [...raw.filter(h=>h.type!=='roundabout'),...turnPins];
}
let navPinKey='',navUpdate=0;
function resetPins(){
  navPinKey='';
  for(const marker of hazardMarkers)marker.remove();
  hazardMarkers=[];
  $('road-counts').hidden=true;
}
function displayPoints(){
  const detailed=map.getZoom()>=16;
  if(routeMode?!showHazards:!areaVisible){resetPins();return}
  if(routeMode&&document.body.classList.contains('nav-active')){
    const zoom=map.getZoom(),mask=$('vehicle').value==='scooter'?2:1;
    const points=navPoints(routeHazards,trafficData,map.getBounds(),mask,includeNearby&&zoom>=14)
      .filter(h=>{if(h.feature&&zoom<17&&!h.alertMeters)return false;const p=map.project([h.lon,h.lat]);return p.x>=-48&&p.x<=innerWidth+48&&p.y>=-48&&p.y<=innerHeight+48});
    const key=[zoom>=16.5,zoom>=17,mask,...points.map(h=>h.id)].join('|');
    if(key===navPinKey)return;
    resetPins();
    navPinKey=key;
    drawRoadPins(points);
    return;
  }
  resetPins();
  const nearby=!routeMode||(includeNearby&&detailed&&trafficData);
  const bounds=map.getBounds();
  const {top,left}=exposedMap();
  const modeMask=$('vehicle').value==='scooter'?2:1;
  const points=inView(nearby?trafficData||[]:routeHazards,nearby?[...customHazards,...turnPins]:[],bounds).filter(h=>{
    if(h.type==='restriction'&&(!detailed||!(h.mask&modeMask)))return false;
    if(h.feature&&map.getZoom()<(h.alertMeters?16:17))return false;
    if(h.approximate&&!detailed)return false;
    const p=map.project([h.lon,h.lat]);
    return p.x>=left&&p.x<=innerWidth&&p.y>=top&&p.y<=innerHeight;
  });
  const scope=$('road-scope');
  scope.disabled=!routeMode||!detailed||!trafficData;
  scope.textContent=nearby?(routeMode?'Trong khung hình ⇄':'Trong khung hình'):(scope.disabled?'Dọc tuyến · Phóng to để xem thêm':'Chỉ dọc tuyến ⇄');
  scope.title='Đổi giữa toàn khu vực và các điểm dọc tuyến';
  $('road-counts').hidden=false;
  const grouped=groupSignals(points);
  $('road-numbers').textContent=describe(points.filter(h=>h.type!=='roundabout').concat(grouped.filter(h=>h.type==='roundabout')));
  drawRoadPins(points);
}
$('road-scope').onclick=()=>{includeNearby=!includeNearby;displayPoints()};
async function refreshAreaRoads(){
  if(routeMode){displayPoints();return}
  if(!areaVisible)return;
  if(map.getZoom()<14){resetPins();return}
  const data=await roadSnapshot();
  if(routeMode||!areaVisible)return;
  resetPins();
  if(!data){showToast('Chưa tải được dữ liệu giao thông. Bấm ↻ để thử lại.');return}
  trafficData=data;
  $('area-roads').setAttribute('aria-pressed','true');
  if(map.getZoom()<14)return
  displayPoints();
}
$('sign-book').onclick=()=>openSignBook();
$('area-roads').onclick=()=>{
  if(routeMode){
    $('btn-toggle-hazards').click();
    return;
  }
  areaVisible=!areaVisible;
  if(areaVisible)refreshAreaRoads();
  else clearRouteHazards();
};
map.on('moveend',refreshAreaRoads);
map.on('move',()=>{
  if(navUpdate||!routeMode||!showHazards||!document.body.classList.contains('nav-active'))return;
  navUpdate=setTimeout(()=>{
    navUpdate=0;
    if(routeMode&&showHazards&&document.body.classList.contains('nav-active'))displayPoints();
  },200);
});

function clearRouteHazards() {
  if (hazardsController) { hazardsController.abort(); hazardsController = null; }
  resetPins();
  trafficData=null;
  turnPins=[];
  routeHazards = [];
  $('area-roads').setAttribute('aria-pressed','false');
}

function renderHazardMarkers() {
  navController.refreshAlerts();
  resetPins();
  $('area-roads').setAttribute('aria-pressed',String(showHazards));
  $('area-roads').title=showHazards?'Ẩn biển báo, camera và đèn':'Hiện biển báo, camera và đèn';
  const list=$('road-list'),head=$('road-head');
  list.replaceChildren();
  head.textContent=describe(routeHazards);
  $('road-info').hidden=!routeHazards.length;
  $('btn-toggle-hazards').textContent='🚦 '+(showHazards?'Ẩn':'Hiện')+' điểm ('+routeHazards.length+')';
  if (!routeMode) return;
  for(const h of routeHazards){
    const row=document.createElement('button');
    row.type='button';
    const svg=signSvg(h);
    if(svg)row.innerHTML=svg;
    row.append((svg?'':h.icon)+'  '+h.label+' · km '+h.routeProgressKm.toFixed(2));
    row.onclick=()=>{
      if(!showHazards)$('btn-toggle-hazards').click();
      map.easeTo({center:[h.lon,h.lat],zoom:17,duration:420,padding:mobileQuery.matches?{top:Math.round(exposedMap().top+10),left:0}:{left:380,top:0},retainPadding:false});
    };
    list.append(row);
  }
  if(!showHazards)return;
  displayPoints();
}
let curbTimer;
function highlightCurb(h){
  if(!map.isStyleLoaded())return;
  const id='yn-curb';
  const data={type:'Feature',properties:{},geometry:{type:'LineString',coordinates:h.curbLine}};
  if(!map.getSource(id)){
    map.addSource(id,{type:'geojson',data});
    map.addLayer({id,type:'line',source:id,paint:{'line-color':'#d6004a','line-width':6,'line-opacity':.82,'line-dasharray':[2,1]}});
  }else map.getSource(id).setData(data);
  clearTimeout(curbTimer);
  curbTimer=setTimeout(()=>map.getSource(id)?.setData({type:'FeatureCollection',features:[]}),10000);
}
function drawRoadPins(points){
  const posts=new Map();
  for (const h of groupSignals(points, map.getZoom())) {
    const el = document.createElement('div');
    el.className = 'hazard-pin';
    if(map.getZoom()>=17)el.classList.add('road-close');
    const allowedHazardTypes = new Set(['restriction','roundabout','speed_camera', 'level_crossing', 'traffic_signals', 'bump', 'maxspeed', 'stop', 'yield', 'sign', 'traffic_camera', 'ban','warning','mandatory','info']);
    const safeType = allowedHazardTypes.has(h.type) ? h.type : 'speed_camera';
    const badge = document.createElement('div');
    badge.className = `hazard-badge ${safeType}${h.custom ? ' custom' : ''}`;
    badge.textContent = String(h.icon || '⚠️').slice(0, 4);
    if(safeType==='traffic_signals'){
      if(h.ringLight && map.getZoom()<18){
        Object.assign(badge.style,{width:'14px',height:'25px',gap:'1px',padding:'1px'});
      }
      badge.replaceChildren();
      for(const color of ['#ff554e','#ffca2c','#36d987']){
        const dot=document.createElement('i');
        if(h.ringLight && map.getZoom()<18)Object.assign(dot.style,{width:'6px',height:'6px'});
        dot.style.background=color;badge.append(dot);
      }
    }
    if(safeType==='restriction'&&h.spec&&!active(h.spec))el.style.opacity='.55';
    const svg=signSvg(h);
    if(svg)el.innerHTML=svg;
    else el.append(badge);
    if(h.feature||h.curb||h.type==='restriction'){
      const note=document.createElement('span');
      note.className='rule-note';
      note.textContent=h.feature?h.label.split(' · ')[0]:h.curb?(h.timed?'◷ Đoạn':'Đoạn'):(h.spec?'◷ ':'')+['','Ô tô','Xe máy','Hai loại xe'][h.mask];
      el.append(note);
    }
    if(safeType==='roundabout'){
      el.classList.add('ring-pin');
      badge.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true" fill="white"><defs></defs>'+[0,120,240].map(a=>'<g transform="rotate('+a+' 12 12)"><path d="M20 12A8 8 0 0 0 14 4.25" fill="none" stroke="white" stroke-width="2.4"/><path d="M10 4 16 1 15 8Z"/></g>').join('')+'</svg>';
      if(h.exit){
        const caption=document.createElement('span');
        caption.className='ring-caption';
        caption.textContent='Lối '+h.exit;
        el.append(caption);
      }
    }else if(map.getZoom()>=17&&safeType!=='traffic_signals'&&safeType!=='restriction'&&!h.approximate&&!h.feature){
      const label=document.createElement('span');
      label.className='road-caption';
      label.textContent=h.label.split(' · ')[0];
      el.append(label);
    }
    el.title = h.label+(h.signals?' · '+h.signals+' điểm đèn':'')+(Number.isFinite(h.routeProgressKm)? " · km "+h.routeProgressKm.toFixed(2):"");
    if(h.rule)el.title+=(h.rule.field?' · '+h.rule.limit+(['maxweight','maxaxleload'].includes(h.rule.field)?' t':' m'):'')+' · '+['','Ô tô','Xe máy','Ô tô và xe máy'][h.rule.mask]+' · Hướng '+headings[h.rule.heading]+' · '+vietnamese(h.rule.spec);
    el.setAttribute('aria-label',el.title);
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      if (h.custom && window.confirm(`Xóa cảnh báo cá nhân "${el.title}"?`)) {
        customHazards = deleteCustomHazard(h.id);
        routeHazards = routeHazards.filter((x) => x.id !== h.id);
        if(routeMode)renderHazardMarkers();else refreshAreaRoads();
        showToast('Đã xóa điểm cảnh báo cá nhân.');
        return;
      }
      if(h.curb)highlightCurb(h);
      showToast(h.icon+" "+el.title);
    });
    const key=h.lat+','+h.lon;
    if(posts.has(key)){
      posts.get(key).append(el);
      continue;
    }
    const post=document.createElement('div');
    post.className='road-post';
    post.append(el);
    posts.set(key,post);
    const m = new maplibregl.Marker({ element: post, anchor: 'center' })
      .setLngLat([h.lon, h.lat])
      .addTo(map);
    hazardMarkers.push(m);
  }
}

async function loadRouteHazards(lineFeature) {
  clearRouteHazards();
  if (!lineFeature?.geometry?.coordinates?.length) return;
  // Luôn nạp ngay các điểm cảnh báo cá nhân dọc tuyến trước
  turnPins=ringTurns(getActiveTripForNav()?.steps||[],[]);
  routeHazards = filterHazardsAlongRoute([...customHazards,...turnPins], lineFeature, window.turf);
  renderHazardMarkers();
  $('road-state').textContent='Đang kiểm tra cảnh báo…';
  const ctrl = hazardsController = new AbortController();
  try {
    const snapshot=await roadSnapshot();
    if(ctrl.signal.aborted||!routeMode)return;
    trafficData=snapshot;
    if(snapshot){
      turnPins=ringTurns(getActiveTripForNav()?.steps||[],snapshot);
      routeHazards=filterHazardsAlongRoute([...customHazards,...withTurns(snapshot)],lineFeature,window.turf);
      renderHazardMarkers();
    }
    const raw=await fetchRouteHazards(lineFeature.geometry.coordinates,ctrl.signal);
    if(ctrl.signal.aborted||!routeMode)return;
    trafficData=raw;
    turnPins=ringTurns(getActiveTripForNav()?.steps||[],raw);
    routeHazards = filterHazardsAlongRoute([...customHazards, ...withTurns(raw)], lineFeature, window.turf);
    renderHazardMarkers();
    $('road-state').textContent=routeHazards.length?'OSM và danh mục camera TP.HCM · Không có trạng thái đèn trực tiếp':'Chưa có điểm được ghi nhận dọc tuyến';
  } catch {
    if(!ctrl.signal.aborted)$('road-state').textContent='Không tải được cảnh báo OSM. Chỉ hiện điểm cá nhân.';
  }
}

$('btn-toggle-hazards')?.addEventListener('click', () => {
  showHazards = !showHazards;
  $('btn-toggle-hazards')?.classList.toggle('active', showHazards);
  renderHazardMarkers();
  showToast(showHazards ? `Đang hiện ${routeHazards.length} biển báo & đèn giao thông dọc tuyến.` : 'Đã ẩn lớp biển báo giao thông.');
});

$('btn-share-route')?.addEventListener('click', async () => {
  if (!routeMode || !currentRoute?.destination) {
    showToast('Chưa có lộ trình để chia sẻ.');
    return;
  }
  const shareUrl = buildShareRouteUrl(window.location.href, {
    destination: currentRoute.destination,
    vehicle: $('vehicle').value,
    stopStationId: selectedStopStationId
  });
  const title = `Lộ trình đến ${currentRoute.destination.name} · YNMap`;
  if (navigator.share) {
    try {
      await navigator.share({ title, url: shareUrl });
      return;
    } catch { /* người dùng hủy hoặc trình duyệt không hỗ trợ -> sao chép clipboard */ }
  }
  try {
    await navigator.clipboard.writeText(shareUrl);
    showToast('Đã sao chép link lộ trình để chia sẻ!');
  } catch {
    showToast('Link chia sẻ: ' + shareUrl);
  }
});

// ===== V7.0: TÌM BẰNG GIỌNG NÓI, ĐỔ XĂNG GẤP, LA BÀN & SAO LƯU =====
const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
if (SpeechRec && $('btn-voice-search')) {
  const voiceBtn = $('btn-voice-search');
  voiceBtn.hidden = false;
  let rec = null;
  let listening = false;
  voiceBtn.addEventListener('click', () => {
    if (listening && rec) { rec.stop(); return; }
    rec = new SpeechRec();
    rec.lang = 'vi-VN';
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    listening = true;
    voiceBtn.classList.add('listening');
    showToast('Đang nghe... hãy nói tên địa điểm muốn đến.');
    rec.onresult = (e) => {
      const spoken = e.results?.[0]?.[0]?.transcript?.trim();
      if (spoken) {
        $('search-input').value = spoken;
        $('btn-clear').style.display = 'block';
        submitSearch();
      }
    };
    rec.onerror = () => showToast('Không nhận diện được giọng nói, hãy thử lại.');
    rec.onend = () => { listening = false; voiceBtn.classList.remove('listening'); };
    try { rec.start(); } catch { listening = false; voiceBtn.classList.remove('listening'); }
  });
}

$('btn-nearest-fuel')?.addEventListener('click', async () => {
  const origin = userPos || getReferencePosition();
  showToast('Đang tìm cây xăng đang mở gần bạn nhất...');
  try {
    const snap = await getSnapshot();
    const list = snap?.stations?.length ? parseOverpassElements(snap.stations) : stations;
    if (!list.length) {
      showToast('Chưa có dữ liệu cây xăng quanh đây, hãy thử lại sau vài giây.');
      return;
    }
    const ranked = list
      .map((s) => ({ ...s, _d: distanceKm(origin, [s.lat, s.lon]) }))
      .sort((a, b) => a._d - b._d);
    const openFirst = ranked.find((s) => s.openingHours?.state !== 'closed' && s._d < 25) || ranked[0];
    if (!openFirst) return;
    await chooseDestination({
      lat: openFirst.lat,
      lon: openFirst.lon,
      name: openFirst.name,
      display_name: openFirst.address || openFirst.name
    });
    showToast(`Gần nhất: ${openFirst.name} (~${distanceLabel(openFirst._d)})`);
  } catch {
    showToast('Không thể tìm cây xăng gần nhất lúc này.');
  }
});

// Nút đưa bản đồ về hướng Bắc khi người dùng tự xoay/nghiêng 2D
function syncNorthResetButton() {
  const btn = $('btn-reset-north');
  if (!btn) return;
  const tilted = Math.abs(map.getBearing()) > 2 || map.getPitch() > 2;
  btn.hidden = !tilted || navController.active;
}
map.on('rotate', syncNorthResetButton);
map.on('pitch', syncNorthResetButton);
$('btn-reset-north')?.addEventListener('click', () => {
  map.easeTo({ bearing: 0, pitch: 0, duration: 350 });
});

// Sao lưu & Khôi phục dữ liệu cá nhân (.json)
$('btn-export-backup')?.addEventListener('click', () => {
  const data = exportUserBackup();
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `ynmap-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  showToast('Đã tải tệp sao lưu dữ liệu cá nhân.');
});
$('btn-import-backup')?.addEventListener('click', () => $('backup-file-input')?.click());
$('backup-file-input')?.addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  try {
    const parsed = JSON.parse(await file.text());
    importUserBackup(parsed);
    savedPlaces = loadSavedPlaces();
    stationNotes = loadStationNotes();
    customHazards = loadCustomHazards();
    routeHistoryList = loadRouteHistory();
    syncSavedPlacesUI();
    renderMarkers();
    showToast('Đã khôi phục toàn bộ trạm lưu, ghi chú và cảnh báo!');
  } catch {
    showToast('Tệp sao lưu không hợp lệ.');
  } finally {
    e.target.value = '';
  }
});

// ===== KHỞI ĐỘNG =====
async function initialize() {
  setMapStatus('Bản đồ 2D Việt Nam · đang xác định vị trí của bạn...', 'loading');
  requestUserLocation({ recenter: true, silent: true });

  const shared = parseSharedRouteParams(window.location.search);
  if (shared && isInVietnamLatLon(shared.destination.lat, shared.destination.lon)) {
    $('vehicle').value = shared.vehicle;
    await chooseDestination({ ...shared.destination, display_name: shared.destination.name });
    if (shared.stopStationId) {
      const stop = stations.find((s) => s.id === shared.stopStationId);
      if (stop) toggleStopStation(stop);
    }
    return;
  }

  if (map.getZoom() >= MIN_STATION_ZOOM) loadGasStationsInBbox();
  else setMapStatus('Đang xem toàn quốc Việt Nam · phóng to để tải cây xăng', 'idle');
}

window.addEventListener('offline', () => {
  setMapStatus('Đang ngoại tuyến · vẫn tra được 7.557 cây xăng offline', 'error');
  showToast('Mất kết nối mạng: dữ liệu cây xăng đã lưu vẫn hoạt động.');
});
window.addEventListener('online', () => {
  setMapStatus('Đã kết nối mạng trở lại', 'ok');
  showToast('Đã có mạng trở lại!');
});
window.addEventListener('resize', () => map.resize());
map.on('load', initialize);
// ===== V7.2: PHẢN HỒI RUNG NHẸ, VUỐT MƯỢT BOTTOM SHEET & CỬ CHỈ ĐIỆN THOẠI =====
function triggerHaptic(ms = 10) {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(ms);
    }
  } catch { /* ignore */ }
}

// 1. Tự ẩn bàn phím & đóng khung gợi ý ngay khi người dùng kéo/chạm bản đồ
map.on('dragstart', () => {
  $('suggest-box')?.classList.remove('show');
  if (document.activeElement && ['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)) {
    document.activeElement.blur();
  }
});

// 2. Vuốt xuống để đóng thẻ chi tiết cây xăng (#detail-card Bottom Sheet) theo tay 1:1
(function initDetailSheetSwipe() {
  const card = $('detail-card');
  if (!card) return;
  let startY = 0;
  let startTime = 0;
  let deltaY = 0;
  let dragging = false;

  card.addEventListener('touchstart', (e) => {
    if (!mobileQuery.matches || !card.classList.contains('show') || e.touches.length !== 1) return;
    if (card.scrollTop > 2 && !e.target.closest('.sheet-handle')) return;
    startY = e.touches[0].clientY;
    startTime = Date.now();
    deltaY = 0;
    dragging = false;
  }, { passive: true });

  card.addEventListener('touchmove', (e) => {
    if (!startTime || e.touches.length !== 1) return;
    const dy = e.touches[0].clientY - startY;
    if (dy > 8 && (card.scrollTop <= 2 || e.target.closest('.sheet-handle'))) {
      dragging = true;
      deltaY = dy;
      card.classList.add('dragging');
      card.style.transform = `translate3d(0, ${Math.min(dy, 360)}px, 0)`;
      if (e.cancelable) e.preventDefault();
    } else if (dragging && dy <= 0) {
      deltaY = 0;
      card.style.transform = 'translate3d(0, 0, 0)';
    }
  }, { passive: false });

  const finishSwipe = () => {
    if (!dragging) { startTime = 0; return; }
    const elapsed = Math.max(1, Date.now() - startTime);
    const velocity = deltaY / elapsed;
    card.classList.remove('dragging');
    if (deltaY > 76 || (deltaY > 32 && velocity > 0.45)) {
      triggerHaptic(10);
      closeDetail();
    } else {
      card.style.transform = '';
    }
    dragging = false;
    startTime = 0;
    deltaY = 0;
  };
  card.addEventListener('touchend', finishSwipe, { passive: true });
  card.addEventListener('touchcancel', finishSwipe, { passive: true });
})();

// 3. Vuốt lên / xuống thanh toggle bảng trên cùng để đóng mở danh sách trạm nhanh
(function initPanelSwipeToggle() {
  const toggleBtn = $('btn-panel-toggle');
  if (!toggleBtn) return;
  let startY = 0;
  toggleBtn.addEventListener('touchstart', (e) => {
    if (!mobileQuery.matches || e.touches.length !== 1) return;
    startY = e.touches[0].clientY;
  }, { passive: true });
  toggleBtn.addEventListener('touchend', (e) => {
    if (!mobileQuery.matches || !startY || !e.changedTouches.length) return;
    const dy = e.changedTouches[0].clientY - startY;
    startY = 0;
    if (dy > 28 && !mobilePanelExpanded) {
      mobilePanelExpanded = true;
      triggerHaptic(8);
      syncMobilePanelToggle();
    } else if (dy < -28 && mobilePanelExpanded) {
      mobilePanelExpanded = false;
      triggerHaptic(8);
      syncMobilePanelToggle();
    }
  }, { passive: true });
})();

// 4. Nhấn giữ 0.52s trên bản đồ cảm ứng (hoạt động ổn định cả trên iOS Safari)
(function initMobileMapLongPress() {
  const mapEl = $('map');
  if (!mapEl) return;
  let pressTimer = null;
  let startX = 0;
  let startY = 0;

  const cancelPress = () => {
    if (pressTimer) {
      clearTimeout(pressTimer);
      pressTimer = null;
    }
  };

  mapEl.addEventListener('touchstart', (e) => {
    cancelPress();
    if (navController.active || pickOnMapMode || e.touches.length !== 1) return;
    if (e.target.closest('.maplibregl-marker, .maplibregl-popup, button')) return;
    const touch = e.touches[0];
    startX = touch.clientX;
    startY = touch.clientY;
    pressTimer = setTimeout(() => {
      pressTimer = null;
      const rect = mapEl.getBoundingClientRect();
      const lngLat = map.unproject([startX - rect.left, startY - rect.top]);
      openMapContextPopup(lngLat);
    }, 520);
  }, { passive: true });

  mapEl.addEventListener('touchmove', (e) => {
    if (!pressTimer || !e.touches.length) return;
    const dx = e.touches[0].clientX - startX;
    const dy = e.touches[0].clientY - startY;
    if (Math.hypot(dx, dy) > 10) cancelPress();
  }, { passive: true });

  mapEl.addEventListener('touchend', cancelPress, { passive: true });
  mapEl.addEventListener('touchcancel', cancelPress, { passive: true });
})();
// ===== V7.3: CHỌN NHANH CÂY XĂNG PHÍA TRƯỚC NGAY KHI ĐANG DẪN ĐƯỜNG 2D =====
function renderNavFuelSheet() {
  const sheet = $('nav-fuel-sheet');
  const list = $('nav-fuel-list');
  if (!sheet || !list || !routeMode || !currentRoute) return;

  const refPos = navController.lastFix?.latLon || userPos;
  const ahead = stations
    .filter((s) => s.openingHours?.state !== 'closed' && Number.isFinite(s.routeProgressKm))
    .map((s) => {
      const distKm = refPos ? distanceKm(refPos, [s.lat, s.lon]) : (s.distance || 0);
      return { station: s, distKm };
    })
    .filter(({ distKm }) => distKm >= 0.08 && distKm <= 60)
    .sort((a, b) => {
      const aRight = a.station.routeSide === 'right' ? 0 : 1;
      const bRight = b.station.routeSide === 'right' ? 0 : 1;
      if (aRight !== bRight && Math.abs(a.distKm - b.distKm) < 1.5) return aRight - bRight;
      return a.distKm - b.distKm;
    })
    .slice(0, 4);

  list.replaceChildren();
  if (!ahead.length) {
    const empty = document.createElement('div');
    empty.className = 'nav-fuel-empty';
    empty.textContent = 'Không tìm thấy trạm xăng đang mở gần phía trước trên tuyến này.';
    list.append(empty);
    return;
  }

  for (const { station, distKm } of ahead) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'nav-fuel-item' + (station.id === selectedStopStationId ? ' active' : '');
    const sideText = station.routeSide === 'right' ? '➡ Bên phải' : station.routeSide === 'left' ? '⬅ Bên trái' : 'Dọc tuyến';
    const isStop = station.id === selectedStopStationId;
    const copyDiv = document.createElement('div');
    copyDiv.className = 'nav-fuel-copy';
    const titleStrong = document.createElement('strong');
    titleStrong.textContent = String(station.name || 'Cây xăng');
    const subSpan = document.createElement('span');
    subSpan.textContent = `${distanceLabel(distKm)} · ${sideText}${station.openingHours?.is247 ? ' · 24/7' : ''}`;
    copyDiv.append(titleStrong, subSpan);
    const ctaSpan = document.createElement('span');
    ctaSpan.className = 'nav-fuel-cta';
    ctaSpan.textContent = isStop ? 'Đang ghé' : '+ Ghé';
    btn.append(copyDiv, ctaSpan);
    btn.addEventListener('click', () => {
      triggerHaptic(14);
      sheet.hidden = true;
      toggleStopStation(station);
    });
    list.append(btn);
  }
}

$('btn-nav-fuel')?.addEventListener('click', () => {
  const sheet = $('nav-fuel-sheet');
  if (!sheet) return;
  triggerHaptic(10);
  if (!sheet.hidden) {
    sheet.hidden = true;
    return;
  }
  renderNavFuelSheet();
  sheet.hidden = false;
});
$('btn-close-nav-fuel')?.addEventListener('click', () => {
  const sheet = $('nav-fuel-sheet');
  if (sheet) sheet.hidden = true;
});
// ===== V7.5: MẸO SỬ DỤNG NHANH CHO LẦN ĐẦU =====
(function initUxTipBar() {
  const tipEl = $('ux-tip-bar');
  const closeBtn = $('btn-dismiss-tip');
  if (!tipEl || !closeBtn) return;
  try {
    if (!localStorage.getItem('ynmap_ux_tip_v75_seen')) {
      tipEl.hidden = false;
    }
  } catch { /* ignore */ }
  closeBtn.addEventListener('click', () => {
    tipEl.hidden = true;
    try { localStorage.setItem('ynmap_ux_tip_v75_seen', '1'); } catch { /* ignore */ }
  });
})();

const checkDirection=installDirections(map,$("vehicle"),showToast);
setupDrive(map,getActiveTripForNav,({latitude,longitude})=>{
  if(!userMarker)setUserPosition(latitude,longitude);
  else {
    userPos=[latitude,longitude];
    userMarker.setLngLat([longitude,latitude]);
  }
},checkDirection);
