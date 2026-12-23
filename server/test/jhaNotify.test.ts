import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import type { Server } from 'node:http';
import { DEMO_PASSWORD } from '../../content/publicSeed';
import { formatJhaSavedBanner, jhaNeedsSignOff } from '../../shared/jhaNotify';
import { handleDemo, resetDemoStore } from '../../mobile/src/lib/demoApi';

const PHOTO = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

type JhaRow = {
  id: string;
  jobNumber: string;
  title: string;
  pendingForemanIds?: string[];
  needsForemanSignOff?: boolean;
  acknowledgements: { userId: string }[];
};

type Note = { id: string; jobNumber: string; threshold: number; title: string; body: string; readAt: string | null };

test('JHA create notifies the assigned job foreman and clears sign-off on ack', { timeout: 90_000 }, async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'jha-'));
  process.env.PGDATA = dir;
  process.env.JWT_SECRET = 'test-secret';
  process.env.NODE_ENV = 'test';
  process.env.EMAIL_PROVIDER = 'console';
  process.env.APP_ORIGIN = 'https://app.example.test';
  delete process.env.DATABASE_URL;
  delete process.env.DEMO_MODE;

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
      const data = await response.json() as Record<string, unknown>;
      return { status: response.status, data };
    }

    async function login(email: string) {
      const result = await call('/api/auth/login', { method: 'POST', body: { email, password: DEMO_PASSWORD } });
      assert.equal(result.status, 200);
      return result.data as { token: string; user: { id: string; name: string } };
    }

    const admin = await login('avery.chen@example.com');
    const foreman = await login('dana.okonkwo@example.com');
    const worker = await login('marcus.hale@example.com');
    const otherAdmin = await login('riley.brooks@demo-steel.example');
    const otherForeman = await login('casey.nguyen@demo-steel.example');

    const created = await call('/api/jhas', {
      method: 'POST',
      token: admin.token,
      body: {
        jobNumber: '260149',
        jobName: 'North yard steel (example)',
        title: 'Bolt-up at grid C',
        jhaDate: '2026-12-21',
        tasks: [{ step: 'Bolt the connection', hazard: 'Pinch point', control: 'Gloves and a tag line' }],
        ppe: 'Hard hat, glasses, gloves',
        source: 'app',
      },
    });
    assert.equal(created.status, 201);
    const jha = created.data.jha as JhaRow;
    const notified = created.data.notifiedForemen as { id: string; name: string; email: string; emailed: boolean; inApp: boolean }[];
    assert.equal(jha.jobNumber, '260149');
    assert.equal(jha.needsForemanSignOff, true);
    assert.deepEqual(jha.pendingForemanIds, ['user-dana']);
    assert.equal(notified.length, 1);
    assert.equal(notified[0]?.id, 'user-dana');
    assert.equal(notified[0]?.name, 'Dana Okonkwo');
    assert.equal(notified[0]?.inApp, true);
    assert.equal(notified[0]?.emailed, true);
    assert.equal(formatJhaSavedBanner(jha.jobNumber, notified.map((person) => ({ ...person, inApp: true as const }))), 'Saved to Job 260149 · Notified foreman Dana Okonkwo (in-app + email)');

    const danaNotes = await call('/api/notifications', { token: foreman.token });
    const danaJha = ((danaNotes.data.notifications ?? []) as Note[]).filter((note) => note.threshold === 0 && note.body.includes(jha.id));
    assert.equal(danaJha.length, 1);
    assert.match(danaJha[0]?.title ?? '', /Job 260149/);
    assert.match(danaJha[0]?.body ?? '', /Bolt-up at grid C/);
    assert.equal(danaJha[0]?.readAt, null);

    const workerNotes = await call('/api/notifications', { token: worker.token });
    assert.equal(((workerNotes.data.notifications ?? []) as Note[]).some((note) => note.body.includes(jha.id)), false);

    const caseyNotesBefore = await call('/api/notifications', { token: otherForeman.token });
    assert.equal(((caseyNotesBefore.data.notifications ?? []) as Note[]).some((note) => note.body.includes(jha.id)), false);

    const listed = await call('/api/jhas?job=260149', { token: foreman.token });
    const listedJha = ((listed.data.jhas ?? []) as JhaRow[]).find((item) => item.id === jha.id);
    assert.equal(listedJha?.needsForemanSignOff, true);
    assert.equal(jhaNeedsSignOff(listedJha ?? jha, 'user-dana'), true);

    const otherJob = await call('/api/jhas', {
      method: 'POST',
      token: admin.token,
      body: {
        jobNumber: '260155',
        jobName: 'Unassigned example',
        title: 'Shakeout on the ground',
        jhaDate: '2026-12-21',
        tasks: [{ step: 'Shake out iron', hazard: 'Struck by', control: 'Clear the swing radius' }],
        source: 'app',
      },
    });
    assert.equal(otherJob.status, 201);
    assert.deepEqual(otherJob.data.notifiedForemen, []);
    const danaAfterOther = await call('/api/notifications', { token: foreman.token });
    assert.equal(((danaAfterOther.data.notifications ?? []) as Note[]).filter((note) => note.threshold === 0 && note.body.includes(jha.id)).length, 1);
    assert.equal(((danaAfterOther.data.notifications ?? []) as Note[]).some((note) => String(note.body).includes(String((otherJob.data.jha as JhaRow).id))), false);

    const photo = await call('/api/jhas/photo', {
      method: 'POST',
      token: worker.token,
      body: { jobNumber: '260149', jobName: 'North yard steel (example)', jhaDate: '2026-12-21', note: 'Photo proof for bolt-up', photos: [PHOTO] },
    });
    assert.equal(photo.status, 201);
    const photoJha = photo.data.jha as JhaRow;
    const photoNotified = photo.data.notifiedForemen as { id: string }[];
    assert.equal(photoNotified[0]?.id, 'user-dana');
    assert.equal(photoJha.needsForemanSignOff, true);

    const acked = await call(`/api/jhas/${jha.id}/ack`, { method: 'POST', token: foreman.token });
    assert.equal(acked.status, 200);
    const ackedJha = acked.data.jha as JhaRow;
    assert.equal(ackedJha.acknowledgements.some((ack) => ack.userId === 'user-dana'), true);
    assert.equal(ackedJha.needsForemanSignOff, false);
    assert.deepEqual(ackedJha.pendingForemanIds, []);

    const danaAfterAck = await call('/api/notifications', { token: foreman.token });
    const readNote = ((danaAfterAck.data.notifications ?? []) as Note[]).find((note) => note.body.includes(jha.id));
    assert.equal(Boolean(readNote?.readAt), true);
    const stillOpen = ((danaAfterAck.data.notifications ?? []) as Note[]).find((note) => note.body.includes(photoJha.id));
    assert.equal(stillOpen?.readAt, null);

    const otherCreated = await call('/api/jhas', {
      method: 'POST',
      token: otherAdmin.token,
      body: {
        jobNumber: '270101',
        jobName: 'River dock (example)',
        title: 'Set dock frames',
        jhaDate: '2026-12-21',
        tasks: [{ step: 'Land the frame', hazard: 'Fall', control: 'Tie off' }],
        source: 'app',
      },
    });
    assert.equal(otherCreated.status, 201);
    const otherNotified = otherCreated.data.notifiedForemen as { id: string; name: string }[];
    assert.equal(otherNotified.length, 1);
    assert.equal(otherNotified[0]?.id, 'user-casey');
    const caseyNotes = await call('/api/notifications', { token: otherForeman.token });
    assert.equal(((caseyNotes.data.notifications ?? []) as Note[]).some((note) => note.body.includes(String((otherCreated.data.jha as JhaRow).id))), true);
    const danaCross = await call('/api/notifications', { token: foreman.token });
    assert.equal(((danaCross.data.notifications ?? []) as Note[]).some((note) => note.body.includes(String((otherCreated.data.jha as JhaRow).id))), false);
    const mullSeesOther = await call('/api/jhas?job=270101', { token: admin.token });
    assert.equal(((mullSeesOther.data.jhas ?? []) as JhaRow[]).some((item) => item.id === (otherCreated.data.jha as JhaRow).id), false);

    const activity = await call('/api/admin/activity', { token: admin.token });
    const events = (activity.data.events ?? []) as { action?: string; jobNumber?: string; detail?: string }[];
    assert.equal(events.some((event) => event.action === 'jha.create' && event.jobNumber === '260149' && String(event.detail ?? '').includes('Dana Okonkwo')), true);
  } finally {
    if (server) await new Promise((resolve) => server?.close(resolve));
    await shutdown();
    await rm(dir, { recursive: true, force: true });
  }
});

test('demo JHA create notifies the assigned foreman in-app', () => {
  resetDemoStore();
  const admin = handleDemo('/api/auth/login', { method: 'POST', body: { email: 'avery.chen@example.com', password: DEMO_PASSWORD } });
  const foreman = handleDemo('/api/auth/login', { method: 'POST', body: { email: 'dana.okonkwo@example.com', password: DEMO_PASSWORD } });
  assert.equal(admin.status, 200);
  const token = (admin.json as { token: string }).token;
  const foremanToken = (foreman.json as { token: string }).token;
  const created = handleDemo('/api/jhas', {
    method: 'POST',
    token,
    body: {
      jobNumber: '260149',
      jobName: 'North yard steel (example)',
      title: 'Demo bolt-up',
      jhaDate: '2026-12-21',
      tasks: [{ step: 'Bolt', hazard: 'Pinch', control: 'Gloves' }],
      source: 'app',
    },
  });
  assert.equal(created.status, 201);
  const payload = created.json as { jha: JhaRow; notifiedForemen: { id: string; emailed: boolean; inApp: boolean }[] };
  assert.equal(payload.notifiedForemen[0]?.id, 'user-dana');
  assert.equal(payload.notifiedForemen[0]?.emailed, false);
  assert.equal(payload.jha.needsForemanSignOff, true);
  const notes = handleDemo('/api/notifications', { token: foremanToken });
  const jhaNotes = ((notes.json as { notifications: Note[] }).notifications).filter((note) => note.threshold === 0 && note.body.includes(payload.jha.id));
  assert.equal(jhaNotes.length, 1);
  const acked = handleDemo(`/api/jhas/${payload.jha.id}/ack`, { method: 'POST', token: foremanToken });
  assert.equal(acked.status, 200);
  assert.equal((acked.json as { jha: JhaRow }).jha.needsForemanSignOff, false);
});
