import assert from 'node:assert/strict';
import test from 'node:test';
import { applyCompanyScope } from '../src/companyScope';

test('company scope filters tenant tables and leaves company lookup alone', () => {
  const read = applyCompanyScope('SELECT * FROM users WHERE id = $1 AND active = TRUE', ['user-avery'], 'co-mull');
  assert.match(read.sql, /users\.company_id = \$2/);
  assert.deepEqual(read.params, ['user-avery', 'co-mull']);
  const insert = applyCompanyScope('INSERT INTO job_budgets (job_number, job_name) VALUES ($1,$2)', ['270101', 'River dock'], 'co-demo');
  assert.match(insert.sql, /company_id/);
  assert.equal(insert.params[2], 'co-demo');
  const lookup = applyCompanyScope('SELECT * FROM companies WHERE code = $1', ['2020'], 'co-demo');
  assert.equal(lookup.sql, 'SELECT * FROM companies WHERE code = $1');
  assert.deepEqual(lookup.params, ['2020']);
  const already = applyCompanyScope('SELECT * FROM users WHERE company_id = $1', ['co-mull'], 'co-demo');
  assert.equal(already.params.length, 1);
});
