import { distanceKm } from './geo.js';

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
  if (!routeFeature?.geometry?.coordinates?.length || !turfLib) {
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
    const len = turfLib.length(sliced, { units: 'kilometers' });
    if (Number.isFinite(len)) remainingKm = len;
  } catch {
    remainingKm = distanceKm(latLon, [coords[coords.length - 1][1], coords[coords.length - 1][0]]);
  }

  const ratio = totalDistanceKm > 0 ? Math.min(1, Math.max(0, remainingKm / totalDistanceKm)) : 0;
  const remainingMin = (totalDurationMin || 0) * ratio;
  const snapped = nearest?.geometry?.coordinates;
  return {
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

export class NavigationController {
  constructor({ map, getActiveTrip, onReroute, onUserPosition, onToast, onStop }) {
    this.map = map;
    this.getActiveTrip = getActiveTrip;
    this.onReroute = onReroute;
    this.onUserPosition = onUserPosition;
    this.onToast = onToast;
    this.onStop = onStop;

    this.active = false;
    this.followUser = true;
    this.rotateWithHeading = true;
    this.watchId = null;
    this.wakeLock = null;
    this.vehicleMarker = null;
    this.lastFix = null;
    this.heading = 0;
    this.speedKmh = 0;
    this.stepIndex = 0;
    this.spokenSteps = new Set();
    this.offRouteCount = 0;
    this.lastRerouteAt = 0;
    this.rerouting = false;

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
      if (!this.rotateWithHeading) this._applyMapBearing(0);
      else this._applyMapBearing(this.heading);
      this._syncButtons();
      this.onToast?.(this.rotateWithHeading ? 'Bản đồ tự xoay theo hướng xe.' : 'Đã khóa bản đồ theo hướng Bắc.');
    });
    this._el('btn-nav-recenter')?.addEventListener('click', () => {
      this.followUser = true;
      this._syncButtons();
      if (this.lastFix) {
        this.map.setView(this.lastFix.latLon, Math.max(this.map.getZoom(), 17), { animate: true });
        if (this.rotateWithHeading) this._applyMapBearing(this.heading);
      }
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
      compassBtn.title = this.rotateWithHeading ? 'Đang xoay theo hướng xe' : 'Đang khóa hướng Bắc';
    }
    const recenterBtn = this._el('btn-nav-recenter');
    if (recenterBtn) {
      recenterBtn.hidden = this.followUser;
    }
  }

  _applyMapBearing(headingDeg) {
    if (typeof this.map?.setBearing === 'function') {
      const target = headingDeg === 0 ? 0 : normalizeAngle(-headingDeg);
      this.map.setBearing(target);
    }
  }

  _ensureVehicleMarker(latLon) {
    const html = `<div class="nav-arrow-wrap" id="nav-arrow-wrap"><svg viewBox="0 0 36 36" aria-hidden="true"><circle cx="18" cy="18" r="16" fill="#2563eb" fill-opacity="0.18"/><path d="M18 5 L28 29 L18 24 L8 29 Z" fill="#2563eb" stroke="#ffffff" stroke-width="2.5" stroke-linejoin="round"/></svg></div>`;
    if (!this.vehicleMarker) {
      this.vehicleMarker = L.marker(latLon, {
        icon: L.divIcon({ className: 'nav-vehicle-icon', html, iconSize: [38, 38], iconAnchor: [19, 19] }),
        interactive: false,
        zIndexOffset: 1500
      }).addTo(this.map);
    } else {
      this.vehicleMarker.setLatLng(latLon);
    }
    const arrow = this.vehicleMarker.getElement()?.querySelector('.nav-arrow-wrap');
    if (arrow) {
      const visualRot = this.rotateWithHeading && typeof this.map?.setBearing === 'function' ? 0 : this.heading;
      arrow.style.transform = `rotate(${visualRot}deg)`;
    }
  }

  async _acquireWakeLock() {
    if (!('wakeLock' in navigator)) return;
    try {
      this.wakeLock = await navigator.wakeLock.request('screen');
    } catch { /* thiết bị hoặc pin yếu có thể từ chối */ }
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
    this.stepIndex = 0;
    this.spokenSteps.clear();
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
    this.map.setView(startLatLon, 17, { animate: true });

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

    setTimeout(() => this.map.invalidateSize(), 120);
    return true;
  }

  stop({ silent = false } = {}) {
    if (!this.active) return;
    this.active = false;
    if (this.watchId !== null) {
      navigator.geolocation.clearWatch(this.watchId);
      this.watchId = null;
    }
    this._releaseWakeLock();
    this.voice.stop();
    document.removeEventListener('visibilitychange', this._onVisibilityChange);
    this.map.off('dragstart', this._onMapDragStart);

    if (this.vehicleMarker) {
      this.map.removeLayer(this.vehicleMarker);
      this.vehicleMarker = null;
    }
    this._applyMapBearing(0);

    document.body.classList.remove('nav-active');
    this._el('nav-top')?.classList.remove('show');
    this._el('nav-bottom')?.classList.remove('show');
    setTimeout(() => this.map.invalidateSize(), 120);
    if (!silent) this.onToast?.('Đã kết thúc điều hướng.');
    this.onStop?.();
  }

  notifyRouteUpdated() {
    if (!this.active) return;
    this.stepIndex = 0;
    this.spokenSteps.clear();
    this.offRouteCount = 0;
    this.rerouting = false;
    const trip = this.getActiveTrip?.();
    if (trip && this.lastFix) {
      this._renderTurnAndMetrics(this.lastFix.latLon, trip);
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

    // Tốc độ (km/h)
    let rawSpeedKmh = Number.isFinite(speed) && speed >= 0
      ? speed * 3.6
      : (dtSec > 0 ? (movedMeters / dtSec) * 3.6 : 0);
    if (rawSpeedKmh < 2.2) rawSpeedKmh = 0;
    this.speedKmh = Math.round(rawSpeedKmh);

    // Hướng di chuyển (độ)
    if (Number.isFinite(heading) && heading >= 0 && rawSpeedKmh >= 4) {
      this.heading = smoothAngle(this.heading, heading, 0.4);
    } else if (this.lastFix && movedMeters >= 6) {
      const computed = computeBearing(this.lastFix.latLon, latLon);
      this.heading = smoothAngle(this.heading, computed, 0.35);
    }

    this.lastFix = { latLon, ts: now, accuracy };
    this.onUserPosition?.(latitude, longitude);
    this._ensureVehicleMarker(latLon);

    if (this.followUser) {
      this.map.setView(latLon, Math.max(this.map.getZoom(), 17), { animate: true, duration: 0.45 });
      if (this.rotateWithHeading) this._applyMapBearing(this.heading);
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

    // Kiểm tra đến nơi
    if (progress.remainingMeters <= ARRIVE_THRESHOLD_M) {
      this.voice.speak('Bạn đã đến điểm đến.', { priority: true });
      this.onToast?.('Bạn đã đến nơi!');
      this.stop({ silent: true });
      return;
    }

    // Kiểm tra đi lệch tuyến và tự động tìm lại đường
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

    // Cập nhật chỉ số tốc độ, khoảng cách, ETA
    const speedEl = this._el('nav-speed-val');
    if (speedEl) speedEl.textContent = String(this.speedKmh);

    const distEl = this._el('nav-rem-dist');
    if (distEl) distEl.textContent = formatNavDistance(progress.remainingMeters);

    const { durText, clockText } = formatEtaClock(progress.remainingMin);
    const etaEl = this._el('nav-rem-eta');
    if (etaEl) etaEl.textContent = `${durText} · Đến ${clockText}`;

    // Xác định bước rẽ kế tiếp
    const steps = trip.steps || [];
    if (!steps.length) return;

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

    // Nhắc giọng nói theo 2 mốc: sớm (250m hoặc 450m nếu chạy nhanh) và sát ngã rẽ (60m)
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
  }
}
