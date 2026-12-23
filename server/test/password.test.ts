import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import type { Server } from 'node:http';
import { DEMO_PASSWORD } from '../../content/publicSeed';

test('admin password reset stays in the company and self change works', { timeout: 60_000 }, async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'pw-'));
  process.env.PGDATA = dir;
  process.env.JWT_SECRET = 'test-secret';
  process.env.NODE_ENV = 'test';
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

    const admin = await call('/api/auth/login', { method: 'POST', body: { email: 'avery.chen@example.com', password: DEMO_PASSWORD } });
    const worker = await call('/api/auth/login', { method: 'POST', body: { email: 'marcus.hale@example.com', password: DEMO_PASSWORD } });
    const otherAdmin = await call('/api/auth/login', { method: 'POST', body: { email: 'riley.brooks@demo-steel.example', password: DEMO_PASSWORD } });
    assert.equal(admin.status, 200);

    const short = await call('/api/admin/users/user-marcus/reset-password', { method: 'POST', token: String(admin.data.token), body: { password: 'short' } });
    assert.equal(short.status, 400);

    const denied = await call('/api/admin/users/user-marcus/reset-password', { method: 'POST', token: String(worker.data.token), body: { password: 'placeholder-pass' } });
    assert.equal(denied.status, 403);

    const cross = await call('/api/admin/users/user-riley/reset-password', { method: 'POST', token: String(admin.data.token), body: { password: 'placeholder-pass' } });
    assert.equal(cross.status, 404);

    const reset = await call('/api/admin/users/user-marcus/reset-password', { method: 'POST', token: String(admin.data.token), body: { password: 'placeholder-pass' } });
    assert.equal(reset.status, 200);
    const oldLogin = await call('/api/auth/login', { method: 'POST', body: { email: 'marcus.hale@example.com', password: DEMO_PASSWORD } });
    assert.equal(oldLogin.status, 401);
    const newLogin = await call('/api/auth/login', { method: 'POST', body: { email: 'marcus.hale@example.com', password: 'placeholder-pass' } });
    assert.equal(newLogin.status, 200);

    const activity = await call('/api/admin/activity', { token: String(admin.data.token) });
    const events = (activity.data.events ?? activity.data.activity ?? []) as { action?: string; detail?: string }[];
    assert.equal(events.some((event) => event.action === 'auth.password_reset' && !String(event.detail ?? '').includes('placeholder-pass')), true);

    const wrong = await call('/api/auth/change-password', { method: 'POST', token: String(newLogin.data.token), body: { currentPassword: 'wrong-password', newPassword: 'placeholder-next' } });
    assert.equal(wrong.status, 401);
    const changed = await call('/api/auth/change-password', { method: 'POST', token: String(newLogin.data.token), body: { currentPassword: 'placeholder-pass', newPassword: 'placeholder-next' } });
    assert.equal(changed.status, 200);
    const after = await call('/api/auth/login', { method: 'POST', body: { email: 'marcus.hale@example.com', password: 'placeholder-next' } });
    assert.equal(after.status, 200);
    assert.equal(otherAdmin.status, 200);
  } finally {
    if (server) await new Promise((resolve) => server?.close(resolve));
    await shutdown();
    await rm(dir, { recursive: true, force: true });
  }
});
