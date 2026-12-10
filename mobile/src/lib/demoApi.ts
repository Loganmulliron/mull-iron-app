import { EMERGENCY_FIELDS } from '../../../content/injuryGuide';
import { CONTACTS, DEMO_PASSWORD, SEED_USERS, SITES } from '../../../content/publicSeed';
import { SITE_PLANS } from '../../../content/sitePlans';
import { SEED_WEEKS } from '../../../content/timesheetSeed';
import { readPlanInput, type SitePlan } from '../../../shared/plans';
import { FieldHttp, freshField, routeField } from './fieldDemo';
import { hydrateFlags, permissionFlags, routeReport } from './reportDemo';
import type { Contact, JobSite } from '../../../content/types';
import {
  canTransition,
  filterExportRows,
  mondayOf,
  summarize,
  toCsv,
  validateWeek,
} from '../../../shared/timesheet';
import type {
  ExportRow,
  HoursLine,
  TimesheetLine,
  TimesheetWeek,
  User,
  WeekStatus,
} from '../../../shared/types';

/**
 * In-browser stand-in for the Mull Iron API.
 * Used only when the web build is exported with EXPO_PUBLIC_DEMO=1.
 * Native builds do not set that flag, so they keep calling the real server.
 */

const STORAGE_KEY = 'mull-iron-demo-v3';

export function isDemoMode(): boolean {
  return process.env.EXPO_PUBLIC_DEMO === '1';
}

type DemoWeek = {
  id: string;
  foremanId: string;
  weekStart: string;
  status: WeekStatus;
  reviewNote: string;
  submittedAt: string | null;
  reviewedAt: string | null;
  reviewedBy: string | null;
  lines: TimesheetLine[];
};

type DemoDb = {
  version: 3;
  seq: number;
  sites: JobSite[];
  contacts: Contact[];
  weeks: DemoWeek[];
  plans: SitePlan[];
  nonconformances: import('../../../shared/nonconformance').Nonconformance[];
  crew: import('../../../shared/fieldOps').CrewAssignment[];
  talks: import('../../../shared/fieldOps').ToolboxTalk[];
  jhas: import('../../../shared/fieldOps').Jha[];
  shipments: import('../../../shared/fieldOps').Shipment[];
  extraPeople?: import('./fieldDemo').ExtraPerson[];
};

export type DemoResult = {
  status: number;
  json?: unknown;
  text?: string;
};

type DemoOptions = {
  method?: string;
  body?: unknown;
  token?: string | null;
};

class DemoHttp extends Error {
  status: number;
  details?: string[];

  constructor(status: number, message: string, details?: string[]) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

type Kv = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
};

const memory = new Map<string, string>();

function kv(): Kv {
  const host = globalThis as { localStorage?: Kv };
  const storage = host.localStorage;
  if (storage) {
    try {
      const probe = `${STORAGE_KEY}-probe`;
      storage.setItem(probe, '1');
      storage.removeItem(probe);
      return storage;
    } catch {
      /* private mode or a blocked store falls back to memory */
    }
  }
  return {
    getItem: (key) => memory.get(key) ?? null,
    setItem: (key, value) => {
      memory.set(key, value);
    },
    removeItem: (key) => {
      memory.delete(key);
    },
  };
}

export function resetDemoStore(): void {
  kv().removeItem(STORAGE_KEY);
  memory.delete(STORAGE_KEY);
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function freshDb(): DemoDb {
  let seq = 1;
  const weeks: DemoWeek[] = SEED_WEEKS.map((week) => ({
    id: week.id,
    foremanId: week.foremanId,
    weekStart: week.weekStart,
    status: week.status,
    reviewNote: week.reviewNote,
    submittedAt: week.submittedAt,
    reviewedAt: week.reviewedAt,
    reviewedBy: week.reviewedBy,
    lines: week.lines.map((line) => {
      seq += 1;
      return {
        id: `${week.id}-line-${seq}`,
        workerId: line.workerId,
        workerName: line.workerName,
        jobNumber: line.jobNumber,
        jobName: line.jobName ?? '',
        costCode: line.costCode ?? '',
        workDate: line.workDate,
        regularHours: line.regularHours,
        overtimeHours: line.overtimeHours,
        notes: line.notes ?? '',
      };
    }),
  }));
  return {
    version: 3,
    seq,
    sites: clone(SITES),
    contacts: clone(CONTACTS),
    weeks,
    plans: clone(SITE_PLANS),
    ...freshField(),
  };
}

function load(): DemoDb {
  const raw = kv().getItem(STORAGE_KEY);
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as DemoDb;
      if (parsed?.version === 3 && Array.isArray(parsed.weeks) && Array.isArray(parsed.sites) && Array.isArray(parsed.plans) && Array.isArray(parsed.talks)) {
        return parsed;
      }
    } catch {
      /* reseed a corrupt store */
    }
  }
  return freshDb();
}

function save(db: DemoDb): void {
  kv().setItem(STORAGE_KEY, JSON.stringify(db));
}

function nextId(db: DemoDb, prefix: string): string {
  db.seq += 1;
  return `${prefix}-${db.seq}`;
}

function publicUser(user: (typeof SEED_USERS)[number]): User {
  const extra = permissionFlags[user.id] ?? {};
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    phone: user.phone,
    title: user.title,
    department: user.department,
    safetyCoordinator: extra.safetyCoordinator ?? user.safetyCoordinator === true,
    fieldSuperintendent: extra.fieldSuperintendent ?? user.fieldSuperintendent === true,
  };
}

function requireUser(token: string | null | undefined): User {
  const raw = token?.trim() ?? '';
  const id = raw.startsWith('demo.') ? raw.slice('demo.'.length) : '';
  const user = SEED_USERS.find((item) => item.id === id);
  if (!user) throw new DemoHttp(401, 'Sign in required.');
  return publicUser(user);
}

function requireRole(user: User, ...roles: User['role'][]) {
  if (!roles.includes(user.role)) throw new DemoHttp(403, 'You do not have access to that.');
}

function cleanText(value: unknown, label: string, max: number): string {
  const text = String(value ?? '').trim();
  if (text.length > max) throw new DemoHttp(400, `${label} is too long.`);
  return text;
}

function normalizeLines(input: unknown): HoursLine[] {
  if (!Array.isArray(input)) throw new DemoHttp(400, 'Hours are missing.');
  return input.map((raw) => {
    const row = (raw ?? {}) as Record<string, unknown>;
    return {
      workerName: String(row.workerName ?? ''),
      workerId: row.workerId ? String(row.workerId) : null,
      jobNumber: String(row.jobNumber ?? ''),
      jobName: String(row.jobName ?? ''),
      costCode: String(row.costCode ?? ''),
      workDate: String(row.workDate ?? ''),
      regularHours: Number(row.regularHours),
      overtimeHours: Number(row.overtimeHours),
      notes: String(row.notes ?? ''),
    };
  });
}

function readContact(body: Record<string, unknown>) {
  const name = cleanText(body.name, 'Name', 80);
  const title = cleanText(body.title, 'Title', 80);
  const department = cleanText(body.department, 'Department', 80);
  const phone = cleanText(body.phone, 'Phone', 40);
  const email = cleanText(body.email, 'Email', 120);
  if (name.length < 2) throw new DemoHttp(400, 'Enter a name.');
  if (phone.replace(/\D/g, '').length < 7) throw new DemoHttp(400, 'Enter a phone number.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new DemoHttp(400, 'Enter an email address.');
  return { name, title, department, phone, email };
}

function sortLines(lines: TimesheetLine[]): TimesheetLine[] {
  return [...lines].sort(
    (a, b) => a.workDate.localeCompare(b.workDate) || a.workerName.localeCompare(b.workerName),
  );
}

function toWeek(week: DemoWeek): TimesheetWeek {
  const foreman = SEED_USERS.find((user) => user.id === week.foremanId);
  const totals = summarize(week.lines);
  return {
    id: week.id,
    foremanId: week.foremanId,
    foremanName: foreman?.name ?? '',
    weekStart: week.weekStart,
    status: week.status,
    reviewNote: week.reviewNote,
    submittedAt: week.submittedAt,
    reviewedAt: week.reviewedAt,
    lines: sortLines(week.lines),
    totals: { regular: totals.regular, overtime: totals.overtime },
  };
}

function weekStartOf(value: string): string {
  try {
    return mondayOf(value);
  } catch {
    throw new DemoHttp(400, 'Week date is not valid.');
  }
}

function json(status: number, body: unknown): DemoResult {
  return { status, json: body };
}

function activeContacts(db: DemoDb): Contact[] {
  return db.contacts
    .filter((contact) => contact.active)
    .sort((a, b) => a.name.localeCompare(b.name));
}

function listWeeks(db: DemoDb, user: User, weekStart: string, status: string): TimesheetWeek[] {
  const foremanId = user.role === 'foreman' ? user.id : '';
  return db.weeks
    .filter((week) => {
      if (weekStart && week.weekStart !== weekStart) return false;
      if (status && week.status !== status) return false;
      if (foremanId && week.foremanId !== foremanId) return false;
      return true;
    })
    .map(toWeek)
    .sort((a, b) => b.weekStart.localeCompare(a.weekStart) || a.foremanName.localeCompare(b.foremanName));
}

function saveWeek(db: DemoDb, user: User, rawWeek: string, body: Record<string, unknown>): DemoResult {
  const weekStart = weekStartOf(rawWeek);
  const action = body.action === 'submit' ? 'submit' : 'save';
  const lines = normalizeLines(body.lines);
  const errors = validateWeek(lines, weekStart);
  if (action === 'submit' && lines.length === 0) errors.push('Add hours before submitting the week.');
  if (errors.length) throw new DemoHttp(400, 'Fix the hours before saving.', errors);

  const found = db.weeks.find((week) => week.foremanId === user.id && week.weekStart === weekStart);
  const status: WeekStatus = found?.status ?? 'draft';
  if (status === 'approved') {
    throw new DemoHttp(409, 'This week is approved. Ask an admin to reopen it.');
  }
  if (status === 'submitted') {
    throw new DemoHttp(409, 'This week is with the office. Ask them to reject it before you change it.');
  }
  const nextStatus: WeekStatus = action === 'submit' ? 'submitted' : 'draft';
  if (status !== nextStatus && !canTransition(status, nextStatus, user.role)) {
    throw new DemoHttp(403, 'You cannot change this timesheet.');
  }

  const id = found?.id ?? nextId(db, 'week');
  const now = new Date().toISOString();
  const stored: TimesheetLine[] = lines.map((line) => {
    let jobName = (line.jobName ?? '').trim();
    if (!jobName) {
      jobName = db.sites.find((site) => site.jobNumber === line.jobNumber.trim())?.name ?? '';
    }
    let workerId = line.workerId ? String(line.workerId) : null;
    if (workerId && !SEED_USERS.some((person) => person.id === workerId)) workerId = null;
    return {
      id: nextId(db, 'line'),
      workerId,
      workerName: line.workerName.trim(),
      jobNumber: line.jobNumber.trim(),
      jobName,
      costCode: (line.costCode ?? '').trim(),
      workDate: line.workDate,
      regularHours: Number(line.regularHours),
      overtimeHours: Number(line.overtimeHours),
      notes: (line.notes ?? '').trim(),
    };
  });

  const next: DemoWeek = {
    id,
    foremanId: user.id,
    weekStart,
    status: nextStatus,
    reviewNote: action === 'submit' ? '' : (found?.reviewNote ?? ''),
    submittedAt: action === 'submit' ? now : (found?.submittedAt ?? null),
    reviewedAt: action === 'submit' ? null : (found?.reviewedAt ?? null),
    reviewedBy: action === 'submit' ? null : (found?.reviewedBy ?? null),
    lines: stored,
  };
  if (found) {
    const index = db.weeks.findIndex((week) => week.id === found.id);
    db.weeks[index] = next;
  } else {
    db.weeks.push(next);
  }
  return json(200, { week: toWeek(next) });
}

function exportCsv(db: DemoDb, url: URL): DemoResult {
  const weekRaw = url.searchParams.get('week') ?? '';
  const job = (url.searchParams.get('job') ?? '').trim();
  const approvedRaw = url.searchParams.has('approvedOnly') ? (url.searchParams.get('approvedOnly') ?? '') : '1';
  const approvedOnly = !['0', 'false', 'no'].includes(approvedRaw);
  const weekStart = weekRaw ? weekStartOf(weekRaw) : '';
  const rows: ExportRow[] = db.weeks
    .flatMap((week) => {
      const foreman = SEED_USERS.find((user) => user.id === week.foremanId)?.name ?? '';
      return sortLines(week.lines).map((line) => ({
        week_start: week.weekStart,
        work_date: line.workDate,
        foreman,
        worker: line.workerName,
        job_number: line.jobNumber,
        job_name: line.jobName,
        cost_code: line.costCode,
        regular_hours: line.regularHours,
        overtime_hours: line.overtimeHours,
        notes: line.notes,
        status: week.status,
      }));
    })
    .sort(
      (a, b) =>
        a.week_start.localeCompare(b.week_start) ||
        a.work_date.localeCompare(b.work_date) ||
        a.worker.localeCompare(b.worker),
    );
  const filtered = filterExportRows(rows, {
    weekStart: weekStart || undefined,
    jobNumber: job || undefined,
    approvedOnly,
  });
  return { status: 200, text: toCsv(filtered) };
}

function dispatch(db: DemoDb, method: string, url: URL, options: DemoOptions): DemoResult {
  const path = url.pathname;
  const body = (options.body ?? {}) as Record<string, unknown>;

  if (method === 'POST' && path === '/api/auth/login') {
    const email = String(body.email ?? '').trim().toLowerCase();
    const password = String(body.password ?? '');
    const user = SEED_USERS.find((item) => item.email.toLowerCase() === email);
    if (!user || password !== DEMO_PASSWORD) {
      throw new DemoHttp(401, 'Those credentials were not recognized.');
    }
    return json(200, { token: `demo.${user.id}`, user: publicUser(user) });
  }

  if (method === 'GET' && path === '/api/me') {
    return json(200, { user: requireUser(options.token) });
  }

  if (method === 'GET' && path === '/api/sites') {
    const sites = db.sites
      .filter((site) => site.active)
      .sort((a, b) => a.jobNumber.localeCompare(b.jobNumber));
    return json(200, { sites });
  }

  const siteMatch = path.match(/^\/api\/sites\/([^/]+)$/);
  if (siteMatch && method === 'PUT') {
    const user = requireUser(options.token);
    requireRole(user, 'admin');
    const id = decodeURIComponent(siteMatch[1]);
    const existing = db.sites.find((site) => site.id === id);
    if (!existing) throw new DemoHttp(404, 'Job site not found.');
    const name = cleanText(body.name, 'Site name', 120);
    const jobNumber = cleanText(body.jobNumber, 'Job number', 40);
    if (name.length < 2) throw new DemoHttp(400, 'Enter a site name.');
    if (!jobNumber) throw new DemoHttp(400, 'Enter a job number.');
    if (db.sites.some((site) => site.id !== id && site.jobNumber === jobNumber)) {
      throw new DemoHttp(409, 'That job number is already used.');
    }
    const next: JobSite = { ...existing, name, jobNumber };
    for (const field of EMERGENCY_FIELDS) {
      next[field.key] = cleanText(body[field.key], field.label, 600);
    }
    const index = db.sites.findIndex((site) => site.id === id);
    db.sites[index] = next;
    return json(200, { site: next });
  }

  if (method === 'GET' && path === '/api/plans') {
    const plans = [...db.plans].sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
    return json(200, { plans });
  }

  if (method === 'POST' && path === '/api/plans') {
    const user = requireUser(options.token);
    requireRole(user, 'admin');
    const parsed = readPlanInput(body);
    if (!parsed.ok) throw new DemoHttp(400, parsed.error);
    if (parsed.value.kind !== 'job') {
      throw new DemoHttp(400, 'New plans are for job sites. Shop and Other are already in the app.');
    }
    if (!parsed.value.jobNumber) throw new DemoHttp(400, 'Enter a job number.');
    if (db.plans.some((plan) => plan.jobNumber === parsed.value.jobNumber)) {
      throw new DemoHttp(409, 'That job number already has a plan.');
    }
    const jobOrders = db.plans.filter((plan) => plan.kind === 'job').map((plan) => plan.sortOrder);
    const sortOrder = Math.min(99, Math.max(0, ...jobOrders, 0) + 10);
    const plan: SitePlan = { id: nextId(db, 'plan'), ...parsed.value, kind: 'job', sortOrder };
    db.plans.push(plan);
    return json(201, { plan });
  }

  const planMatch = path.match(/^\/api\/plans\/([^/]+)$/);
  if (planMatch && method === 'PUT') {
    const user = requireUser(options.token);
    requireRole(user, 'admin');
    const id = decodeURIComponent(planMatch[1]);
    const index = db.plans.findIndex((plan) => plan.id === id);
    if (index < 0) throw new DemoHttp(404, 'Site plan not found.');
    const existing = db.plans[index];
    const parsed = readPlanInput({ ...body, kind: existing.kind });
    if (!parsed.ok) throw new DemoHttp(400, parsed.error);
    const jobNumber = existing.kind === 'job' ? parsed.value.jobNumber : '';
    if (existing.kind === 'job' && !jobNumber) throw new DemoHttp(400, 'Enter a job number.');
    if (jobNumber && db.plans.some((plan) => plan.id !== id && plan.jobNumber === jobNumber)) {
      throw new DemoHttp(409, 'That job number already has a plan.');
    }
    const plan: SitePlan = {
      ...existing,
      ...parsed.value,
      id,
      kind: existing.kind,
      jobNumber,
      sortOrder: existing.sortOrder,
    };
    db.plans[index] = plan;
    return json(200, { plan });
  }

  if (planMatch && method === 'DELETE') {
    const user = requireUser(options.token);
    requireRole(user, 'admin');
    const id = decodeURIComponent(planMatch[1]);
    const existing = db.plans.find((plan) => plan.id === id);
    if (!existing) throw new DemoHttp(404, 'Site plan not found.');
    if (existing.kind !== 'job') throw new DemoHttp(409, 'The shop plan and the company plan stay in the app.');
    db.plans = db.plans.filter((plan) => plan.id !== id);
    return json(200, { ok: true });
  }

  if (method === 'GET' && path === '/api/contacts') {
    return json(200, { contacts: activeContacts(db) });
  }

  if (method === 'POST' && path === '/api/contacts') {
    const user = requireUser(options.token);
    requireRole(user, 'admin');
    const value = readContact(body);
    const contact: Contact = { id: nextId(db, 'contact'), ...value, active: true };
    db.contacts.push(contact);
    return json(200, { contact });
  }

  const contactMatch = path.match(/^\/api\/contacts\/([^/]+)$/);
  if (contactMatch && (method === 'PUT' || method === 'DELETE')) {
    const user = requireUser(options.token);
    requireRole(user, 'admin');
    const id = decodeURIComponent(contactMatch[1]);
    const index = db.contacts.findIndex((contact) => contact.id === id && contact.active);
    if (index < 0) throw new DemoHttp(404, 'Contact not found.');
    if (method === 'DELETE') {
      db.contacts[index] = { ...db.contacts[index], active: false };
      return json(200, { ok: true });
    }
    const value = readContact(body);
    const contact: Contact = { ...db.contacts[index], ...value, active: true };
    db.contacts[index] = contact;
    return json(200, { contact });
  }

  if (method === 'GET' && path === '/api/crew') {
    const user = requireUser(options.token);
    requireRole(user, 'foreman', 'admin');
    const crew = SEED_USERS.filter((person) => person.role === 'worker' || person.role === 'foreman')
      .map((person) => ({
        id: person.id,
        name: person.name,
        role: person.role,
        title: person.title,
        phone: person.phone,
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
    return json(200, { crew });
  }

  const weekMatch = path.match(/^\/api\/timesheets\/week\/([^/]+)$/);
  if (weekMatch && method === 'GET') {
    const user = requireUser(options.token);
    requireRole(user, 'foreman');
    const weekStart = weekStartOf(decodeURIComponent(weekMatch[1]));
    const found = db.weeks.find((week) => week.foremanId === user.id && week.weekStart === weekStart);
    return json(200, { week: found ? toWeek(found) : null });
  }

  if (weekMatch && method === 'PUT') {
    const user = requireUser(options.token);
    requireRole(user, 'foreman');
    return saveWeek(db, user, decodeURIComponent(weekMatch[1]), body);
  }

  if (method === 'GET' && path === '/api/timesheets/mine') {
    const user = requireUser(options.token);
    const lines = db.weeks
      .flatMap((week) => {
        const foremanName = SEED_USERS.find((person) => person.id === week.foremanId)?.name ?? '';
        return week.lines
          .filter((line) => line.workerId === user.id)
          .map((line) => ({
            ...line,
            weekStart: week.weekStart,
            status: week.status,
            foremanName,
          }));
      })
      .sort(
        (a, b) =>
          b.weekStart.localeCompare(a.weekStart) ||
          a.workDate.localeCompare(b.workDate) ||
          a.jobNumber.localeCompare(b.jobNumber),
      );
    return json(200, { lines });
  }

  if (method === 'GET' && path === '/api/timesheets/export.csv') {
    const user = requireUser(options.token);
    requireRole(user, 'admin');
    return exportCsv(db, url);
  }

  if (method === 'GET' && path === '/api/timesheets') {
    const user = requireUser(options.token);
    requireRole(user, 'foreman', 'admin');
    const weekRaw = url.searchParams.get('week') ?? '';
    const status = url.searchParams.get('status') ?? '';
    const weekStart = weekRaw ? weekStartOf(weekRaw) : '';
    return json(200, { weeks: listWeeks(db, user, weekStart, status) });
  }

  const reviewMatch = path.match(/^\/api\/timesheets\/([^/]+)\/review$/);
  if (reviewMatch && method === 'POST') {
    const user = requireUser(options.token);
    requireRole(user, 'admin');
    const decision = String(body.decision ?? '');
    const note = String(body.note ?? '').trim();
    if (!['approved', 'rejected', 'reopen'].includes(decision)) {
      throw new DemoHttp(400, 'Choose approve, reject, or reopen.');
    }
    if (decision === 'rejected' && !note) {
      throw new DemoHttp(400, 'Enter a reason for the rejection.');
    }
    const id = decodeURIComponent(reviewMatch[1]);
    const index = db.weeks.findIndex((week) => week.id === id);
    if (index < 0) throw new DemoHttp(404, 'Timesheet not found.');
    const current = db.weeks[index];
    const nextStatus: WeekStatus = decision === 'reopen' ? 'draft' : (decision as WeekStatus);
    if (!canTransition(current.status, nextStatus, 'admin')) {
      throw new DemoHttp(409, `This week is ${current.status} and cannot move to ${nextStatus}.`);
    }
    const now = new Date().toISOString();
    const next: DemoWeek = {
      ...current,
      status: nextStatus,
      reviewNote: decision === 'reopen' ? '' : note,
      reviewedAt: decision === 'reopen' ? null : now,
      reviewedBy: decision === 'reopen' ? null : user.id,
    };
    db.weeks[index] = next;
    return json(200, { week: toWeek(next) });
  }

  try {
    const extra = routeField(db, method, url, body, options.token) ?? routeReport(db, method, url, body, options.token);
    if (extra) return { status: extra.status, json: extra.json };
  } catch (error) {
    if (error instanceof FieldHttp) throw new DemoHttp(error.status, error.message);
    throw error;
  }

  throw new DemoHttp(404, 'Not found.');
}

export function handleDemo(path: string, options: DemoOptions = {}): DemoResult {
  const url = new URL(path, 'https://demo.invalid');
  const method = (options.method ?? 'GET').toUpperCase();
  const db = load();
  hydrateFlags(db);
  try {
    const result = dispatch(db, method, url, options);
    save(db);
    return result;
  } catch (error) {
    if (error instanceof DemoHttp) {
      return {
        status: error.status,
        json: {
          error: error.message,
          ...(error.details?.length ? { errors: error.details } : {}),
        },
      };
    }
    throw error;
  }
}
