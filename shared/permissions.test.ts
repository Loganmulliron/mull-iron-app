import assert from 'node:assert/strict';
import test from 'node:test';
import { allows, builtinPermissions, resolvePermissions } from './permissions';

test('permissions resolve feature toggle, then user override, then company role, then builtin', () => {
  assert.equal(builtinPermissions('worker').deliveries, 'none');
  assert.equal(builtinPermissions('foreman').deliveries, 'view');
  assert.equal(builtinPermissions('shop').deliveries, 'edit');
  assert.equal(builtinPermissions('safetyCoordinator').certs, 'edit');
  const company = resolvePermissions({ view: 'foreman', roleDefaults: { deliveries: 'edit' } });
  assert.equal(company.deliveries, 'edit');
  const user = resolvePermissions({ view: 'foreman', roleDefaults: { deliveries: 'edit' }, userOverride: { deliveries: 'none' } });
  assert.equal(user.deliveries, 'none');
  const granted = resolvePermissions({ view: 'fieldSuperintendent', userOverride: { deliveries: 'edit' } });
  assert.equal(allows(granted.deliveries, 'edit'), true);
  const featureOff = resolvePermissions({ view: 'admin', features: { shop: false }, userOverride: { deliveries: 'edit' } });
  assert.equal(featureOff.deliveries, 'none');
  const otherTenant = resolvePermissions({ view: 'foreman' });
  assert.equal(otherTenant.deliveries, 'view');
});
