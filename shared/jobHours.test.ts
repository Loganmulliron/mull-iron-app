import assert from 'node:assert/strict';
import test from 'node:test';
import { JOB_BUDGETS } from '../content/jobBudgetSeed';
import { SEED_WEEKS } from '../content/timesheetSeed';
import { answerDemoQuestion } from './assistantAnswer';
import { countableLines, jobSnapshot } from './jobHours';

test('demo jobs show one near 85 percent and one over budget', () => {
  const lines = countableLines(SEED_WEEKS);
  const north = jobSnapshot(JOB_BUDGETS[0], lines);
  const east = jobSnapshot(JOB_BUDGETS[1], lines);
  assert.equal(north.jobNumber, '260149');
  assert.ok(north.percent >= 80 && north.percent < 100, `north ${north.percent} used ${north.used}`);
  assert.ok(east.percent >= 100, `east ${east.percent}`);
  const answer = answerDemoQuestion('How many hours are used to date on job 260149?', 'user-morgan', '2026-12-10');
  assert.match(answer.answer, new RegExp(String(north.used)));
  assert.equal(answer.links[0]?.href, '/hours/260149');
  const last = answerDemoQuestion('Hours on 260149 last week', 'user-jordan', '2026-12-10');
  assert.match(last.answer, /last week/);
  const missing = answerDemoQuestion("Which foremen didn't turn in timesheets yesterday?", 'user-morgan', '2026-12-10');
  assert.match(missing.answer, /Dana Okonkwo/);
  const cpr = answerDemoQuestion('Who has CPR expiring in the next 60 days?', 'user-avery', '2026-12-10');
  assert.match(cpr.answer, /Marcus Hale/);
  const notes = answerDemoQuestion('Open nonconformances on my jobs', 'user-jordan', '2026-12-10');
  assert.match(notes.answer, /260149/);
});
