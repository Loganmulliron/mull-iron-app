import assert from 'node:assert/strict';
import test from 'node:test';
import { unzipSync, strFromU8 } from 'fflate';
import { buildBackupZip, publicEmployee, verifySnapshot } from './backupBundle';

test('backup zip is tenant scoped, hides secrets, and verifies', async () => {
  const mull = await buildBackupZip({
    companyId: 'co-mull',
    companySlug: 'mull-iron',
    companyName: 'Mull Iron',
    generatedAt: '2026-12-22T02:00:00.000Z',
    deliveries: [{ jobNumber: '260149', loadNumber: '101-A', status: 'Fabrication' }],
    schedule: [{ jobNumber: '260149', task: 'Shop', Hidden: 'no' }, { jobNumber: '260155', task: 'West bridge', Hidden: 'yes' }],
    jobs: [{ jobNumber: '260149', name: 'North yard steel (example)' }],
    dailyReports: [],
    jhas: [{ jobNumber: '260149', title: 'Leading edge' }],
    certifications: [{ personName: 'Marcus Hale', type: 'cpr' }],
    nonconformances: [],
    employees: [publicEmployee({ id: 'user-avery', name: 'Avery Chen', email: 'avery.chen@example.com', password_hash: 'secret', pin_hash: 'pin', token_hash: 'tok' })],
  });
  assert.equal(mull.filename, 'mull-iron-backup-2026-12-22.zip');
  const files = unzipSync(mull.bytes);
  const employees = strFromU8(files['employees.csv']);
  const schedule = strFromU8(files['schedule-gantt.csv']);
  const manifest = JSON.parse(strFromU8(files['manifest.json'])) as { companyId: string; counts: { deliveries: number }; checksums: Record<string, string> };
  const snapshot = JSON.parse(strFromU8(files['full-snapshot.json']));
  assert.match(employees, /Avery Chen/);
  assert.doesNotMatch(employees, /password_hash|pin_hash|token_hash|secret/);
  assert.match(schedule, /Hidden/);
  assert.match(schedule, /yes/);
  assert.equal(manifest.companyId, 'co-mull');
  assert.equal(manifest.counts.deliveries, 1);
  assert.ok(manifest.checksums['deliveries.csv']);
  assert.doesNotMatch(strFromU8(files['deliveries.csv']), /270101/);
  assert.equal(verifySnapshot(snapshot).ok, true);
  assert.equal(verifySnapshot({ ...snapshot, employees: [{ name: 'Avery', password_hash: 'x' }] }).ok, false);
});
