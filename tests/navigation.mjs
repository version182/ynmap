import { sanitizeBackupPayload } from '../js/storage.js';
import { describeWeatherCode } from '../js/weather.js';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import {
  normalizeAngle,
  smoothAngle,
  computeBearing,
  formatManeuverInstruction,
  formatSpokenDistance,
  formatNavDistance,
  formatEtaClock,
  computeAdaptiveCamera
} from '../js/navigation.js';

// 1. Góc & làm mượt hướng di chuyển
assert.equal(normalizeAngle(-90), 270);
assert.equal(normalizeAngle(450), 90);
assert.equal(Math.round(smoothAngle(350, 10, 0.5)), 0);
assert.equal(Math.round(smoothAngle(10, 350, 0.5)), 0);

// 2. Tính hướng di chuyển (bearing) từ 2 tọa độ
const north = computeBearing([16.0, 108.2], [16.01, 108.2]);
assert.ok(north < 2 || north > 358, `Expected ~0 deg, got ${north}`);
const east = computeBearing([16.0, 108.2], [16.0, 108.21]);
assert.ok(Math.abs(east - 90) < 2, `Expected ~90 deg, got ${east}`);

// 3. Định dạng hướng dẫn rẽ tiếng Việt
const rightTurn = formatManeuverInstruction({
  name: 'Nguyễn Văn Linh',
  maneuver: { type: 'turn', modifier: 'right' }
});
assert.equal(rightTurn.action, 'Rẽ phải');
assert.equal(rightTurn.icon, '↱');
assert.equal(rightTurn.speechBase, 'Rẽ phải vào Nguyễn Văn Linh');

const roundabout = formatManeuverInstruction({
  name: 'Đường 2 Tháng 9',
  maneuver: { type: 'roundabout', exit: 2 }
});
assert.equal(roundabout.action, 'Vào vòng xuyến, ra lối thứ 2');
assert.equal(roundabout.speechBase, 'Vào vòng xuyến, ra lối thứ 2 vào Đường 2 Tháng 9');

const arrive = formatManeuverInstruction({ maneuver: { type: 'arrive' } }, true);
assert.equal(arrive.action, 'Đến điểm đến');
assert.equal(arrive.icon, '⚑');

// 4. Khoảng cách & đồng hồ ETA
assert.equal(formatSpokenDistance(240), '250 mét');
assert.equal(formatSpokenDistance(1500), '1 phẩy 5 ki lô mét');
assert.equal(formatNavDistance(432), '430 m');
assert.equal(formatNavDistance(2450), '2.5 km');
const eta = formatEtaClock(15, new Date('2026-12-17T10:00:00'));
assert.equal(eta.durText, '15 phút');
assert.equal(eta.clockText, '10:15');

// 5. Kiểm tra tệp PWA sau khi build
assert.ok(existsSync('manifest.webmanifest'), 'Thiếu manifest.webmanifest');
assert.ok(existsSync('sw.js'), 'Thiếu sw.js');
assert.ok(existsSync('icons/icon-192.png'), 'Thiếu icons/icon-192.png');
assert.ok(existsSync('icons/icon-512.png'), 'Thiếu icons/icon-512.png');
const manifest = JSON.parse(readFileSync('manifest.webmanifest', 'utf8'));
assert.equal(manifest.display, 'standalone');
assert.ok(manifest.icons.length >= 2);

console.log('navigation & PWA tests OK');

// 6. V6.0: Phân tích tọa độ & link Google Maps
import { parseDirectLocationInput } from '../js/places.js';
import { evaluateArrivalStatus, pickBestStationInRange } from '../js/geo.js';

const c1 = parseDirectLocationInput('16.0678, 108.2208');
assert.equal(c1.lat, 16.0678);
assert.equal(c1.lon, 108.2208);

const c2 = parseDirectLocationInput('https://www.google.com/maps/place/Cau+Rong/@16.0611,108.2270,17z/data=!3m1!4b1!4m6!3m5!1s0x0:0x0!8m2!3d16.06115!4d108.22745');
assert.equal(c2.lat, 16.06115);
assert.equal(c2.lon, 108.22745);
assert.equal(c2.name, 'Cau Rong');

const c3 = parseDirectLocationInput('https://maps.app.goo.gl/abc123');
assert.equal(c3.shortLink, true);

// 7. V6.0: Cảnh báo giờ mở cửa theo ETA
const baseNow = new Date('2026-12-17T20:30:00');
const closedArrival = evaluateArrivalStatus('06:00-21:00', 45, baseNow); // 21:15 -> closed
assert.equal(closedArrival.state, 'closed_on_arrival');

const closingSoon = evaluateArrivalStatus('06:00-21:00', 20, baseNow); // 20:50 -> closes in 10m
assert.equal(closingSoon.state, 'closing_soon');

const openArrival = evaluateArrivalStatus('24/7', 60, baseNow);
assert.equal(openArrival.state, 'open_on_arrival');

// 8. V6.0: Gợi ý trạm tối ưu trong tầm chạy còn lại
const sampleStations = [
  { id: 'a', routeNumber: 1, routeProgressKm: 10, openingHoursRaw: '24/7', openingHours: { state: 'open' } },
  { id: 'b', routeNumber: 2, routeProgressKm: 34, openingHoursRaw: '06:00-20:00', openingHours: { state: 'closed' } },
  { id: 'c', routeNumber: 3, routeProgressKm: 31, openingHoursRaw: '24/7', openingHours: { state: 'open' } },
  { id: 'd', routeNumber: 4, routeProgressKm: 55, openingHoursRaw: '24/7', openingHours: { state: 'open' } }
];
const best = pickBestStationInRange(sampleStations, 40, 100, 120, baseNow);
assert.equal(best.id, 'c');

console.log('V6.0 feature tests OK');

// 9. V6.1: Biển báo, đèn giao thông & chia sẻ link lộ trình
import { parseHazardElements, sampleRouteCoords, buildShareRouteUrl, parseSharedRouteParams } from '../js/hazards.js';

const sampled = sampleRouteCoords([[108.2, 16.0], [108.21, 16.01], [108.22, 16.02]], 10);
assert.equal(sampled.length, 3);
assert.deepEqual(sampled[0], [16.0, 108.2]);

const parsedHazards = parseHazardElements([
  { type: 'node', id: 1, lat: 16.05, lon: 108.21, tags: { highway: 'traffic_signals' } },
  { type: 'node', id: 2, lat: 16.06, lon: 108.22, tags: { highway: 'speed_camera', maxspeed: '60' } },
  { type: 'node', id: 3, lat: 16.07, lon: 108.23, tags: { railway: 'level_crossing' } },
  { type: 'way', id: 4, center: { lat: 16.08, lon: 108.24 }, tags: { highway: 'primary', maxspeed: '50' } }
]);
assert.equal(parsedHazards.length, 4);
assert.equal(parsedHazards[0].type, 'traffic_signals');
assert.equal(parsedHazards[1].speedLimit, 60);
assert.equal(parsedHazards[2].type, 'level_crossing');
assert.equal(parsedHazards[3].speedLimit, 50);

const shareLink = buildShareRouteUrl('https://ynmap.vercel.app/', {
  destination: { lat: 16.0678, lon: 108.2208, name: 'Cầu Rồng' },
  vehicle: 'scooter',
  stopStationId: 'node-123'
});
const restored = parseSharedRouteParams(new URL(shareLink).search);
assert.equal(restored.destination.name, 'Cầu Rồng');
assert.equal(restored.vehicle, 'scooter');
assert.equal(restored.stopStationId, 'node-123');

console.log('V6.1 hazards & share tests OK');

// V7.3 Speed-adaptive 3D camera zoom tests
const slowCam = computeAdaptiveCamera(10);
const medCam = computeAdaptiveCamera(50);
const fastCam = computeAdaptiveCamera(90);
assert.ok(slowCam.zoom > medCam.zoom && medCam.zoom > fastCam.zoom, 'zoom decreases as speed increases');
assert.ok(slowCam.pitch > fastCam.pitch, 'pitch lowers slightly at highway speed');
console.log('V7.3 adaptive camera tests OK');

// V7.4 Weather description tests
assert.equal(describeWeatherCode(0).isRain, false);
assert.equal(describeWeatherCode(63).isRain, true);
assert.equal(describeWeatherCode(95).icon, '⛈️');
console.log('V7.4 weather tests OK');

// V7.6 Security sanitization tests
const sanitized = sanitizeBackupPayload({
  notes: { '__proto__': 'bad', 'node/1': '  OK  ' },
  customHazards: [
    { id: 'x', type: '"><img src=x>', icon: '<script>1</script>', lat: 16.05, lon: 108.2 },
    { id: 'bad', lat: 'NaN', lon: 108.2 }
  ]
});
assert.equal(Object.hasOwn(sanitized.notes, '__proto__'), false);
assert.equal(sanitized.notes['node/1'], 'OK');
assert.equal(sanitized.customHazards.length, 1);
assert.equal(sanitized.customHazards[0].type, 'speed_camera');
console.log('V7.6 security sanitization tests OK');
