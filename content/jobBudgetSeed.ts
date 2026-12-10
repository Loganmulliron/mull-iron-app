import type { JobBudget } from '../shared/jobHours';

/** Field labor budgets. Hours only — no dollar amounts. */
export const JOB_BUDGETS: JobBudget[] = [
  {
    jobNumber: '260149',
    jobName: 'North yard steel (example)',
    fieldHours: 680,
    shopHours: 170,
    pmUserId: 'user-jordan',
  },
  {
    jobNumber: '260152',
    jobName: 'East tower (example)',
    fieldHours: 50,
    shopHours: 20,
    pmUserId: 'user-jordan',
  },
  {
    jobNumber: '260155',
    jobName: 'West bridge (example)',
    fieldHours: 400,
    shopHours: 80,
    pmUserId: null,
  },
];
