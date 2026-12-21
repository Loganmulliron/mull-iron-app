import assert from 'node:assert/strict';
import test from 'node:test';
import { DEMO_LOGINS, DEMO_PASSWORD } from '../../content/publicSeed';
import { handleDemo, resetDemoStore } from '../../mobile/src/lib/demoApi';
import { setActiveView } from '../../mobile/src/lib/viewRole';

test('browser demo store covers sign-in, timesheets, contacts, and export', () => {
  resetDemoStore();

  const bad = handleDemo('/api/auth/login', {
    method: 'POST',
    body: { email: DEMO_LOGINS.foreman.email, password: 'nope' },
  });
  assert.equal(bad.status, 401);

  function login(email: string) {
    const result = handleDemo('/api/auth/login', {
      method: 'POST',
      body: { email, password: DEMO_PASSWORD },
    });
    assert.equal(result.status, 200);
    return result.json as { token: string; user: { id: string; role: string; name: string } };
  }

  let foreman = login(DEMO_LOGINS.foreman.email);
  let worker = login(DEMO_LOGINS.worker.email);
  let admin = login(DEMO_LOGINS.admin.email);
  assert.equal(foreman.user.role, 'foreman');

  const me = handleDemo('/api/me', { token: admin.token });
  assert.equal(me.status, 200);
  assert.equal((me.json as { user: { email: string } }).user.email, DEMO_LOGINS.admin.email);

  const draft = handleDemo('/api/timesheets/week/2026-12-09', { token: foreman.token });
  assert.equal(draft.status, 200);
  const week = (draft.json as { week: { weekStart: string; status: string; totals: { regular: number; overtime: number }; lines: unknown[] } }).week;
  assert.equal(week.weekStart, '2026-12-07');
  assert.equal(week.status, 'draft');
  assert.equal(week.totals.regular, 32);
  assert.equal(week.totals.overtime, 1.5);

  const forbidden = handleDemo('/api/timesheets/week/2026-12-07', {
    method: 'PUT',
    token: worker.token,
    body: { action: 'save', lines: [] },
  });
  assert.equal(forbidden.status, 403);

  const invalid = handleDemo('/api/timesheets/week/2026-12-07', {
    method: 'PUT',
    token: foreman.token,
    body: {
      action: 'save',
      lines: [
        {
          workerName: 'Marcus Hale',
          workerId: 'user-marcus',
          jobNumber: '260149',
          workDate: '2026-12-09',
          regularHours: 30,
          overtimeHours: 0,
        },
      ],
    },
  });
  assert.equal(invalid.status, 400);

  const mine = handleDemo('/api/timesheets/mine', { token: worker.token });
  assert.equal(mine.status, 200);
  const mineLines = (mine.json as { lines: { workerName: string }[] }).lines;
  assert.ok(mineLines.length > 0);
  assert.ok(mineLines.every((line) => line.workerName === 'Marcus Hale'));

  const pending = handleDemo('/api/timesheets?status=submitted', { token: admin.token });
  assert.equal(pending.status, 200);
  const submitted = (pending.json as { weeks: { id: string; status: string }[] }).weeks;
  assert.ok(submitted.some((item) => item.status === 'submitted'));

  const csv = handleDemo('/api/timesheets/export.csv?week=2026-11-23&approvedOnly=1', { token: admin.token });
  assert.equal(csv.status, 200);
  assert.match(csv.text ?? '', /Marcus Hale/);
  assert.match(csv.text ?? '', /260149/);

  const workerExport = handleDemo('/api/timesheets/export.csv', { token: worker.token });
  assert.equal(workerExport.status, 403);

  const sites = handleDemo('/api/sites');
  assert.equal(sites.status, 200);
  assert.equal((sites.json as { sites: unknown[] }).sites.length, 2);

  const contacts = handleDemo('/api/contacts');
  assert.equal(contacts.status, 200);
  const before = (contacts.json as { contacts: { id: string }[] }).contacts.length;

  const created = handleDemo('/api/contacts', {
    method: 'POST',
    token: admin.token,
    body: {
      name: 'Jordan Lee',
      title: 'Welder',
      department: 'Field',
      phone: '(216) 555-0199',
      email: 'jordan.lee@example.com',
    },
  });
  assert.equal(created.status, 200);

  const after = handleDemo('/api/contacts');
  assert.equal((after.json as { contacts: unknown[] }).contacts.length, before + 1);

  const workerCreate = handleDemo('/api/contacts', {
    method: 'POST',
    token: worker.token,
    body: {
      name: 'Nope',
      title: 'Welder',
      department: 'Field',
      phone: '(216) 555-0198',
      email: 'nope@example.com',
    },
  });
  assert.equal(workerCreate.status, 403);

  resetDemoStore();
  foreman = login(DEMO_LOGINS.foreman.email);
  worker = login(DEMO_LOGINS.worker.email);
  admin = login(DEMO_LOGINS.admin.email);
  const reseeded = handleDemo('/api/contacts');
  assert.equal((reseeded.json as { contacts: unknown[] }).contacts.length, before);

  const plans = handleDemo('/api/plans');
  assert.equal(plans.status, 200);
  const list = (plans.json as { plans: { id: string; kind: string; steps: { type: string; party?: string }[] }[] }).plans;
  assert.equal(list.filter((plan) => plan.kind === 'job').length, 3);
  const field = list.find((plan) => plan.id === 'plan-260149');
  assert.ok(field);
  const nine = field.steps.findIndex((step) => step.type === '911');
  const gc = field.steps.findIndex((step) => step.party === 'gc');
  assert.ok(gc > nine);

  const shop = login('parker.singh@example.com');
  assert.equal(shop.user.role, 'shop');
  const blocked = handleDemo('/api/plans/plan-260149', {
    method: 'PUT',
    token: shop.token,
    body: field,
  });
  assert.equal(blocked.status, 403);

  const talks = handleDemo('/api/toolbox?job=260149', { token: foreman.token });
  assert.equal(talks.status, 200);
  assert.ok((talks.json as { talks: unknown[] }).talks.length >= 1);

  const added = handleDemo('/api/crew-assignments/260149', {
    method: 'PUT',
    token: foreman.token,
    body: { userIds: ['user-dana', 'user-marcus', 'user-priya', 'user-luis', 'user-morgan'] },
  });
  assert.equal(added.status, 200);
  const crew = handleDemo('/api/crew-assignments?job=260149', { token: foreman.token });
  const crewPeople = (crew.json as { assignments: { userId: string }[] }).assignments;
  assert.ok(crewPeople.some((row) => row.userId === 'user-morgan'));
  const workerAdd = handleDemo('/api/directory-people', {
    method: 'POST',
    token: worker.token,
    body: { name: 'New Hand', trade: 'Welder' },
  });
  assert.equal(workerAdd.status, 403);
  const hired = handleDemo('/api/directory-people', {
    method: 'POST',
    token: foreman.token,
    body: { name: 'New Hand', trade: 'Welder' },
  });
  assert.equal(hired.status, 201);

  const savedTalk = handleDemo('/api/toolbox', {
    method: 'POST',
    token: foreman.token,
    body: { jobNumber: '260149', jobName: 'North yard steel (example)', topic: 'Housekeeping', talkDate: '2026-12-09', attendeeIds: ['user-marcus', 'user-dana'] },
  });
  assert.equal(savedTalk.status, 201);

  const acked = handleDemo('/api/jhas/jha-260149-example/ack', { method: 'POST', token: worker.token });
  assert.equal(acked.status, 200);

  const load = handleDemo('/api/shipments', {
    method: 'POST',
    token: shop.token,
    body: { jobNumber: '260149', loadNumber: '260149-99', pieces: 'X1', shipDate: '2026-12-10', status: 'Fabrication' },
  });
  assert.equal(load.status, 201);
  const delivered = handleDemo(`/api/shipments/${(load.json as { shipment: { id: string } }).shipment.id}/deliver`, {
    method: 'POST',
    token: worker.token,
    body: { note: 'On the dock' },
  });
  assert.equal(delivered.status, 200);
  assert.equal((delivered.json as { shipment: { status: string } }).shipment.status, 'Delivered');

  const hidden = handleDemo('/api/job-hours', { token: worker.token });
  assert.equal(hidden.status, 403);
  const notAdmin = handleDemo('/api/auth/pin', {
    method: 'POST',
    body: { userId: 'user-marcus', pin: '1111', view: 'admin' },
  });
  assert.equal(notAdmin.status, 403);
  setActiveView('fieldSuperintendent');
  const every = handleDemo('/api/job-hours', { token: 'demo.user-morgan' });
  assert.equal(every.status, 200);
  assert.equal((every.json as { jobs: unknown[] }).jobs.length, 3);
  setActiveView('projectManager');
  const managed = handleDemo('/api/job-hours', { token: 'demo.user-jordan' });
  assert.equal((managed.json as { jobs: { jobNumber: string }[] }).jobs.length, 2);
  setActiveView('foreman');
  const crewJobs = handleDemo('/api/job-hours', { token: foreman.token });
  assert.equal((crewJobs.json as { jobs: { jobNumber: string }[] }).jobs.some((job) => job.jobNumber === '260155'), false);
  setActiveView('worker');
  const noShop = handleDemo('/api/shop/deliveries', { token: 'demo.user-marcus' });
  assert.equal(noShop.status, 403);
  setActiveView('foreman');
  const danaLoads = handleDemo('/api/shop/deliveries', { token: 'demo.user-dana' });
  assert.equal(danaLoads.status, 200);
  assert.equal((danaLoads.json as { shipments: { jobNumber: string }[] }).shipments.some((load) => load.jobNumber === '260155'), false);
  setActiveView('shop');
  const shopLoads = handleDemo('/api/shop/deliveries', { token: 'demo.user-parker' });
  assert.equal((shopLoads.json as { shipments: { jobNumber: string }[] }).shipments.some((load) => load.jobNumber === '260149'), true);
  const moved = handleDemo('/api/shipments/load-260152-2', {
    method: 'PUT',
    token: 'demo.user-parker',
    body: { board: true, status: 'Ready to Ship' },
  });
  assert.equal(moved.status, 200);
  const movedLoad = (moved.json as { shipment: { status: string; history: { by: string; note?: string }[] } }).shipment;
  assert.equal(movedLoad.status, 'Ready to Ship');
  assert.equal(movedLoad.history.at(-1)?.by, 'Parker Singh');
  assert.equal(movedLoad.history.at(-1)?.note, 'Ready to Ship');
  setActiveView('foreman');
  const boardBlocked = handleDemo('/api/shipments/load-260152-2', {
    method: 'PUT',
    token: 'demo.user-dana',
    body: { board: true, status: 'Delivered' },
  });
  assert.equal(boardBlocked.status, 403);
  setActiveView('shop');
  setActiveView(null);
  setActiveView('admin');
  const demoPin = handleDemo('/api/auth/pin', { method: 'POST', body: { userId: 'user-riley', pin: '1111', view: 'admin', code: '2020' } });
  assert.equal(demoPin.status, 200);
  const demoToken = (demoPin.json as { token: string }).token;
  const demoHours = handleDemo('/api/job-hours', { token: demoToken });
  const demoJobs = (demoHours.json as { jobs: { jobNumber: string }[] }).jobs;
  assert.equal(demoJobs.some((job) => job.jobNumber === '260149'), false);
  assert.equal(demoJobs.some((job) => job.jobNumber === '270101'), true);
  const demoLoads = handleDemo('/api/shop/deliveries', { token: demoToken });
  assert.equal((demoLoads.json as { shipments: { jobNumber: string }[] }).shipments.some((load) => load.jobNumber === '260149'), false);
  assert.equal((demoLoads.json as { shipments: { jobNumber: string }[] }).shipments.some((load) => load.jobNumber === '270101'), true);
  setActiveView(null);
  const back = handleDemo('/api/job-hours', { token: 'demo.user-morgan' });
  assert.equal((back.json as { jobs: { jobNumber: string }[] }).jobs.some((job) => job.jobNumber === '270101'), false);
  for (let i = 0; i < 4; i += 1) {
    const attempt = handleDemo('/api/auth/pin', { method: 'POST', body: { userId: 'user-parker', pin: '0000', view: 'shop', code: '1717' } });
    assert.equal(attempt.status, 401);
  }
  const lockedPin = handleDemo('/api/auth/pin', { method: 'POST', body: { userId: 'user-parker', pin: '0000', view: 'shop', code: '1717' } });
  assert.match(String((lockedPin.json as { error: string }).error), /locked/i);
  setActiveView('admin');
  const opened = handleDemo('/api/admin/unlock', { method: 'POST', token: admin.token, body: { account: 'user-parker' } });
  assert.equal(opened.status, 200);
  const activity = handleDemo('/api/admin/activity', { token: admin.token });
  assert.equal(activity.status, 200);
  assert.equal((activity.json as { events: { action: string }[] }).events.some((event) => event.action === 'auth.unlock'), true);
  setActiveView('foreman');
  const hiddenActivity = handleDemo('/api/admin/activity', { token: 'demo.user-dana' });
  assert.equal(hiddenActivity.status, 403);
  setActiveView('admin');
  const revoke = handleDemo('/api/people/user-parker/sessions/revoke-all', { method: 'POST', token: admin.token, body: {} });
  assert.equal(revoke.status, 200);
  const ended = handleDemo('/api/me', { token: shop.token });
  assert.equal(ended.status, 401);
  setActiveView(null);
});

test('demo permissions stay in the company and honor user overrides', () => {
  resetDemoStore();
  setActiveView('admin');
  const admin = handleDemo('/api/auth/login', { method: 'POST', body: { email: 'avery.chen@example.com', password: 'demo1234' } });
  const adminToken = (admin.json as { token: string }).token;
  const saved = handleDemo('/api/admin/permissions/roles/foreman', { method: 'PUT', token: adminToken, body: { deliveries: 'edit' } });
  assert.equal(saved.status, 200);
  setActiveView('foreman');
  const foreman = handleDemo('/api/auth/pin', { method: 'POST', body: { userId: 'user-dana', pin: '1111', view: 'foreman' } });
  const foremanToken = (foreman.json as { token: string }).token;
  const granted = handleDemo('/api/me/permissions', { token: foremanToken });
  assert.equal((granted.json as { permissions: { deliveries: string } }).permissions.deliveries, 'edit');
  const edit = handleDemo('/api/deliveries/load-260152-2', { method: 'PATCH', token: foremanToken, body: { status: 'Ready to Ship' } });
  assert.equal(edit.status, 200);
  setActiveView('admin');
  handleDemo('/api/admin/permissions/users/user-dana', { method: 'PUT', token: adminToken, body: { deliveries: 'none' } });
  setActiveView('foreman');
  assert.equal(handleDemo('/api/shop/deliveries', { token: foremanToken }).status, 403);
  setActiveView('admin');
  const activity = handleDemo('/api/admin/activity', { token: adminToken });
  assert.equal((activity.json as { events: { action: string }[] }).events.some((event) => event.action === 'permission.role' || event.action === 'permission.user'), true);
  const last = handleDemo('/api/people/user-avery/role', { method: 'PUT', token: adminToken, body: { role: 'worker' } });
  assert.equal(last.status, 400);
  setActiveView('admin');
  const demo = handleDemo('/api/auth/pin', { method: 'POST', body: { userId: 'user-riley', pin: '1111', view: 'admin', code: '2020' } });
  const demoPerms = handleDemo('/api/me/permissions', { token: (demo.json as { token: string }).token });
  assert.equal((demoPerms.json as { permissions: { deliveries: string } }).permissions.deliveries, 'edit');
  setActiveView('foreman');
  const casey = handleDemo('/api/auth/pin', { method: 'POST', body: { userId: 'user-casey', pin: '1111', view: 'foreman', code: '2020' } });
  const caseyPerms = handleDemo('/api/me/permissions', { token: (casey.json as { token: string }).token });
  assert.equal((caseyPerms.json as { permissions: { deliveries: string } }).permissions.deliveries, 'view');
  setActiveView(null);
});

test('demo schedule stays inside the role and the company', () => {
  resetDemoStore();
  setActiveView('admin');
  const admin = handleDemo('/api/auth/login', { method: 'POST', body: { email: 'avery.chen@example.com', password: 'demo1234' } });
  const adminToken = (admin.json as { token: string }).token;
  const schedule = handleDemo('/api/schedule', { token: adminToken });
  assert.equal(schedule.status, 200);
  assert.equal((schedule.json as { tasks: { jobNumber: string }[] }).tasks.some((task) => task.jobNumber === '260149'), true);
  setActiveView('projectManager');
  const pm = handleDemo('/api/auth/pin', { method: 'POST', body: { userId: 'user-jordan', pin: '1111', view: 'projectManager' } });
  const pmSchedule = handleDemo('/api/schedule', { token: (pm.json as { token: string }).token });
  assert.equal((pmSchedule.json as { tasks: { jobNumber: string }[] }).tasks.some((task) => task.jobNumber === '260155'), false);
  setActiveView('worker');
  const worker = handleDemo('/api/auth/pin', { method: 'POST', body: { userId: 'user-marcus', pin: '1111', view: 'worker' } });
  assert.equal(handleDemo('/api/schedule', { token: (worker.json as { token: string }).token }).status, 403);
  setActiveView('shop');
  const shop = handleDemo('/api/auth/pin', { method: 'POST', body: { userId: 'user-parker', pin: '1111', view: 'shop' } });
  assert.equal(handleDemo('/api/schedule', { token: (shop.json as { token: string }).token }).status, 403);
  setActiveView('foreman');
  const foreman = handleDemo('/api/auth/pin', { method: 'POST', body: { userId: 'user-dana', pin: '1111', view: 'foreman' } });
  const foremanToken = (foreman.json as { token: string }).token;
  const foremanSchedule = handleDemo('/api/schedule', { token: foremanToken });
  assert.equal(foremanSchedule.status, 200);
  assert.equal(handleDemo('/api/schedule/tasks', { method: 'POST', token: foremanToken, body: { jobNumber: '260149', task: 'Nope' } }).status, 403);
  setActiveView('admin');
  const demo = handleDemo('/api/auth/pin', { method: 'POST', body: { userId: 'user-riley', pin: '1111', view: 'admin', code: '2020' } });
  const demoSchedule = handleDemo('/api/schedule', { token: (demo.json as { token: string }).token });
  assert.equal((demoSchedule.json as { tasks: { jobNumber: string }[] }).tasks.some((task) => task.jobNumber === '260149'), false);
  assert.equal((demoSchedule.json as { tasks: { jobNumber: string }[] }).tasks.some((task) => task.jobNumber === '270101'), true);
  setActiveView(null);
});

test('demo deliveries hide delivered loads and bots can preview a bulk status change', () => {
  resetDemoStore();
  setActiveView('shop');
  const login = handleDemo('/api/auth/login', { method: 'POST', body: { email: 'parker.singh@example.com', password: 'demo1234' } });
  const token = (login.json as { token: string }).token;
  const open = handleDemo('/api/deliveries?jobNumber=260149', { token });
  assert.equal(open.status, 200);
  assert.equal((open.json as { deliveries: { status: string }[] }).deliveries.every((row) => row.status !== 'Delivered'), true);
  const all = handleDemo('/api/deliveries?jobNumber=260149&includeDelivered=true', { token });
  assert.equal((all.json as { deliveries: unknown[] }).deliveries.length > (open.json as { deliveries: unknown[] }).deliveries.length, true);
  const preview = handleDemo('/api/deliveries/bulk-status', { method: 'POST', token, body: { jobNumber: '260149', toStatus: 'Delivered', dryRun: true } });
  assert.equal(preview.status, 200);
  assert.equal((preview.json as { dryRun: boolean; count: number }).dryRun, true);
  const stillOpen = handleDemo('/api/deliveries?jobNumber=260149', { token });
  assert.equal((stillOpen.json as { deliveries: unknown[] }).deliveries.length, (open.json as { deliveries: unknown[] }).deliveries.length);
  const created = handleDemo('/api/me/tokens', { method: 'POST', token, body: { name: 'Bot' } });
  assert.equal(created.status, 201);
  const bot = (created.json as { token: string }).token;
  const viaBot = handleDemo('/api/deliveries?jobNumber=260149', { token: bot });
  assert.equal(viaBot.status, 200);
  setActiveView('worker');
  const worker = handleDemo('/api/auth/pin', { method: 'POST', body: { userId: 'user-marcus', pin: '1111', view: 'worker' } });
  const blocked = handleDemo('/api/deliveries', { method: 'POST', token: (worker.json as { token: string }).token, body: { jobNumber: '260149', loadNumber: 'X', shipDate: '2026-12-21' } });
  assert.equal(blocked.status, 403);
  setActiveView(null);
});
