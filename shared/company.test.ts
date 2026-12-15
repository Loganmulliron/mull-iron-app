import assert from 'node:assert/strict';
import test from 'node:test';
import { PRODUCT_NAME } from './product';
import { CO_DEMO, CO_MULL, DEMO_COMPANY, MULL_COMPANY, brandOf, companyByCode, hexToPdfRgb } from './company';
import { findTenantUser, usersForCompany } from './tenantUsers';

test('FieldOps is the only product name and tenants stay apart', () => {
  assert.equal(PRODUCT_NAME, 'FieldOps');
  assert.equal(companyByCode('1717')?.id, CO_MULL);
  assert.equal(companyByCode('2020')?.id, CO_DEMO);
  assert.equal(MULL_COMPANY.assistantName, 'Ask Mull Iron');
  assert.equal(MULL_COMPANY.primaryColor, '#2A3E8E');
  assert.equal(DEMO_COMPANY.assistantName, 'Ask Demo Steel');
  assert.notEqual(DEMO_COMPANY.primaryColor, MULL_COMPANY.primaryColor);
  assert.equal(brandOf(null).name, 'FieldOps');
  assert.equal(hexToPdfRgb('#2A3E8E'), '0.165 0.243 0.557');
  assert.equal(usersForCompany(CO_DEMO).some((person) => person.email.endsWith('@example.com') && person.name === 'Avery Chen'), false);
  assert.equal(findTenantUser('user-riley')?.companyId, CO_DEMO);
  assert.equal(findTenantUser('user-morgan')?.companyId, CO_MULL);
});
