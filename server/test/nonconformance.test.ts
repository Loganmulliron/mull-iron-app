import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import type { Server } from 'node:http';
import { DEMO_PASSWORD } from '../../content/publicSeed';

test('nonconformances store where, correction, and improvement inside the company', { timeout: 90_000 }, async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'ncr-'));
  process.env.PGDATA = dir;
  process.env.JWT_SECRET = 'test-secret';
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
      const data = await response.json() as Record<string, unknown>;
      return { status: response.status, data };
    }

    async function login(email: string) {
      const result = await call('/api/auth/login', { method: 'POST', body: { email, password: DEMO_PASSWORD } });
      assert.equal(result.status, 200);
      return String(result.data.token);
    }

    const admin = await login('avery.chen@example.com');
    const otherAdmin = await login('riley.brooks@demo-steel.example');

    const created = await call('/api/nonconformances', {
      method: 'POST',
      token: admin,
      body: {
        jobNumber: '260149',
        jobName: 'Sample Yard',
        description: 'Sample plate holes do not match the drawing.',
        reportedBy: 'Alex Sample',
        reportedAt: '2026-12-20',
        occurredIn: 'Fabrication',
        correctiveAction: '',
        improvementNote: '',
      },
    });
    assert.equal(created.status, 201);
    const row = created.data.nonconformance as { id: string; occurredIn: string; correctiveAction: string; improvementNote: string };
    assert.equal(row.occurredIn, 'Fabrication');
    assert.equal(row.correctiveAction, '');
    assert.equal(row.improvementNote, '');

    const listed = await call('/api/nonconformances', { token: admin });
    assert.equal(listed.status, 200);
    const items = listed.data.nonconformances as { id: string; jobNumber: string; occurredIn: string }[];
    assert.equal(items.some((item) => item.id === row.id && item.occurredIn === 'Fabrication'), true);

    const otherList = await call('/api/nonconformances', { token: otherAdmin });
    const otherItems = otherList.data.nonconformances as { id: string; jobNumber: string }[];
    assert.equal(otherItems.some((item) => item.id === row.id), false);

    const stolen = await call(`/api/nonconformances/${row.id}`, {
      method: 'PATCH',
      token: otherAdmin,
      body: { correctiveAction: 'Should not save', improvementNote: 'Should not save' },
    });
    assert.equal(stolen.status, 404);

    const updated = await call(`/api/nonconformances/${row.id}`, {
      method: 'PATCH',
      token: admin,
      body: {
        occurredIn: 'Fabrication',
        correctiveAction: 'Reamed the holes and checked the template.',
        improvementNote: 'Add a hole check before the piece leaves the shop.',
      },
    });
    assert.equal(updated.status, 200);
    const saved = updated.data.nonconformance as { correctiveAction: string; improvementNote: string; closedAt: string | null };
    assert.equal(saved.correctiveAction, 'Reamed the holes and checked the template.');
    assert.equal(saved.improvementNote, 'Add a hole check before the piece leaves the shop.');
    assert.equal(saved.closedAt, null);

    const exported = await call('/api/assistant/export', {
      method: 'POST',
      token: admin,
      body: { kind: 'ncr', format: 'xlsx' },
    });
    assert.equal(exported.status, 200);
    const book = Buffer.from(String(exported.data.base64 ?? ''), 'base64');
    const { unzipSync, strFromU8 } = await import('fflate');
    const files = unzipSync(new Uint8Array(book));
    const sheet = strFromU8(files['xl/worksheets/sheet1.xml'] ?? new Uint8Array());
    assert.match(sheet, /Where it occurred/);
    assert.match(sheet, /How it was corrected/);
    assert.match(sheet, /How can we improve/);
    assert.match(sheet, /Reamed the holes/);

    const closed = await call(`/api/nonconformances/${row.id}`, {
      method: 'PUT',
      token: admin,
      body: {
        correctiveAction: 'Reamed the holes and checked the template.',
        improvementNote: 'Add a hole check before the piece leaves the shop.',
        closed: true,
      },
    });
    assert.equal(closed.status, 200);
    const done = closed.data.nonconformance as { closedAt: string | null; improvementNote: string };
    assert.ok(done.closedAt);
    assert.equal(done.improvementNote, 'Add a hole check before the piece leaves the shop.');

    const ask = await call('/api/assistant/ask', { method: 'POST', token: admin, body: { question: 'Show open nonconformances' } });
    assert.equal(ask.status, 200);

    const settings = await call('/api/settings/operations', {
      method: 'PUT',
      token: admin,
      body: { nonconformanceDigestSchedule: 'monday' },
    });
    assert.equal(settings.status, 200);
    assert.equal(settings.data.nonconformanceDigestSchedule, 'monday');

    const digest = await call('/api/nonconformances/digest/send', { method: 'POST', token: admin, body: { window: 'previous' } });
    assert.equal(digest.status, 200);
    const recipients = digest.data.recipients as { email: string }[];
    assert.equal(recipients.some((person) => person.email === 'morgan.blake@example.com'), true);
    assert.equal(recipients.some((person) => person.email === 'riley.brooks@demo-steel.example' || person.email === 'casey.nguyen@demo-steel.example'), false);
    assert.equal(recipients.some((person) => person.email === 'avery.chen@example.com'), false);

    const otherDigest = await call('/api/nonconformances/digest/send', { method: 'POST', token: otherAdmin, body: { window: 'previous' } });
    assert.equal(otherDigest.status, 200);
    const otherRecipients = otherDigest.data.recipients as { email: string }[];
    assert.equal(otherRecipients.some((person) => person.email === 'casey.nguyen@demo-steel.example'), true);
    assert.equal(otherRecipients.some((person) => person.email === 'morgan.blake@example.com'), false);

    const worker = await login('marcus.hale@example.com');
    const denied = await call('/api/nonconformances/digest/send', { method: 'POST', token: worker, body: {} });
    assert.equal(denied.status, 403);
  } finally {
    if (server) await new Promise<void>((resolve, reject) => server!.close((error) => (error ? reject(error) : resolve())));
    await shutdown();
    await rm(dir, { recursive: true, force: true });
  }
});
