import {signSvg} from './road-types.js?v=9110';
import {reminder} from './profile.js?v=9110';
import {currentSpeedLimit,speedDisplay} from './speed.js?v=9110';
import {active as ruleActive} from './schedule.js?v=9110';
import { distanceKm, lineLengthKm, pointAlongLine } from './geo.js';
import { buildLaneStripElement } from './guidance.js';

const MANEUVER_LABELS = {
  left: 'Rẽ trái',
  right: 'Rẽ phải',
  'slight left': 'Chếch trái',
  'slight right': 'Chếch phải',
  'sharp left': 'Rẽ gắt trái',
  'sharp right': 'Rẽ gắt phải',
  straight: 'Đi thẳng',
  uturn: 'Quay đầu'
};

const MANEUVER_ICONS = {
  left: '↰',
  right: '↱',
  'slight left': '↖',
  'slight right': '↗',
  'sharp left': '↙',
  'sharp right': '↘',
  straight: '↑',
  uturn: '↶',
  roundabout: '⟳',
  arrive: '⚑',
  depart: '↑'
};

const OFF_ROUTE_THRESHOLD_M = 45;
const OFF_ROUTE_CONSECUTIVE_FIXES = 2;
const REROUTE_COOLDOWN_MS = 10000;
const ARRIVE_THRESHOLD_M = 30;
const MAX_ACCEPTED_ACCURACY_M = 65;

export function normalizeAngle(deg) {
  return ((deg % 360) + 360) % 360;
}

export function smoothAngle(prevDeg, nextDeg, alpha = 0.35) {
  if (!Number.isFinite(prevDeg)) return normalizeAngle(nextDeg);
  if (!Number.isFinite(nextDeg)) return normalizeAngle(prevDeg);
  let diff = normalizeAngle(nextDeg) - normalizeAngle(prevDeg);
  if (diff > 180) diff -= 360;
  if (diff < -180) diff += 360;
  return normalizeAngle(prevDeg + diff * alpha);
}

export function computeBearing(fromLatLon, toLatLon) {
  const toRad = (d) => (d * Math.PI) / 180;
  const toDeg = (r) => (r * 180) / Math.PI;
  const lat1 = toRad(fromLatLon[0]);
  const lat2 = toRad(toLatLon[0]);
  const dLon = toRad(toLatLon[1] - fromLatLon[1]);
  const y = Math.sin(dLon) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
  return normalizeAngle(toDeg(Math.atan2(y, x)));
}

export function formatManeuverInstruction(step, isLastStep = false) {
  const m = step?.maneuver;
  if (!m) return { action: 'Đi thẳng', icon: '↑', road: step?.name || '', speechBase: 'Đi thẳng' };

  let action = MANEUVER_LABELS[m.modifier] || 'Đi tiếp';
  let icon = MANEUVER_ICONS[m.modifier] || '↑';

  if (m.type === 'depart') {
    action = 'Xuất phát';
    icon = MANEUVER_ICONS.depart;
  } else if (m.type === 'arrive') {
    action = isLastStep ? 'Đến điểm đến' : 'Đến trạm xăng dừng chân';
    icon = MANEUVER_ICONS.arrive;
  } else if (m.type === 'roundabout' || m.type === 'rotary') {
    action = m.exit ? `Vào vòng xuyến, ra lối thứ ${m.exit}` : 'Vào vòng xuyến';
    icon = MANEUVER_ICONS.roundabout;
  } else if (m.type === 'fork') {
    if (m.modifier?.includes('left')) {
      action = 'Giữ làn bên trái';
      icon = '↖';
    } else if (m.modifier?.includes('right')) {
      action = 'Giữ làn bên phải';
      icon = '↗';
    } else {
      action = 'Đi thẳng theo nhánh';
      icon = '↑';
    }
  } else if (m.type === 'merge') {
    action = 'Nhập làn';
    icon = m.modifier?.includes('left') ? '↖' : m.modifier?.includes('right') ? '↗' : '↑';
  }

  const road = m.type === 'arrive' ? '' : (step?.name || '').trim();
  const speechBase = road ? `${action} vào ${road}` : action;
  return { action, icon, road, speechBase };
}

export function formatSpokenDistance(meters) {
  if (!Number.isFinite(meters) || meters <= 0) return '';
  if (meters >= 1000) {
    const km = (meters / 1000).toFixed(1).replace('.0', '').replace('.', ' phẩy ');
    return `${km} ki lô mét`;
  }
  const rounded = meters >= 100 ? Math.round(meters / 50) * 50 : Math.max(10, Math.round(meters / 10) * 10);
  return `${rounded} mét`;
}

export function formatNavDistance(meters) {
  if (!Number.isFinite(meters) || meters < 0) return '--';
  if (meters < 1000) return `${Math.max(0, Math.round(meters / 10) * 10)} m`;
  return `${(meters / 1000).toFixed(meters >= 10000 ? 0 : 1)} km`;
}

export function formatEtaClock(remainingMinutes, now = new Date()) {
  const mins = Math.max(1, Math.round(remainingMinutes || 0));
  const arrival = new Date(now.getTime() + mins * 60000);
  const hh = String(arrival.getHours()).padStart(2, '0');
  const mm = String(arrival.getMinutes()).padStart(2, '0');
  const durText = mins >= 60 ? `${Math.floor(mins / 60)} giờ ${mins % 60} phút` : `${mins} phút`;
  return { durText, clockText: `${hh}:${mm}` };
}

export function computeRouteProgress(latLon, routeFeature, totalDistanceKm, totalDurationMin, turfLib) {
  const hasTurf = typeof turfLib?.point === 'function' && typeof turfLib?.nearestPointOnLine === 'function';
  if (!routeFeature?.geometry?.coordinates?.length || !hasTurf) {
    return {
      offRouteMeters: 0,
      remainingMeters: (totalDistanceKm || 0) * 1000,
      remainingMin: totalDurationMin || 0,
      snappedLatLon: latLon
    };
  }

  const pt = turfLib.point([latLon[1], latLon[0]]);
  const nearest = turfLib.nearestPointOnLine(routeFeature, pt, { units: 'kilometers' });
  const offRouteMeters = (nearest?.properties?.dist ?? 0) * 1000;
  const coords = routeFeature.geometry.coordinates;
  const endPt = turfLib.point(coords[coords.length - 1]);

  let remainingKm = totalDistanceKm || 0;
  try {
    const sliced = turfLib.lineSlice(nearest, endPt, routeFeature);
    const len = typeof turfLib.length === 'function' ? turfLib.length(sliced, { units: 'kilometers' }) : lineLengthKm(sliced);
    if (Number.isFinite(len)) remainingKm = len;
  } catch {
    remainingKm = distanceKm(latLon, [coords[coords.length - 1][1], coords[coords.length - 1][0]]);
  }

  const ratio = totalDistanceKm > 0 ? Math.min(1, Math.max(0, remainingKm / totalDistanceKm)) : 0;
  const remainingMin = (totalDurationMin || 0) * ratio;
  const snapped = nearest?.geometry?.coordinates;
  return {
    segmentIndex:nearest?.properties?.index,
    progressKm: nearest?.properties?.location,
    offRouteMeters,
    remainingMeters: remainingKm * 1000,
    remainingMin,
    snappedLatLon: snapped ? [snapped[1], snapped[0]] : latLon
  };
}

export class VoiceAnnouncer {
  constructor() {
    this.muted = false;
    this.voice = null;
    this.audioCtx = null;
    this._bindVoices();
  }

  _bindVoices() {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const pick = () => {
      const voices = window.speechSynthesis.getVoices() || [];
      this.voice =
        voices.find((v) => /^vi(-|_)?VN$/i.test(v.lang) && /google|linh|hoaimy|namminh/i.test(v.name)) ||
        voices.find((v) => /^vi/i.test(v.lang)) ||
        null;
    };
    pick();
    window.speechSynthesis.onvoiceschanged = pick;
  }

  unlock() {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance('');
        u.volume = 0;
        window.speechSynthesis.speak(u);
      } catch { /* ignore */ }
    }
  }

  beep() {
    if (this.muted || typeof window === 'undefined') return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    try {
      if (!this.audioCtx) this.audioCtx = new AudioCtx();
      const osc = this.audioCtx.createOscillator();
      const gain = this.audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.value = 880;
      gain.gain.setValueAtTime(0.08, this.audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, this.audioCtx.currentTime + 0.18);
      osc.connect(gain);
      gain.connect(this.audioCtx.destination);
      osc.start();
      osc.stop(this.audioCtx.currentTime + 0.19);
    } catch { /* ignore */ }
  }

  speak(text, { priority = false } = {}) {
    if (this.muted || !text) return;
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      this.beep();
      return;
    }
    try {
      if (priority) window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = 'vi-VN';
      utter.rate = 1.03;
      utter.pitch = 1.0;
      if (this.voice) utter.voice = this.voice;
      utter.onerror = () => this.beep();
      window.speechSynthesis.speak(utter);
    } catch {
      this.beep();
    }
  }

  stop() {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try { window.speechSynthesis.cancel(); } catch { /* ignore */ }
    }
  }
}


export function computeAdaptiveCamera(speedKmh) {
  const s = Number.isFinite(speedKmh) ? Math.max(0, speedKmh) : 0;
  if (s <= 20) return { zoom: 17.6, pitch: 54 };
  if (s <= 50) {
    const t = (s - 20) / 30;
    return { zoom: +(17.6 - t * 0.7).toFixed(2), pitch: Math.round(54 - t * 4) };
  }
  const t = Math.min(1, (s - 50) / 40);
  return { zoom: +(16.9 - t * 1.3).toFixed(2), pitch: Math.round(50 - t * 8) };
}

export class NavigationController {
  constructor({ map, getActiveTrip, onReroute, onUserPosition, onPinCamera, onToast, onStop }) {
    this.map = map;
    this.getActiveTrip = getActiveTrip;
    this.onReroute = onReroute;
    this.onUserPosition = onUserPosition;
    this.onPinCamera = onPinCamera;
    this.simTimer = null;
    this.simulating = false;
    if (this._el('btn-sim-speed')) this._el('btn-sim-speed').hidden = true;
    this.simSpeedMult = 1;
    this.onToast = onToast;
    this.onStop = onStop;

    this.active = false;
    this.followUser = true;
    this.rotateWithHeading = true;
    this.watchId = null;
    this.wakeLock = null;
    this.vehicleMarker = null;
    this.vehicleArrowEl = null;
    this.lastFix = null;
    this.heading = 0;
    this.speedKmh = 0;
    this.stepIndex = 0;
    this.spokenSteps = new Set();
    this.spokenHazards = new Set();
    this.spokenStations = new Set();
    this.lastSpeedWarnAt = 0;
    this.offRouteCount = 0;
    this.lastRerouteAt = 0;
    this.rerouting = false;
    this.tripStartAt = 0;
    this.tripDistanceKm = 0;
    this.maxSpeedKmh = 0;

    this.voice = new VoiceAnnouncer();
    this._onVisibilityChange = this._handleVisibilityChange.bind(this);
    this._onMapDragStart = this._handleMapDragStart.bind(this);
    this._bindHudControls();
  }

  _el(id) {
    return document.getElementById(id);
  }

  _bindHudControls() {
    this._el('btn-stop-nav')?.addEventListener('click', () => this.stop());
    this._el('btn-nav-mute')?.addEventListener('click', () => {
      this.voice.muted = !this.voice.muted;
      if (this.voice.muted) this.voice.stop();
      this._syncButtons();
      this.onToast?.(this.voice.muted ? 'Đã tắt giọng nói hướng dẫn.' : 'Đã bật giọng nói tiếng Việt.');
    });
    this._el('btn-nav-compass')?.addEventListener('click', () => {
      this.rotateWithHeading = !this.rotateWithHeading;
      if (this.lastFix) {
        this._easeCamera(this.lastFix.latLon);
      } else {
        this.map.easeTo({ bearing: 0, pitch: 0, duration: 350 });
      }
      this._updateArrowRotation();
      this._syncButtons();
      this.onToast?.(this.rotateWithHeading ? 'Bản đồ 3D tự xoay theo hướng xe.' : 'Đã khóa bản đồ theo hướng Bắc.');
    });
    this._el('btn-nav-recenter')?.addEventListener('click', () => {
      this.followUser = true;
      this._syncButtons();
      if (this.lastFix) this._easeCamera(this.lastFix.latLon);
    });
    this._el('btn-nav-pin-cam')?.addEventListener('click', () => {
      if (!this.active || !this.lastFix) return;
      this.onPinCamera?.(this.lastFix.latLon);
    });
    this._el('btn-sim-speed')?.addEventListener('click', () => {
      if (!this.simulating) return;
      this.simSpeedMult = this.simSpeedMult === 1 ? 2 : this.simSpeedMult === 2 ? 4 : 1;
      const b = this._el('btn-sim-speed');
      if (b) b.textContent = `${this.simSpeedMult}x`;
    });
  }

  _syncButtons() {
    const muteBtn = this._el('btn-nav-mute');
    if (muteBtn) {
      muteBtn.classList.toggle('muted', this.voice.muted);
      muteBtn.textContent = this.voice.muted ? '🔇' : '🔊';
      muteBtn.title = this.voice.muted ? 'Bật giọng nói' : 'Tắt giọng nói';
    }
    const compassBtn = this._el('btn-nav-compass');
    if (compassBtn) {
      compassBtn.classList.toggle('north-lock', !this.rotateWithHeading);
      compassBtn.textContent = this.rotateWithHeading ? '🧭' : 'N↑';
      compassBtn.title = this.rotateWithHeading ? 'Đang xoay 3D theo hướng xe' : 'Đang khóa hướng Bắc';
    }
    const recenterBtn = this._el('btn-nav-recenter');
    if (recenterBtn) {
      recenterBtn.hidden = this.followUser;
    }
  }

  _easeCamera(latLon) {
    const mobile = typeof window !== 'undefined' && window.innerWidth <= 700;
    const padding = this.rotateWithHeading
      ? { top: mobile ? 165 : 130, bottom: mobile ? 95 : 80, left: 0, right: 0 }
      : { top: 80, bottom: 80, left: 0, right: 0 };
    const cam = computeAdaptiveCamera(this.speedKmh);
    this.map.easeTo({
      center: [latLon[1], latLon[0]],
      zoom: this.rotateWithHeading ? cam.zoom : Math.max(15.5, cam.zoom - 0.5),
      bearing: this.rotateWithHeading ? this.heading : 0,
      pitch: this.rotateWithHeading ? cam.pitch : 0,
      padding,
      duration: 420
    });
  }

  _updateArrowRotation() {
    if (!this.vehicleArrowEl) return;
    const rot = this.rotateWithHeading ? 0 : this.heading;
    this.vehicleArrowEl.style.transform = `rotate(${rot}deg)`;
  }

  _ensureVehicleMarker(latLon) {
    if (!this.vehicleMarker) {
      const wrap = document.createElement('div');
      wrap.className = 'nav-vehicle-icon';
      wrap.innerHTML = `<div class="nav-arrow-wrap"><svg viewBox="0 0 36 36" aria-hidden="true"><circle cx="18" cy="18" r="16" fill="#2563eb" fill-opacity="0.22"/><path d="M18 5 L28 29 L18 24 L8 29 Z" fill="#2563eb" stroke="#ffffff" stroke-width="2.5" stroke-linejoin="round"/></svg></div>`;
      this.vehicleArrowEl = wrap.querySelector('.nav-arrow-wrap');
      this.vehicleMarker = new maplibregl.Marker({ element: wrap, anchor: 'center' })
        .setLngLat([latLon[1], latLon[0]])
        .addTo(this.map);
    } else {
      this.vehicleMarker.setLngLat([latLon[1], latLon[0]]);
    }
    this._updateArrowRotation();
  }

  async _acquireWakeLock() {
    if (!('wakeLock' in navigator)) return;
    try {
      this.wakeLock = await navigator.wakeLock.request('screen');
    } catch { /* ignore */ }
  }

  async _releaseWakeLock() {
    try {
      await this.wakeLock?.release();
    } catch { /* ignore */ }
    this.wakeLock = null;
  }

  _handleVisibilityChange() {
    if (this.active && document.visibilityState === 'visible') {
      this._acquireWakeLock();
    }
  }

  _handleMapDragStart() {
    if (!this.active) return;
    this.followUser = false;
    this._syncButtons();
  }

  start() {
    const trip = this.getActiveTrip?.();
    if (!trip?.line?.geometry?.coordinates?.length) {
      this.onToast?.('Hãy tìm một tuyến đường trước khi bắt đầu điều hướng.');
      return false;
    }
    if (!navigator.geolocation) {
      this.onToast?.('Trình duyệt không hỗ trợ định vị GPS.');
      return false;
    }

    this.active = true;
    this.followUser = true;
    this.tripStartAt = Date.now();
    this.tripDistanceKm = 0;
    this.maxSpeedKmh = 0;
    this.stepIndex = 0;
    this.spokenSteps.clear();
    this.spokenHazards.clear();
    this.speedWarnings=new Map();this.laneNotice=null;
    this.spokenStations.clear();
    this.offRouteCount = 0;
    this.rerouting = false;

    document.body.classList.add('nav-active');
    this._el('nav-top')?.classList.add('show');
    this._el('nav-bottom')?.classList.add('show');
    this._syncButtons();

    this.voice.unlock();
    this._acquireWakeLock();
    document.addEventListener('visibilitychange', this._onVisibilityChange);
    this.map.on('dragstart', this._onMapDragStart);

    const firstCoords = trip.line.geometry.coordinates[0];
    const startLatLon = this.lastFix?.latLon || [firstCoords[1], firstCoords[0]];
    this._ensureVehicleMarker(startLatLon);
    this._easeCamera(startLatLon);

    this._renderTurnAndMetrics(startLatLon, trip);
    const firstStep = trip.steps?.[1] || trip.steps?.[0];
    const intro = firstStep
      ? `Bắt đầu điều hướng. ${formatManeuverInstruction(firstStep, trip.steps.length <= 2).speechBase}`
      : 'Bắt đầu điều hướng.';
    this.voice.speak(intro, { priority: true });

    this.watchId = navigator.geolocation.watchPosition(
      (pos) => this._onPosition(pos),
      (err) => {
        if (err.code === 1) {
          this.onToast?.('Chưa cấp quyền GPS. Vui lòng bật định vị để điều hướng.');
        } else {
          this._setNavNote('Đang chờ tín hiệu GPS ổn định...');
        }
      },
      { enableHighAccuracy: true, maximumAge: 1000, timeout: 10000 }
    );

    setTimeout(() => this.map.resize(), 120);
    return true;
  }

  startSimulation() {
    const trip = this.getActiveTrip?.();
    if (!trip?.line?.geometry?.coordinates?.length) {
      this.onToast?.('Hãy tìm một tuyến đường trước khi chạy thử.');
      return false;
    }
    this.stop({ silent: true });

    this.active = true;
    this.simulating = true;
    this.followUser = true;
    this.stepIndex = 0;
    this.spokenSteps.clear();
    this.spokenHazards.clear();
    this.speedWarnings=new Map();this.laneNotice=null;
    this.spokenStations.clear();
    this.offRouteCount = 0;
    this.rerouting = false;

    document.body.classList.add('nav-active');
    this._el('nav-top')?.classList.add('show');
    this._el('nav-bottom')?.classList.add('show');
    this._setNavNote('Chế độ chạy thử 3D');
    this._syncButtons();

    this.voice.unlock();
    this.map.on('dragstart', this._onMapDragStart);

    this.simSpeedMult = 1;
    const simBtn = this._el('btn-sim-speed');
    if (simBtn) { simBtn.hidden = false; simBtn.textContent = '1x'; }
    const totalKm = Math.max(0.05, typeof window.turf?.length === 'function' ? window.turf.length(trip.line, { units: 'kilometers' }) : lineLengthKm(trip.line));
    const simSpeedKmh = totalKm > 20 ? 90 : 50;
    const baseStepKm = (simSpeedKmh / 3600) * 0.45 * 2.2;
    let traveledKm = 0;

    const firstCoord = trip.line.geometry.coordinates[0];
    this.lastFix = { latLon: [firstCoord[1], firstCoord[0]], ts: Date.now(), accuracy: 5 };
    this._ensureVehicleMarker(this.lastFix.latLon);
    this._easeCamera(this.lastFix.latLon);
    this.voice.speak('Bắt đầu mô phỏng hành trình.', { priority: true });

    this.simTimer = setInterval(() => {
      if (!this.active || !this.simulating) return;
      traveledKm = Math.min(totalKm, traveledKm + baseStepKm * this.simSpeedMult);
      const pt = typeof window.turf?.along === 'function' ? window.turf.along(trip.line, traveledKm, { units: 'kilometers' }) : { geometry: { coordinates: pointAlongLine(trip.line, traveledKm) } };
      const [lon, lat] = pt.geometry.coordinates;
      const aheadPt = typeof window.turf?.along === 'function' ? window.turf.along(trip.line, Math.min(totalKm, traveledKm + 0.04), { units: 'kilometers' }) : { geometry: { coordinates: pointAlongLine(trip.line, Math.min(totalKm, traveledKm + 0.04)) } };
      const [aLon, aLat] = aheadPt.geometry.coordinates;
      const heading = computeBearing([lat, lon], [aLat, aLon]);

      this._onPosition({
        timestamp: Date.now(),
        coords: {
          latitude: lat,
          longitude: lon,
          accuracy: 5,
          heading,
          speed: simSpeedKmh / 3.6
        }
      });

      if (traveledKm >= totalKm) {
        this.stop({ silent: true });
        this.onToast?.('Đã hoàn tất chạy thử hành trình!');
      }
    }, 450);

    setTimeout(() => this.map.resize(), 120);
    return true;
  }

  stop({ silent = false } = {}) {
    if (!this.active) return;
    this.active = false;
    if (this.simTimer !== null) {
      clearInterval(this.simTimer);
      this.simTimer = null;
    }
    this.simulating = false;
    if (this._el('btn-sim-speed')) this._el('btn-sim-speed').hidden = true;
    this.simSpeedMult = 1;
    this._setNavNote('');
    if (this._el('nav-gps-badge')) this._el('nav-gps-badge').hidden = true;
    if (this.watchId !== null) {
      navigator.geolocation.clearWatch(this.watchId);
      this.watchId = null;
    }
    this._releaseWakeLock();
    this.voice.stop();
    document.removeEventListener('visibilitychange', this._onVisibilityChange);
    this.map.off('dragstart', this._onMapDragStart);

    if (this.vehicleMarker) {
      this.vehicleMarker.remove();
      this.vehicleMarker = null;
      this.vehicleArrowEl = null;
    }
    this.map.easeTo({ bearing: 0, pitch: 0, duration: 350 });

    document.body.classList.remove('nav-active');
    this._el('nav-top')?.classList.remove('show');
    this._el('nav-bottom')?.classList.remove('show');
    setTimeout(() => this.map.resize(), 120);
    const sheet = this._el('nav-fuel-sheet');
    if (sheet) sheet.hidden = true;
    const elapsedMin = this.tripStartAt ? Math.max(1, Math.round((Date.now() - this.tripStartAt) / 60000)) : 0;
    if (!silent) {
      if (this.tripDistanceKm >= 0.15) {
        this.onToast?.(`🏁 Đã đi ${this.tripDistanceKm.toFixed(1)} km · ${elapsedMin} phút · Tối đa ${this.maxSpeedKmh} km/h`);
      } else {
        this.onToast?.('Đã kết thúc điều hướng.');
      }
    }
    this.onStop?.();
  }

  notifyRouteUpdated() {
    if (!this.active) return;
    this.stepIndex = 0;
    this.spokenSteps.clear();
    this.spokenHazards.clear();
    this.speedWarnings=new Map();this.laneNotice=null;
    this.spokenStations.clear();
    this.offRouteCount = 0;
    this.rerouting = false;
    const trip = this.getActiveTrip?.();
    if (trip && this.lastFix) {
      this._renderTurnAndMetrics(this.lastFix.latLon, trip);
    }
  }

  _syncGpsBadge(accuracy) {
    const el = this._el('nav-gps-badge');
    if (!el) return;
    if (this.simulating) {
      el.hidden = false;
      el.className = 'nav-gps-badge sim';
      el.textContent = 'Chạy thử';
      return;
    }
    if (!Number.isFinite(accuracy)) {
      el.hidden = true;
      return;
    }
    const acc = Math.round(accuracy);
    el.hidden = false;
    if (acc <= 20) {
      el.className = 'nav-gps-badge good';
      el.textContent = `GPS ±${acc}m`;
    } else if (acc <= 55) {
      el.className = 'nav-gps-badge fair';
      el.textContent = `GPS ±${acc}m`;
    } else {
      el.className = 'nav-gps-badge weak';
      el.textContent = `GPS yếu ±${acc}m`;
    }
  }

  _setNavNote(text) {
    const el = this._el('nav-reroute-pill');
    if (!el) return;
    el.textContent = text || '';
    el.hidden = !text;
  }

  _onPosition(position) {
    if (!this.active) return;
    const { latitude, longitude, accuracy, heading, speed } = position.coords;
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return;
    if (this.lastFix && Number.isFinite(accuracy) && accuracy > MAX_ACCEPTED_ACCURACY_M) return;

    const now = position.timestamp || Date.now();
    const latLon = [latitude, longitude];
    let movedMeters = 0;
    let dtSec = 0;

    if (this.lastFix) {
      movedMeters = distanceKm(this.lastFix.latLon, latLon) * 1000;
      dtSec = Math.max(0.2, (now - this.lastFix.ts) / 1000);
    }

    let rawSpeedKmh = Number.isFinite(speed) && speed >= 0
      ? speed * 3.6
      : (dtSec > 0 ? (movedMeters / dtSec) * 3.6 : 0);
    if (rawSpeedKmh < 2.2) rawSpeedKmh = 0;
    this.speedKmh = Math.round(rawSpeedKmh);
    if (this.speedKmh > this.maxSpeedKmh) this.maxSpeedKmh = this.speedKmh;
    if (movedMeters > 1 && movedMeters < 500) this.tripDistanceKm += movedMeters / 1000;

    if (Number.isFinite(heading) && heading >= 0 && rawSpeedKmh >= 4) {
      this.heading = smoothAngle(this.heading, heading, 0.4);
    } else if (this.lastFix && movedMeters >= 6) {
      const computed = computeBearing(this.lastFix.latLon, latLon);
      this.heading = smoothAngle(this.heading, computed, 0.35);
    }

    this.lastFix = { latLon, ts: now, accuracy };
    this._syncGpsBadge(accuracy);
    this.onUserPosition?.(latitude, longitude);
    this._ensureVehicleMarker(latLon);

    if (this.followUser) {
      this._easeCamera(latLon);
    }

    const trip = this.getActiveTrip?.();
    if (!trip) return;
    this._renderTurnAndMetrics(latLon, trip);
  }

  _renderTurnAndMetrics(latLon, trip) {
    const progress = computeRouteProgress(
      latLon,
      trip.line,
      trip.distanceKm,
      trip.durationMin,
      window.turf
    );

    if (progress.offRouteMeters <= ARRIVE_THRESHOLD_M && progress.remainingMeters <= ARRIVE_THRESHOLD_M) {
      this.voice.speak('Bạn đã đến điểm đến.', { priority: true });
      this.onToast?.('Bạn đã đến nơi!');
      this.stop({ silent: true });
      return;
    }

    if (progress.offRouteMeters > OFF_ROUTE_THRESHOLD_M) {
      this.offRouteCount++;
      const now = Date.now();
      if (
        this.offRouteCount >= OFF_ROUTE_CONSECUTIVE_FIXES &&
        !this.rerouting &&
        now - this.lastRerouteAt >= REROUTE_COOLDOWN_MS
      ) {
        this.rerouting = true;
        this.lastRerouteAt = now;
        this.offRouteCount = 0;
        this._setNavNote('Đang tìm lại đường...');
        this.voice.speak('Bạn đã đi lệch tuyến. Đang tìm lại đường mới.', { priority: true });
        Promise.resolve(this.onReroute?.(latLon))
          .catch(() => this.onToast?.('Chưa tìm lại được đường, tiếp tục theo dõi GPS.'))
          .finally(() => {
            this.rerouting = false;
            this._setNavNote('');
          });
      }
    } else {
      this.offRouteCount = 0;
      if (!this.rerouting) this._setNavNote('');
    }

    const speedEl = this._el('nav-speed-val');
    if (speedEl) {
      speedEl.textContent = this.lastFix ? String(this.speedKmh) : "–";
      speedEl.dataset.fix=String(this.lastFix?.ts || this.startedAt || Date.now());
    }

    const distEl = this._el('nav-rem-dist');
    if (distEl) distEl.textContent = formatNavDistance(progress.remainingMeters);

    const { durText, clockText } = formatEtaClock(progress.remainingMin);
    const etaEl = this._el('nav-rem-eta');
    if (etaEl) etaEl.textContent = `${durText} · Đến ${clockText}`;

    const progEl = this._el('nav-progress-fill');
    if (progEl && trip.distanceKm > 0) {
      const pct = Math.max(0, Math.min(100, (1 - progress.remainingMeters / (trip.distanceKm * 1000)) * 100));
      progEl.style.width = `${pct.toFixed(1)}%`;
    }

    const steps = trip.steps || [];
    if (!steps.length) return this._checkRoadAlerts(latLon, trip, progress);

    while (this.stepIndex < steps.length - 1) {
      const cur = steps[this.stepIndex];
      const loc = cur?.maneuver?.location;
      if (!loc) {
        this.stepIndex++;
        continue;
      }
      const distToStepM = distanceKm(latLon, [loc[1], loc[0]]) * 1000;
      if (distToStepM < 25 || cur.maneuver.type === 'depart') {
        this.stepIndex++;
      } else {
        break;
      }
    }

    const nextStep = steps[this.stepIndex] || steps[steps.length - 1];
    const isLast = this.stepIndex >= steps.length - 1;
    const loc = nextStep?.maneuver?.location;
    const distToNextM = loc ? distanceKm(latLon, [loc[1], loc[0]]) * 1000 : progress.remainingMeters;
    const info = formatManeuverInstruction(nextStep, isLast);

    const iconEl = this._el('nav-turn-icon');
    const distTurnEl = this._el('nav-turn-dist');
    const titleEl = this._el('nav-turn-title');
    const roadEl = this._el('nav-turn-road');

    if (iconEl) iconEl.textContent = info.icon;
    if (distTurnEl) distTurnEl.textContent = formatNavDistance(distToNextM);
    if (titleEl) titleEl.textContent = info.action;
    if (roadEl) roadEl.textContent = info.road || (isLast ? trip.destinationName || '' : 'Theo tuyến đường hiện tại');

    const nextPreviewEl = this._el('nav-next-turn');
    if (nextPreviewEl) {
      const following = steps[this.stepIndex + 1];
      const followDist = Number.isFinite(nextStep?.distance) ? nextStep.distance : Infinity;
      if (following && !isLast && followDist <= 450) {
        const nextInfo = formatManeuverInstruction(following, this.stepIndex + 1 >= steps.length - 1);
        nextPreviewEl.textContent = `Sau đó ${nextInfo.icon} ${nextInfo.action}${nextInfo.road ? ' · ' + nextInfo.road : ''}`;
        nextPreviewEl.hidden = false;
      } else {
        nextPreviewEl.hidden = true;
      }
    }

    const laneBox = this._el('nav-lane-strip');
    if (laneBox) {
      const lanes = nextStep?.intersections?.[0]?.lanes;
      const stripEl = buildLaneStripElement(lanes);
      laneBox.replaceChildren();
      if (stripEl) {
        laneBox.append(stripEl);
        laneBox.hidden = false;
      } else {
        laneBox.hidden = true;
      }
    }

    const earlyM = this.speedKmh >= 45 ? 450 : 250;
    const earlyKey = `${this.stepIndex}:early`;
    const nearKey = `${this.stepIndex}:near`;

    if (distToNextM <= 65 && !this.spokenSteps.has(nearKey)) {
      this.spokenSteps.add(nearKey);
      this.spokenSteps.add(earlyKey);
      const phrase = isLast ? 'Sắp đến nơi.' : `Chuẩn bị ${info.speechBase}.`;
      this.voice.speak(phrase, { priority: true });
    } else if (distToNextM <= earlyM && distToNextM > 70 && !this.spokenSteps.has(earlyKey)) {
      this.spokenSteps.add(earlyKey);
      this.voice.speak(`Sau ${formatSpokenDistance(distToNextM)}, ${info.speechBase}.`);
    }

    this._checkRoadAlerts(latLon, trip, progress);
  }

  _checkRoadAlerts(latLon, trip, progress) {
    const strip = this._el('nav-alert-strip');
    if(typeof document!=='undefined')document.dispatchEvent(new CustomEvent('yn-progress',{detail:{trip,progress}}));
    const limitEl = this._el('nav-speed-limit');
    if(!Number.isFinite(progress.progressKm)||progress.offRouteMeters>35){
      if(strip)strip.hidden=true;
      if(limitEl){
        limitEl.hidden=false;
        limitEl.textContent='?';
        limitEl.dataset.source='Chưa rõ';
        delete limitEl.dataset.face;
        limitEl.title='Chưa xác định được đường';
        limitEl.setAttribute('aria-label',limitEl.title);
        limitEl.classList.remove('speeding');
      }
      return;
    }
    const hazards = trip.hazards || [];
    const ahead=h=>(h.routeProgressKm-progress.progressKm)*1000;
    const alertStations = trip.alertStations || [];

    // Upcoming signs are announced separately. Do not apply a sign before passing it.
    if(limitEl){
      const view=speedDisplay(currentSpeedLimit(trip,progress),reminder(trip.vehicle));
      limitEl.hidden=false;
      limitEl.dataset.source=view.source;
      const faceKey=view.source+view.text;
      if(limitEl.dataset.face!==faceKey){
        limitEl.dataset.face=faceKey;
        if(view.source==='OSM')limitEl.innerHTML=signSvg({type:'maxspeed',speedLimit:view.threshold});
        else limitEl.textContent=view.text;
      }
      limitEl.title=view.title;
      limitEl.setAttribute('aria-label',view.title);
      const speeding=!!view.threshold&&this.speedKmh>view.threshold;
      limitEl.classList.toggle('speeding',speeding);
      const key=view.source+view.text;
      if(view.source==='Theo làn'&&this.laneNotice!==key){
        this.voice.speak('Giới hạn khác nhau theo làn. Chú ý biển báo.');
        this.laneNotice=key;
      }
      this.speedWarnings ??= new Map();
      if(speeding && Date.now()-(this.speedWarnings.get(key)||0)>20000){
        this.lastSpeedWarnAt=Date.now();
        this.speedWarnings.set(key,this.lastSpeedWarnAt);
        const message=view.source==='OSM'?'Vượt tốc độ tham khảo ':'Vượt ngưỡng tự đặt ';
        this.voice.speak(message+view.threshold+' ki lô mét giờ.',{priority:true});
      }
    }

    // 2. Cảnh báo sắp tới trạm xăng cần ghé (trong 550 m)
    const imminent=hazards.some(h=>ahead(h)>=10&&ahead(h)<=h.alertMeters);
    for (const st of imminent?[]:alertStations) {
      const d = distanceKm(latLon, [st.lat, st.lon]) * 1000;
      if (d <= 550 && d >= 40) {
        const sideText = st.routeSide === 'right' ? 'bên phải' : st.routeSide === 'left' ? 'bên trái' : 'phía trước';
        if (strip) {
          strip.hidden = false;
          strip.className = 'nav-alert-strip fuel';
          strip.textContent = `⛽ Còn ${formatNavDistance(d)} tới ${st.name} (${sideText})`;
        }
        if (!this.spokenStations.has(st.id)) {
          this.spokenStations.add(st.id);
          this.voice.speak(`Còn ${formatSpokenDistance(d)} tới cây xăng ${st.name} ${sideText}.`);
        }
        return;
      }
    }

    // 3. Cảnh báo biển báo / đèn giao thông / camera tốc độ / đường sắt phía trước
    const applicable=h=>!h.rule||((h.rule.mask&(trip.vehicle==='scooter'?2:1))&&ruleActive(h.rule.spec));
    let nearestHazard = null;
    let nearestDist = Infinity;
    for (const h of hazards) {

      const d = ahead(h);
      if (applicable(h) && d <= h.alertMeters && d >= 10 && d < nearestDist) {
        nearestDist = d;
        nearestHazard = h;
      }
    }

    if (nearestHazard) {
      const site=hazards.filter(h=>h===nearestHazard || (applicable(h) && Number.isFinite(h.lat) && h.lat===nearestHazard.lat && h.lon===nearestHazard.lon && ahead(h)>=10 && ahead(h)<=h.alertMeters));
      if (strip) {
        strip.hidden = false;
        strip.className = 'nav-alert-strip' + (nearestHazard.type === 'speed_camera' || nearestHazard.type === 'level_crossing' ? ' danger' : '');
        const badge=site.map(signSvg).filter(Boolean).slice(0,3).join('');
        strip.textContent = `Còn ${formatNavDistance(nearestDist)} · ${badge?'':nearestHazard.icon} ${site.map(h=>{
          const r=h.rule;
          if(!r)return h.label;
          const unit=['maxweight','maxaxleload'].includes(r.field)?' t':' m';
          return [h.label,r.limit?r.limit+unit:'',r.mask===1?'Ô tô':r.mask===2?'Xe máy':'',r.spec].filter(Boolean).join(' · ');
        }).join(' • ')}`;
        if(badge&&strip.insertAdjacentHTML)strip.insertAdjacentHTML('afterbegin',badge);
      }
      const fresh=site.filter(h=>!this.spokenHazards.has(h.id));
      if (fresh.length) {
        fresh.forEach(h=>this.spokenHazards.add(h.id));
        this.voice.speak(fresh.map(h=>h.speech).join(' '));
      }
    } else if (strip) {
      strip.hidden = true;
    }
  }
}
