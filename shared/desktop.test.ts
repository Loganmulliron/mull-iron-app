import assert from 'node:assert/strict';
import test from 'node:test';
import { JOB_BUDGETS } from '../content/jobBudgetSeed';
import { SEED_USERS } from '../content/publicSeed';
import {
  canSeeCertKpi,
  composeOfficeBoard,
  desktopNav,
  filterOfficeJobs,
  isOfficeView,
  jobsForOffice,
  sortOfficeJobs,
  type OfficeBoardInput,
} from './desktop';
import { canSeeInjury } from './workmax';

const people = SEED_USERS.map((person) => ({ id: person.id, name: person.name }));

function board(view: OfficeBoardInput['view'], userId: string): OfficeBoardInput {
  return {
    today: '2026-12-15',
    view,
    userId,
    people,
    budgets: JOB_BUDGETS,
    lines: [],
    ncrs: [{ id: 'nc1', jobNumber: '260149', description: 'Example bolt holes', reportedAt: '2026-12-08', reportedBy: 'Dana Okonkwo' }],
    dailies: [],
    jhas: [{ id: 'j1', jobNumber: '260149', jhaDate: '2026-12-09', title: 'Steel erection', source: 'photo' }],
    talks: [{ id: 't1', jobNumber: '260149', talkDate: '2026-12-08', topic: 'Fall protection' }],
    certs: [{ personName: 'Marcus Hale', expiresOn: '2026-12-28' }],
    tm: [{ jobNumber: '260149' }],
    wind: [{ jobNumber: '260152', level: 'stop', line: 'Stop · 32 mph' }],
  };
}

test('desktop nav stays inside the role', () => {
  for (const view of ['worker', 'shop', 'foreman'] as const) {
    const nav = desktopNav(view);
    assert.equal(isOfficeView(view), false);
    assert.equal(nav.some((item) => item.label === 'Dashboard' || item.href === '/admin'), false);
    assert.equal(nav.some((item) => item.id === 'admin'), false);
  }
  assert.equal(desktopNav('shop').some((item) => item.href === '/shipping'), true);
  assert.equal(desktopNav('worker').some((item) => item.href === '/hours'), false);
  assert.equal(desktopNav('foreman').some((item) => item.href === '/hours'), true);
  assert.equal(desktopNav('admin').some((item) => item.href === '/admin'), true);
  assert.equal(desktopNav('projectManager').some((item) => item.href === '/admin'), false);
  assert.equal(desktopNav('safetyCoordinator').some((item) => item.href === '/nonconformances'), false);
});

test('office jobs and certs follow the role', () => {
  assert.deepEqual(jobsForOffice('projectManager', 'user-jordan', JOB_BUDGETS).map((job) => job.jobNumber), ['260149', '260152']);
  assert.equal(jobsForOffice('fieldSuperintendent', 'user-morgan', JOB_BUDGETS).length, 3);
  assert.equal(jobsForOffice('safetyCoordinator', 'user-avery', JOB_BUDGETS).length, 3);
  assert.equal(jobsForOffice('admin', 'user-avery', JOB_BUDGETS).some((job) => job.jobNumber === '260155'), true);
  assert.equal(jobsForOffice('worker', 'user-marcus', JOB_BUDGETS).length, 0);
  assert.equal(jobsForOffice('foreman', 'user-dana', JOB_BUDGETS).length, 0);
  const jordan = composeOfficeBoard(board('projectManager', 'user-jordan'));
  assert.equal(jordan.jobs.some((job) => job.jobNumber === '260155'), false);
  assert.equal(jordan.kpis.certsExpiring30, null);
  assert.equal(jordan.jobs.find((job) => job.jobNumber === '260149')?.tmCount, 1);
  const avery = composeOfficeBoard(board('safetyCoordinator', 'user-avery'));
  assert.equal(avery.kpis.certsExpiring30, 1);
  assert.equal(avery.kpis.activeJobs, 3);
  assert.equal(avery.jobs.find((job) => job.jobNumber === '260149')?.tmCount, 0);
  assert.equal(canSeeCertKpi('fieldSuperintendent'), false);
  assert.equal(canSeeInjury('projectManager'), false);
  assert.equal(canSeeInjury('worker'), false);
  assert.equal(canSeeInjury('foreman'), false);
  assert.equal(canSeeInjury('shop'), false);
  assert.equal(canSeeInjury('safetyCoordinator'), true);
  const sorted = sortOfficeJobs(jordan.jobs, 'jobNumber', 'desc');
  assert.equal(sorted[0].jobNumber, '260152');
  assert.equal(filterOfficeJobs(avery.jobs, 'west bridge').length, 1);
  assert.equal(avery.kpis.windAlerts, 1);
  assert.equal(avery.kpis.jhaMissingToday, 3);
});
