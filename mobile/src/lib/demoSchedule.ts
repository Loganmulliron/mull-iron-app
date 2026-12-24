import { DEMO_SCHEDULE, SEED_HOLIDAYS, SEED_SCHEDULE } from '../../../content/scheduleSeed';
import { JOB_BUDGETS } from '../../../content/jobBudgetSeed';
import { DEMO_BUDGETS } from '../../../content/demoSteel';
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
} from '../../../shared/schedule';
import { readXlsxSheets, writeXlsxTable } from '../../../shared/xlsxTable';
import { allows } from '../../../shared/permissions';
import { demoAccess } from './demoPermissions';
import { defaultView, type ViewRole } from '../../../shared/roles';
import { getActiveView } from './viewRole';
import { usersForCompany } from '../../../shared/tenantUsers';
import { CO_MULL } from '../../../shared/company';
import type { User } from './domain';

type Db = {
  companyId?: string;
  budgets?: { jobNumber: string; pmUserId: string | null }[];
  crew: { jobNumber: string; userId: string }[];
  scheduleTasks?: ScheduleTask[];
  scheduleHolidays?: ScheduleHoliday[];
  scheduleCategories?: ScheduleCategory[];
};

export class DemoScheduleHttp extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function ensure(db: Db) {
  if (!db.scheduleTasks) db.scheduleTasks = JSON.parse(JSON.stringify(db.companyId === 'co-demo' ? DEMO_SCHEDULE : SEED_SCHEDULE));
  if (!db.scheduleHolidays) db.scheduleHolidays = JSON.parse(JSON.stringify(SEED_HOLIDAYS));
  db.scheduleCategories = readScheduleCategories(db.scheduleCategories ?? DEFAULT_CATEGORIES);
  db.scheduleTasks = (db.scheduleTasks ?? []).map((task) => ({ ...task, category: canonicalCategory(task.category, db.scheduleCategories) }));
}

export function routeDemoSchedule(db: Db, method: string, path: string, body: Record<string, unknown>, token: string | null | undefined, requireUser: (token: string | null | undefined) => User, format = '') {
  if (!path.startsWith('/api/schedule')) return null;
  const user = requireUser(token);
  const view = ((getActiveView() as ViewRole | null) ?? defaultView(user));
  const access = demoAccess(db as never, user);
  if (!allows(access.schedule, method === 'GET' ? 'view' : 'edit')) throw new DemoScheduleHttp(403, 'You do not have access to that.');
  ensure(db);
  const budgets = db.budgets ?? (db.companyId === 'co-demo' ? DEMO_BUDGETS : JOB_BUDGETS);
  const allJobs = budgets.map((job) => job.jobNumber);
  const allowed = new Set(access.job_scope === 'all_company_jobs' ? allJobs : [
    ...budgets.filter((job) => job.pmUserId === user.id).map((job) => job.jobNumber),
    ...db.crew.filter((row) => row.userId === user.id).map((row) => row.jobNumber),
  ]);
  const visible = () => (db.scheduleTasks ?? []).filter((task) => allowed.has(task.jobNumber));

  if (method === 'GET' && path === '/api/schedule') {
    const pms = usersForCompany(db.companyId ?? CO_MULL).filter((person) => person.role === 'pm' || person.projectManager).map((person) => person.name);
    return { status: 200, json: { tasks: visible(), holidays: db.scheduleHolidays, categories: db.scheduleCategories, jobs: [...allowed], pms } };
  }
  if (method === 'POST' && path === '/api/schedule/tasks') {
    const jobNumber = String(body.jobNumber ?? '');
    if (!allowed.has(jobNumber)) throw new DemoScheduleHttp(403, 'You do not have access to that job.');
    const level = body.level === 1 ? 1 : 2;
    db.scheduleTasks = [...(db.scheduleTasks ?? []), {
      id: `sch-${Date.now()}`,
      wbs: '',
      level,
      jobNumber,
      task: String(body.task ?? 'New task'),
      tons: body.tons == null || body.tons === '' ? undefined : Number(body.tons),
      assignedTo: String(body.assignedTo ?? ''),
      predecessors: String(body.predecessors ?? ''),
      leadLagDays: Number(body.leadLagDays ?? 0) || 0,
      startDate: String(body.startDate ?? new Date().toISOString().slice(0, 10)),
      workDays: Number(body.workDays ?? 1) || 1,
      calendarDays: 0,
      endDate: '',
      contractStart: '',
      contractEnd: '',
      category: canonicalCategory(String(body.category ?? 'Shop'), db.scheduleCategories),
      percentDone: 0,
      priority: 'Normal',
      notes: '',
    }];
    const created = db.scheduleTasks[db.scheduleTasks.length - 1];
    db.scheduleTasks = db.scheduleTasks.slice(0, -1);
    const next = recalculateSchedule(insertScheduleTask(db.scheduleTasks, created, String(body.afterId ?? '')), db.scheduleHolidays ?? []);
    if (!next.ok) throw new DemoScheduleHttp(400, next.error);
    db.scheduleTasks = next.tasks;
    return { status: 201, json: { tasks: visible() } };
  }
  const patch = path.match(/^\/api\/schedule\/tasks\/([^/]+)$/);
  if (patch && method === 'PATCH') {
    const id = decodeURIComponent(patch[1]);
    const current = (db.scheduleTasks ?? []).find((task) => task.id === id && allowed.has(task.jobNumber));
    if (!current) throw new DemoScheduleHttp(404, 'Task not found.');
    const patchBody = { ...body } as Partial<ScheduleTask> & { endDate?: string };
    if (current.level === 2 && patchBody.endDate) {
      const span = scheduleSpanFromEnd(String(patchBody.startDate ?? current.startDate), String(patchBody.endDate), (db.scheduleHolidays ?? []).map((item) => item.date));
      patchBody.startDate = span.startDate;
      patchBody.workDays = span.workDays;
      patchBody.endDate = span.endDate;
    }
    const updated = (db.scheduleTasks ?? []).map((task) => task.id === id ? { ...task, ...patchBody, id: task.id, jobNumber: task.jobNumber, level: task.level, category: canonicalCategory(String(patchBody.category ?? task.category), db.scheduleCategories) } : task);
    const next = recalculateSchedule(updated, db.scheduleHolidays ?? [], patchBody.startDate || patchBody.workDays != null || patchBody.endDate ? [id] : []);
    if (!next.ok) throw new DemoScheduleHttp(400, next.error);
    db.scheduleTasks = next.tasks;
    return { status: 200, json: { tasks: visible() } };
  }
  const hide = path.match(/^\/api\/schedule\/tasks\/([^/]+)\/hidden$/);
  if (hide && method === 'POST') {
    const id = decodeURIComponent(hide[1]);
    const current = (db.scheduleTasks ?? []).find((task) => task.id === id && allowed.has(task.jobNumber));
    if (!current) throw new DemoScheduleHttp(404, 'Task not found.');
    const next = recalculateSchedule(setScheduleHidden(db.scheduleTasks ?? [], id, body.hidden !== false), db.scheduleHolidays ?? []);
    if (!next.ok) throw new DemoScheduleHttp(400, next.error);
    db.scheduleTasks = next.tasks;
    return { status: 200, json: { tasks: visible() } };
  }
  const remove = path.match(/^\/api\/schedule\/tasks\/([^/]+)$/);
  if (remove && method === 'DELETE') {
    const id = decodeURIComponent(remove[1]);
    const current = (db.scheduleTasks ?? []).find((task) => task.id === id && allowed.has(task.jobNumber));
    if (!current) throw new DemoScheduleHttp(404, 'Task not found.');
    const next = recalculateSchedule(deleteScheduleRows(db.scheduleTasks ?? [], id), db.scheduleHolidays ?? []);
    if (!next.ok) throw new DemoScheduleHttp(400, next.error);
    db.scheduleTasks = next.tasks;
    return { status: 200, json: { tasks: visible() } };
  }
  if (method === 'POST' && path === '/api/schedule/reorder') {
    const movingId = String(body.movingId ?? '');
    const targetId = String(body.targetId ?? '');
    const moving = (db.scheduleTasks ?? []).find((task) => task.id === movingId && allowed.has(task.jobNumber));
    const target = (db.scheduleTasks ?? []).find((task) => task.id === targetId && allowed.has(task.jobNumber));
    if (!moving || !target) throw new DemoScheduleHttp(404, 'Task not found.');
    const next = recalculateSchedule(moveScheduleRow(db.scheduleTasks ?? [], movingId, targetId), db.scheduleHolidays ?? []);
    if (!next.ok) throw new DemoScheduleHttp(400, next.error);
    db.scheduleTasks = next.tasks;
    return { status: 200, json: { tasks: visible() } };
  }
  if (method === 'PUT' && path === '/api/schedule/categories') {
    if (view !== 'admin') throw new DemoScheduleHttp(403, 'You do not have access to that.');
    db.scheduleCategories = readScheduleCategories(body.categories);
    return { status: 200, json: { categories: db.scheduleCategories } };
  }
  if (method === 'PUT' && path === '/api/schedule/holidays') {
    const holidays = Array.isArray(body.holidays) ? body.holidays as ScheduleHoliday[] : [];
    const next = recalculateSchedule(db.scheduleTasks ?? [], holidays);
    if (!next.ok) throw new DemoScheduleHttp(400, next.error);
    db.scheduleHolidays = holidays;
    db.scheduleTasks = next.tasks;
    return { status: 200, json: { holidays, tasks: visible() } };
  }
  if (method === 'POST' && path === '/api/schedule/import') {
    const binary = atob(String(body.xlsxBase64 ?? ''));
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
    const sheets = readXlsxSheets(bytes);
    const gantt = sheets.find((sheet) => sheet.name.toLowerCase() === 'ganttchart') ?? sheets[0];
    const holidaySheet = sheets.find((sheet) => sheet.name.toLowerCase() === 'holidays');
    const parsed = tasksFromSheet(gantt?.rows ?? []);
    if (!parsed.ok) throw new DemoScheduleHttp(400, parsed.error);
    const holidays = holidaySheet ? holidaysFromSheet(holidaySheet.rows) : [];
    const preview = { jobs: new Set(parsed.tasks.filter((task) => task.level === 1).map((task) => task.jobNumber)).size, tasks: parsed.tasks.filter((task) => task.level === 2).length, holidays: holidays.length };
    if (body.preview) return { status: 200, json: { preview } };
    for (const task of parsed.tasks) if (task.jobNumber && !allowed.has(task.jobNumber)) throw new DemoScheduleHttp(403, 'You do not have access to that job.');
    const nextHolidays = holidays.length ? holidays : db.scheduleHolidays ?? [];
    const imported = parsed.tasks.map((task) => ({ ...task, category: canonicalCategory(task.category, db.scheduleCategories) }));
    const next = recalculateSchedule(renumberWbs(imported), nextHolidays);
    if (!next.ok) throw new DemoScheduleHttp(400, next.error);
    db.scheduleTasks = next.tasks;
    db.scheduleHolidays = nextHolidays;
    return { status: 200, json: { preview, tasks: visible(), holidays: nextHolidays } };
  }
  if (method === 'GET' && path.startsWith('/api/schedule/export')) {
    const tasks = activeScheduleRows(visible());
    if (format === 'pdf') {
      const text = tasks.map((task) => `${task.wbs} ${task.task}`).join('\n');
      return { status: 200, json: { filename: 'schedule.pdf', contentType: 'application/pdf', base64: btoa(text) } };
    }
    const bytes = writeXlsxTable(scheduleSheetRows(tasks));
    let binary = '';
    bytes.forEach((byte) => { binary += String.fromCharCode(byte); });
    return { status: 200, json: { filename: 'schedule.xlsx', contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', base64: btoa(binary) } };
  }
  return null;
}
