import assert from 'node:assert/strict';
import test from 'node:test';
import { canEditDeliveries, canSeeDeliveries, deliverySection, inThisWeek, visibleJobNumbers } from './shop';

test('shop deliveries follow role and tenant job lists', () => {
  assert.equal(canSeeDeliveries('worker'), false);
  assert.equal(canSeeDeliveries('safetyCoordinator'), false);
  assert.equal(canSeeDeliveries('foreman'), true);
  assert.equal(canEditDeliveries('foreman'), false);
  assert.equal(canEditDeliveries('shop'), true);
  assert.equal(canEditDeliveries('admin'), true);
  const all = ['260149', '260152', '260155'];
  assert.deepEqual(visibleJobNumbers('shop', 'user-parker', all, [], []), all);
  assert.deepEqual(visibleJobNumbers('foreman', 'user-dana', all, ['260149', '260152'], []), ['260149', '260152']);
  assert.deepEqual(visibleJobNumbers('projectManager', 'user-jordan', all, [], ['260149', '260152']), ['260149', '260152']);
  assert.deepEqual(visibleJobNumbers('worker', 'user-marcus', all, ['260149'], []), []);
  assert.deepEqual(visibleJobNumbers('shop', 'user-riley', ['270101', '270104'], [], []), ['270101', '270104']);
  assert.equal(visibleJobNumbers('shop', 'user-riley', ['270101'], [], [])?.includes('260149'), false);
  assert.equal(deliverySection('2026-12-09', '2026-12-15'), 'past');
  assert.equal(deliverySection('2026-12-15', '2026-12-15'), 'today');
  assert.equal(deliverySection('2026-12-17', '2026-12-15'), 'week');
  assert.equal(deliverySection('2026-12-22', '2026-12-15'), 'later');
  assert.equal(inThisWeek('2026-12-15', '2026-12-15'), true);
  assert.equal(inThisWeek('2026-12-09', '2026-12-15'), false);
});
