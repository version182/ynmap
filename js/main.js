import {
  DEFAULT_CENTER,
  VIETNAM_BOUNDS_COORDS,
  MIN_STATION_ZOOM,
  ROUTE_BUFFER_KM,
  DETOUR_TOP_K,
  MAX_ROUTE_HISTORY,
  FUEL_ICON
} from './config.js';
import {
  evaluateOpeningHours,
  distanceKm,
  distanceLabel,
  formatSignedDistance,
  formatSignedDuration,
  detectSideOfRoute,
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
  fetchOsrmLeg,
  enrichTopStationsWithDetour,
  searchPlacesApi
} from './api.js?v=31';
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
let detourLayer = null;
const stationsLayer = L.layerGroup().addTo(map);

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
  if (detourLayer) {
    map.removeLayer(detourLayer);
    detourLayer = null;
  }
}

function drawDetourGeometries(geom1, geom2) {
  clearDetourLayer({ abort: false });
  const layers = [];
  for (const geom of [geom1, geom2]) {
    if (!geom) continue;
    layers.push(L.geoJSON(geom, {
      style: { color: '#ffffff', weight: 9, opacity: 0.95, lineCap: 'round', lineJoin: 'round' }
    }));
    layers.push(L.geoJSON(geom, {
      style: { color: '#ea580c', weight: 5, opacity: 0.95, dashArray: '8, 6', lineCap: 'round', lineJoin: 'round' }
    }));
  }
  if (layers.length) detourLayer = L.featureGroup(layers).addTo(map);
}

async function renderDetourRoute(station) {
  if (!routeMode || !currentRoute?.destination || !station) {
    clearDetourLayer();
    return;
  }

  if (station.detour?.leg1Geometry && station.detour?.leg2Geometry) {
    clearDetourLayer({ abort: true });
    drawDetourGeometries(station.detour.leg1Geometry, station.detour.leg2Geometry);
    return;
  }

  clearDetourLayer({ abort: true });
  const controller = new AbortController();
  detourController = controller;
  const reqId = ++detourRequestId;
  const origin = currentRoute.origin || getReferencePosition();
  const stationLatLon = [station.lat, station.lon];
  const destLatLon = [currentRoute.destination.lat, currentRoute.destination.lon];

  try {
    const [leg1, leg2] = await Promise.all([
      fetchOsrmLeg(origin, stationLatLon, controller.signal, { includeGeometry: true }),
      fetchOsrmLeg(stationLatLon, destLatLon, controller.signal, { includeGeometry: true })
    ]);
    if (reqId !== detourRequestId || controller.signal.aborted) return;

    const viaDistanceKm = leg1.distanceKm + leg2.distanceKm;
    const viaDurationMin = leg1.durationMin + leg2.durationMin;
    station.detour = {
      viaDistanceKm,
      viaDurationMin,
      legToStationKm: leg1.distanceKm,
      legToStationMin: leg1.durationMin,
      extraDistanceKm: viaDistanceKm - currentRoute.distanceKm,
      extraDurationMin: viaDurationMin - currentRoute.durationMin,
      leg1Geometry: leg1.geometry,
      leg2Geometry: leg2.geometry,
      source: 'osrm'
    };

    drawDetourGeometries(leg1.geometry, leg2.geometry);
    if (selectedStationId === station.id) selectStation(station, { skipDetourRender: true });
  } catch (err) {
    if (err?.name !== 'AbortError' && reqId === detourRequestId) {
      const fallbackLine = {
        type: 'LineString',
        coordinates: [[origin[1], origin[0]], [station.lon, station.lat], [destLatLon[1], destLatLon[0]]]
      };
      drawDetourGeometries(fallbackLine, null);
    }
  }
}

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
    return `https://www.google.com/maps/dir/?api=1${originParam}&destination=${encodeURIComponent(`${dest.lat},${dest.lon}`)}${waypointsParam}&travelmode=driving`;
  }

  return `https://www.google.com/maps/dir/?api=1${originParam}&destination=${encodeURIComponent(`${station.lat},${station.lon}`)}&travelmode=driving`;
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
  btn.textContent = isStop ? '✓ Điểm dừng' : '+ Ghé trạm';
}

function toggleStopStation(station) {
  if (!routeMode || !currentRoute?.destination || !station) return;
  if (selectedStopStationId === station.id) {
    selectedStopStationId = null;
    showToast(`Đã bỏ điểm dừng ${station.name}. Link dẫn đường đi thẳng tới đích.`);
  } else {
    selectedStopStationId = station.id;
    showToast(`Đã chọn ${station.name} làm điểm dừng ghé trên lộ trình.`);
  }

  stations.forEach(s => { s.isNextStop = s.id === selectedStopStationId; });
  const targetForDetour = getActiveStopStation() || station;
  selectStation(station, { skipDetourRender: true });
  renderDetourRoute(targetForDetour);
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
  const size = isStop ? 42 : 34;
  return L.divIcon({
    className: '',
    html: `<div class="gas-marker ${markerType}${selected}${nextStop}">${FUEL_ICON}</div>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2]
  });
}

function renderMarkers() {
  stationsLayer.clearLayers();
  visibleStations = filteredAndSortedStations();
  visibleStations.forEach(station => {
    const isPrimary = routeMode && station.id === selectedStopStationId;
    const marker = L.marker([station.lat, station.lon], {
      icon: createGasIcon(station),
      keyboard: true,
      title: station.name,
      zIndexOffset: isPrimary ? 1200 : (station.id === selectedStationId ? 800 : 0)
    });
    marker.on('click', () => selectStation(station));
    if (isPrimary) {
      marker.bindTooltip(`Điểm dừng: ${station.name}`, {
        permanent: true,
        direction: 'top',
        offset: [0, -22],
        className: 'gas-tooltip'
      });
    }
    stationsLayer.addLayer(marker);
  });
  renderList();
}

function selectStation(station, { skipDetourRender = false } = {}) {
  selectedStationId = station.id;
  $('detail-name').textContent = station.name;
  $('detail-address').textContent = station.address;
  $('detail-brand').textContent = station.brand ? `Thương hiệu/đơn vị: ${station.brand}` : 'Chưa có thông tin thương hiệu';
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
        `Dọc tuyến sau ${distanceLabel(station.routeProgressKm)} · cách tim đường ${Math.round((station.routeOffsetKm || 0) * 1000)} m (${sideLabel(station.routeSide)}) · đang vẽ đường rẽ...`;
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
  $('btn-nav-gmaps').href = buildGoogleMapsNavUrl(station);
  $('detail-card').classList.add('show');
  renderMarkers();

  if (!skipDetourRender) {
    if (routeMode) renderDetourRoute(station);
    else clearDetourLayer();
  }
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
  routeMode = false;
  currentRoute = null;
  selectedStopStationId = null;
  lastLoadError = null;
  clearDetourLayer();
  if (routeController) routeController.abort();
  routeController = null;
  if (routeLayer) { map.removeLayer(routeLayer); routeLayer = null; }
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

async function findGasAlongRoute(destination) {
  if (!window.turf) {
    showToast('Thư viện bản đồ chưa tải xong. Hãy tải lại trang.');
    return;
  }

  const origin = getReferencePosition();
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
  if (destinationMarker) { map.removeLayer(destinationMarker); destinationMarker = null; }
  $('route-banner').classList.remove('show');
  $('detail-card').classList.remove('show');
  renderMarkers();

  setMapStatus('Đang tính toán lộ trình...', 'loading');
  setBusy($('btn-search'), true, 'Đang tìm...');

  try {
    const mainLeg = await fetchOsrmLeg(origin, [destination.lat, destination.lon], controller.signal, { includeGeometry: true, preferShorter: true });
    if (requestId !== routeRequestId || controller.signal.aborted) return;

    const line = { type: 'Feature', properties: {}, geometry: mainLeg.geometry };
    const routeLengthKm = window.turf.length(line, { units: 'kilometers' });
    if (!Number.isFinite(routeLengthKm) || routeLengthKm <= 0) {
      throw new Error('Tuyến đường không có dữ liệu tọa độ hợp lệ.');
    }

    const baseRoute = {
      distanceKm: mainLeg.distanceKm,
      durationMin: mainLeg.durationMin,
      routeLengthKm
    };

    routeHistoryList = addRouteHistory(routeHistoryList, destination, baseRoute);
    routeMode = true;
    currentRoute = { origin, line, destination, ...baseRoute };

    const routeHalo = L.geoJSON(line, { style: { color: '#ffffff', weight: 11, opacity: 1, lineCap: 'round', lineJoin: 'round' } });
    const routeCore = L.geoJSON(line, { style: { color: '#4285f4', weight: 6, opacity: 0.98, lineCap: 'round', lineJoin: 'round' } });
    routeLayer = L.featureGroup([routeHalo, routeCore]).addTo(map);

    destinationMarker = L.marker([destination.lat, destination.lon], {
      icon: getDestinationIcon(),
      title: destination.name,
      zIndexOffset: 900
    }).addTo(map);

    const mobileLayout = window.matchMedia('(max-width: 700px)').matches;
    const topPadding = mobileLayout ? Math.round(window.innerHeight * 0.54) : 60;
    map.fitBounds(routeLayer.getBounds(), {
      paddingTopLeft: mobileLayout ? [18, topPadding] : [420, 60],
      paddingBottomRight: [70, 70],
      maxZoom: 15
    });

    const distText = `${baseRoute.distanceKm.toFixed(1)} km · khoảng ${Math.max(1, Math.round(baseRoute.durationMin))} phút`;
    $('route-title').textContent = `Đường đến ${destination.name}`;
    $('route-subtitle').textContent = `${distText} · đang quét trạm xăng dọc tuyến...`;
    $('route-banner').classList.add('show');
    setMapStatus('Đang tìm cây xăng bám sát tuyến đường...', 'loading');

    const queries = buildRouteOverpassQueries(line);
    if (!queries.length) throw new Error('Không thể tạo vùng tìm kiếm dọc tuyến.');

    const allElements = [];
    for (let i = 0; i < queries.length; i++) {
      if (queries.length > 1) setMapStatus(`Đang quét đoạn ${i + 1}/${queries.length} của tuyến đường...`, 'loading');
      const part = await queryOverpass(queries[i], controller.signal);
      if (requestId !== routeRequestId || controller.signal.aborted) return;
      allElements.push(...part);
    }

    const candidates = parseOverpassElements(allElements);
    const onRoute = [];
    for (const rawStation of candidates) {
      try {
        const point = window.turf.point([rawStation.lon, rawStation.lat]);
        const snapped = window.turf.nearestPointOnLine(line, point, { units: 'kilometers' });
        const offsetKm = Number(snapped.properties?.dist);
        const progressKm = Number(snapped.properties?.location);
        if (!Number.isFinite(offsetKm) || !Number.isFinite(progressKm)) continue;
        if (offsetKm <= ROUTE_BUFFER_KM && progressKm >= 0) {
          const side = detectSideOfRoute(line, progressKm, routeLengthKm, rawStation, offsetKm);
          onRoute.push({
            ...rawStation,
            routeOffsetKm: offsetKm,
            routeProgressKm: progressKm,
            routeSide: side,
            detour: null,
            isNextStop: false
          });
        }
      } catch (_) {}
    }

    onRoute.sort((a, b) => a.routeProgressKm - b.routeProgressKm || a.routeOffsetKm - b.routeOffsetKm);

    if (onRoute.length) {
      setMapStatus(`Đang tính đường rẽ thực tế cho ${Math.min(DETOUR_TOP_K, onRoute.length)} trạm gần nhất...`, 'loading');
      stations = await enrichTopStationsWithDetour(onRoute, origin, destination, baseRoute, controller.signal);
      if (requestId !== routeRequestId || controller.signal.aborted) return;
    } else {
      stations = [];
    }

    lastLoadError = null;
    updateStationDistances();

    const nextStop = pickRecommendedNextStop(stations);
    if (nextStop) {
      nextStop.isNextStop = true;
      selectedStopStationId = nextStop.id;
      $('route-subtitle').textContent = `${distText} · ${onRoute.length} trạm sát tuyến`;
      selectStation(nextStop);
      setMapStatus(`Tìm thấy ${onRoute.length} cây xăng dọc tuyến`, 'ok');
      const extraInfo = nextStop.detour
        ? `rẽ thêm ${formatSignedDistance(Math.max(0, nextStop.detour.extraDistanceKm))}, ${formatSignedDuration(Math.max(0, nextStop.detour.extraDurationMin))}`
        : `mốc ${distanceLabel(nextStop.routeProgressKm)}`;
      showToast(`Đề xuất điểm dừng: ${nextStop.name} (${extraInfo}).`);
    } else {
      renderMarkers();
      $('route-subtitle').textContent = `${distText} · không có trạm trong phạm vi ${Math.round(ROUTE_BUFFER_KM * 1000)} m`;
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
map.on('zoomend', () => scheduleBboxLoad(250));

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
