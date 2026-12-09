import { randomUUID } from 'node:crypto';
import { CONTACTS, DEMO_PASSWORD, SEED_USERS, SITES } from '../../content/publicSeed';
import { EMERGENCY_FIELDS } from '../../content/injuryGuide';
import type { HoursLine } from '../../shared/types';
import { hashPassword } from './auth';
import type { Database } from './db';

type SeedLine = HoursLine & { workerId: string };

type SeedWeek = {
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

const WEEKS: SeedWeek[] = [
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
          jobNumber: '2401',
          jobName: 'Progressive Field steel (example)',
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
        jobNumber: '2512',
        jobName: 'E. 9th tower (example)',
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
        jobNumber: '2401',
        jobName: 'Progressive Field steel (example)',
        costCode: '05120',
        workDate,
        regularHours: 8,
        overtimeHours: 0,
        notes: '',
      })),
      {
        workerId: 'user-dana',
        workerName: 'Dana Okonkwo',
        jobNumber: '2401',
        jobName: 'Progressive Field steel (example)',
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
        jobNumber: '2401',
        jobName: 'Progressive Field steel (example)',
        costCode: '05120',
        workDate: '2026-12-07',
        regularHours: 8,
        overtimeHours: 0,
        notes: 'Bolting level 2, example',
      },
      {
        workerId: 'user-marcus',
        workerName: 'Marcus Hale',
        jobNumber: '2401',
        jobName: 'Progressive Field steel (example)',
        costCode: '05120',
        workDate: '2026-12-08',
        regularHours: 8,
        overtimeHours: 1.5,
        notes: 'Weld-out, example',
      },
      {
        workerId: 'user-dana',
        workerName: 'Dana Okonkwo',
        jobNumber: '2401',
        jobName: 'Progressive Field steel (example)',
        costCode: '',
        workDate: '2026-12-07',
        regularHours: 8,
        overtimeHours: 0,
        notes: 'Foreman',
      },
      {
        workerId: 'user-priya',
        workerName: 'Priya Shah',
        jobNumber: '2512',
        jobName: 'E. 9th tower (example)',
        costCode: '05500',
        workDate: '2026-12-08',
        regularHours: 8,
        overtimeHours: 0,
        notes: 'Stair steel, example',
      },
    ],
  },
];

function snake(key: string): string {
  return key.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);
}

export async function seed(db: Database): Promise<boolean> {
  const existing = await db.query<{ n: number }>('SELECT COUNT(*)::int AS n FROM users');
  if (Number(existing[0]?.n ?? 0) > 0) return false;

  const passwordHash = await hashPassword(DEMO_PASSWORD);
  await db.transaction(async (query) => {
    for (const user of SEED_USERS) {
      await query(
        `INSERT INTO users (id, email, password_hash, name, role, phone, title, department, active)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,TRUE)`,
        [
          user.id,
          user.email,
          passwordHash,
          user.name,
          user.role,
          user.phone,
          user.title,
          user.department,
        ],
      );
    }

    for (const site of SITES) {
      const columns = ['id', 'name', 'job_number', 'active', ...EMERGENCY_FIELDS.map((field) => snake(field.key))];
      const values = [
        site.id,
        site.name,
        site.jobNumber,
        site.active,
        ...EMERGENCY_FIELDS.map((field) => site[field.key]),
      ];
      const placeholders = values.map((_, index) => `$${index + 1}`).join(',');
      await query(
        `INSERT INTO job_sites (${columns.join(', ')}) VALUES (${placeholders})`,
        values,
      );
    }

    for (const contact of CONTACTS) {
      await query(
        `INSERT INTO contacts (id, name, title, department, phone, email, active)
         VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [
          contact.id,
          contact.name,
          contact.title,
          contact.department,
          contact.phone,
          contact.email,
          contact.active,
        ],
      );
    }

    for (const week of WEEKS) {
      await query(
        `INSERT INTO timesheet_weeks
          (id, foreman_id, week_start, status, review_note, submitted_at, reviewed_at, reviewed_by, updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [
          week.id,
          week.foremanId,
          week.weekStart,
          week.status,
          week.reviewNote,
          week.submittedAt,
          week.reviewedAt,
          week.reviewedBy,
          week.reviewedAt ?? week.submittedAt ?? new Date().toISOString(),
        ],
      );
      for (const entry of week.lines) {
        await query(
          `INSERT INTO timesheet_lines
            (id, week_id, worker_id, worker_name, job_number, job_name, cost_code, work_date, regular_hours, overtime_hours, notes)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
          [
            randomUUID(),
            week.id,
            entry.workerId,
            entry.workerName,
            entry.jobNumber,
            entry.jobName ?? '',
            entry.costCode ?? '',
            entry.workDate,
            entry.regularHours,
            entry.overtimeHours,
            entry.notes ?? '',
          ],
        );
      }
    }
  });
  return true;
}
