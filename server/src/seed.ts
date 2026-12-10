import { randomUUID } from 'node:crypto';
import { CONTACTS, DEMO_PASSWORD, SEED_USERS, SITES } from '../../content/publicSeed';
import { SITE_PLANS } from '../../content/sitePlans';
import { SEED_WEEKS } from '../../content/timesheetSeed';
import { EMERGENCY_FIELDS } from '../../content/injuryGuide';
import { hashPassword } from './auth';
import type { Database } from './db';

function snake(key: string): string {
  return key.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);
}

async function ensurePlans(db: Database): Promise<void> {
  const existing = await db.query<{ n: number }>('SELECT COUNT(*)::int AS n FROM site_plans');
  if (Number(existing[0]?.n ?? 0) > 0) return;
  for (const plan of SITE_PLANS) {
    await db.query(
      `INSERT INTO site_plans
        (id, name, kind, job_number, example, example_label, address, hospital, notes, steps_json, sort_order, active)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,TRUE)`,
      [
        plan.id,
        plan.name,
        plan.kind,
        plan.jobNumber,
        plan.example,
        plan.exampleLabel,
        plan.address,
        plan.hospital,
        plan.notes,
        JSON.stringify(plan.steps),
        plan.sortOrder,
      ],
    );
  }
}

export async function seed(db: Database): Promise<boolean> {
  await ensurePlans(db);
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

    for (const week of SEED_WEEKS) {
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
