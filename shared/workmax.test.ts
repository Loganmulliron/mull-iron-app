import assert from 'node:assert/strict';
import test from 'node:test';
import { canSeeInjury, mergeById, parseWorkMaxCsv, sampleWorkMaxPull } from './workmax';

test('WorkMax sync is idempotent and injuries stay off the field roles', async () => {
  const first = sampleWorkMaxPull();
  const again = mergeById(first.timeEntries, [{ ...first.timeEntries[0], regularHours: 10 }]);
  assert.equal(again.length, 1);
  assert.equal(again[0].regularHours, 10);
  const csv = parseWorkMaxCsv('time', 'id,name,job,code,date,reg,ot\nwm-time-9,Sam Ellis,260155,05120,2026-12-01,4,1\n');
  const merged = mergeById(again, csv.timeEntries);
  assert.equal(merged.length, 2);
  assert.equal(merged.find((row) => row.workmaxId === 'wm-time-9')?.source, 'workmax');
  assert.equal(canSeeInjury('foreman'), false);
  assert.equal(canSeeInjury('worker'), false);
  assert.equal(canSeeInjury('shop'), false);
  assert.equal(canSeeInjury('safetyCoordinator'), true);
  assert.equal(canSeeInjury('fieldSuperintendent'), true);
  assert.equal(canSeeInjury('admin'), true);
  assert.equal(first.injuries[0].jobNumber, '260152');
});
