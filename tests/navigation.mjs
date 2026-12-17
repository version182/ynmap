import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import {
  normalizeAngle,
  smoothAngle,
  computeBearing,
  formatManeuverInstruction,
  formatSpokenDistance,
  formatNavDistance,
  formatEtaClock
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
