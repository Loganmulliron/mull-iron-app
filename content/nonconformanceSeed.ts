import type { Nonconformance } from '../shared/nonconformance';

/** One sample so the list is not empty. Not a real report. */
export const SEED_NONCONFORMANCES: Nonconformance[] = [
  {
    id: 'nc-example-2401',
    jobNumber: '2401',
    jobName: 'Progressive Field steel (example)',
    description: 'EXAMPLE — bolt holes on the beam at column C-4 do not match the drawing.',
    photoDataUrl: null,
    reportedBy: 'Dana Okonkwo',
    reportedById: 'user-dana',
    reportedAt: '2026-12-08',
    notifyPm: 'later',
  },
];
