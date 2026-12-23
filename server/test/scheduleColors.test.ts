import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import type { Server } from 'node:http';
import { DEMO_PASSWORD } from '../../content/publicSeed';
import { DEFAULT_CATEGORIES } from '../../shared/schedule';

test('custom schedule color saves and loads back', { timeout: 60_000 }, async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'colors-'));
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
      return { status: response.status, data: await response.json() as { token?: string; categories?: { code: string; label: string; color: string }[] } };
    }

    const admin = await call('/api/auth/login', { method: 'POST', body: { email: 'avery.chen@example.com', password: DEMO_PASSWORD } });
    assert.equal(admin.status, 200);
    const saved = await call('/api/schedule/categories', {
      method: 'PUT',
      token: admin.data.token,
      body: { categories: [...DEFAULT_CATEGORIES, { id: 'custom-t', code: 'T', label: 'Site prep', color: '#0EA5E9' }] },
    });
    assert.equal(saved.status, 200);
    assert.equal(saved.data.categories?.some((item) => item.code === 'T' && item.label === 'Site prep' && item.color === '#0EA5E9'), true);
    const loaded = await call('/api/schedule', { token: admin.data.token });
    assert.equal(loaded.status, 200);
    assert.equal(loaded.data.categories?.some((item) => item.code === 'T' && item.label === 'Site prep'), true);
  } finally {
    if (server) await new Promise((resolve) => server?.close(resolve));
    await shutdown();
    await rm(dir, { recursive: true, force: true });
  }
});
