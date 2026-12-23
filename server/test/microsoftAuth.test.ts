import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import type { Server } from 'node:http';
import { DEMO_PASSWORD } from '../../content/publicSeed';
import { microsoftExchanges, microsoftTokenBody } from '../src/microsoftAuth';

test('microsoft token body includes client secret only when configured', () => {
  const previous = process.env.MICROSOFT_CLIENT_SECRET;
  delete process.env.MICROSOFT_CLIENT_SECRET;
  const without = microsoftTokenBody({ clientId: 'client-example', code: 'auth-code', redirectUri: 'https://api.example.test/api/auth/microsoft/callback', verifier: 'verifier' });
  assert.equal(without.get('client_secret'), null);
  assert.equal(without.get('client_id'), 'client-example');
  process.env.MICROSOFT_CLIENT_SECRET = ' placeholder-secret ';
  const withSecret = microsoftTokenBody({ clientId: 'client-example', code: 'auth-code', redirectUri: 'https://api.example.test/api/auth/microsoft/callback', verifier: 'verifier' });
  assert.equal(withSecret.get('client_secret'), 'placeholder-secret');
  if (previous == null) delete process.env.MICROSOFT_CLIENT_SECRET;
  else process.env.MICROSOFT_CLIENT_SECRET = previous;
});

test('microsoft callback uses API_ORIGIN and exchanges a one-time code', { timeout: 60_000 }, async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'ms-'));
  process.env.PGDATA = dir;
  process.env.JWT_SECRET = 'test-secret';
  process.env.NODE_ENV = 'test';
  process.env.API_ORIGIN = 'https://api.example.test/';
  process.env.APP_ORIGIN = 'https://app.example.test/';
  delete process.env.DATABASE_URL;
  delete process.env.DEMO_MODE;

  const { start, shutdown } = await import('../src/app');
  let server: Server | null = null;
  try {
    server = await start(0);
    const address = server.address();
    const port = typeof address === 'object' && address ? address.port : 0;
    const base = `http://127.0.0.1:${port}`;
    async function call(pathname: string, options: { method?: string; token?: string; body?: unknown; redirect?: RequestRedirect } = {}) {
      const response = await fetch(base + pathname, {
        method: options.method ?? 'GET',
        redirect: options.redirect ?? 'follow',
        headers: {
          ...(options.body ? { 'Content-Type': 'application/json' } : {}),
          ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
        },
        body: options.body ? JSON.stringify(options.body) : undefined,
      });
      const text = await response.text();
      let data: Record<string, unknown> = {};
      try { data = text ? JSON.parse(text) as Record<string, unknown> : {}; } catch { data = {}; }
      return { status: response.status, data, location: response.headers.get('location') };
    }

    const admin = await call('/api/auth/login', { method: 'POST', body: { email: 'avery.chen@example.com', password: DEMO_PASSWORD } });
    assert.equal(admin.status, 200);
    const company = await call('/api/company', { token: String(admin.data.token) });
    const saved = await call('/api/company', {
      method: 'PUT',
      token: String(admin.data.token),
      body: {
        ...(company.data.company as object),
        microsoft: { enabled: true, tenantId: 'tenant-example', clientId: 'client-example', domains: ['example.com'], requireOffice: false },
      },
    });
    assert.equal(saved.status, 200);

    const started = await call('/api/auth/microsoft/start', { method: 'POST', body: { email: 'avery.chen@example.com' } });
    assert.equal(started.status, 200);
    const url = new URL(String(started.data.url));
    assert.equal(url.searchParams.get('redirect_uri'), 'https://api.example.test/api/auth/microsoft/callback');
    assert.equal(url.searchParams.get('client_id'), 'client-example');

    const failed = await call('/api/auth/microsoft/callback?error=access_denied', { redirect: 'manual' });
    assert.equal(failed.status, 302);
    assert.equal(failed.location, 'https://app.example.test/?ms_error=1');

    microsoftExchanges.set('once-code', {
      token: 'session-token',
      refreshToken: 'refresh-token',
      user: { id: 'user-example', name: 'Example User' },
      pairingToken: 'pair-token',
      company: { id: 'co-example', shortName: 'Example Co' },
      exp: Date.now() + 60_000,
    });
    const exchanged = await call('/api/auth/microsoft/exchange', { method: 'POST', body: { code: 'once-code' } });
    assert.equal(exchanged.status, 200);
    assert.equal(exchanged.data.token, 'session-token');
    assert.equal(exchanged.data.pairingToken, 'pair-token');
    const replay = await call('/api/auth/microsoft/exchange', { method: 'POST', body: { code: 'once-code' } });
    assert.equal(replay.status, 401);

    microsoftExchanges.set('old-code', {
      token: 'session-token',
      refreshToken: 'refresh-token',
      user: { id: 'user-example' },
      pairingToken: 'pair-token',
      company: null,
      exp: Date.now() - 1,
    });
    const expired = await call('/api/auth/microsoft/exchange', { method: 'POST', body: { code: 'old-code' } });
    assert.equal(expired.status, 401);
    const missing = await call('/api/auth/microsoft/exchange', { method: 'POST', body: { code: 'missing-code' } });
    assert.equal(missing.status, 401);
  } finally {
    if (server) await new Promise((resolve) => server?.close(resolve));
    await shutdown();
    await rm(dir, { recursive: true, force: true });
    delete process.env.API_ORIGIN;
    delete process.env.APP_ORIGIN;
  }
});
