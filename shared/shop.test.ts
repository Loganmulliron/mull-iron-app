import assert from 'node:assert/strict';
import test from 'node:test';
import type { Shipment } from './fieldOps';
import { applyBoardChange, BOARD_COLUMNS, boardEditable, canEditDeliveries, canSeeDeliveries, deliverySection, dropStatus, inThisWeek, isLate, loadColumn, onBoard, pieceCount, visibleJobNumbers } from './shop';
import { defaultDeliverySettings } from './delivery';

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
  assert.equal(boardEditable('shop', false), true);
  assert.equal(boardEditable('shop', true), false);
  assert.equal(boardEditable('foreman', false), false);
  assert.equal(boardEditable('worker', false), false);
  const now = new Date('2026-12-15T20:47:00Z');
  assert.equal(isLate({ status: 'Loading', shipDate: '2026-12-15', shipTime: '07:30' }, now, 'America/New_York'), true);
  assert.equal(isLate({ status: 'Ready to Ship', shipDate: '2026-12-15', shipTime: '16:30' }, now, 'America/New_York'), false);
  assert.equal(isLate({ status: 'Delivered', shipDate: '2026-12-15', shipTime: '07:30' }, now, 'America/New_York'), false);
  assert.equal(onBoard({ shipDate: '2026-12-15', status: 'Loading' }, 'today', '2026-12-15'), true);
  assert.equal(onBoard({ shipDate: '2026-12-14', status: 'Ready to Ship' }, 'today', '2026-12-15'), true);
  assert.equal(onBoard({ shipDate: '2026-12-14', status: 'Delivered' }, 'today', '2026-12-15'), false);
  assert.equal(onBoard({ shipDate: '2026-12-16', status: 'Not started' }, 'tomorrow', '2026-12-15'), true);
  assert.deepEqual(BOARD_COLUMNS.map((column) => column.label), ['Not started', 'Fabrication', 'At Vendor / Pick Up', 'Loading', 'Ready to Ship', 'Delivered']);
  const settings = defaultDeliverySettings('Mull Iron');
  assert.equal(loadColumn('Fabrication', settings), 'fabrication');
  assert.equal(dropStatus('fabrication', 'Not started', settings), 'Fabrication');
  assert.equal(dropStatus('not_started', 'Fabrication', settings), 'Not started');
  assert.equal(pieceCount({ pieces: 'B12, B14', pieceList: [{ qty: 2 }, { qty: 4 }] }), 6);
  const load = {
    id: 'load-1',
    jobNumber: '260152',
    jobName: 'East tower',
    loadNumber: '260152-2',
    pieces: 'COL-A',
    truck: 'Example truck 2',
    driver: 'Sam',
    shipDate: '2026-12-15',
    shipTime: '07:30',
    status: 'Loading',
    deliveryNote: '',
    deliveryPhoto: null,
    deliveredAt: null,
    deliveredBy: null,
    source: 'demo',
    history: [],
  } satisfies Shipment;
  const moved = applyBoardChange(load, { status: 'Ready to Ship' }, 'Parker Singh', '2026-12-15T20:00:00.000Z');
  assert.equal(moved.ok, true);
  if (moved.ok) {
    assert.equal(moved.shipment.status, 'Ready to Ship');
    assert.equal(moved.shipment.history?.[0]?.by, 'Parker Singh');
    assert.equal(moved.shipment.history?.[0]?.note, 'Ready to Ship');
  }
  const edited = applyBoardChange(load, { truck: 'Example trailer 9' }, 'Parker Singh', '2026-12-15T20:01:00.000Z');
  assert.equal(edited.ok, true);
  if (edited.ok) assert.match(edited.shipment.history?.[0]?.note ?? '', /trailer 9/);
  assert.equal(load.status, 'Loading');
});
