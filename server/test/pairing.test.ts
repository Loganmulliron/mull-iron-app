import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import type { Server } from 'node:http';
import { DEMO_PASSWORD } from '../../content/publicSeed';
import { productionProblems } from '../../shared/entra';

test('device pairing, microsoft isolation, and production lockdown', { timeout: 60_000 }, async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'pair-'));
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
      const data = await response.json();
      return { status: response.status, data };
    }

    const paired = await call('/api/auth/login', { method: 'POST', body: { email: 'parker.singh@example.com', password: DEMO_PASSWORD } });
    assert.equal(paired.status, 200);
    assert.equal(typeof paired.data.pairingToken, 'string');
    assert.equal(paired.data.company.shortName, 'Mull Iron');
    const check = await fetch(`${base}/api/auth/pairing?token=${paired.data.pairingToken}`, { headers: { 'x-pairing-token': paired.data.pairingToken } });
    assert.equal(check.status, 200);
    const pin = await call('/api/auth/pin', { method: 'POST', body: { userId: 'user-parker', pin: '1111', view: 'shop', pairingToken: paired.data.pairingToken } });
    assert.equal(pin.status, 200);
    const unlinked = await call('/api/auth/unlink', { method: 'POST', body: { pairingToken: paired.data.pairingToken } });
    assert.equal(unlinked.status, 200);
    const gone = await fetch(`${base}/api/auth/pairing`, { headers: { 'x-pairing-token': paired.data.pairingToken } });
    assert.equal(gone.status, 401);

    const again = await call('/api/auth/login', { method: 'POST', body: { email: 'parker.singh@example.com', password: DEMO_PASSWORD } });
    const admin = await call('/api/auth/login', { method: 'POST', body: { email: 'avery.chen@example.com', password: DEMO_PASSWORD } });
    const revoked = await call('/api/people/user-parker/sessions/revoke-all', { method: 'POST', token: admin.data.token, body: {} });
    assert.equal(revoked.status, 200);
    const after = await fetch(`${base}/api/auth/pairing`, { headers: { 'x-pairing-token': again.data.pairingToken } });
    assert.equal(after.status, 401);

    const demoMs = await call('/api/auth/microsoft/demo', { method: 'POST', body: { email: 'avery.chen@example.com' } });
    assert.equal(demoMs.status, 200);
    assert.equal(demoMs.data.company.id, 'co-mull');
    const other = await call('/api/auth/microsoft/demo', { method: 'POST', body: { email: 'riley.brooks@demo-steel.example' } });
    assert.equal(other.status, 200);
    assert.equal(other.data.company.id, 'co-demo');
    const field = await call('/api/auth/microsoft/demo', { method: 'POST', body: { email: 'parker.singh@example.com' } });
    assert.equal(field.status, 403);

    const saved = await call('/api/company', {
      method: 'PUT',
      token: admin.data.token,
      body: {
        displayName: 'Mull Iron',
        shortName: 'Mull Iron',
        primaryColor: '#2A3E8E',
        accentColor: '#B00020',
        timezone: 'America/New_York',
        address: 'EXAMPLE — Cleveland, OH',
        assistantName: 'Ask Mull Iron',
        emailFromName: 'Mull Iron',
        emailReplyTo: 'office@example.com',
        tagline: 'Structural steel',
        features: { weather: true, workmax: true, shop: true },
        microsoft: { enabled: true, tenantId: 'tenant-mull-1', clientId: 'client-mull-1', domains: ['example.com'], requireOffice: true },
      },
    });
    assert.equal(saved.status, 200);
    assert.equal(saved.data.company.microsoft.tenantId, 'tenant-mull-1');
    const blocked = await call('/api/auth/login', { method: 'POST', body: { email: 'avery.chen@example.com', password: DEMO_PASSWORD } });
    assert.equal(blocked.status, 403);
    const demoCompany = await call('/api/company', { token: other.data.token });
    assert.equal(demoCompany.data.company.microsoft?.tenantId ?? '', '');

    assert.equal(productionProblems({ NODE_ENV: 'production' }).length > 0, true);
    process.env.DEMO_MODE = 'false';
    const hidden = await call('/api/auth/microsoft/demo', { method: 'POST', body: { email: 'jordan.reyes@example.com' } });
    assert.equal(hidden.status, 404);
    delete process.env.DEMO_MODE;
  } finally {
    if (server) await new Promise((resolve) => server?.close(resolve));
    await shutdown();
    await rm(dir, { recursive: true, force: true });
  }
});
