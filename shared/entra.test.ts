import assert from 'node:assert/strict';
import test from 'node:test';
import { assertMicrosoftClaims, demoModeEnabled, emailDomainAllowed, isOfficeAccount, productionProblems, readMicrosoftConfig } from './entra';

test('microsoft config, tenant claims, and production lockdown', () => {
  const config = readMicrosoftConfig({ enabled: true, tenantId: 'tenant-1234', clientId: 'client-1234', domains: 'Example.com, mull.test', requireOffice: true });
  assert.equal(config.domains.includes('example.com'), true);
  assert.equal(emailDomainAllowed('avery@example.com', config.domains), true);
  assert.equal(emailDomainAllowed('avery@other.com', config.domains), false);
  assert.equal(isOfficeAccount({ role: 'foreman' }), false);
  assert.equal(isOfficeAccount({ role: 'pm' }), true);
  const email = assertMicrosoftClaims(
    {
      aud: 'client-1234',
      tid: 'tenant-1234',
      iss: 'https://login.microsoftonline.com/tenant-1234/v2.0',
      nonce: 'n1',
      email: 'Avery.Chen@example.com',
      exp: 2_000_000_000,
    },
    { tenantId: 'tenant-1234', clientId: 'client-1234', nonce: 'n1', domains: ['example.com'], now: 1_700_000_000 },
  );
  assert.equal(email, 'avery.chen@example.com');
  assert.throws(() =>
    assertMicrosoftClaims(
      { aud: 'client-1234', tid: 'other-tenant', iss: 'https://login.microsoftonline.com/other-tenant/v2.0', nonce: 'n1', email: 'a@example.com', exp: 2_000_000_000 },
      { tenantId: 'tenant-1234', clientId: 'client-1234', nonce: 'n1', domains: [], now: 1 },
    ),
  );
  assert.equal(demoModeEnabled({ NODE_ENV: 'production' }), false);
  assert.equal(demoModeEnabled({ NODE_ENV: 'production', DEMO_MODE: 'true' }), true);
  assert.equal(demoModeEnabled({ DEMO_MODE: 'false' }), false);
  assert.deepEqual(productionProblems({ NODE_ENV: 'test' }), []);
  const problems = productionProblems({ NODE_ENV: 'production', JWT_SECRET: 'mull-iron-dev-only-change-me' });
  assert.equal(problems.some((item) => item.includes('DATABASE_URL')), true);
  assert.equal(problems.some((item) => item.includes('JWT_SECRET')), true);
  assert.equal(problems.some((item) => item.includes('APP_ORIGIN')), true);
});
