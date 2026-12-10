import assert from 'node:assert/strict';
import test from 'node:test';
import { SEED_CERTS } from '../content/complianceSeed';
import { daysUntil, erectionHeadsUp, expiringCerts, notifyFieldSuperintendent, notifySafetyCoordinator, windLevel } from './compliance';

test('expiring certs sort by date and the wind flags match the limits', () => {
  const soon = expiringCerts(SEED_CERTS, '2026-12-10', 30);
  assert.ok(soon.some((cert) => cert.id === 'cert-luis-osha'));
  assert.ok(soon.some((cert) => cert.id === 'cert-marcus-cpr'));
  assert.equal(soon.some((cert) => cert.id === 'cert-priya-cpr'), false);
  assert.ok(daysUntil('2026-12-28', '2026-12-10') <= 30);
  assert.equal(windLevel(18, 22), 'caution');
  assert.equal(windLevel(31, 10), 'stop');
  assert.equal(windLevel(10, 12), 'ok');
  assert.match(erectionHeadsUp('stop'), /stop erection/);
  assert.equal(notifySafetyCoordinator({ windowDays: 30, certs: soon }).sent, false);
  assert.equal(notifyFieldSuperintendent({ jobs: [] }).schedule.time, '05:30');
});
