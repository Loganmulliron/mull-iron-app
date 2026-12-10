import type { HoursLine } from '../shared/types';
import { HOURS_HISTORY } from './hoursHistory';

export type SeedLine = HoursLine & { workerId: string };

export type SeedWeek = {
  id: string;
  foremanId: string;
  weekStart: string;
  status: 'draft' | 'submitted' | 'approved' | 'rejected';
  reviewNote: string;
  submittedAt: string | null;
  reviewedAt: string | null;
  reviewedBy: string | null;
  lines: SeedLine[];
};

/** Sample weeks shared by the API seed and the browser demo. */
export const SEED_WEEKS: SeedWeek[] = [
  {
    id: 'week-rejected-dana',
    foremanId: 'user-dana',
    weekStart: '2026-11-16',
    status: 'rejected',
    reviewNote: 'Job number 9999 is not a Mull Iron job. Please correct it. (example)',
    submittedAt: '2026-11-20T22:00:00.000Z',
    reviewedAt: '2026-11-21T15:00:00.000Z',
    reviewedBy: 'user-avery',
    lines: [
      {
        workerId: 'user-marcus',
        workerName: 'Marcus Hale',
        jobNumber: '9999',
        jobName: '',
        costCode: '',
        workDate: '2026-11-16',
        regularHours: 8,
        overtimeHours: 0,
        notes: 'Example line the office sent back',
      },
    ],
  },
  {
    id: 'week-approved-dana',
    foremanId: 'user-dana',
    weekStart: '2026-11-23',
    status: 'approved',
    reviewNote: 'Checked against the gang log. Example approval.',
    submittedAt: '2026-11-27T22:00:00.000Z',
    reviewedAt: '2026-11-28T15:00:00.000Z',
    reviewedBy: 'user-avery',
    lines: [
      ...['2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26', '2026-11-27'].map(
        (workDate) => ({
          workerId: 'user-marcus',
          workerName: 'Marcus Hale',
          jobNumber: '260149',
          jobName: 'North yard steel (example)',
          costCode: '05120',
          workDate,
          regularHours: 8,
          overtimeHours: 0,
          notes: '',
        }),
      ),
      {
        workerId: 'user-priya',
        workerName: 'Priya Shah',
        jobNumber: '260152',
        jobName: 'East tower (example)',
        costCode: '05500',
        workDate: '2026-11-25',
        regularHours: 8,
        overtimeHours: 2,
        notes: 'Stair steel, example',
      },
    ],
  },
  {
    id: 'week-submitted-dana',
    foremanId: 'user-dana',
    weekStart: '2026-11-30',
    status: 'submitted',
    reviewNote: '',
    submittedAt: '2026-12-04T22:00:00.000Z',
    reviewedAt: null,
    reviewedBy: null,
    lines: [
      ...['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03'].map((workDate) => ({
        workerId: 'user-luis',
        workerName: 'Luis Romero',
        jobNumber: '260149',
        jobName: 'North yard steel (example)',
        costCode: '05120',
        workDate,
        regularHours: 8,
        overtimeHours: 0,
        notes: '',
      })),
      {
        workerId: 'user-dana',
        workerName: 'Dana Okonkwo',
        jobNumber: '260149',
        jobName: 'North yard steel (example)',
        costCode: '',
        workDate: '2026-11-30',
        regularHours: 8,
        overtimeHours: 0,
        notes: 'Foreman',
      },
    ],
  },
  {
    id: 'week-draft-dana',
    foremanId: 'user-dana',
    weekStart: '2026-12-07',
    status: 'draft',
    reviewNote: '',
    submittedAt: null,
    reviewedAt: null,
    reviewedBy: null,
    lines: [
      {
        workerId: 'user-marcus',
        workerName: 'Marcus Hale',
        jobNumber: '260149',
        jobName: 'North yard steel (example)',
        costCode: '05120',
        workDate: '2026-12-07',
        regularHours: 8,
        overtimeHours: 0,
        notes: 'Bolting level 2, example',
      },
      {
        workerId: 'user-marcus',
        workerName: 'Marcus Hale',
        jobNumber: '260149',
        jobName: 'North yard steel (example)',
        costCode: '05120',
        workDate: '2026-12-08',
        regularHours: 8,
        overtimeHours: 1.5,
        notes: 'Weld-out, example',
      },
      {
        workerId: 'user-dana',
        workerName: 'Dana Okonkwo',
        jobNumber: '260149',
        jobName: 'North yard steel (example)',
        costCode: '',
        workDate: '2026-12-07',
        regularHours: 8,
        overtimeHours: 0,
        notes: 'Foreman',
      },
      {
        workerId: 'user-priya',
        workerName: 'Priya Shah',
        jobNumber: '260152',
        jobName: 'East tower (example)',
        costCode: '05500',
        workDate: '2026-12-08',
        regularHours: 8,
        overtimeHours: 0,
        notes: 'Stair steel, example',
      },
    ],
  },
  ...HOURS_HISTORY,
];
