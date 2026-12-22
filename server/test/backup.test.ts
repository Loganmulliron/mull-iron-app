import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { unzipSync, strFromU8 } from 'fflate';
import { DEMO_LOGINS, DEMO_PASSWORD } from '../../content/publicSeed';
import { handleDemo, resetDemoStore } from '../../mobile/src/lib/demoApi';
import { setActiveView } from '../../mobile/src/lib/viewRole';

test('high npm audit passes for mobile and server', () => {
  for (const prefix of ['mobile', 'server']) {
    const result = spawnSync('npm', ['audit', '--audit-level=high', '--prefix', prefix], { cwd: new URL('../..', import.meta.url).pathname, encoding: 'utf8' });
    assert.equal(result.status, 0, result.stdout + result.stderr);
  }
});

test('demo backup export is admin-only, tenant scoped, and secret free', async () => {
  resetDemoStore();
  setActiveView('admin');
  const adminLogin = handleDemo('/api/auth/login', { method: 'POST', body: { email: DEMO_LOGINS.admin.email, password: DEMO_PASSWORD } });
  const workerLogin = handleDemo('/api/auth/login', { method: 'POST', body: { email: DEMO_LOGINS.worker.email, password: DEMO_PASSWORD } });
  const admin = (adminLogin.json as { token: string }).token;
  const worker = (workerLogin.json as { token: string }).token;
  setActiveView('worker');
  const denied = await handleDemo('/api/backups/export', { token: worker });
  assert.equal(denied.status, 403);
  setActiveView('admin');
  const exported = await handleDemo('/api/backups/export', { token: admin });
  assert.equal(exported.status, 200);
  const file = exported.json as { filename: string; base64: string };
  assert.match(file.filename, /^mull-iron-backup-\d{4}-\d{2}-\d{2}\.zip$/);
  const bytes = Uint8Array.from(atob(file.base64), (char) => char.charCodeAt(0));
  const files = unzipSync(bytes);
  const employees = strFromU8(files['employees.csv']);
  const deliveries = strFromU8(files['deliveries.csv']);
  const schedule = strFromU8(files['schedule-gantt.csv']);
  const manifest = JSON.parse(strFromU8(files['manifest.json'])) as { companyId: string; counts: Record<string, number>; checksums: Record<string, string> };
  const snapshot = JSON.parse(strFromU8(files['full-snapshot.json']));
  assert.equal(manifest.companyId, 'co-mull');
  assert.ok(manifest.counts.employees > 0);
  assert.ok(manifest.checksums['manifest.json'] || manifest.checksums['employees.csv']);
  assert.match(schedule, /Hidden/);
  assert.match(deliveries, /260149/);
  assert.doesNotMatch(deliveries, /270101/);
  assert.doesNotMatch(employees, /password|pin_hash|token_hash|demo1234/);
  assert.match(employees, /avery.chen@example.com/);
  const verified = await handleDemo('/api/backups/verify', { method: 'POST', token: admin, body: { snapshot } });
  assert.equal((verified.json as { ok: boolean }).ok, true);
  const ran = await handleDemo('/api/backups/run', { method: 'POST', token: admin, body: {} });
  assert.equal(ran.status, 200);
  const history = await handleDemo('/api/backups/history', { token: admin });
  assert.equal(((history.json as { runs: unknown[] }).runs).length, 1);
});
