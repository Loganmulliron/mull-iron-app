import type { Express, Request } from 'express';
import type { JobBudget } from '../../shared/jobHours';
import { byPerson, byWeek, countableLines, jobSnapshot, pacePerWeek, type HourLine } from '../../shared/jobHours';
import {
  canEditHoursBudget,
  canSeeJobHours,
  defaultView,
  holds,
  seesEveryJob,
  seesHourSplit,
  type ViewRole,
} from '../../shared/roles';
import { localISODate } from '../../shared/timesheet';
import type { User } from '../../shared/types';
import type { Database } from './db';
import { allows } from '../../shared/permissions';
import { accessFor } from './access';
import { runHourAlertCheck } from './hourAlerts';
import { HttpError } from './http';

type Auth = { requireUser(req: Request): Promise<User> };

export type HoursContext = {
  budgets: JobBudget[];
  lines: (HourLine & { foremanId: string })[];
  crew: { jobNumber: string; userId: string }[];
};

export async function loadHoursContext(db: Database): Promise<HoursContext> {
  const budgets = await db.query(
    `SELECT job_number, job_name, field_hours, shop_hours, pm_user_id FROM job_budgets`,
  );
  const weeks = await db.query(
    `SELECT w.foreman_id, w.status, l.job_number, l.worker_name, l.worker_id, l.work_date, l.regular_hours, l.overtime_hours
     FROM timesheet_weeks w JOIN timesheet_lines l ON l.week_id = w.id`,
  );
  const crew = await db.query(`SELECT job_number, user_id FROM crew_assignments`);
  const grouped = new Map<string, HoursContext['lines'][number][]>();
  for (const row of weeks) {
    const key = `${row.foreman_id}|${row.status}`;
    const list = grouped.get(key) ?? [];
    list.push({
      jobNumber: String(row.job_number),
      workerName: String(row.worker_name),
      workerId: row.worker_id == null ? null : String(row.worker_id),
      workDate: String(row.work_date),
      regularHours: Number(row.regular_hours),
      overtimeHours: Number(row.overtime_hours),
      foremanId: String(row.foreman_id),
    });
    grouped.set(key, list);
  }
  const workmax = await db.query(`SELECT employee_name, job_number, work_date, regular_hours, overtime_hours FROM workmax_time`);
  const countable = countableLines(
    [...grouped.entries()].map(([key, groupLines]) => {
      const [foremanId, status] = key.split('|');
      return { foremanId, status, lines: groupLines };
    }),
  );
  for (const row of workmax) {
    countable.push({
      jobNumber: String(row.job_number),
      workerName: String(row.employee_name),
      workDate: String(row.work_date),
      regularHours: Number(row.regular_hours),
      overtimeHours: Number(row.overtime_hours),
      foremanId: '',
    });
  }
  return {
    budgets: budgets.map((row) => ({
      jobNumber: String(row.job_number),
      jobName: String(row.job_name),
      fieldHours: Number(row.field_hours),
      shopHours: Number(row.shop_hours),
      pmUserId: row.pm_user_id == null ? null : String(row.pm_user_id),
    })),
    lines: countable,
    crew: crew.map((row) => ({ jobNumber: String(row.job_number), userId: String(row.user_id) })),
  };
}

export function viewFrom(req: Request, user: User): ViewRole {
  const raw = String(req.header('x-view-as') ?? '');
  if (!raw) return defaultView(user);
  if (!holds(user, raw as ViewRole)) throw new HttpError(403, 'You do not hold that role.');
  return raw as ViewRole;
}

export function visibleBudgets(user: User, view: ViewRole, ctx: HoursContext, scope?: 'assigned_only' | 'all_company_jobs'): JobBudget[] {
  if (!canSeeJobHours(view) && scope !== 'all_company_jobs' && scope !== 'assigned_only') return [];
  if (scope === 'all_company_jobs' || (!scope && seesEveryJob(view))) return ctx.budgets;
  if (view === 'projectManager') return ctx.budgets.filter((budget) => budget.pmUserId === user.id);
  const own = new Set<string>();
  for (const row of ctx.crew) if (row.userId === user.id) own.add(row.jobNumber);
  for (const line of ctx.lines) if (line.foremanId === user.id) own.add(line.jobNumber);
  return ctx.budgets.filter((budget) => own.has(budget.jobNumber));
}

function present(budget: ReturnType<typeof jobSnapshot>, view: ViewRole, from?: string, to?: string) {
  const base = {
    jobNumber: budget.jobNumber,
    jobName: budget.jobName,
    allotted: budget.allotted,
    used: budget.used,
    remaining: budget.remaining,
    percent: budget.percent,
    level: budget.level,
    rangeUsed: budget.rangeUsed,
    from: from ?? null,
    to: to ?? null,
    canEdit: canEditHoursBudget(view) && (view === 'admin' || budget.pmUserId != null),
  };
  if (!seesHourSplit(view)) return base;
  return { ...base, fieldHours: budget.fieldHours, shopHours: budget.shopHours, pmUserId: budget.pmUserId };
}

export function mountHoursRoutes(app: Express, db: Database, auth: Auth) {
  app.get('/api/job-hours', async (req, res) => {
    const user = await auth.requireUser(req);
    const view = viewFrom(req, user);
    const access = await accessFor(db, user, view);
    if (!allows(access.job_hours, 'view')) throw new HttpError(403, 'You do not have access to job hours.');
    const from = String(req.query.from ?? '') || undefined;
    const to = String(req.query.to ?? '') || undefined;
    const ctx = await loadHoursContext(db);
    const jobs = visibleBudgets(user, view, ctx, access.job_scope).map((budget) => present(jobSnapshot(budget, ctx.lines, from, to), view, from, to));
    res.json({ jobs, view });
  });

  app.get('/api/job-hours/:job', async (req, res) => {
    const user = await auth.requireUser(req);
    const view = viewFrom(req, user);
    const access = await accessFor(db, user, view);
    if (!allows(access.job_hours, 'view')) throw new HttpError(403, 'You do not have access to job hours.');
    const job = String(req.params.job);
    const from = String(req.query.from ?? '') || undefined;
    const to = String(req.query.to ?? '') || localISODate(new Date());
    const ctx = await loadHoursContext(db);
    const budget = visibleBudgets(user, view, ctx, access.job_scope).find((item) => item.jobNumber === job);
    if (!budget) throw new HttpError(404, 'That job is not on your list.');
    const snap = jobSnapshot(budget, ctx.lines, from, to);
    res.json({
      job: present(snap, view, from, to),
      people: byPerson(ctx.lines, job, from, to),
      weeks: byWeek(ctx.lines, job, from, to),
      pacePerWeek: pacePerWeek(snap.allotted, ctx.lines, job, to),
    });
  });

  app.put('/api/job-hours/:job', async (req, res) => {
    const user = await auth.requireUser(req);
    const view = viewFrom(req, user);
    if (!allows((await accessFor(db, user, view)).job_hours, 'edit')) throw new HttpError(403, 'You do not have access to that.');
    const job = String(req.params.job);
    const ctx = await loadHoursContext(db);
    const access = await accessFor(db, user, view);
    const budget = visibleBudgets(user, view, ctx, access.job_scope).find((item) => item.jobNumber === job);
    if (!budget) throw new HttpError(404, 'That job is not on your list.');
    if (access.job_scope !== 'all_company_jobs' && view === 'projectManager' && budget.pmUserId !== user.id) throw new HttpError(403, 'You do not have access to that.');
    const fieldHours = Number(req.body?.fieldHours);
    const shopHours = Number(req.body?.shopHours);
    if (!Number.isFinite(fieldHours) || !Number.isFinite(shopHours) || fieldHours < 0 || shopHours < 0) {
      throw new HttpError(400, 'Enter field and shop hours.');
    }
    await db.query(`UPDATE job_budgets SET field_hours = $1, shop_hours = $2 WHERE job_number = $3`, [fieldHours, shopHours, job]);
    const alerts = await runHourAlertCheck(db);
    res.json({ ok: true, alerts });
  });
}
