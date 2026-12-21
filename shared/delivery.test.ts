import assert from 'node:assert/strict';
import test from 'node:test';
import { allStatuses, boardColumn, bulkTargets, defaultDeliverySettings, fillFromJob, filterDeliveries, hideDelivered, nextDeliveryStatus, normalizeStatus, parseDeliveryCsv, readDeliverySettings, rowsFromDeliveryTable, toDeliveryCsv } from './delivery';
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
