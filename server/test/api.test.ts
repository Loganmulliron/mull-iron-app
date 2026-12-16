import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import type { Server } from 'node:http';
import { DEMO_LOGINS, DEMO_PASSWORD } from '../../content/publicSeed';

test('timesheet API: draft, submit, review, export', { timeout: 90_000 }, async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'mull-'));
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
      return { status: response.status, data, text, contentType: response.headers.get('content-type') };
    }

    async function login(email: string) {
      const result = await call('/api/auth/login', {
        method: 'POST',
        body: { email, password: DEMO_PASSWORD },
      });
      assert.equal(result.status, 200);
      return result.data as { token: string; user: { id: string; role: string } };
    }

    const health = await call('/api/health');
    assert.equal(health.status, 200);
    assert.equal(health.data.ok, true);

    const bad = await call('/api/auth/login', {
      method: 'POST',
      body: { email: DEMO_LOGINS.foreman.email, password: 'nope' },
    });
    assert.equal(bad.status, 401);

    const foreman = await login(DEMO_LOGINS.foreman.email);
    const worker = await login(DEMO_LOGINS.worker.email);
    const admin = await login(DEMO_LOGINS.admin.email);

    const draft = await call('/api/timesheets/week/2026-12-09', { token: foreman.token });
    assert.equal(draft.status, 200);
    assert.equal(draft.data.week.weekStart, '2026-12-07');
    assert.equal(draft.data.week.status, 'draft');
    assert.equal(draft.data.week.totals.regular, 32);
    assert.equal(draft.data.week.totals.overtime, 1.5);

    const forbidden = await call('/api/timesheets/week/2026-12-07', {
      method: 'PUT',
      token: worker.token,
      body: { action: 'save', lines: [] },
    });
    assert.equal(forbidden.status, 403);

    const invalid = await call('/api/timesheets/week/2026-12-07', {
      method: 'PUT',
      token: foreman.token,
      body: {
        action: 'save',
        lines: [
          {
            workerName: 'Marcus Hale',
            workerId: 'user-marcus',
            jobNumber: '260149',
            workDate: '2026-12-09',
            regularHours: 30,
            overtimeHours: 0,
          },
        ],
      },
    });
    assert.equal(invalid.status, 400);

    const saved = await call('/api/timesheets/week/2026-12-07', {
      method: 'PUT',
      token: foreman.token,
      body: {
        action: 'save',
        lines: [
          ...draft.data.week.lines,
          {
            workerName: 'Dana Okonkwo',
            workerId: foreman.user.id,
            jobNumber: '260149',
            jobName: 'North yard steel (example)',
            workDate: '2026-12-09',
            regularHours: 8,
            overtimeHours: 0,
            notes: 'Walkthrough, example',
          },
        ],
      },
    });
    assert.equal(saved.status, 200);
    assert.equal(saved.data.week.totals.regular, 40);

    const submitted = await call('/api/timesheets/week/2026-12-07', {
      method: 'PUT',
      token: foreman.token,
      body: { action: 'submit', lines: saved.data.week.lines },
    });
    assert.equal(submitted.status, 200);
    assert.equal(submitted.data.week.status, 'submitted');

    const locked = await call('/api/timesheets/week/2026-12-07', {
      method: 'PUT',
      token: foreman.token,
      body: { action: 'save', lines: saved.data.week.lines },
    });
    assert.equal(locked.status, 409);

    const approved = await call(`/api/timesheets/${submitted.data.week.id}/review`, {
      method: 'POST',
      token: admin.token,
      body: { decision: 'approved', note: 'Looks right.' },
    });
    assert.equal(approved.status, 200);
    assert.equal(approved.data.week.status, 'approved');

    const csv = await fetch(`${base}/api/timesheets/export.csv?week=2026-12-07`, {
      headers: { Authorization: `Bearer ${admin.token}` },
    });
    const csvText = await csv.text();
    assert.equal(csv.status, 200);
    assert.match(csvText, /Walkthrough, example/);
    assert.match(csvText, /8\.00/);

    const foremanExport = await call('/api/timesheets/export.csv', { token: foreman.token });
    assert.equal(foremanExport.status, 403);

    const pending = await call('/api/timesheets?status=submitted', { token: admin.token });
    assert.equal(pending.status, 200);
    assert.ok(pending.data.weeks.some((week: { weekStart: string }) => week.weekStart === '2026-11-30'));

    const needsNote = await call(`/api/timesheets/${pending.data.weeks[0].id}/review`, {
      method: 'POST',
      token: admin.token,
      body: { decision: 'rejected', note: '  ' },
    });
    assert.equal(needsNote.status, 400);

    const mine = await call('/api/timesheets/mine', { token: worker.token });
    assert.equal(mine.status, 200);
    assert.ok(mine.data.lines.some((entry: { workerName: string }) => entry.workerName === 'Marcus Hale'));

    const created = await call('/api/contacts', {
      method: 'POST',
      token: admin.token,
      body: {
        name: 'Taylor Brooks',
        title: 'Detailer (example)',
        department: 'Office',
        phone: '(216) 555-0199',
        email: 'taylor.brooks@example.com',
      },
    });
    assert.equal(created.status, 201);

    const crewBlocked = await call('/api/contacts', {
      method: 'POST',
      token: foreman.token,
      body: created.data.contact,
    });
    assert.equal(crewBlocked.status, 403);

    const site = await call('/api/sites');
    const updated = await call(`/api/sites/${site.data.sites[0].id}`, {
      method: 'PUT',
      token: admin.token,
      body: { ...site.data.sites[0], hospital: 'EXAMPLE — Updated hospital, (216) 555-0190' },
    });
    assert.equal(updated.status, 200);
    assert.match(updated.data.site.hospital, /Updated hospital/);

    const siteBlocked = await call(`/api/sites/${site.data.sites[0].id}`, {
      method: 'PUT',
      token: foreman.token,
      body: site.data.sites[0],
    });
    assert.equal(siteBlocked.status, 403);

    const plans = await call('/api/plans');
    assert.equal(plans.status, 200);
    assert.equal(plans.data.plans.filter((plan: { kind: string }) => plan.kind === 'job').length, 3);
    const field = plans.data.plans.find((plan: { id: string }) => plan.id === 'plan-260149');
    const nine = field.steps.findIndex((step: { type: string }) => step.type === '911');
    const gc = field.steps.findIndex((step: { type: string; party?: string }) => step.party === 'gc');
    assert.ok(nine >= 0 && gc > nine);

    const shopUser = await login('parker.singh@example.com');
    assert.equal(shopUser.user.role, 'shop');
    const shopBlocked = await call('/api/plans', {
      method: 'POST',
      token: shopUser.token,
      body: { name: 'Nope', kind: 'job', jobNumber: '9990', steps: field.steps },
    });
    assert.equal(shopBlocked.status, 403);

    const badOrder = await call('/api/plans/plan-260149', {
      method: 'PUT',
      token: admin.token,
      body: {
        ...field,
        steps: [
          { id: 'gc', type: 'person', name: 'Alex Quinn', role: 'GC site safety rep', phone: '(216) 555-0144', party: 'gc' },
          { id: 'call', type: '911' },
          { id: 'aid', type: 'injury' },
        ],
      },
    });
    assert.equal(badOrder.status, 400);

    const renamed = await call('/api/plans/plan-shop', {
      method: 'PUT',
      token: admin.token,
      body: { ...plans.data.plans.find((plan: { id: string }) => plan.id === 'plan-shop'), notes: 'EXAMPLE — muster at the office' },
    });
    assert.equal(renamed.status, 200);
    assert.match(renamed.data.plan.notes, /muster at the office/);

    const demoLogin = await call('/api/auth/login', {
      method: 'POST',
      body: { email: 'riley.brooks@demo-steel.example', password: DEMO_PASSWORD },
    });
    assert.equal(demoLogin.status, 200);
    const demoHours = await call('/api/job-hours', { token: demoLogin.data.token });
    assert.equal(demoHours.status, 200);
    const demoJobs = demoHours.data.jobs as { jobNumber: string }[];
    assert.equal(demoJobs.some((job) => job.jobNumber === '260149'), false);
    assert.equal(demoJobs.some((job) => job.jobNumber === '270101'), true);
    const mullHours = await call('/api/job-hours', { token: admin.token });
    assert.equal((mullHours.data.jobs as { jobNumber: string }[]).some((job) => job.jobNumber === '270101'), false);
    const leaked = await call('/api/job-hours/260149', { token: demoLogin.data.token });
    assert.equal(leaked.status, 404);
    const demoPeople = await call('/api/people', { token: demoLogin.data.token });
    assert.equal((demoPeople.data.people as { name: string }[]).some((person) => person.name === 'Avery Chen'), false);
    const mullPeople = await call('/api/people', { token: admin.token });
    assert.equal((mullPeople.data.people as { name: string }[]).some((person) => person.name === 'Riley Brooks'), false);
    const demoWrite = await call('/api/job-hours/260149', { method: 'PUT', token: demoLogin.data.token, body: { fieldHours: 1, shopHours: 1 } });
    assert.equal(demoWrite.status, 404);

    const missing = await call('/api/access/verify', { method: 'POST', body: { code: 'nope' } });
    assert.equal(missing.status, 401);
    const opened = await call('/api/access/verify', { method: 'POST', body: { code: 'test-gate' } });
    assert.equal(opened.status, 200);
    assert.equal(opened.data.ok, true);
    const changed = await call('/api/settings/access-code', {
      method: 'PUT',
      token: admin.token,
      body: { code: 'new-gate' },
    });
    assert.equal(changed.status, 200);
    const oldCode = await call('/api/access/verify', { method: 'POST', body: { code: 'test-gate' } });
    assert.equal(oldCode.status, 401);
    const newCode = await call('/api/access/verify', { method: 'POST', body: { code: 'new-gate' } });
    assert.equal(newCode.status, 200);

    const healthHeaders = await fetch(`${base}/api/health`);
    assert.equal(healthHeaders.headers.get('x-content-type-options'), 'nosniff');
    assert.match(healthHeaders.headers.get('content-security-policy') ?? '', /frame-ancestors 'none'/);
    assert.equal(healthHeaders.headers.get('referrer-policy'), 'no-referrer');
    assert.match(healthHeaders.headers.get('strict-transport-security') ?? '', /max-age=/);

    for (let i = 0; i < 4; i += 1) {
      const attempt = await call('/api/auth/login', { method: 'POST', body: { email: DEMO_LOGINS.shop.email, password: 'nope' } });
      assert.equal(attempt.status, 401);
    }
    const lockedOut = await call('/api/auth/login', { method: 'POST', body: { email: DEMO_LOGINS.shop.email, password: 'nope' } });
    assert.equal(lockedOut.status, 401);
    assert.match(String(lockedOut.data.error), /locked/i);
    const still = await call('/api/auth/login', { method: 'POST', body: { email: 'nobody@example.com', password: 'nope' } });
    assert.equal(still.status, 401);
    assert.equal(String(still.data.error).includes('nobody'), false);
    const unlocked = await call('/api/admin/unlock', { method: 'POST', token: admin.token, body: { account: DEMO_LOGINS.shop.email } });
    assert.equal(unlocked.status, 200);
    const after = await call('/api/auth/login', { method: 'POST', body: { email: DEMO_LOGINS.shop.email, password: 'nope' } });
    assert.equal(String(after.data.error).includes('locked'), false);

    const activity = await call('/api/admin/activity', { token: admin.token });
    assert.equal(activity.status, 200);
    assert.equal((activity.data.events as { action: string }[]).some((event) => event.action === 'auth.login'), true);
    const hidden = await call('/api/admin/activity', { token: foreman.token });
    assert.equal(hidden.status, 403);

    const fieldUser = await login(DEMO_LOGINS.worker.email);
    const sessions = await call('/api/me/sessions', { token: fieldUser.token });
    const sessionId = (sessions.data.sessions as { id: string }[])[0]?.id;
    const revoked = await call(`/api/me/sessions/${sessionId}`, { method: 'DELETE', token: fieldUser.token });
    assert.equal(revoked.status, 200);
    const ended = await call('/api/me', { token: fieldUser.token });
    assert.equal(ended.status, 401);
    assert.match(String(ended.data.error), /session has ended/i);

    const { resetSecurityBuckets } = await import('../src/security');
    process.env.SECURITY_LIMITS = 'strict';
    process.env.RATE_IP_PER_MIN = '2';
    resetSecurityBuckets();
    const first = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'limit@example.com', password: 'nope' }) });
    const second = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'limit@example.com', password: 'nope' }) });
    const third = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'limit@example.com', password: 'nope' }) });
    assert.equal(first.status, 401);
    assert.equal(second.status, 401);
    assert.equal(third.status, 429);
    assert.ok(Number(third.headers.get('retry-after')) > 0);
    delete process.env.SECURITY_LIMITS;
    delete process.env.RATE_IP_PER_MIN;
    resetSecurityBuckets();
  } finally {
    if (server) await new Promise((resolve) => server?.close(resolve));
    await shutdown();
    await rm(dir, { recursive: true, force: true });
  }
});
