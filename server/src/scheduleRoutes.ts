import { randomUUID } from 'node:crypto';
import type { Express, Request } from 'express';
import { SEED_HOLIDAYS, SEED_SCHEDULE, DEMO_SCHEDULE } from '../../content/scheduleSeed';
import { companyById, MULL_COMPANY } from '../../shared/company';
import {
  canEditSchedule,
  canSeeSchedule,
  canonicalCategory,
  DEFAULT_CATEGORIES,
  holidaysFromSheet,
  readScheduleCategories,
  activeScheduleRows,
  deleteScheduleRows,
  setScheduleHidden,
  insertScheduleTask,
  moveScheduleRow,
  recalculateSchedule,
  renumberWbs,
  scheduleSheetRows,
  scheduleSpanFromEnd,
  tasksFromSheet,
  visibleScheduleJobs,
  type ScheduleCategory,
  type ScheduleHoliday,
  type ScheduleTask,
} from '../../shared/schedule';
import { readXlsxSheets, writeXlsxTable } from '../../shared/xlsxTable';
import { allows } from '../../shared/permissions';
import { accessFor } from './access';
import type { User } from '../../shared/types';
import type { Database } from './db';
import { HttpError } from './http';
import { viewFrom } from './hoursRoutes';

type Auth = { requireUser(req: Request): Promise<User> };

function pdfBytes(lines: string[]): Uint8Array {
  const text = lines.map((line, index) => `BT /F1 10 Tf 36 ${740 - index * 14} Td (${line.replace(/[()\\]/g, ' ')}) Tj ET`).join('\n');
  const body = `%PDF-1.4
1 0 obj<< /Type /Catalog /Pages 2 0 R >>endobj
2 0 obj<< /Type /Pages /Kids [3 0 R] /Count 1 >>endobj
3 0 obj<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>endobj
4 0 obj<< /Length ${text.length} >>stream
${text}
endstream endobj
5 0 obj<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>endobj
trailer<< /Root 1 0 R >>
%%EOF`;
  return new TextEncoder().encode(body);
}

export function mountScheduleRoutes(app: Express, db: Database, auth: Auth) {
  async function book(user: User): Promise<{ tasks: ScheduleTask[]; holidays: ScheduleHoliday[]; categories: ScheduleCategory[] }> {
    const companyId = user.companyId ?? MULL_COMPANY.id;
    const rows = await db.query('SELECT tasks_json, holidays_json, categories_json FROM schedule_books WHERE company_id = $1', [companyId]);
    if (!rows[0]) {
      const tasks = companyId === 'co-demo' ? DEMO_SCHEDULE : SEED_SCHEDULE;
      await db.query('INSERT INTO schedule_books (company_id, tasks_json, holidays_json, categories_json) VALUES ($1,$2,$3,$4)', [companyId, JSON.stringify(tasks), JSON.stringify(SEED_HOLIDAYS), JSON.stringify(DEFAULT_CATEGORIES)]);
      return { tasks, holidays: SEED_HOLIDAYS, categories: DEFAULT_CATEGORIES };
    }
    const categories = readScheduleCategories(JSON.parse(String(rows[0].categories_json || '[]')));
    const tasks = (JSON.parse(String(rows[0].tasks_json)) as ScheduleTask[]).map((task) => ({ ...task, category: canonicalCategory(task.category, categories) }));
    return { tasks, holidays: JSON.parse(String(rows[0].holidays_json)), categories };
  }

  async function save(user: User, tasks: ScheduleTask[], holidays: ScheduleHoliday[]) {
    await db.query('UPDATE schedule_books SET tasks_json = $1, holidays_json = $2 WHERE company_id = $3', [JSON.stringify(tasks), JSON.stringify(holidays), user.companyId ?? MULL_COMPANY.id]);
  }

  async function gate(req: Request, edit: boolean) {
    const user = await auth.requireUser(req);
    const view = viewFrom(req, user);
    const access = await accessFor(db, user, view);
    if (!allows(access.schedule, edit ? 'edit' : 'view')) throw new HttpError(403, 'You do not have access to that.');
    const budgets = await db.query('SELECT job_number, pm_user_id FROM job_budgets');
    const crew = await db.query('SELECT job_number FROM crew_assignments WHERE user_id = $1', [user.id]);
    const all = budgets.map((row) => String(row.job_number));
    const allowed = new Set(access.job_scope === 'all_company_jobs' ? all : [
      ...budgets.filter((row) => String(row.pm_user_id ?? '') === user.id).map((row) => String(row.job_number)),
      ...crew.map((row) => String(row.job_number)),
    ]);
    return { user, view, allowed };
  }

  app.get('/api/schedule', async (req, res) => {
    const { user, allowed } = await gate(req, false);
    const data = await book(user);
    const people = await db.query(`SELECT name, role, project_manager FROM users WHERE active = TRUE ORDER BY name`);
    const pms = [...new Set(people.filter((row) => row.role === 'pm' || row.project_manager === true || row.project_manager === 1).map((row) => String(row.name)).filter(Boolean))];
    res.json({
      tasks: data.tasks.filter((task) => allowed.has(task.jobNumber)),
      holidays: data.holidays,
      categories: data.categories,
      jobs: [...allowed],
      pms,
    });
  });

  app.post('/api/schedule/tasks', async (req, res) => {
    const { user, allowed } = await gate(req, true);
    const jobNumber = String(req.body?.jobNumber ?? '').trim();
    if (!allowed.has(jobNumber)) throw new HttpError(403, 'You do not have access to that job.');
    const data = await book(user);
    const level = req.body?.level === 1 ? 1 : 2;
    const task: ScheduleTask = {
      id: randomUUID(),
      wbs: '',
      level,
      jobNumber,
      task: String(req.body?.task ?? (level === 1 ? jobNumber : 'New task')).slice(0, 120),
      tons: req.body?.tons == null || req.body?.tons === '' ? undefined : Number(req.body.tons),
      assignedTo: String(req.body?.assignedTo ?? '').slice(0, 80),
      predecessors: String(req.body?.predecessors ?? ''),
      leadLagDays: Number(req.body?.leadLagDays ?? 0) || 0,
      startDate: String(req.body?.startDate ?? new Date().toISOString().slice(0, 10)),
      workDays: Number(req.body?.workDays ?? 1) || 1,
      calendarDays: 0,
      endDate: '',
      contractStart: String(req.body?.contractStart ?? ''),
      contractEnd: String(req.body?.contractEnd ?? ''),
      category: canonicalCategory(String(req.body?.category ?? 'Shop'), data.categories),
      percentDone: Number(req.body?.percentDone ?? 0) || 0,
      priority: 'Normal',
      notes: String(req.body?.notes ?? '').slice(0, 240),
    };
    const next = recalculateSchedule(insertScheduleTask(data.tasks, task, String(req.body?.afterId ?? '')), data.holidays);
    if (!next.ok) throw new HttpError(400, next.error);
    await save(user, next.tasks, data.holidays);
    res.status(201).json({ tasks: next.tasks.filter((item) => allowed.has(item.jobNumber)) });
  });

  app.patch('/api/schedule/tasks/:id', async (req, res) => {
    const { user, allowed } = await gate(req, true);
    const data = await book(user);
    const current = data.tasks.find((task) => task.id === String(req.params.id));
    if (!current || !allowed.has(current.jobNumber)) throw new HttpError(404, 'Task not found.');
    const body = { ...(req.body ?? {}) } as Partial<ScheduleTask> & { endDate?: string };
    if (current.level === 2 && body.endDate) {
      const span = scheduleSpanFromEnd(String(body.startDate ?? current.startDate), String(body.endDate), data.holidays.map((item) => item.date));
      body.startDate = span.startDate;
      body.workDays = span.workDays;
      body.endDate = span.endDate;
    }
    const updated = data.tasks.map((task) => task.id === current.id ? { ...task, ...body, id: task.id, jobNumber: task.jobNumber, level: task.level, category: canonicalCategory(String(body.category ?? task.category), data.categories) } : task);
    const keepStart = body.startDate || body.workDays != null || body.endDate ? [current.id] : [];
    const next = recalculateSchedule(updated, data.holidays, keepStart);
    if (!next.ok) throw new HttpError(400, next.error);
    await save(user, next.tasks, data.holidays);
    res.json({ tasks: next.tasks.filter((item) => allowed.has(item.jobNumber)) });
  });

  app.post('/api/schedule/tasks/:id/hidden', async (req, res) => {
    const { user, allowed } = await gate(req, true);
    const data = await book(user);
    const current = data.tasks.find((task) => task.id === String(req.params.id));
    if (!current || !allowed.has(current.jobNumber)) throw new HttpError(404, 'Task not found.');
    const hidden = req.body?.hidden !== false;
    const next = recalculateSchedule(setScheduleHidden(data.tasks, current.id, hidden), data.holidays);
    if (!next.ok) throw new HttpError(400, next.error);
    await save(user, next.tasks, data.holidays);
    res.json({ tasks: next.tasks.filter((item) => allowed.has(item.jobNumber)) });
  });

  app.delete('/api/schedule/tasks/:id', async (req, res) => {
    const { user, allowed } = await gate(req, true);
    const data = await book(user);
    const current = data.tasks.find((task) => task.id === String(req.params.id));
    if (!current || !allowed.has(current.jobNumber)) throw new HttpError(404, 'Task not found.');
    const next = recalculateSchedule(deleteScheduleRows(data.tasks, current.id), data.holidays);
    if (!next.ok) throw new HttpError(400, next.error);
    await save(user, next.tasks, data.holidays);
    res.json({ tasks: next.tasks.filter((item) => allowed.has(item.jobNumber)) });
  });

  app.post('/api/schedule/reorder', async (req, res) => {
    const { user, allowed } = await gate(req, true);
    const data = await book(user);
    const movingId = String(req.body?.movingId ?? '');
    const targetId = String(req.body?.targetId ?? '');
    const moving = data.tasks.find((task) => task.id === movingId);
    const target = data.tasks.find((task) => task.id === targetId);
    if (!moving || !target || !allowed.has(moving.jobNumber) || !allowed.has(target.jobNumber)) throw new HttpError(404, 'Task not found.');
    const next = recalculateSchedule(moveScheduleRow(data.tasks, movingId, targetId), data.holidays);
    if (!next.ok) throw new HttpError(400, next.error);
    await save(user, next.tasks, data.holidays);
    res.json({ tasks: next.tasks.filter((item) => allowed.has(item.jobNumber)) });
  });

  app.put('/api/schedule/categories', async (req, res) => {
    const { user, view } = await gate(req, true);
    if (view !== 'admin') throw new HttpError(403, 'You do not have access to that.');
    const categories = readScheduleCategories(req.body?.categories);
    await book(user);
    await db.query('UPDATE schedule_books SET categories_json = $1 WHERE company_id = $2', [JSON.stringify(categories), user.companyId ?? MULL_COMPANY.id]);
    res.json({ categories });
  });

  app.put('/api/schedule/holidays', async (req, res) => {
    const { user } = await gate(req, true);
    const holidays = Array.isArray(req.body?.holidays) ? req.body.holidays.map((item: { date?: string; name?: string }) => ({ date: String(item.date ?? ''), name: String(item.name ?? 'Holiday') })) : [];
    const data = await book(user);
    const next = recalculateSchedule(data.tasks, holidays);
    if (!next.ok) throw new HttpError(400, next.error);
    await save(user, next.tasks, holidays);
    res.json({ holidays, tasks: next.tasks });
  });

  app.post('/api/schedule/import', async (req, res) => {
    const { user, allowed } = await gate(req, true);
    const bytes = Uint8Array.from(Buffer.from(String(req.body?.xlsxBase64 ?? ''), 'base64'));
    const sheets = readXlsxSheets(bytes);
    const gantt = sheets.find((sheet) => sheet.name.toLowerCase() === 'ganttchart') ?? sheets[0];
    const holidaySheet = sheets.find((sheet) => sheet.name.toLowerCase() === 'holidays');
    const parsed = tasksFromSheet(gantt?.rows ?? []);
    if (!parsed.ok) throw new HttpError(400, parsed.error);
    const holidays = holidaySheet ? holidaysFromSheet(holidaySheet.rows) : [];
    const jobs = new Set(parsed.tasks.filter((task) => task.level === 1).map((task) => task.jobNumber));
    const preview = { jobs: jobs.size, tasks: parsed.tasks.filter((task) => task.level === 2).length, holidays: holidays.length };
    if (req.body?.preview) {
      res.json({ preview });
      return;
    }
    for (const task of parsed.tasks) {
      if (task.jobNumber && !allowed.has(task.jobNumber)) throw new HttpError(403, 'You do not have access to that job.');
    }
    const data = await book(user);
    const imported = parsed.tasks.map((task) => ({ ...task, category: canonicalCategory(task.category, data.categories) }));
    const nextHolidays = holidays.length ? holidays : data.holidays;
    const next = recalculateSchedule(renumberWbs(imported), nextHolidays);
    if (!next.ok) throw new HttpError(400, next.error);
    await save(user, next.tasks, nextHolidays);
    res.json({ preview, tasks: next.tasks.filter((task) => allowed.has(task.jobNumber)), holidays: nextHolidays });
  });

  app.get('/api/schedule/export', async (req, res) => {
    const { user, allowed } = await gate(req, false);
    const data = await book(user);
    const allowedTasks = data.tasks.filter((task) => allowed.has(task.jobNumber));
    const tasks = String(req.query.includeHidden ?? '') === 'true' ? allowedTasks : activeScheduleRows(allowedTasks);
    if (String(req.query.format ?? '') === 'pdf') {
      const lines = ['Schedule', ...tasks.map((task) => `${task.wbs} ${task.task} ${task.startDate} ${task.endDate} ${task.percentDone}%`)];
      res.json({ filename: 'schedule.pdf', contentType: 'application/pdf', base64: Buffer.from(pdfBytes(lines.slice(0, 48))).toString('base64') });
      return;
    }
    const bytes = writeXlsxTable(scheduleSheetRows(tasks));
    res.json({ filename: 'schedule.xlsx', contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', base64: Buffer.from(bytes).toString('base64') });
  });
}

void companyById;
