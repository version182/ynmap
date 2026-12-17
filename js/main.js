import {alongRoute,numbered} from './corridor.js';
import {getSnapshot} from './stations.js?v=51';
import {NavigationController} from './navigation.js?v=51';
import {routePainter} from './guidance.js';
import {
  DEFAULT_CENTER,
  VIETNAM_BOUNDS_COORDS,
  MIN_STATION_ZOOM,
  ROUTE_BUFFER_KM,
  MAX_ROUTE_HISTORY,
  FUEL_ICON
} from './config.js';
import {
  evaluateOpeningHours,
  distanceKm,
  distanceLabel,
  formatSignedDistance,
  formatSignedDuration,
  sideLabel,
  formatDetourBadge,
  statusInfo,
  pickRecommendedNextStop,
  buildBboxQuery,
  buildRouteOverpassQueries
} from './geo.js';
import {
  parseOverpassElements,
  isAreaCached,
  recordCachedArea,
  getCachedStationsInBox,
  queryOverpass,
  fetchOsrmLeg, chooseTrip, compareTrips, computeStationDetour,
  enrichTopStationsWithDetour,
  searchPlacesApi
} from './api.js?v=51';
import {
  loadFavorites,
  saveFavorites,
  loadRouteHistory,
  addRouteHistory,
  clearRouteHistoryStorage
} from './storage.js';

const VIETNAM_BOUNDS = L.latLngBounds([
  [VIETNAM_BOUNDS_COORDS.south, VIETNAM_BOUNDS_COORDS.west],
  [VIETNAM_BOUNDS_COORDS.north, VIETNAM_BOUNDS_COORDS.east]
]);

// ===== KHỞI TẠO BẢN ĐỒ =====
const map = L.map('map', {
  zoomControl: false,
  preferCanvas: true,
  rotate: true,
  touchRotate: false,
  rotateControl: false,
  minZoom: 5,
  maxZoom: 19,
  maxBounds: VIETNAM_BOUNDS,
  maxBoundsViscosity: 1.0
}).fitBounds(VIETNAM_BOUNDS, { padding: [22, 22] });

L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
  maxZoom: 19,
  attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>'
}).addTo(map);

// ===== TRẠNG THÁI ỨNG DỤNG =====
let userPos = null;
let userMarker = null;
let destinationMarker = null;
let routeLayer = null;
const paintRoute = routePainter(map);
const stationsLayer = L.layerGroup().addTo(map);
const stationBranchLayer = L.layerGroup().addTo(map);

let stations = [];
let visibleStations = [];
let selectedStationId = null;
let selectedStopStationId = null;
let currentFilter = 'all';
let currentRoute = null;
let routeMode = false;
let lastLoadError = null;

const favoriteStationsMap = loadFavorites();
let routeHistoryList = loadRouteHistory();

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

const $ = (id) => document.getElementById(id);

function setMapStatus(message, state = 'idle') {
  $('status-text').textContent = message;
  $('status-dot').className = 'status-dot' + (state === 'loading' ? ' loading' : state === 'ok' ? ' ok' : state === 'error' ? ' error' : '');
}

function showToast(message) {
  const toast = $('toast');
  toast.textContent = message;
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), 3200);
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
    if (VIETNAM_BOUNDS.contains(center)) return [center.lat, center.lng];
  }
  return DEFAULT_CENTER;
}

function updateStationDistances() {
  const origin = getReferencePosition();
  stations.forEach(station => {
    station.distance = distanceKm(origin, [station.lat, station.lon]);
  });
}

function clampBoundsToVietnam(bounds) {
  const south = Math.max(bounds.getSouth(), VIETNAM_BOUNDS.getSouth());
  const west = Math.max(bounds.getWest(), VIETNAM_BOUNDS.getWest());
  const north = Math.min(bounds.getNorth(), VIETNAM_BOUNDS.getNorth());
  const east = Math.min(bounds.getEast(), VIETNAM_BOUNDS.getEast());
  if (south >= north || west >= east) return null;
  return { south, west, north, east };
}

// ===== YÊU THÍCH & LỊCH SỬ =====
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

function refreshFavoriteSourceStations() {
  const ref = getReferencePosition();
  stations = [...favoriteStationsMap.values()].map(s => ({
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

  routeHistoryList.forEach(item => {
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

// ===== VẼ ĐƯỜNG RẼ & ĐIỂM DỪNG WAYPOINT =====
function clearDetourLayer({ abort = true } = {}) {
  if (abort && detourController) {
    detourController.abort();
    detourController = null;
  }
  detourRequestId++;
  stationBranchLayer.clearLayers();
}
function fitTrip(){
  if(!routeLayer)return;
  const mobile=window.matchMedia('(max-width: 700px)').matches;
  const bounds=routeLayer.getBounds();
  for(const s of stations) bounds.extend([s.lat,s.lon]);
  map.fitBounds(bounds,{
    animate:false,
    paddingTopLeft:mobile?[24,(document.querySelector('.panel')?.offsetHeight||120)+16]:[450,75],
    paddingBottomRight:mobile?[62,65]:[95,75],maxZoom:16
  });
}
function showTrip(stop){
  const d=stop?.detour;
  if(routeLayer) map.removeLayer(routeLayer);
  routeLayer=paintRoute(d?.geometry||currentRoute.line.geometry,d?.steps||currentRoute.steps);
  $('remove-stop').hidden=!stop;
  $('road-summary').style.display=stop?'none':'';
  $('route-subtitle').textContent=d
    ? d.viaDistanceKm.toFixed(1)+' km · '+Math.max(1,Math.round(d.viaDurationMin))+' phút · qua '+stop.name
    : currentRoute.summary;
  stations=currentRoute.mainStations;
  if(d){
    const matches=alongRoute(d.geometry.coordinates,currentRoute.candidates,ROUTE_BUFFER_KM);
    const active=matches.find(s=>s.id===stop.id);
    if(active)active.detour=d;
    else matches.push({...stop,routeProgressKm:d.legToStationKm});
    stations=numbered(matches.sort((a,b)=>a.routeProgressKm-b.routeProgressKm));
    $('route-subtitle').textContent+=' · '+stations.length+' trạm';
  }
  resetFilterToAll();
  updateStationDistances();
  setMapStatus(stations.length+' trạm dọc tuyến','ok');
  fitTrip();
}
let routeTarget = null;
$('vehicle').onchange=()=>{
  if(routeTarget)findGasAlongRoute(routeTarget.destination,{origin:routeTarget.origin});
  else $('detail-card').classList.remove('show');
};
$('fit-trip').onclick=fitTrip;
$('route-choice').onchange=()=>{if(currentRoute)findGasAlongRoute(currentRoute.destination,currentRoute)};
$('remove-stop').onclick=()=>toggleStopStation(getActiveStopStation());

function getActiveStopStation() {
  if (!routeMode || !selectedStopStationId) return null;
  return stations.find(s => s.id === selectedStopStationId) || null;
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
    return `https://www.google.com/maps/dir/?api=1${originParam}&destination=${encodeURIComponent(`${dest.lat},${dest.lon}`)}${waypointsParam}&travelmode=${$('vehicle').value==='scooter'?'two-wheeler':'driving'}`;
  }

  return `https://www.google.com/maps/dir/?api=1${originParam}&destination=${encodeURIComponent(`${station.lat},${station.lon}`)}&travelmode=${$('vehicle').value==='scooter'?'two-wheeler':'driving'}`;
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

async function toggleStopStation(station){
  if(!routeMode||!station)return;
  clearDetourLayer();
  const req=detourRequestId;
  const next=station.id===selectedStopStationId?null:station;
  if(next&&!next.detour){
    const ctrl=detourController=new AbortController();
    const {origin,destination}=currentRoute;
    showToast('Đang tính tuyến ghé trạm…');
    try{
      const trip=await computeStationDetour(next,origin,[destination.lat,destination.lon],currentRoute,ctrl.signal);
      if(req!==detourRequestId)return;
      next.detour=trip;
    }catch{
      if(req===detourRequestId)showToast('Không tính được đường ghé trạm. Giữ nguyên tuyến hiện tại.');
      return;
    }
  }
  selectedStopStationId=next?.id||null;
  showTrip(next);
  closeDetail();
  showToast(next?'Đã thêm điểm dừng tại '+next.name:'Đã trở về tuyến chính');
}

// ===== LỌC & RENDER DANH SÁCH / MARKER =====
function resetFilterToAll() {
  currentFilter = 'all';
  document.querySelectorAll('.chip').forEach(chip => {
    chip.classList.toggle('active', chip.dataset.filter === 'all');
  });
}

function stationMatchesFilter(station) {
  if (currentFilter === 'open') return station.openingHours.state === 'open';
  if (currentFilter === 'closed') return station.openingHours.state === 'closed';
  if (currentFilter === '247') return station.openingHours.is247;
  if (currentFilter === 'pvoil') return /pv[ .-]*oil/i.test([station.brand,station.operator,station.name].join(' '));
  if (currentFilter === 'saigon') return /s[aà]i\s*g[oò]n\s*petro/i.test([station.brand,station.operator,station.name].join(' '));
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
    $('list-title').textContent = 'Danh sách cây xăng';
    if (lastLoadError && !total) {
      $('result-count').textContent = 'Lỗi tải dữ liệu';
    } else {
      $('result-count').textContent = total === shown ? `${total} trạm được tìm thấy` : `${shown}/${total} trạm phù hợp`;
    }
  }
  syncMobilePanelToggle();
}

function createStationRow(station) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'station-row' + (station.id === selectedStationId ? ' selected' : '');

  const status = statusInfo(station);
  const symbol = document.createElement('span');
  const isPetrolimex = /petrolimex/i.test(`${station.brand} ${station.operator} ${station.name}`);
  symbol.className = `station-symbol${isPetrolimex ? ' petrol' : status.marker === 'closed' ? ' closed' : status.marker === 'unknown' ? ' unknown' : ''}`;
  symbol.innerHTML = FUEL_ICON;
  if(routeMode) symbol.textContent=station.routeNumber;

  const copy = document.createElement('span');
  copy.className = 'station-copy';
  const name = document.createElement('span');
  name.className = 'station-name';
  const isStop = routeMode && station.id === selectedStopStationId;
  const favMark = isFavoriteStation(station.id) ? '♥ ' : '';
  name.textContent = isStop ? `★ ${favMark}${station.name}` : `${favMark}${station.name}`;

  const address = document.createElement('span');
  address.className = 'station-address';
  address.textContent = station.address;

  const meta = document.createElement('span');
  meta.className = 'station-meta';
  const pill = document.createElement('span');
  pill.className = `status-pill ${status.cls}`;
  pill.textContent = status.label;

  if (isStop) {
    const stopTag = document.createElement('span');
    stopTag.className = 'status-pill status-247';
    stopTag.textContent = 'Điểm dừng';
    meta.append(stopTag);
  }

  const distance = document.createElement('span');
  distance.className = 'station-distance';
  distance.textContent = routeMode && Number.isFinite(station.routeProgressKm)
    ? `Dọc tuyến ${distanceLabel(station.routeProgressKm)} · ${formatDetourBadge(station)}`
    : distanceLabel(station.distance);

  meta.append(pill, distance);
  copy.append(name, address, meta);
  button.append(symbol, copy);
  button.addEventListener('click', () => selectStation(station));
  return button;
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
      title.textContent = 'Không tải được dữ liệu cây xăng';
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
    list.append(state);
    return;
  }

  const fragment = document.createDocumentFragment();
  visibleStations.forEach(station => fragment.append(createStationRow(station)));
  list.append(fragment);
}

function createGasIcon(station) {
  const info = statusInfo(station);
  const petrol = /petrolimex/i.test(`${station.brand} ${station.operator} ${station.name}`);
  const markerType = petrol ? 'petrol' : info.marker;
  const selected = station.id === selectedStationId ? ' selected' : '';
  const isStop = routeMode && station.id === selectedStopStationId;
  const nextStop = isStop ? ' next-stop stop-selected' : '';
  if(routeMode){
    const n=station.routeNumber;
    const width=n>99?38:30;
    return L.divIcon({className:'route-pin',iconSize:[width,26],iconAnchor:[width/2,13],
      html:`<div class="gas-marker ${markerType}${selected}${nextStop}">${n}</div>`});
  }
  const size = isStop ? 42 : 34;
  return L.divIcon({
    className: '',
    html: `<div class="gas-marker ${markerType}${selected}${nextStop}">${FUEL_ICON}</div>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2]
  });
}

function drawBranchPolyline(geometry, { dashed = false } = {}) {
  if (!geometry?.coordinates?.length) return;
  const baseStyle = { lineCap: 'round', lineJoin: 'round', interactive: false };
  L.geoJSON(geometry, { style: { ...baseStyle, color: '#ffffff', weight: 9, opacity: 0.9 } }).addTo(stationBranchLayer);
  L.geoJSON(geometry, {
    style: {
      ...baseStyle,
      color: '#ea580c',
      weight: 5,
      opacity: 0.95,
      dashArray: dashed ? '8 8' : undefined
    }
  }).addTo(stationBranchLayer);
}

async function previewStationRoute(station) {
  if (!station) return;
  stationBranchLayer.clearLayers();
  const isStop = routeMode && station.id === selectedStopStationId;
  if (isStop) return;

  const req = detourRequestId;
  const ctrl = detourController = new AbortController();

  if (routeMode && currentRoute?.line && currentRoute?.destination) {
    // 1. Vẽ nhanh nhánh nối từ tim tuyến chính tới cây xăng trong lúc chờ API
    if (window.turf) {
      try {
        const pt = window.turf.point([station.lon, station.lat]);
        const nearest = window.turf.nearestPointOnLine(currentRoute.line, pt);
        if (nearest?.geometry?.coordinates) {
          L.polyline(
            [[nearest.geometry.coordinates[1], nearest.geometry.coordinates[0]], [station.lat, station.lon]],
            { color: '#ea580c', weight: 3, dashArray: '5 6', opacity: 0.85, interactive: false }
          ).addTo(stationBranchLayer);
        }
      } catch { /* ignore */ }
    }

    // 2. Vẽ tuyến đường thực tế rẽ vào cây xăng
    if (station.detour?.geometry) {
      stationBranchLayer.clearLayers();
      drawBranchPolyline(station.detour.geometry, { dashed: true });
      return;
    }

    try {
      const { origin, destination } = currentRoute;
      const trip = await computeStationDetour(station, origin, [destination.lat, destination.lon], currentRoute, ctrl.signal);
      if (req !== detourRequestId || selectedStationId !== station.id) return;
      station.detour = trip;
      stationBranchLayer.clearLayers();
      drawBranchPolyline(trip.geometry, { dashed: true });
      const extraDist = formatSignedDistance(Math.max(0, trip.extraDistanceKm));
      const extraTime = formatSignedDuration(Math.max(0, trip.extraDurationMin));
      const legDist = distanceLabel(trip.legToStationKm);
      $('detail-distance').textContent =
        `Cách điểm đi ~${legDist} (mốc tuyến ${distanceLabel(station.routeProgressKm)}) · Rẽ thực tế: ${extraDist}, ${extraTime} (${sideLabel(station.routeSide)}).`;
    } catch { /* giữ đường nối tạm nếu mạng chậm */ }
    return;
  }

  // Chế độ xem thường (chưa tìm lộ trình): vẽ tuyến đường thực tế từ vị trí hiện tại tới cây xăng
  const origin = userPos || getReferencePosition();
  if (!origin) return;
  try {
    const leg = await fetchOsrmLeg(origin, [station.lat, station.lon], ctrl.signal, {
      vehicle: $('vehicle').value,
      includeGeometry: true,
      alternatives: false
    });
    if (req !== detourRequestId || selectedStationId !== station.id) return;
    if (leg?.geometry) {
      stationBranchLayer.clearLayers();
      drawBranchPolyline(leg.geometry, { dashed: false });
      const mins = Math.max(1, Math.round(leg.durationMin));
      $('detail-distance').textContent =
        `${userPos ? 'Đường từ bạn tới trạm' : 'Đường tới trạm'}: ${leg.distanceKm.toFixed(2)} km · ~${mins} phút`;
    }
  } catch { /* bỏ qua nếu lỗi mạng */ }
}

function addSingleStationMarker(station) {
  const isPrimary = routeMode && station.id === selectedStopStationId;
  const marker = L.marker([station.lat, station.lon], {
    icon: createGasIcon(station),
    keyboard: true,
    title: routeMode ? station.routeNumber + ' · ' + station.name + ' · ' + distanceLabel(station.routeProgressKm) : station.name,
    zIndexOffset: isPrimary ? 1200 : (station.id === selectedStationId ? 900 : 100)
  });
  marker.on('click', () => selectStation(station));
  if (routeMode) {
    const label = document.createElement('span');
    label.textContent = (isPrimary ? 'Điểm dừng · ' : '') + station.name + ' · ' + distanceLabel(station.routeProgressKm);
    marker.bindTooltip(label, { direction: 'top', offset: [0, -14], className: 'gas-tooltip' });
  }
  stationsLayer.addLayer(marker);
}

function renderMarkers() {
  stationsLayer.clearLayers();
  visibleStations = filteredAndSortedStations();

  // Ở chế độ tuyến đường dài khi thu nhỏ bản đồ: gom nhóm các trạm sát nhau để không rối mắt
  const shouldCluster = routeMode && map.getZoom() < 13 && visibleStations.length > 14;
  if (!shouldCluster) {
    visibleStations.forEach(addSingleStationMarker);
    renderList();
    return;
  }

  const radiusPx = 38;
  const clusters = [];

  for (const station of visibleStations) {
    if (station.id === selectedStationId || station.id === selectedStopStationId) {
      addSingleStationMarker(station);
      continue;
    }
    const pt = map.latLngToLayerPoint([station.lat, station.lon]);
    let target = null;
    for (const c of clusters) {
      if (Math.hypot(pt.x - c.pt.x, pt.y - c.pt.y) <= radiusPx) {
        target = c;
        break;
      }
    }
    if (target) {
      target.items.push(station);
    } else {
      clusters.push({ pt, items: [station] });
    }
  }

  for (const cluster of clusters) {
    if (cluster.items.length === 1) {
      addSingleStationMarker(cluster.items[0]);
      continue;
    }
    const avgLat = cluster.items.reduce((s, x) => s + x.lat, 0) / cluster.items.length;
    const avgLon = cluster.items.reduce((s, x) => s + x.lon, 0) / cluster.items.length;
    const count = cluster.items.length;
    const marker = L.marker([avgLat, avgLon], {
      icon: L.divIcon({
        className: 'station-cluster-pin',
        iconSize: [34, 34],
        iconAnchor: [17, 17],
        html: `<div class="station-cluster">${count}</div>`
      }),
      title: `${count} trạm xăng gần nhau — bấm để phóng to`,
      zIndexOffset: 200
    });
    marker.on('click', () => {
      const bounds = L.latLngBounds(cluster.items.map((s) => [s.lat, s.lon]));
      map.fitBounds(bounds.pad(0.35), { maxZoom: 15, animate: true });
    });
    stationsLayer.addLayer(marker);
  }
  renderList();
}

function selectStation(station) {
  clearDetourLayer();
  selectedStationId = station.id;
  $('detail-name').textContent = station.name;
  $('detail-address').textContent = station.address;
  $('detail-brand').textContent = station.brand ? `Thương hiệu/đơn vị: ${station.brand}` : 'Chưa có thông tin thương hiệu';
  const sources={
    osm:['OpenStreetMap','https://www.openstreetmap.org/copyright'],
    plx:['Petrolimex','https://www.petrolimex.com.vn/stations.html'],
    pv:['Bizmap · PVOIL','https://bizmap.live/thuong-hieu/pvoil'],
    sg:['Saigon Petro','https://saigonpetro.com.vn/dai-ly-xang-dau']
  };
  const sourceBox=$('detail-source');
  sourceBox.replaceChildren('Nguồn · ');
  for(const key of (station.tags?.source_key||'osm').split('+')){
    if(!Object.hasOwn(sources,key))continue;
    const link=document.createElement('a');
    [link.textContent,link.href]=sources[key];
    link.target='_blank';
    link.rel='noopener noreferrer';
    if(sourceBox.childElementCount)sourceBox.append(' + ');
    sourceBox.append(link);
  }
  $('detail-hours').textContent = `Giờ hoạt động: ${station.openingHours.text}`;

  if (routeMode && Number.isFinite(station.routeProgressKm)) {
    if (station.detour) {
      const extraDist = formatSignedDistance(Math.max(0, station.detour.extraDistanceKm));
      const extraTime = formatSignedDuration(Math.max(0, station.detour.extraDurationMin));
      const legDist = distanceLabel(station.detour.legToStationKm);
      $('detail-distance').textContent =
        `Cách điểm đi ~${legDist} (mốc tuyến ${distanceLabel(station.routeProgressKm)}) · Rẽ thực tế: ${extraDist}, ${extraTime} (${sideLabel(station.routeSide)}).`;
    } else {
      $('detail-distance').textContent =
        `Dọc tuyến sau ${distanceLabel(station.routeProgressKm)} · cách tim đường ${Math.round((station.routeOffsetKm || 0) * 1000)} m (${sideLabel(station.routeSide)}) · Bấm Ghé trạm để tính đường`;
    }
  } else {
    $('detail-distance').textContent = `${userPos ? 'Cách vị trí của bạn' : 'Cách điểm tham chiếu'}: ${distanceLabel(station.distance)}`;
  }

  const isStop = routeMode && station.id === selectedStopStationId;
  const status = statusInfo(station);
  $('detail-status').className = `status-pill ${status.cls}`;
  $('detail-status').textContent = isStop ? `${status.label} · Điểm dừng ghé` : status.label;

  syncStopButtonUI(station);
  syncFavoriteButtonUI(station);
  const routeStationBtn = $('btn-route-station');
  if (routeStationBtn) routeStationBtn.style.display = routeMode ? 'none' : 'flex';
  $('btn-nav-gmaps').textContent=routeMode&&!isStop?'↗ Dẫn theo tuyến':'↗ Dẫn đường';
  $('btn-nav-gmaps').href = buildGoogleMapsNavUrl(station);
  $('detail-card').classList.add('show');
  renderMarkers();
  previewStationRoute(station);
}

function closeDetail() {
  selectedStationId = null;
  clearDetourLayer();
  $('detail-card').classList.remove('show');
  renderMarkers();
}

// ===== TẢI TRẠM THEO KHUNG BẢN ĐỒ =====
async function loadGasStationsInBbox({ force = false } = {}) {
  if (routeMode && !force) return;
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
    if (selectedStationId && !stations.some(s => s.id === selectedStationId)) closeDetail();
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
    if (selectedStationId && !stations.some(s => s.id === selectedStationId)) closeDetail();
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
    userMarker = L.marker(userPos, {
      icon: L.divIcon({ className: '', html: '<div class="user-marker"></div>', iconSize: [18, 18], iconAnchor: [9, 9] }),
      title: 'Vị trí của bạn',
      zIndexOffset: 1000
    }).addTo(map);
  } else {
    userMarker.setLatLng(userPos);
  }
  if (recenter) map.setView(userPos, 15);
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
    position => {
      setUserPosition(position.coords.latitude, position.coords.longitude, { recenter });
      setMapStatus('Đã xác định vị trí của bạn', 'ok');
      if (!routeMode) loadGasStationsInBbox();
      if (!silent) showToast('Đã cập nhật vị trí hiện tại.');
    },
    error => {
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
  routeTarget=null;
  routeRequestId++;
  setBusy($('btn-search'),false);
  routeMode = false;
  currentRoute = null;
  selectedStopStationId = null;
  lastLoadError = null;
  clearDetourLayer();
  if (routeController) routeController.abort();
  routeController = null;
  if (routeLayer) { map.removeLayer(routeLayer); routeLayer = null; }
  paintRoute(null);
  $('remove-stop').hidden=true;
  if (destinationMarker) { map.removeLayer(destinationMarker); destinationMarker = null; }
  $('route-banner').classList.remove('show');
  if (!keepSearchText) $('search-input').value = '';
  $('btn-clear').style.display = $('search-input').value ? 'block' : 'none';
  $('suggest-box').classList.remove('show');
  closeDetail();

  if (userPos) map.setView(userPos, 15, { animate: true });
  else map.fitBounds(VIETNAM_BOUNDS, { animate: true, padding: [22, 22] });
  if (bboxController) bboxController.abort();
  loadGasStationsInBbox();
}

function getDestinationIcon() {
  return L.divIcon({
    className: '',
    html: '<div class="destination-marker"><span>●</span></div>',
    iconSize: [30, 30],
    iconAnchor: [15, 28]
  });
}

async function findGasAlongRoute(destination,previous=null) {
  if (!window.turf) {
    showToast('Thư viện bản đồ chưa tải xong. Hãy tải lại trang.');
    return;
  }

  const origin = previous?.origin || getReferencePosition();
  const vehicle = $('vehicle').value;
  routeTarget = {origin,destination};
  if (!userPos) {
    showToast('Chưa có GPS: lộ trình tạm tính từ điểm tham chiếu hiện tại. Bật GPS để chính xác hơn.');
  }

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
  stations = [];
  selectedStationId = null;
  selectedStopStationId = null;

  if (routeLayer) { map.removeLayer(routeLayer); routeLayer = null; }
  paintRoute(null);
  $('remove-stop').hidden=true;
  if (destinationMarker) { map.removeLayer(destinationMarker); destinationMarker = null; }
  $('route-banner').classList.remove('show');
  $('detail-card').classList.remove('show');
  renderMarkers();

  setMapStatus('Đang tính toán lộ trình...', 'loading');
  setBusy($('btn-search'), true, 'Đang tìm...');

  try {
    const choices=previous?.choices || await compareTrips(origin,[destination.lat,destination.lon],controller.signal,vehicle);
    if (requestId !== routeRequestId || controller.signal.aborted) return;
    $('road-summary').style.display='';
    const picker=$('route-choice');
    const short=chooseTrip(choices,true),fast=chooseTrip(choices,false);
    const mainLeg=picker.value==='short'?short:fast;
    picker.options[0].textContent='Ít km · '+short.distanceKm.toFixed(2)+' km';
    picker.options[1].textContent='Nhanh · '+Math.max(1,Math.round(fast.durationMin))+' phút';
    const road=mainLeg.firstLeg?.summary?.split(',')[0];
    $('road-summary').textContent=(vehicle==='scooter'?'Xe máy':'Ô tô')+(short===fast?' · Một tuyến ưu tiên':'')+(road?' · qua '+road:'');
        const line = { type: 'Feature', properties: {}, geometry: mainLeg.geometry };
    const routeLengthKm = window.turf.length(line, { units: 'kilometers' });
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
    currentRoute = { origin, line, destination, choices, ...baseRoute };

    currentRoute.steps=mainLeg.steps;
    routeLayer=paintRoute(line.geometry,mainLeg.steps);

    destinationMarker = L.marker([destination.lat, destination.lon], {
      icon: getDestinationIcon(),
      title: destination.name,
      zIndexOffset: 900
    }).addTo(map);

    fitTrip();
    const seconds=Math.max(1,Math.round(baseRoute.durationMin*60));
    const eta=seconds<600 ? (Math.floor(seconds/60)+" phút "+seconds%60+" giây") : Math.round(seconds/60)+" phút";
    const distText = baseRoute.distanceKm.toFixed(2)+" km · khoảng "+eta;
    $('route-title').textContent = `Đường đến ${destination.name}`;
    $('route-subtitle').textContent = `${distText} · đang quét trạm xăng dọc tuyến...`;
    $('route-banner').classList.add('show');
    setMapStatus('Đang tìm cây xăng bám sát tuyến đường...', 'loading');

    const snapshot=await getSnapshot();
    if(requestId!==routeRequestId||controller.signal.aborted)return;
    const elements=snapshot?.stations||[];
    if(!snapshot){
      for(const query of buildRouteOverpassQueries(line)){
        const part=await queryOverpass(query,controller.signal);
        if(requestId!==routeRequestId||controller.signal.aborted)return;
        elements.push(...part);
      }
    }
    const candidates=parseOverpassElements(elements);
    const onRoute=numbered(alongRoute(line.geometry.coordinates,candidates,ROUTE_BUFFER_KM));
    currentRoute.candidates=candidates;
    currentRoute.mainStations=stations=onRoute;
    lastLoadError=null;
    updateStationDistances();
    fitTrip();
    const nextStop = pickRecommendedNextStop(stations);
    if (nextStop) {

      $('route-subtitle').textContent = `${distText} · ${onRoute.length} trạm sát tuyến`;
      currentRoute.summary=$('route-subtitle').textContent;
      renderMarkers();
      setMapStatus(`Tìm thấy ${onRoute.length} cây xăng dọc tuyến`, 'ok');
      if(vehicle==='car') enrichTopStationsWithDetour(onRoute,origin,destination,baseRoute,controller.signal).then(ranked=>{
        if(requestId!==routeRequestId||controller.signal.aborted||stations!==onRoute)return;
        const best=pickRecommendedNextStop(ranked);
        if(best&&best.detour)setMapStatus(onRoute.length+' trạm · Gợi ý số '+best.routeNumber+' · '+best.name,'ok');
        renderList();
      }).catch(()=>{}); 
    } else {
      renderMarkers();
      $('route-subtitle').textContent = `${distText} · không có trạm trong phạm vi ${Math.round(ROUTE_BUFFER_KM * 1000)} m`;
      currentRoute.summary=$('route-subtitle').textContent;
      setMapStatus('Không tìm thấy cây xăng sát tuyến đường', 'error');
      showToast('Không tìm thấy cây xăng cách tuyến dưới 500 m.');
    }
  } catch (error) {
    if (error.name === 'AbortError' || requestId !== routeRequestId) return;
    lastLoadError = error.message || 'Lỗi kết nối dữ liệu cây xăng';
    if (!currentRoute) {
      routeMode = false;
    } else {
      $('route-subtitle').textContent = `${currentRoute.distanceKm.toFixed(1)} km · lỗi tải trạm xăng (bấm ↻ để thử lại)`;
    }
    setMapStatus('Không thể hoàn tất tìm cây xăng dọc tuyến', 'error');
    showToast(lastLoadError);
    renderMarkers();
  } finally {
    if (requestId === routeRequestId) setBusy($('btn-search'), false);
  }
}

// ===== GỢI Ý & TÌM KIẾM ĐỊA ĐIỂM =====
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
  items.forEach(item => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'suggest-item';
    const icon = document.createElement('span');
    icon.className = 'suggest-pin';
    icon.textContent = '⌖';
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
  if (!VIETNAM_BOUNDS.contains([lat, lon])) {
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
    showToast('Nhập tên địa điểm hoặc địa chỉ cần tìm.');
    $('search-input').focus();
    return;
  }
  $('suggest-box').classList.remove('show');
  clearTimeout(searchTimer);
  try {
    const items = await searchPlaces(query);
    if (!items?.length) throw new Error('Không tìm thấy địa điểm. Thử thêm tên quận/tỉnh.');
    await chooseDestination(items[0]);
  } catch (error) {
    if (error.name !== 'AbortError') showToast(error.message || 'Không thể tìm địa điểm.');
  }
}

// ===== SỰ KIỆN GIAO DIỆN =====
$('btn-recenter').addEventListener('click', () => {
  if (userPos) {
    map.setView(userPos, 16);
    if (!routeMode) loadGasStationsInBbox();
  } else {
    requestUserLocation({ recenter: true });
  }
});
$('btn-zoom-in').addEventListener('click', () => map.zoomIn());
$('btn-zoom-out').addEventListener('click', () => map.zoomOut());
$('btn-refresh').addEventListener('click', () => {
  if (routeMode && currentRoute?.destination) findGasAlongRoute(currentRoute.destination);
  else loadGasStationsInBbox({ force: true });
});
$('btn-close-detail').addEventListener('click', closeDetail);
$('btn-zoom-station').addEventListener('click', () => {
  const station = stations.find(s => s.id === selectedStationId) || favoriteStationsMap.get(selectedStationId);
  if (station) map.setView([station.lat, station.lon], 17, { animate: true });
});
$('btn-route-station')?.addEventListener('click', () => {
  const station = stations.find(s => s.id === selectedStationId) || favoriteStationsMap.get(selectedStationId);
  if (!station) return;
  closeDetail();
  chooseDestination({ lat: station.lat, lon: station.lon, name: station.name, display_name: station.address || station.name });
});
$('btn-toggle-stop').addEventListener('click', () => {
  const station = stations.find(s => s.id === selectedStationId);
  if (station) toggleStopStation(station);
});
$('btn-toggle-fav').addEventListener('click', () => {
  const station = stations.find(s => s.id === selectedStationId) || favoriteStationsMap.get(selectedStationId);
  if (station) toggleFavoriteStation(station);
});
$('btn-clear-route').addEventListener('click', () => clearRoute());

document.querySelectorAll('.chip').forEach(button => {
  button.addEventListener('click', () => {
    currentFilter = button.dataset.filter;
    document.querySelectorAll('.chip').forEach(chip => chip.classList.toggle('active', chip === button));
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

$('search-input').addEventListener('keydown', event => {
  if (event.key === 'Enter') {
    event.preventDefault();
    submitSearch();
  }
  if (event.key === 'Escape') $('suggest-box').classList.remove('show');
});
$('btn-search').addEventListener('click', submitSearch);
$('btn-clear').addEventListener('click', () => {
  if (routeMode) {
    clearRoute();
  } else {
    $('search-input').value = '';
    $('btn-clear').style.display = 'none';
    $('suggest-box').classList.remove('show');
    $('search-input').focus();
  }
});
document.addEventListener('click', event => {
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
map.on('zoomend', () => {if(routeMode)renderMarkers();else scheduleBboxLoad(250)});

// ===== ĐIỀU HƯỚNG TURN-BY-TURN & TỰ TÌM LẠI ĐƯỜNG =====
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
      destinationName: currentRoute.destination?.name || ''
    };
  }
  return {
    line: currentRoute.line,
    steps: currentRoute.steps || [],
    distanceKm: currentRoute.distanceKm,
    durationMin: currentRoute.durationMin,
    destinationName: currentRoute.destination?.name || ''
  };
}

async function rerouteDuringNavigation(newOrigin) {
  if (!routeMode || !currentRoute?.destination) return;
  const vehicle = $('vehicle').value;
  const dest = currentRoute.destination;
  const stop = getActiveStopStation();
  const ctrl = new AbortController();

  if (stop) {
    const baseChoices = await compareTrips(newOrigin, [dest.lat, dest.lon], ctrl.signal, vehicle);
    const preferShort = $('route-choice').value === 'short';
    const baseMain = chooseTrip(baseChoices, preferShort);
    const baseRoute = { vehicle, distanceKm: baseMain.distanceKm, durationMin: baseMain.durationMin };
    const detour = await computeStationDetour(stop, newOrigin, [dest.lat, dest.lon], baseRoute, ctrl.signal);
    currentRoute.origin = newOrigin;
    currentRoute.choices = baseChoices;
    stop.detour = detour;
    if (routeLayer) map.removeLayer(routeLayer);
    routeLayer = paintRoute(detour.geometry, detour.steps);
    navController.notifyRouteUpdated();
    return;
  }

  const choices = await compareTrips(newOrigin, [dest.lat, dest.lon], ctrl.signal, vehicle);
  const preferShort = $('route-choice').value === 'short';
  const mainLeg = chooseTrip(choices, preferShort);
  const line = { type: 'Feature', properties: {}, geometry: mainLeg.geometry };

  currentRoute.origin = newOrigin;
  currentRoute.choices = choices;
  currentRoute.line = line;
  currentRoute.steps = mainLeg.steps;
  currentRoute.distanceKm = mainLeg.distanceKm;
  currentRoute.durationMin = mainLeg.durationMin;

  if (routeLayer) map.removeLayer(routeLayer);
  routeLayer = paintRoute(line.geometry, mainLeg.steps);
  if (currentRoute.candidates?.length) {
    const onRoute = numbered(alongRoute(line.geometry.coordinates, currentRoute.candidates, ROUTE_BUFFER_KM));
    currentRoute.mainStations = stations = onRoute;
    renderMarkers();
  }
  navController.notifyRouteUpdated();
}

const navController = new NavigationController({
  map,
  getActiveTrip: getActiveTripForNav,
  onReroute: rerouteDuringNavigation,
  onUserPosition: (lat, lon) => {
    userPos = [lat, lon];
    if (userMarker) userMarker.setLatLng(userPos);
  },
  onToast: showToast,
  onStop: () => {
    if (routeMode) fitTrip();
  }
});

$('btn-start-nav')?.addEventListener('click', () => {
  setPickOnMapMode(false);
  navController.start();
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
const mobileQuery = window.matchMedia('(max-width: 700px)');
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
  if (arrow) arrow.textContent = mobilePanelExpanded ? '▴' : '▾';
  if (label) {
    const count = visibleStations.length;
    if (mobilePanelExpanded) {
      label.textContent = count ? `Thu gọn danh sách (${count} trạm)` : 'Thu gọn';
    } else {
      label.textContent = count ? `Xem ${count} trạm & bộ lọc` : 'Mở bộ lọc & danh sách';
    }
  }
}

$('btn-panel-toggle')?.addEventListener('click', () => {
  mobilePanelExpanded = !mobilePanelExpanded;
  syncMobilePanelToggle();
});

// ===== CHỌN VỊ TRÍ TRÊN BẢN ĐỒ LÀM ĐIỂM ĐẾN =====
let pickOnMapMode = false;

function setPickOnMapMode(enabled) {
  pickOnMapMode = Boolean(enabled);
  document.body.classList.toggle('pick-map-mode', pickOnMapMode);
  $('btn-pick-map')?.classList.toggle('active', pickOnMapMode);
  $('pick-map-bar')?.classList.toggle('show', pickOnMapMode);
  if (pickOnMapMode) {
    $('suggest-box')?.classList.remove('show');
    closeDetail();
    if (mobileQuery.matches && mobilePanelExpanded) {
      mobilePanelExpanded = false;
      syncMobilePanelToggle();
    }
  }
}

function selectMapPointAsDestination(latlng) {
  const lat = Number(latlng.lat);
  const lon = Number(latlng.lng);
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
    selectMapPointAsDestination(event.latlng);
    return;
  }
  if (mobileQuery.matches && mobilePanelExpanded) {
    mobilePanelExpanded = false;
    syncMobilePanelToggle();
  }
});

// Nhấn giữ (điện thoại) hoặc chuột phải (máy tính) lên bản đồ để chọn nhanh điểm đến
map.on('contextmenu', (event) => {
  if (navController.active) return;
  if (!VIETNAM_BOUNDS.contains(event.latlng)) {
    showToast('Vị trí này nằm ngoài phạm vi Việt Nam.');
    return;
  }
  const wrap = document.createElement('div');
  wrap.className = 'map-pick-popup';
  const coordsText = document.createElement('small');
  coordsText.textContent = `${event.latlng.lat.toFixed(5)}, ${event.latlng.lng.toFixed(5)}`;
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'map-pick-popup-btn';
  btn.textContent = '↗ Chọn làm điểm đến';
  btn.onclick = () => {
    map.closePopup();
    selectMapPointAsDestination(event.latlng);
  };
  wrap.append(coordsText, btn);
  L.popup({ closeButton: true, maxWidth: 220 })
    .setLatLng(event.latlng)
    .setContent(wrap)
    .openOn(map);
});

mobileQuery.addEventListener?.('change', syncMobilePanelToggle);
syncMobilePanelToggle();

// ===== KHỞI ĐỘNG =====
function initialize() {
  setMapStatus('Bản đồ Việt Nam · đang xác định vị trí của bạn...', 'loading');
  requestUserLocation({ recenter: true, silent: true });
  if (map.getZoom() >= MIN_STATION_ZOOM) loadGasStationsInBbox();
  else setMapStatus('Đang xem toàn quốc Việt Nam · phóng to để tải cây xăng', 'idle');
}

setTimeout(() => map.invalidateSize(), 100);
window.addEventListener('resize', () => map.invalidateSize());
initialize();
