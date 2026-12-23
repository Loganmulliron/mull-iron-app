import assert from 'node:assert/strict';
import test from 'node:test';
import { builtinPermissions } from './permissions';
import { answerFromSnapshot, applyAssistantAction, proposeAction, type AssistantSnapshot } from './assistantEngine';
import type { ScheduleTask } from './schedule';

function task(partial: Partial<ScheduleTask> & Pick<ScheduleTask, 'id' | 'jobNumber' | 'task' | 'level'>): ScheduleTask {
  return {
    wbs: partial.level === 1 ? '1' : '1.1',
    tons: 10,
    assignedTo: 'Jordan Reyes',
    predecessors: '',
    leadLagDays: 0,
    startDate: '2026-12-01',
    workDays: 2,
    calendarDays: 2,
    endDate: '2026-12-02',
    contractStart: '2026-12-01',
    contractEnd: '2026-12-10',
    category: 'Shop',
    percentDone: 20,
    priority: 'Normal',
    notes: '',
    ...partial,
  };
}

function snap(partial: Partial<AssistantSnapshot> & Pick<AssistantSnapshot, 'companyId' | 'companyName' | 'view' | 'jobs'>): AssistantSnapshot {
  return {
    assistantName: `Ask ${partial.companyName}`,
    userId: 'user-test',
    permissions: builtinPermissions(partial.view),
    deliveries: [],
    schedule: [],
    jhas: [],
    talks: [],
    dailies: [],
    nonconformances: [],
    certs: [],
    weatherOn: true,
    today: '2026-12-21',
    ...partial,
  };
}

test('Mull Iron answers never include Demo Steel jobs', () => {
  const mull = snap({
    companyId: 'co-mull',
    companyName: 'Mull Iron',
    view: 'admin',
    jobs: ['260149'],
    deliveries: [{ id: 'm1', jobNumber: '260149', loadNumber: '101-A', shipDate: '2026-12-21', status: 'Fabrication' }],
    schedule: [task({ id: 's1', jobNumber: '260149', task: 'Shop fabrication', level: 2, endDate: '2026-12-04', percentDone: 80 })],
  });
  const answer = answerFromSnapshot('What deliveries are due this week?', mull);
  assert.match(answer.answer, /260149/);
  assert.doesNotMatch(answer.answer, /270101/);
  assert.doesNotMatch(answer.answer, /Demo Steel/);
});

test('field crew is refused deliveries, Gantt, and CPR certs', () => {
  const field = snap({
    companyId: 'co-mull',
    companyName: 'Mull Iron',
    view: 'worker',
    jobs: ['260149'],
    deliveries: [{ id: 'm1', jobNumber: '260149', loadNumber: '101-A', shipDate: '2026-12-21', status: 'Fabrication' }],
    schedule: [task({ id: 's1', jobNumber: '260149', task: 'Shop fabrication', level: 2 })],
    certs: [{ personName: 'Dana Okonkwo', name: 'CPR', expiresOn: '2027-01-01' }],
    jhas: [{ jobNumber: '260149', jhaDate: '2026-12-21', title: 'Leading edge' }],
  });
  assert.equal(answerFromSnapshot('show me the delivery schedule', field).refused, true);
  assert.equal(answerFromSnapshot("What's overdue on the Gantt?", field).refused, true);
  assert.equal(answerFromSnapshot('who has expiring CPR certs', field).refused, true);
  assert.match(answerFromSnapshot("Today's JHA & safety checklist", field).answer, /Leading edge/);
  assert.equal(proposeAction('Mark 260149 Load 1 Ready to Ship', field), null);
});

test('admin gets live Gantt and delivery answers, and writes wait for confirm', () => {
  const admin = snap({
    companyId: 'co-mull',
    companyName: 'Mull Iron',
    view: 'admin',
    jobs: ['260149', '260155'],
    deliveries: [{ id: 'm1', jobNumber: '260149', loadNumber: '101-A', shipDate: '2026-12-21', status: 'Fabrication' }],
    schedule: [
      task({ id: 'job', jobNumber: '260155', task: 'West bridge', level: 1 }),
      task({ id: 'late', jobNumber: '260149', task: 'Shop fabrication', level: 2, endDate: '2026-12-04', percentDone: 80, tons: 42 }),
    ],
  });
  const overdue = answerFromSnapshot("What's overdue on the Gantt?", admin);
  assert.match(overdue.answer, /Shop fabrication/);
  const deliveries = answerFromSnapshot('What deliveries are due this week?', admin);
  assert.match(deliveries.answer, /101-A/);
  const proposed = answerFromSnapshot('Mark 260149 Load 1 Ready to Ship', admin);
  assert.equal(proposed.action?.kind, 'delivery-status');
  assert.equal(admin.deliveries[0].status, 'Fabrication');
  const applied = applyAssistantAction(proposed.action!, { deliveries: admin.deliveries, schedule: admin.schedule });
  assert.equal(applied.deliveries[0].status, 'Ready to Ship');
  assert.equal(admin.deliveries[0].status, 'Fabrication');
});

test('admin is sent to Smart Import for spreadsheet questions', () => {
  const admin = snap({
    companyId: 'co-mull',
    companyName: 'Mull Iron',
    view: 'admin',
    jobs: ['260149'],
  });
  const answer = answerFromSnapshot('How do I import Excel?', admin);
  assert.match(answer.answer, /Import/);
  assert.equal(answer.links[0]?.href, '/import');
  assert.equal(answer.links[0]?.label, 'Open Smart Import');
  assert.equal(answerFromSnapshot('import my schedule', admin).links[0]?.href, '/import');
});

test('foreman cannot read a job outside the assignment', () => {
  const foreman = snap({
    companyId: 'co-mull',
    companyName: 'Mull Iron',
    view: 'foreman',
    jobs: ['260149'],
    schedule: [task({ id: 's1', jobNumber: '260149', task: 'Shop fabrication', level: 2 })],
  });
  const answer = answerFromSnapshot('schedule for job 260155', foreman);
  assert.equal(answer.refused, true);
  assert.doesNotMatch(answer.answer, /260155 West/);
});
