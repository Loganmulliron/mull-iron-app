import assert from 'node:assert/strict';
import test from 'node:test';
import { activeDeliveryFilterCount, allStatuses, applyDeliveryColumnFilters, BLANK_FILTER, boardColumn, bulkTargets, defaultDeliverySettings, deliveriesForListView, deliveryNameTone, fillFromJob, filterDeliveries, hideDelivered, nextDeliveryStatus, normalizeStatus, parseDeliveryCsv, readDeliverySettings, rowsFromDeliveryTable, sortDeliveredNewestFirst, toDeliveryCsv, truckTypeTone, uniqueDeliveryColumnValues, withDeliveredStamp } from './delivery';
import { readXlsxTable, writeXlsxTable } from './xlsxTable';
import { DELIVERY_COLUMNS } from './delivery';

test('delivery schedule keeps company statuses, hide delivered, autofill, and sheet round trip', () => {
  const mull = defaultDeliverySettings('Mull Iron');
  const demo = readDeliverySettings({ vendorStatuses: ['At Painter'], shippers: ['Demo Steel Co.', 'Regional Freight'] }, 'Demo Steel Co.');
  assert.deepEqual(allStatuses(mull), ['Not started', 'Fabrication', 'At Galvanizer', 'To Pick Up - Galvanizer', 'To Pick Up - Coater', 'Loading', 'Ready to Ship', 'Delivered']);
  assert.equal(normalizeStatus('Fabrication'), 'Fabrication');
  assert.equal(normalizeStatus('Scheduled'), 'Not started');
  assert.equal(boardColumn('Fabrication', mull), 'fabrication');
  assert.equal(nextDeliveryStatus('Not started', mull), 'Fabrication');
  assert.equal(nextDeliveryStatus('Fabrication', mull), 'Loading');
  assert.equal(mull.vendorStatuses.includes('At Galvanizer'), true);
  assert.equal(mull.shippers[0], 'Mull Iron');
  assert.deepEqual(demo.vendorStatuses, ['At Painter']);
  assert.equal(demo.vendorStatuses.includes('At Galvanizer'), false);

  const rows = [
    { id: '1', jobNumber: '260149', status: 'Not started', shipper: 'Mull Iron', shipDate: '2026-12-21' },
    { id: '2', jobNumber: '260149', status: 'Delivered', shipper: 'Mull Iron', shipDate: '2026-12-11' },
  ];
  assert.equal(hideDelivered(rows, true).length, 1);
  assert.equal(filterDeliveries(rows, { includeDelivered: false }).length, 1);
  assert.equal(filterDeliveries(rows, { jobNumber: '260149', includeDelivered: true }).length, 2);
  assert.deepEqual(bulkTargets(rows, { jobNumber: '260149' }).map((row) => row.id), ['1', '2']);

  const fill = fillFromJob('260149', 'North yard steel (example)', { siteAddress: 'EXAMPLE — 100 North Yard Road', gcContact: 'EXAMPLE — Harbor GC superintendent Alex Quinn, (216) 555-0144', foreman: '' }, 'Jordan Reyes');
  assert.equal(fill.deliveryAddress, 'EXAMPLE — 100 North Yard Road');
  assert.equal(fill.siteContactPhones, '(216) 555-0144');
  assert.equal(fill.pmName, 'Jordan Reyes');
  const overridden = { ...fill, deliveryAddress: 'EXAMPLE — Valley Galvanizing, 40 Industrial Way' };
  assert.notEqual(overridden.deliveryAddress, fill.deliveryAddress);

  const sheet = toDeliveryCsv([{
    jobNumber: '260149',
    jobName: 'North yard steel (example)',
    loadNumber: '101-A',
    trailer: 'SB01',
    status: 'Fabrication',
    shipper: 'Mull Iron',
    truckType: 'Trailer',
    shipDate: '2026-12-21',
    deliveryTime: '7:30 AM',
    deliveryAddress: 'EXAMPLE — 100 North Yard Road',
    siteContacts: 'Alex Quinn',
    siteContactPhones: '(216) 555-0144',
    pmName: 'Jordan Reyes',
  }]);
  const parsed = rowsFromDeliveryTable(parseDeliveryCsv(sheet));
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.equal(parsed.rows[0]?.loadNumber, '101-A');
    assert.equal(parsed.rows[0]?.truckType, 'Trailer');
    assert.equal(parsed.rows[0]?.status, 'Fabrication');
  }
  const book = writeXlsxTable([[...DELIVERY_COLUMNS], ['260149', 'North yard steel (example)', '101-A', 'SB01', 'Loading', 'Mull Iron', 'Trailer', '2026-12-21', '7:30 AM', 'EXAMPLE — 100 North Yard Road', 'Alex Quinn', '(216) 555-0144', 'Jordan Reyes']]);
  const again = rowsFromDeliveryTable(readXlsxTable(book));
  assert.equal(again.ok, true);
  if (again.ok) assert.equal(again.rows[0]?.trailer, 'SB01');
});

test('excel-style delivery column filters combine, keep blanks, search values, and sort', () => {
  const rows = [
    { jobNumber: '260149', jobName: 'North yard steel (example)', loadNumber: '101-A', trailer: 'SB01', status: 'Loading', shipper: 'Mull Iron', truckType: 'Trailer', shipDate: '2026-12-21', deliveryTime: '7:30 AM', deliveryAddress: 'EXAMPLE — 100 North Yard Road', siteContacts: 'Alex Quinn', siteContactPhones: '(216) 555-0144', pmName: 'Jordan Reyes' },
    { jobNumber: '260152', jobName: 'East tower (example)', loadNumber: '201-B', trailer: '', status: 'Ready to Ship', shipper: 'Regional Freight', truckType: 'Pickup', shipDate: '2026-12-18', deliveryTime: '', deliveryAddress: '', siteContacts: 'Remy Cole', siteContactPhones: '', pmName: 'Jordan Reyes' },
    { jobNumber: '260149', jobName: 'North yard steel (example)', loadNumber: '102-A', trailer: 'SB02', status: 'Delivered', shipper: 'Mull Iron', truckType: 'Trailer', shipDate: '2026-12-11', deliveryTime: '8:00 AM', deliveryAddress: 'EXAMPLE — 100 North Yard Road', siteContacts: 'Alex Quinn', siteContactPhones: '(216) 555-0144', pmName: 'Avery Chen' },
  ];

  assert.deepEqual(applyDeliveryColumnFilters(rows, { job: ['260149'] }).map((row) => row.loadNumber), ['101-A', '102-A']);
  assert.deepEqual(applyDeliveryColumnFilters(rows, { job: ['260149'], status: ['Loading'] }).map((row) => row.loadNumber), ['101-A']);
  assert.deepEqual(uniqueDeliveryColumnValues(rows, 'trailer'), ['SB01', 'SB02', BLANK_FILTER]);
  assert.deepEqual(applyDeliveryColumnFilters(rows, { trailer: [BLANK_FILTER] }).map((row) => row.loadNumber), ['201-B']);
  assert.deepEqual(uniqueDeliveryColumnValues(rows, 'address').filter((value) => value.toLowerCase().includes('north')), ['EXAMPLE — 100 North Yard Road']);
  assert.deepEqual(applyDeliveryColumnFilters(rows, {}, { column: 'due', dir: 'asc' }).map((row) => row.loadNumber), ['102-A', '201-B', '101-A']);
  assert.deepEqual(applyDeliveryColumnFilters(rows, {}, { column: 'due', dir: 'desc' }).map((row) => row.loadNumber), ['101-A', '201-B', '102-A']);
  assert.deepEqual(applyDeliveryColumnFilters(rows, {}, { column: 'job', dir: 'asc' }).map((row) => row.jobNumber), ['260149', '260149', '260152']);
  assert.equal(activeDeliveryFilterCount({ job: ['260149'], status: ['Loading'] }), 2);
  assert.equal(activeDeliveryFilterCount({}), 0);
});

test('delivered list view keeps newest marks first and stamps delivered time', () => {
  const rows = [
    { id: 'old', status: 'Delivered', deliveredAt: '2026-12-11T16:00:00.000Z', shipDate: '2026-12-11' },
    { id: 'active', status: 'Loading', deliveredAt: null, shipDate: '2026-12-21' },
    { id: 'new', status: 'Delivered', deliveredAt: '2026-12-24T14:10:00.000Z', shipDate: '2026-12-18' },
    { id: 'history', status: 'Delivered', deliveredAt: null, shipDate: '2026-12-10', history: [{ at: '2026-12-20T09:00:00.000Z' }] },
  ];
  assert.deepEqual(deliveriesForListView(rows, 'active').map((row) => row.id), ['active']);
  assert.deepEqual(deliveriesForListView(rows, 'delivered').map((row) => row.id), ['old', 'new', 'history']);
  assert.deepEqual(deliveriesForListView(rows, 'all').map((row) => row.id), ['old', 'active', 'new', 'history']);
  assert.deepEqual(sortDeliveredNewestFirst(deliveriesForListView(rows, 'delivered')).map((row) => row.id), ['new', 'history', 'old']);
  const stamped = withDeliveredStamp({ status: 'Delivered', deliveredAt: null, deliveredBy: null }, 'Ready to Ship', 'Parker Singh', '2026-12-24T14:10:00.000Z');
  assert.equal(stamped.deliveredAt, '2026-12-24T14:10:00.000Z');
  assert.equal(stamped.deliveredBy, 'Parker Singh');
  const cleared = withDeliveredStamp({ status: 'Ready to Ship', deliveredAt: stamped.deliveredAt, deliveredBy: stamped.deliveredBy }, 'Delivered', 'Parker Singh');
  assert.equal(cleared.deliveredAt, null);
  assert.equal(cleared.deliveredBy, null);
});

test('truck type pills keep named colors and a stable hash for custom values', () => {
  assert.deepEqual(truckTypeTone('Trailer'), truckTypeTone('Semi'));
  assert.deepEqual(truckTypeTone('Trailer'), truckTypeTone('Tractor-Trailer'));
  assert.deepEqual(truckTypeTone('Stake Bed'), { bg: '#FEF3C7', fg: '#92400E' });
  assert.deepEqual(truckTypeTone('Flatbed'), { bg: '#CCFBF1', fg: '#115E59' });
  assert.deepEqual(truckTypeTone('Step Deck'), truckTypeTone('Lowboy'));
  assert.deepEqual(truckTypeTone('Lowboy'), truckTypeTone('RGN'));
  assert.deepEqual(truckTypeTone('Boom Truck'), truckTypeTone('Crane Truck'));
  assert.deepEqual(truckTypeTone('Pickup'), truckTypeTone('Van'));
  assert.deepEqual(truckTypeTone('Van'), truckTypeTone('Box Truck'));
  assert.deepEqual(truckTypeTone('Customer Pickup'), truckTypeTone('Will Call'));
  assert.notDeepEqual(truckTypeTone('Customer Pickup'), truckTypeTone('Pickup'));
  assert.deepEqual(truckTypeTone('Hotshot'), truckTypeTone('Hotshot'));
  assert.notDeepEqual(truckTypeTone('Hotshot'), truckTypeTone('Trailer'));
  assert.deepEqual(truckTypeTone(''), { bg: '#F3F4F6', fg: '#4B5563' });
});

test('shipper and PM pills hash each unique name without fixed labels', () => {
  assert.deepEqual(deliveryNameTone('North Freight'), deliveryNameTone('north freight'));
  assert.deepEqual(deliveryNameTone('North Freight'), deliveryNameTone(' North Freight '));
  assert.notDeepEqual(deliveryNameTone('North Freight'), deliveryNameTone('South Cartage'));
  assert.deepEqual(deliveryNameTone('Alex Rivera'), deliveryNameTone('Alex Rivera'));
  assert.notDeepEqual(deliveryNameTone('Alex Rivera'), deliveryNameTone('Sam Patel'));
  assert.deepEqual(deliveryNameTone(''), { bg: '#F3F4F6', fg: '#4B5563' });
  assert.deepEqual(deliveryNameTone('(Blank)'), { bg: '#F3F4F6', fg: '#4B5563' });
});
