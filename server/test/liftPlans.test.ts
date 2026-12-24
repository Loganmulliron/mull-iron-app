import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import type { Server } from 'node:http';
import { DEMO_LOGINS, DEMO_PASSWORD } from '../../content/publicSeed';
import { computeLiftPlan, defaultLiftPlanConfig } from '../../shared/liftPlan';

test('lift plan math covers load, capacity, clearance, and bearing', () => {
  const config = defaultLiftPlanConfig();
  const calcs = computeLiftPlan(config);
  assert.equal(calcs.grossLoadLbs, config.loadWeightLbs + config.hookBlockLbs + config.riggingWeightLbs);
  assert.equal(calcs.ratedCapacityLbs, 28000);
  assert.ok(calcs.utilizationPct > 0 && calcs.utilizationPct < 75);
  assert.equal(calcs.capacityStatus, 'OK');

  const critical = computeLiftPlan({ ...config, loadWeightLbs: 22000 });
  assert.equal(critical.capacityStatus, 'Critical Lift');
  const over = computeLiftPlan({ ...config, loadWeightLbs: 40000 });
  assert.equal(over.capacityStatus, 'Over Capacity');

  const mid = computeLiftPlan({ ...config, radiusFt: 25 });
  assert.equal(mid.ratedCapacityLbs, 40000);

  assert.equal(calcs.parapetClearanceFt, config.loadHeightFt - (config.roofHeightFt + config.parapetHeightFt));
  assert.equal(computeLiftPlan({ ...config, loadHeightFt: 32 }).clearanceCollision, true);
  assert.ok(calcs.groundBearingPsf > 0);
  assert.ok(calcs.slingLegTensionLbs > 0);
  assert.ok(calcs.boomAngleDeg > 0);
});

test('lift plans stay in the company and safety can review', { timeout: 90_000 }, async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'lift-'));
  process.env.PGDATA = dir;
  process.env.JWT_SECRET = 'test-secret';
  process.env.COMPANY_ACCESS_CODE = 'test-gate';
  process.env.NODE_ENV = 'test';
  delete process.env.DATABASE_URL;

  const { start, shutdown } = await import('../src/app');
  let server: Server | null = null;
  try {
    server = await start(0);
    const address = server.address();
    const port = typeof address === 'object' && address ? address.port : 0;
    const base = `http://127.0.0.1:${port}`;

    async function call(pathname: string, options: { method?: string; token?: string; body?: unknown } = {}) {
      const response = await fetch(base + pathname, {
        method: options.method ?? 'GET',
        headers: {
          ...(options.body ? { 'Content-Type': 'application/json' } : {}),
          ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
        },
        body: options.body ? JSON.stringify(options.body) : undefined,
      });
      const text = await response.text();
      const data = text ? JSON.parse(text) : {};
      return { status: response.status, data };
    }

    async function login(email: string) {
      const result = await call('/api/auth/login', { method: 'POST', body: { email, password: DEMO_PASSWORD } });
      assert.equal(result.status, 200);
      return result.data as { token: string };
    }

    const admin = await login(DEMO_LOGINS.admin.email);
    const worker = await login(DEMO_LOGINS.worker.email);
    const pm = await login(DEMO_LOGINS.pm.email);
    const otherAdmin = await login('riley.brooks@demo-steel.example');

    const denied = await call('/api/lift-plans', { token: worker.token });
    assert.equal(denied.status, 403);

    const created = await call('/api/lift-plans', {
      method: 'POST',
      token: pm.token,
      body: {
        jobNumber: '900801',
        title: 'Job Building lift',
        status: 'submitted',
        config: defaultLiftPlanConfig(),
      },
    });
    assert.equal(created.status, 200);
    assert.equal(created.data.plan.jobNumber, '900801');
    assert.equal(created.data.plan.status, 'submitted');
    assert.ok(created.data.plan.calcs.grossLoadLbs > 0);

    const notes = await call('/api/notifications', { token: admin.token });
    assert.equal(notes.status, 200);
    assert.equal(notes.data.notifications.some((row: { title: string; jobNumber: string }) => row.title === 'Lift plan submitted' && row.jobNumber === '900801'), true);

    const listed = await call('/api/lift-plans?jobNumber=900801', { token: admin.token });
    assert.equal(listed.data.plans.length, 1);

    const otherList = await call('/api/lift-plans?jobNumber=900801', { token: otherAdmin.token });
    assert.equal(otherList.data.plans.length, 0);
    const stolen = await call(`/api/lift-plans/${created.data.plan.id}`, { token: otherAdmin.token });
    assert.equal(stolen.status, 404);

    const reviewed = await call(`/api/lift-plans/${created.data.plan.id}/review`, {
      method: 'POST',
      token: admin.token,
      body: { decision: 'approved', notes: 'Clear to lift.' },
    });
    assert.equal(reviewed.status, 200);
    assert.equal(reviewed.data.plan.status, 'approved');
    assert.equal(reviewed.data.plan.reviewNotes, 'Clear to lift.');

    const workerReview = await call(`/api/lift-plans/${created.data.plan.id}/review`, {
      method: 'POST',
      token: worker.token,
      body: { decision: 'approved', notes: 'No' },
    });
    assert.equal(workerReview.status, 403);

    const updated = await call(`/api/lift-plans/${created.data.plan.id}`, {
      method: 'PUT',
      token: pm.token,
      body: { title: 'Job Building lift revised', status: 'revision_requested', config: { ...defaultLiftPlanConfig(), loadWeightLbs: 9000 } },
    });
    assert.equal(updated.status, 200);
    assert.equal(updated.data.plan.title, 'Job Building lift revised');

    const removed = await call(`/api/lift-plans/${created.data.plan.id}`, { method: 'DELETE', token: admin.token });
    assert.equal(removed.status, 200);
  } finally {
    if (server) await new Promise<void>((resolve, reject) => server!.close((error) => (error ? reject(error) : resolve())));
    await shutdown();
    await rm(dir, { recursive: true, force: true });
  }
});
