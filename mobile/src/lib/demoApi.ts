import { EMERGENCY_FIELDS } from '../../../content/injuryGuide';
import { JOB_BUDGETS } from '../../../content/jobBudgetSeed';
import { DEMO_BUDGETS, DEMO_PLANS, DEMO_RECEIPTS, DEMO_SHIPMENTS } from '../../../content/demoSteel';
import { SEED_RECEIPTS } from '../../../content/fieldOpsSeed';
import { CONTACTS, DEMO_PASSWORD, DEMO_PIN, SEED_USERS, SITES } from '../../../content/publicSeed';
import { CO_DEMO, CO_MULL, companyByCode, companyById } from '../../../shared/company';
import { findTenantUser, findTenantUserByEmail, usersForCompany } from '../../../shared/tenantUsers';
import { SITE_PLANS } from '../../../content/sitePlans';
import { SEED_WEEKS } from '../../../content/timesheetSeed';
import { readPlanInput, type SitePlan } from '../../../shared/plans';
import { FieldHttp, freshField, routeField } from './fieldDemo';
import { DemoDeliveryHttp, routeDemoDeliveries } from './demoDeliveries';
import { DemoScheduleHttp, routeDemoSchedule } from './demoSchedule';
import { DemoImportHttp, routeDemoImport } from './demoImport';
import { DemoLiftHttp, routeDemoLiftPlans } from './demoLiftPlans';
import { demoAccess, routeDemoPermissions } from './demoPermissions';
import { allows } from '../../../shared/permissions';
import { defaultDeliverySettings, readDeliverySettings } from '../../../shared/delivery';
import { answerDemoQuestion } from '../../../shared/assistantAnswer';
import { answerFromSnapshot, applyAssistantAction, quickPrompts, validateAction, type AssistantSnapshot } from '../../../shared/assistantEngine';
import { SEED_SCHEDULE, DEMO_SCHEDULE } from '../../../content/scheduleSeed';
import { certLabel } from '../../../shared/compliance';
import { buildBackupZip, bytesToBase64, companySlug, DEFAULT_BACKUP_SETTINGS, publicEmployee, readBackupSettings, verifySnapshot } from '../../../shared/backupBundle';
import { demoReport } from '../../../shared/demoReport';
import { deliveryAddress, reportMessage, type ReportQuery } from '../../../shared/reports';
import { renderReport } from '../../../server/src/reportFiles';
import { canSeeInjury, canSeeOnboarding, canSeeTm, DemoWorkMaxAdapter, mergeById, parseWorkMaxCsv } from '../../../shared/workmax';
import { composeOfficeBoard, isOfficeView, officeJobDetail, type OfficeBoardInput } from '../../../shared/desktop';
import { isSafetyCoordinator } from '../../../shared/compliance';
import { SEED_CERTS, SEED_DAILY, SEED_NEAR } from '../../../content/complianceSeed';
import { byPerson, byWeek, countableLines, jobSnapshot, pacePerWeek, type JobBudget } from '../../../shared/jobHours';
import { VIEW_ROLES, canEditHoursBudget, canSeeJobHours, canUseAssistant, defaultView, holds, seesEveryJob, seesHourSplit, type ViewRole } from '../../../shared/roles';
import {
  clearLock,
  DEFAULT_SECURITY,
  deviceName,
  filterAudit,
  GENERIC_AUTH_ERROR,
  hitLimit,
  limitFor,
  lockMessage,
  noteFailure,
  needsStepUp,
  sessionStatus,
  type AuditEvent,
  type LimitName,
  type LockState,
  type SecuritySettings,
} from '../../../shared/security';
import { hydrateFlags, permissionFlags, routeReport } from './reportDemo';
import { checkDemoHours, seedHourAlerts, seedNotifications } from './hourAlertDemo';
import { getActiveView } from './viewRole';
import type { Contact, JobSite } from '../../../content/types';
import {
  canTransition,
  filterExportRows,
  localISODate,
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

const STORAGE_KEY = 'mull-iron-demo-v4';

function storageKey(companyId: string): string {
  return `fieldops-demo-v1-${companyId}`;
}
const pinTries = new Map<string, number>();
const pinOverrides = new Map<string, string>();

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
  version: 6;
  scheduleTasks?: import('../../../shared/schedule').ScheduleTask[];
  scheduleHolidays?: import('../../../shared/schedule').ScheduleHoliday[];
  permissionRoles?: Record<string, import('../../../shared/permissions').PermissionOverride>;
  permissionUsers?: Record<string, import('../../../shared/permissions').PermissionOverride>;
  companyId?: string;
  budgets?: JobBudget[];
  hourAlerts?: import('../../../shared/hourAlerts').StoredAlert[];
  notifications?: import('../../../shared/hourAlerts').AppNotification[];
  alertEnabled?: boolean;
  alertThresholds?: number[];
  alertCc?: string[];
  workmaxTime?: import('../../../shared/workmax').WorkMaxTimeEntry[];
  workmaxTm?: import('../../../shared/workmax').WorkMaxTmTicket[];
  workmaxInjuries?: import('../../../shared/workmax').WorkMaxInjury[];
  workmaxEmployees?: import('../../../shared/workmax').WorkMaxEmployee[];
  workmaxSyncedAt?: string | null;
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
  shopReceipts?: import('../../../shared/shop').ShopReceipt[];
  pairings?: { token: string; userId: string; revoked: boolean }[];
  extraPeople?: import('./fieldDemo').ExtraPerson[];
  lockouts?: Record<string, LockState>;
  audit?: AuditEvent[];
  sessions?: { id: string; userId: string; device: string; ip: string; createdAt: number; lastSeen: number; lastAuth: number; revoked: boolean }[];
  securitySettings?: SecuritySettings;
  deliverySettings?: import('../../../shared/delivery').DeliverySettings;
  apiTokens?: { id: string; userId: string; name: string; token: string; prefix: string; createdAt: string; revoked: boolean }[];
  assistantEnabled?: boolean;
  assistantInstructions?: string;
  assistantName?: string;
  pendingActions?: Record<string, import('../../../shared/assistantEngine').AssistantAction>;
  passwordOverrides?: Record<string, string>;
  backupSettings?: import('../../../shared/backupBundle').BackupSettings;
  backupRuns?: { id: string; createdAt: string; trigger: string; counts: Record<string, number>; sizeBytes: number; sha256: string; status: string; filename: string }[];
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
  pairingToken?: string | null;
  stepUpPin?: string;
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
  for (const key of [STORAGE_KEY, storageKey(CO_MULL), storageKey(CO_DEMO)]) {
    kv().removeItem(key);
    memory.delete(key);
  }
  rateBuckets.clear();
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function freshDemoSteel(): DemoDb {
  return {
    version: 6,
    companyId: CO_DEMO,
    budgets: clone(DEMO_BUDGETS),
    hourAlerts: [],
    notifications: [],
    alertEnabled: true,
    alertThresholds: [90, 100],
    alertCc: [],
    seq: 1,
    sites: [],
    contacts: [],
    weeks: [],
    plans: clone(DEMO_PLANS),
    nonconformances: [],
    crew: [{ jobNumber: '270101', userId: 'user-casey' }],
    talks: [],
    jhas: [],
    shipments: clone(DEMO_SHIPMENTS),
    shopReceipts: clone(DEMO_RECEIPTS),
  };
}

function freshDb(companyId = CO_MULL): DemoDb {
  if (companyId === CO_DEMO) return freshDemoSteel();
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
    version: 6,
    companyId: CO_MULL,
    budgets: clone(JOB_BUDGETS),
    hourAlerts: seedHourAlerts(),
    notifications: seedNotifications(),
    alertEnabled: true,
    alertThresholds: [90, 100],
    alertCc: [],
    seq,
    sites: clone(SITES),
    contacts: clone(CONTACTS),
    weeks,
    plans: clone(SITE_PLANS),
    ...freshField(),
    shopReceipts: clone(SEED_RECEIPTS),
  };
}

function load(companyId = CO_MULL): DemoDb {
  const key = storageKey(companyId);
  const raw = kv().getItem(key) ?? (companyId === CO_MULL ? kv().getItem(STORAGE_KEY) : null);
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as DemoDb;
      if (parsed?.version === 6 && Array.isArray(parsed.weeks) && Array.isArray(parsed.sites) && Array.isArray(parsed.plans) && Array.isArray(parsed.talks)) {
        parsed.companyId = parsed.companyId ?? companyId;
        return parsed;
      }
    } catch {
      /* reseed a corrupt store */
    }
  }
  return freshDb(companyId);
}

function save(db: DemoDb): void {
  kv().setItem(storageKey(db.companyId ?? CO_MULL), JSON.stringify(db));
}

function nextId(db: DemoDb, prefix: string): string {
  db.seq += 1;
  return `${prefix}-${db.seq}`;
}

function publicUser(user: { id: string; email: string; name: string; role: User['role']; phone: string; title: string; department: string; safetyCoordinator?: boolean; fieldSuperintendent?: boolean; projectManager?: boolean; companyId?: string }): User {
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
    projectManager: extra.projectManager ?? user.projectManager === true,
    companyId: user.companyId ?? CO_MULL,
  };
}

const rateBuckets = new Map<string, number[]>();

function demoParts(token: string | null | undefined): { id: string; sessionId: string; bot: boolean } {
  const raw = token?.trim() ?? '';
  if (raw.startsWith('demo.bot.')) {
    const id = raw.slice('demo.bot.'.length).split('.')[0] ?? '';
    return { id, sessionId: '', bot: true };
  }
  if (!raw.startsWith('demo.')) return { id: '', sessionId: '', bot: false };
  const [id, sessionId = ''] = raw.slice('demo.'.length).split('.');
  return { id, sessionId, bot: false };
}

function requireUser(token: string | null | undefined): User {
  const { id, sessionId, bot } = demoParts(token);
  if (bot) {
    const saved = (liveDb?.apiTokens ?? []).find((item) => item.token === token && !item.revoked && item.userId === id);
    if (!saved) throw new DemoHttp(401, 'Sign in required.');
  }
  const user = findTenantUser(id);
  if (!user) throw new DemoHttp(401, 'Sign in required.');
  if (sessionId) {
    const session = (liveDb?.sessions ?? []).find((item) => item.id === sessionId && item.userId === id);
    if (!session) throw new DemoHttp(401, 'This session has ended. Sign in again.');
    const status = sessionStatus(session, Date.now(), user.role, liveDb?.securitySettings ?? DEFAULT_SECURITY);
    if (status !== 'ok') throw new DemoHttp(401, 'This session has ended. Sign in again.');
    session.lastSeen = Date.now();
  }
  return publicUser(user);
}

function assertDemoStepUp(token: string | null | undefined, user: User, stepUpPin?: string): void {
  const { sessionId } = demoParts(token);
  const session = (liveDb?.sessions ?? []).find((item) => item.id === sessionId && item.userId === user.id);
  if (!session) return;
  const settings = liveDb?.securitySettings ?? DEFAULT_SECURITY;
  if (!needsStepUp(session.lastAuth, Date.now(), settings)) return;
  const expected = pinOverrides.get(user.id) ?? DEMO_PIN;
  if (String(stepUpPin ?? '') !== expected) {
    throw new DemoHttp(401, 'Confirm with your PIN. The last sign-in is older than the step-up window.');
  }
  session.lastAuth = Date.now();
}

let liveDb: DemoDb | null = null;

function bindLive(db: DemoDb): void {
  db.lockouts ??= {};
  db.audit ??= [];
  db.sessions ??= [];
  db.securitySettings ??= { ...DEFAULT_SECURITY };
  liveDb = db;
}

function demoLimit(name: LimitName, key: string): { allowed: boolean; retryAfter: number } {
  const rule = limitFor(name);
  const id = `${name}:${key}`;
  const result = hitLimit(rateBuckets.get(id) ?? [], Date.now(), rule.windowMs, rule.limit);
  rateBuckets.set(id, result.hits);
  return result;
}

function pushAudit(db: DemoDb, event: Omit<AuditEvent, 'id' | 'at' | 'companyId'> & { companyId?: string }): void {
  db.audit ??= [];
  db.audit.unshift({
    id: `audit-${db.audit.length + 1}`,
    companyId: event.companyId ?? db.companyId ?? CO_MULL,
    at: new Date().toISOString(),
    ...event,
  });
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
  const alerts = nextStatus === 'submitted' ? checkDemoHours(db) : [];
  return json(200, { week: toWeek(next), alerts });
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

function activeView(user: User): ViewRole {
  const raw = getActiveView();
  if (!raw) return defaultView(user);
  if (!holds(user, raw as ViewRole)) throw new DemoHttp(403, 'You do not hold that role.');
  return raw as ViewRole;
}

function budgetList(db: DemoDb): JobBudget[] {
  if (!Array.isArray(db.budgets)) db.budgets = JSON.parse(JSON.stringify(JOB_BUDGETS)) as JobBudget[];
  return db.budgets;
}

function hourLines(db: DemoDb) {
  const timesheets = countableLines(db.weeks.map((week) => ({ status: week.status, foremanId: week.foremanId, lines: week.lines })));
  const synced = (db.workmaxTime ?? []).map((row) => ({
    jobNumber: row.jobNumber,
    workerName: row.employeeName,
    workDate: row.workDate,
    regularHours: row.regularHours,
    overtimeHours: row.overtimeHours,
    foremanId: '',
  }));
  return [...timesheets, ...synced];
}

function visibleBudgets(user: User, view: ViewRole, db: DemoDb): JobBudget[] {
  const budgets = budgetList(db);
  const access = demoAccess(db, user);
  if (!allows(access.job_hours, 'view')) return [];
  if (access.job_scope === 'all_company_jobs') return budgets;
  if (view === 'projectManager') return budgets.filter((budget) => budget.pmUserId === user.id);
  const own = new Set<string>();
  for (const row of db.crew) if (row.userId === user.id) own.add(row.jobNumber);
  for (const line of hourLines(db)) if (line.foremanId === user.id) own.add(line.jobNumber);
  return budgets.filter((budget) => own.has(budget.jobNumber));
}

function presentJob(budget: ReturnType<typeof jobSnapshot>, view: ViewRole) {
  const base = {
    jobNumber: budget.jobNumber,
    jobName: budget.jobName,
    allotted: budget.allotted,
    used: budget.used,
    remaining: budget.remaining,
    percent: budget.percent,
    level: budget.level,
    rangeUsed: budget.rangeUsed,
    canEdit: canEditHoursBudget(view),
  };
  if (!seesHourSplit(view)) return base;
  return { ...base, fieldHours: budget.fieldHours, shopHours: budget.shopHours };
}

function officeInput(db: DemoDb, user: User, view: ViewRole): OfficeBoardInput {
  const lines = hourLines(db);
  const certs = (db as DemoDb & { certs?: { personName: string; expiresOn: string }[] }).certs ?? SEED_CERTS;
  const dailies = (db as DemoDb & { dailyReports?: typeof SEED_DAILY }).dailyReports ?? SEED_DAILY;
  const nears = (db as DemoDb & { nearMisses?: typeof SEED_NEAR }).nearMisses ?? SEED_NEAR;
  return {
    today: localISODate(new Date()),
    view,
    userId: user.id,
    people: usersForCompany(db.companyId ?? CO_MULL).map((person) => ({ id: person.id, name: person.name })),
    budgets: budgetList(db),
    lines,
    ncrs: db.nonconformances.map((row) => ({
      id: row.id,
      jobNumber: row.jobNumber,
      description: row.description,
      reportedAt: row.reportedAt,
      reportedBy: row.reportedBy,
      closedAt: row.closedAt ?? null,
      occurredIn: row.occurredIn,
      correctiveAction: row.correctiveAction,
      improvementNote: row.improvementNote,
    })),
    dailies: dailies.map((row) => ({
      id: row.id,
      jobNumber: row.jobNumber,
      reportDate: row.reportDate,
      foremanName: row.foremanName,
      workCompleted: row.workCompleted,
      photoCount: row.photos?.length ?? 0,
    })),
    jhas: db.jhas.map((row) => ({ id: row.id, jobNumber: row.jobNumber, jhaDate: row.jhaDate, title: row.title, source: row.source })),
    talks: db.talks.map((row) => ({ id: row.id, jobNumber: row.jobNumber, talkDate: row.talkDate, topic: row.topic })),
    certs: certs.map((row) => ({ personName: row.personName, expiresOn: row.expiresOn })),
    tm: (db.workmaxTm ?? []).map((row) => ({ jobNumber: row.jobNumber, ticketDate: row.ticketDate, description: row.description, hours: row.hours, status: row.status })),
    injuries: (db.workmaxInjuries ?? []).map((row) => ({ jobNumber: row.jobNumber, occurredOn: row.occurredOn, employeeName: row.employeeName, summary: row.summary })),
    nearMisses: nears.map((row) => ({ id: row.id, jobNumber: row.jobNumber, whatHappened: row.whatHappened })),
    shipments: db.shipments.map((row) => ({ id: row.id, jobNumber: row.jobNumber, loadNumber: row.loadNumber, pieces: row.pieces, status: row.status })),
    showNear: isSafetyCoordinator(user),
  };
}

function demoSnapshot(db: DemoDb, user: User, view: ViewRole): AssistantSnapshot {
  const company = companyById(user.companyId ?? db.companyId ?? CO_MULL);
  const access = demoAccess(db, user);
  const companyJobs = [...new Set(budgetList(db).map((row) => row.jobNumber))];
  let jobs = companyJobs;
  if (access.job_scope === 'assigned_only') {
    const mine = new Set(db.crew.filter((row) => row.userId === user.id).map((row) => row.jobNumber));
    if (view === 'projectManager') {
      for (const row of budgetList(db)) if (row.pmUserId === user.id) mine.add(row.jobNumber);
    }
    jobs = companyJobs.filter((job) => mine.has(job));
  }
  const jobSet = new Set(jobs);
  if (!db.scheduleTasks) db.scheduleTasks = JSON.parse(JSON.stringify(db.companyId === 'co-demo' ? DEMO_SCHEDULE : SEED_SCHEDULE));
  const certs = db.companyId === 'co-demo' ? [] : SEED_CERTS;
  const dailies = db.companyId === 'co-demo' ? [] : SEED_DAILY;
  return {
    companyId: db.companyId ?? CO_MULL,
    companyName: company?.shortName ?? 'Company',
    assistantName: db.assistantName ?? company?.assistantName ?? 'Ask',
    view,
    userId: user.id,
    permissions: access,
    jobs,
    deliveries: db.shipments.filter((row) => jobSet.has(row.jobNumber)).map((row) => ({ id: row.id, jobNumber: row.jobNumber, loadNumber: row.loadNumber, shipDate: row.shipDate, status: row.status, pieces: row.pieces })),
    schedule: (db.scheduleTasks ?? []).filter((task) => jobSet.has(task.jobNumber)),
    jhas: db.jhas.filter((row) => jobSet.has(row.jobNumber)).map((row) => ({ jobNumber: row.jobNumber, jhaDate: row.jhaDate, title: row.title })),
    talks: db.talks.filter((row) => jobSet.has(row.jobNumber)).map((row) => ({ jobNumber: row.jobNumber, talkDate: row.talkDate, topic: row.topic })),
    dailies: dailies.filter((row) => jobSet.has(row.jobNumber)).map((row) => ({ jobNumber: row.jobNumber, reportDate: row.reportDate, foremanName: row.foremanName })),
    nonconformances: db.nonconformances.filter((row) => jobSet.has(row.jobNumber)).map((row) => ({ jobNumber: row.jobNumber, description: row.description, occurredIn: row.occurredIn, correctiveAction: row.correctiveAction, improvementNote: row.improvementNote })),
    certs: certs.map((row) => ({ personName: row.personName, name: certLabel(row.type, row.otherLabel), expiresOn: row.expiresOn })),
    weatherOn: company?.features.weather !== false,
    today: localISODate(new Date()),
    instructions: db.assistantInstructions ?? '',
  };
}

function routeOffice(db: DemoDb, method: string, path: string, url: URL, body: Record<string, unknown>, token?: string | null): DemoResult | Promise<DemoResult> {
  if (path.startsWith('/api/office/')) {
    const user = requireUser(token);
    const view = activeView(user);
    if (!isOfficeView(view)) throw new DemoHttp(403, 'You do not have access to that.');
    const input = officeInput(db, user, view);
    if (method === 'GET' && path === '/api/office/dashboard') return json(200, composeOfficeBoard(input));
    const job = path.match(/^\/api\/office\/jobs\/([^/]+)$/);
    if (job && method === 'GET') {
      const detail = officeJobDetail(input, decodeURIComponent(job[1]));
      if (!detail) throw new DemoHttp(404, 'That job is not on your list.');
      return json(200, detail);
    }
    throw new DemoHttp(404, 'Not found.');
  }
  if (method === 'GET' && path === '/api/notifications') {
    const user = requireUser(token);
    if (!Array.isArray(db.notifications)) checkDemoHours(db);
    const notifications = (db.notifications ?? []).filter((item) => item.userId === user.id);
    return json(200, { notifications });
  }
  const readNote = path.match(/^\/api\/notifications\/([^/]+)\/read$/);
  if (readNote && method === 'POST') {
    const user = requireUser(token);
    const note = (db.notifications ?? []).find((item) => item.id === decodeURIComponent(readNote[1]) && item.userId === user.id);
    if (note) note.readAt = new Date().toISOString();
    return json(200, { ok: true });
  }
  if (method === 'GET' && path === '/api/reports/job-hour-alerts') {
    const user = requireUser(token);
    if (user.role !== 'admin' && !user.fieldSuperintendent) throw new DemoHttp(403, 'You do not have access to that.');
    return json(200, { sent: checkDemoHours(db), stub: true });
  }
  if (method === 'POST' && path === '/api/demo/log-hours') {
    requireUser(token);
    const jobNumber = String(body.jobNumber ?? '260149');
    const budget = budgetList(db).find((item) => item.jobNumber === jobNumber);
    if (!budget) throw new DemoHttp(404, 'That job is not on your list.');
    const id = `week-demo-burn-${jobNumber}`;
    if (!db.weeks.some((week) => week.id === id)) {
      const dates = ['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10'];
      const crew = [
        { id: 'user-marcus', name: 'Marcus Hale' },
        { id: 'user-priya', name: 'Priya Shah' },
        { id: 'user-luis', name: 'Luis Romero' },
      ];
      const lines = dates.flatMap((workDate, index) =>
        crew.slice(0, index === 3 ? 3 : index === 2 ? 2 : 1).map((person) => ({
          id: nextId(db, 'line'),
          workerId: person.id,
          workerName: person.name,
          jobNumber,
          jobName: budget.jobName,
          costCode: '05120',
          workDate,
          regularHours: 8,
          overtimeHours: 0,
          notes: 'Demo hours to cross 90%',
        })),
      );
      db.weeks.push({
        id,
        foremanId: 'user-morgan',
        weekStart: '2026-12-07',
        status: 'submitted',
        reviewNote: '',
        submittedAt: '2026-12-10T18:00:00.000Z',
        reviewedAt: null,
        reviewedBy: null,
        lines,
      });
    }
    const sent = checkDemoHours(db);
    const note = (db.notifications ?? []).find((item) => item.jobNumber === jobNumber && item.threshold === 90);
    return json(200, {
      sent,
      message: sent[0] ? `Email sent to ${sent[0].sentTo}` : note ? `Email sent to ${note.sentTo}` : 'No new hour alert.',
      preview: sent[0] ?? (note ? { subject: note.subject, html: note.html, text: note.text, sentTo: note.sentTo } : null),
    });
  }
  const user = requireUser(token);
  const view = activeView(user);
  if (method === 'POST' && path === '/api/assistant/export') {
    if (!allows(demoAccess(db, user).assistant, 'use')) throw new DemoHttp(403, `You do not have access to ${companyById(user.companyId ?? CO_MULL)?.assistantName ?? 'Ask'}.`);
    const query: ReportQuery = {
      kind: String(body.kind ?? '') as ReportQuery['kind'],
      format: body.format === 'xlsx' ? 'xlsx' : 'pdf',
      jobNumber: body.jobNumber ? String(body.jobNumber) : undefined,
      from: body.from ? String(body.from) : undefined,
      to: body.to ? String(body.to) : undefined,
      days: body.days != null ? Number(body.days) : 60,
    };
    return (async () => {
      const built = demoReport(query, user.id, view, [], {
        time: db.workmaxTime,
        tm: db.workmaxTm,
        injuries: db.workmaxInjuries,
        ncrs: db.nonconformances,
      }, db.shipments);
      if (!built.ok) throw new DemoHttp(403, built.error);
      const file = renderReport(built.document, query.format ?? 'pdf');
      const sentTo = deliveryAddress(user.email);
      const mail = reportMessage(built.document, file.filename, sentTo);
      let binary = '';
      const chunk = 0x8000;
      for (let index = 0; index < file.bytes.length; index += chunk) {
        binary += String.fromCharCode(...file.bytes.subarray(index, index + chunk));
      }
      return json(200, {
        sentTo,
        filename: file.filename,
        contentType: file.contentType,
        subject: mail.subject,
        text: mail.text,
        message: `Email sent to ${sentTo} with ${file.filename}`,
        base64: btoa(binary),
      });
    })();
  }
  if (method === 'GET' && path === '/api/assistant/status') {
    const found = companyById(user.companyId ?? CO_MULL);
    return json(200, { engine: 'demo', enabled: db.assistantEnabled !== false, label: db.assistantName ?? found?.assistantName ?? 'Ask' });
  }
  if ((method === 'POST' && path === '/api/assistant/ask') || (method === 'POST' && path === '/api/assistant/confirm-action')) {
    const assistantName = db.assistantName ?? companyById(user.companyId ?? CO_MULL)?.assistantName ?? 'Ask';
    if (db.assistantEnabled === false) throw new DemoHttp(403, `${assistantName} is turned off for this company.`);
    if (!allows(demoAccess(db, user).assistant, 'use')) throw new DemoHttp(403, `You do not have access to ${assistantName}.`);
    if (path === '/api/assistant/confirm-action') {
      const id = String(body.actionId ?? '');
      const pending = db.pendingActions?.[id];
      if (!pending) throw new DemoHttp(404, 'That action is no longer waiting.');
      const snapshot = demoSnapshot(db, user, view);
      const action = validateAction(pending, snapshot);
      if (!action) throw new DemoHttp(403, 'You do not have permission to confirm that change.');
      const schedule = db.scheduleTasks ?? (JSON.parse(JSON.stringify(db.companyId === 'co-demo' ? DEMO_SCHEDULE : SEED_SCHEDULE)) as typeof SEED_SCHEDULE);
      const applied = applyAssistantAction(action, { deliveries: db.shipments, schedule });
      db.shipments = db.shipments.map((row) => {
        const next = applied.deliveries.find((item) => item.id === row.id);
        return next ? { ...row, status: next.status } : row;
      });
      db.scheduleTasks = applied.schedule;
      delete db.pendingActions?.[id];
      pushAudit(db, { actorId: user.id, actorName: user.name, role: view, action: 'assistant.action', target: action.kind, ip: 'demo', device: 'demo', userAgent: 'demo', outcome: 'ok', jobNumber: action.payload.jobNumber ?? '', detail: action.summary });
      return json(200, { ok: true, summary: action.summary });
    }
    const question = String(body.question ?? '').trim();
    if (question.length < 2) throw new DemoHttp(400, 'Ask a question.');
    const snapshot = demoSnapshot(db, user, view);
    const result = answerFromSnapshot(question, snapshot);
    if (result.action) {
      db.pendingActions ??= {};
      db.pendingActions[result.action.id] = result.action;
    }
    pushAudit(db, { actorId: user.id, actorName: user.name, role: view, action: 'assistant.ask', target: 'assistant', ip: 'demo', device: 'demo', userAgent: 'demo', outcome: 'ok', jobNumber: '', detail: question.slice(0, 180) });
    return json(200, { ...result, demo: true, engine: 'demo', prompts: quickPrompts(snapshot) });
  }
  if (method === 'POST' && path === '/api/assistant') {
    const assistantName = companyById(user.companyId ?? CO_MULL)?.assistantName ?? 'Ask';
    if (!allows(demoAccess(db, user).assistant, 'use')) throw new DemoHttp(403, `You do not have access to ${assistantName}.`);
    const question = String(body.question ?? '').trim();
    if (question.length < 2) throw new DemoHttp(400, 'Ask a question.');
    if (db.assistantEnabled === false) throw new DemoHttp(403, `${assistantName} is turned off for this company.`);
    const snapshot = demoSnapshot(db, user, view);
    const result = answerFromSnapshot(question, snapshot);
    if (result.action) {
      db.pendingActions ??= {};
      db.pendingActions[result.action.id] = result.action;
    }
    pushAudit(db, { actorId: user.id, actorName: user.name, role: view, action: 'assistant.ask', target: 'assistant', ip: 'demo', device: 'demo', userAgent: 'demo', outcome: 'ok', jobNumber: '', detail: question.slice(0, 180) });
    return json(200, { ...result, demo: true, engine: 'demo', note: 'Demo local engine' });
  }
  if (method === 'GET' && path === '/api/assistant/log') {
    if (user.role !== 'admin' || view !== 'admin') throw new DemoHttp(403, 'You do not have access to that.');
    return json(200, { questions: [] });
  }
  if (!allows(demoAccess(db, user).job_hours, 'view')) throw new DemoHttp(403, 'You do not have access to job hours.');
  const from = url.searchParams.get('from') || undefined;
  const to = url.searchParams.get('to') || undefined;
  const lines = hourLines(db);
  if (method === 'GET' && path === '/api/job-hours') {
    const jobs = visibleBudgets(user, view, db).map((budget) => presentJob(jobSnapshot(budget, lines, from, to), view));
    return json(200, { jobs, view });
  }
  const detail = path.match(/^\/api\/job-hours\/([^/]+)$/);
  if (detail && method === 'GET') {
    const job = decodeURIComponent(detail[1]);
    const budget = visibleBudgets(user, view, db).find((item) => item.jobNumber === job);
    if (!budget) throw new DemoHttp(404, 'That job is not on your list.');
    const end = to || localISODate(new Date());
    const snap = jobSnapshot(budget, lines, from, end);
    return json(200, {
      job: presentJob(snap, view),
      people: byPerson(lines, job, from, end),
      weeks: byWeek(lines, job, from, end),
      pacePerWeek: pacePerWeek(snap.allotted, lines, job, end),
    });
  }
  if (detail && method === 'PUT') {
    if (!canEditHoursBudget(view)) throw new DemoHttp(403, 'You do not have access to that.');
    const job = decodeURIComponent(detail[1]);
    const budget = visibleBudgets(user, view, db).find((item) => item.jobNumber === job);
    if (!budget) throw new DemoHttp(404, 'That job is not on your list.');
    if (view === 'projectManager' && budget.pmUserId !== user.id) throw new DemoHttp(403, 'You do not have access to that.');
    const fieldHours = Number(body.fieldHours);
    const shopHours = Number(body.shopHours);
    if (!Number.isFinite(fieldHours) || !Number.isFinite(shopHours) || fieldHours < 0 || shopHours < 0) {
      throw new DemoHttp(400, 'Enter field and shop hours.');
    }
    budget.fieldHours = fieldHours;
    budget.shopHours = shopHours;
    return json(200, { ok: true, alerts: checkDemoHours(db) });
  }
  throw new DemoHttp(404, 'Not found.');
}

function ensureWorkmax(db: DemoDb) {
  db.workmaxTime = db.workmaxTime ?? [];
  db.workmaxTm = db.workmaxTm ?? [];
  db.workmaxInjuries = db.workmaxInjuries ?? [];
  db.workmaxEmployees = db.workmaxEmployees ?? [];
}

function applyPull(db: DemoDb, pull: Awaited<ReturnType<DemoWorkMaxAdapter['pull']>>) {
  ensureWorkmax(db);
  db.workmaxTime = mergeById(db.workmaxTime ?? [], pull.timeEntries);
  db.workmaxTm = mergeById(db.workmaxTm ?? [], pull.tmTickets);
  db.workmaxInjuries = mergeById(db.workmaxInjuries ?? [], pull.injuries);
  db.workmaxEmployees = mergeById(db.workmaxEmployees ?? [], pull.employees);
  db.workmaxSyncedAt = new Date().toISOString();
}

function routeWorkmax(db: DemoDb, method: string, path: string, url: URL, body: Record<string, unknown>, token?: string | null): DemoResult {
  const user = requireUser(token);
  const view = activeView(user);
  ensureWorkmax(db);
  if (method === 'GET' && path === '/api/integrations/workmax/status') {
    if (user.role !== 'admin' || view !== 'admin') throw new DemoHttp(403, 'You do not have access to that.');
    return json(200, {
      connected: false,
      adapter: 'demo',
      lastSync: db.workmaxSyncedAt ?? null,
      counts: { time: db.workmaxTime?.length ?? 0, tm: db.workmaxTm?.length ?? 0, injuries: db.workmaxInjuries?.length ?? 0, employees: db.workmaxEmployees?.length ?? 0 },
    });
  }
  if (method === 'POST' && path === '/api/integrations/workmax/sync') {
    if (user.role !== 'admin' || view !== 'admin') throw new DemoHttp(403, 'You do not have access to that.');
    return json(200, { pending: true });
  }
  if (method === 'POST' && path === '/api/integrations/workmax/import') {
    if (user.role !== 'admin') throw new DemoHttp(403, 'You do not have access to that.');
    const kind = String(body.kind ?? 'time') as 'time' | 'tm' | 'injury' | 'employee';
    applyPull(db, parseWorkMaxCsv(kind, String(body.csv ?? '')));
    return json(200, { ok: true, lastSync: db.workmaxSyncedAt });
  }
  if (method === 'GET' && path === '/api/integrations/workmax/tm') {
    if (!canSeeTm(view)) throw new DemoHttp(403, 'You do not have access to that.');
    const job = url.searchParams.get('job') ?? '';
    return json(200, { tickets: (db.workmaxTm ?? []).filter((row) => !job || row.jobNumber === job) });
  }
  if (method === 'GET' && path === '/api/integrations/workmax/injuries') {
    if (!canSeeInjury(view)) throw new DemoHttp(403, 'You do not have access to that.');
    return json(200, { injuries: db.workmaxInjuries ?? [] });
  }
  if (method === 'GET' && path === '/api/integrations/workmax/employees') {
    const show = canSeeOnboarding(view);
    return json(200, {
      employees: (db.workmaxEmployees ?? []).map((row) => ({
        ...row,
        email: show ? row.email : '',
        onboardingStatus: show ? row.onboardingStatus : null,
      })),
    });
  }
  throw new DemoHttp(404, 'Not found.');
}

async function routeDemoBackups(db: DemoDb, method: string, path: string, body: Record<string, unknown>, token?: string | null): Promise<DemoResult> {
  const user = requireUser(token);
  if (user.role !== 'admin' || activeView(user) !== 'admin') throw new DemoHttp(403, 'Backups are for this company admin.');
  const company = companyById(db.companyId ?? CO_MULL);
  const settings = readBackupSettings(db.backupSettings ?? DEFAULT_BACKUP_SETTINGS);
  if (method === 'GET' && path === '/api/backups/settings') return json(200, { settings, backupDir: false });
  if (method === 'PUT' && path === '/api/backups/settings') {
    db.backupSettings = readBackupSettings(body);
    pushAudit(db, { actorId: user.id, actorName: user.name, role: 'admin', action: 'backup.settings', target: db.companyId ?? CO_MULL, ip: 'demo', device: 'demo', userAgent: 'demo', outcome: 'ok', jobNumber: '', detail: 'Backup settings saved' });
    return json(200, { settings: db.backupSettings });
  }
  if (method === 'GET' && path === '/api/backups/history') return json(200, { runs: db.backupRuns ?? [] });
  if (method === 'POST' && path === '/api/backups/verify') {
    const snapshot = body.snapshot ?? body;
    const result = verifySnapshot(snapshot);
    if (result.ok && snapshot && typeof snapshot === 'object' && 'companyId' in snapshot && String((snapshot as { companyId: string }).companyId) !== (db.companyId ?? CO_MULL)) {
      throw new DemoHttp(403, 'That snapshot belongs to another company.');
    }
    return json(200, result);
  }
  if ((method === 'GET' && path === '/api/backups/export') || (method === 'POST' && path === '/api/backups/run')) {
    if (!db.scheduleTasks) db.scheduleTasks = JSON.parse(JSON.stringify(db.companyId === 'co-demo' ? DEMO_SCHEDULE : SEED_SCHEDULE));
    const built = await buildBackupZip({
      companyId: db.companyId ?? CO_MULL,
      companySlug: companySlug(company?.shortName ?? 'company'),
      companyName: company?.shortName ?? 'Company',
      generatedAt: new Date().toISOString(),
      deliveries: db.shipments.map((row) => ({ id: row.id, jobNumber: row.jobNumber, jobName: row.jobName, loadNumber: row.loadNumber, pieces: row.pieces, shipDate: row.shipDate, status: row.status, trailer: row.trailer ?? '', shipper: row.shipper ?? '', truckType: row.truckType ?? '', deliveryTime: row.deliveryTime ?? '', deliveryAddress: row.deliveryAddress ?? '', siteContacts: row.siteContacts ?? '', pmName: row.pmName ?? '', notes: row.notes ?? '' })),
      schedule: (db.scheduleTasks ?? []).map((task) => ({ id: task.id, wbs: task.wbs, level: task.level, jobNumber: task.jobNumber, task: task.task, tons: task.tons ?? '', assignedTo: task.assignedTo, predecessors: task.predecessors, startDate: task.startDate, endDate: task.endDate, category: task.category, percentDone: task.percentDone, priority: task.priority, notes: task.notes, Hidden: task.hidden ? 'yes' : 'no' })),
      jobs: db.sites.map((site) => ({ id: site.id, jobNumber: site.jobNumber, name: site.name, active: true, siteAddress: site.siteAddress ?? '' })),
      dailyReports: (db.companyId === 'co-demo' ? [] : SEED_DAILY).map((row) => ({ id: row.id, jobNumber: row.jobNumber, reportDate: row.reportDate, foremanName: row.foremanName, workCompleted: row.workCompleted, delays: row.delays, notes: row.notes })),
      jhas: db.jhas.map((row) => ({ id: row.id, jobNumber: row.jobNumber, jobName: row.jobName, title: row.title, jhaDate: row.jhaDate, ppe: row.ppe, source: row.source })),
      certifications: (db.companyId === 'co-demo' ? [] : SEED_CERTS).map((row) => ({ id: row.id, personName: row.personName, type: row.type, otherLabel: row.otherLabel, issuedOn: row.issuedOn, expiresOn: row.expiresOn })),
      nonconformances: db.nonconformances.map((row) => ({ id: row.id, jobNumber: row.jobNumber, jobName: row.jobName, description: row.description, reportedBy: row.reportedBy, reportedAt: row.reportedAt, occurredIn: row.occurredIn, correctiveAction: row.correctiveAction, improvementNote: row.improvementNote, closedAt: row.closedAt })),
      employees: usersForCompany(db.companyId ?? CO_MULL).map((person) => publicEmployee({ id: person.id, email: person.email, name: person.name, role: person.role, phone: person.phone, title: person.title, department: person.department })),
    });
    if (method === 'POST') {
      const run = { id: `backup-${(db.backupRuns?.length ?? 0) + 1}`, createdAt: new Date().toISOString(), trigger: 'Manual', counts: built.counts, sizeBytes: built.bytes.length, sha256: built.sha256, status: 'ok', filename: built.filename };
      db.backupRuns = [run, ...(db.backupRuns ?? [])].slice(0, 30);
      pushAudit(db, { actorId: user.id, actorName: user.name, role: 'admin', action: 'backup.run', target: built.filename, ip: 'demo', device: 'demo', userAgent: 'demo', outcome: 'ok', jobNumber: '', detail: `Manual backup ${built.sha256.slice(0, 12)}` });
      return json(200, { run, filename: built.filename, contentType: 'application/zip', base64: bytesToBase64(built.bytes) });
    }
    pushAudit(db, { actorId: user.id, actorName: user.name, role: 'admin', action: 'backup.export', target: built.filename, ip: 'demo', device: 'demo', userAgent: 'demo', outcome: 'ok', jobNumber: '', detail: `Downloaded backup ${built.sha256.slice(0, 12)}` });
    return json(200, { filename: built.filename, contentType: 'application/zip', base64: bytesToBase64(built.bytes), sha256: built.sha256, counts: built.counts, sizeBytes: built.bytes.length });
  }
  throw new DemoHttp(404, 'That backup route is not available.');
}

function dispatch(db: DemoDb, method: string, url: URL, options: DemoOptions): DemoResult | Promise<DemoResult> {
  bindLive(db);
  const path = url.pathname;
  const body = (options.body ?? {}) as Record<string, unknown>;
  try {
    const delivery = routeDemoDeliveries(db, method, path, url, body, options.token, requireUser);
    if (delivery) return delivery;
    const schedule = routeDemoSchedule(db, method, path, body, options.token, requireUser, url.searchParams.get('format') ?? '');
    if (schedule) return schedule;
    const imported = routeDemoImport(db, method, path, body, options.token, requireUser);
    if (imported) return imported;
    const lifts = routeDemoLiftPlans(method, path, url.searchParams, body, options.token, requireUser);
    if (lifts) return lifts;
    if (path.startsWith('/api/admin/users/') && path.endsWith('/reset-password') && method === 'POST') {
      const actor = requireUser(options.token);
      if (actor.role !== 'admin' || activeView(actor) !== 'admin') throw new DemoHttp(403, 'You do not have access to that.');
      const password = String(body.password ?? '').trim();
      if (password.length < 10) throw new DemoHttp(400, 'Use a password of at least 10 characters.');
      const id = decodeURIComponent(path.split('/')[4] ?? '');
      const person = findTenantUser(id);
      if (!person || person.companyId !== (actor.companyId ?? CO_MULL)) throw new DemoHttp(404, 'Person not found.');
      db.passwordOverrides = { ...(db.passwordOverrides ?? {}), [id]: password };
      pushAudit(db, { actorId: actor.id, actorName: actor.name, role: 'admin', action: 'auth.password_reset', target: id, ip: 'demo', device: 'demo', userAgent: 'demo', outcome: 'ok', jobNumber: '', detail: 'Password reset' });
      return json(200, { ok: true });
    }
    if (method === 'POST' && path === '/api/auth/change-password') {
      const actor = requireUser(options.token);
      const currentPassword = String(body.currentPassword ?? '');
      const newPassword = String(body.newPassword ?? '').trim();
      if (newPassword.length < 10) throw new DemoHttp(400, 'Use a password of at least 10 characters.');
      const expected = db.passwordOverrides?.[actor.id] || DEMO_PASSWORD;
      if (currentPassword !== expected) throw new DemoHttp(401, 'The current password is not right.');
      db.passwordOverrides = { ...(db.passwordOverrides ?? {}), [actor.id]: newPassword };
      pushAudit(db, { actorId: actor.id, actorName: actor.name, role: actor.role, action: 'auth.password_changed', target: actor.id, ip: 'demo', device: 'demo', userAgent: 'demo', outcome: 'ok', jobNumber: '', detail: 'Password changed' });
      return json(200, { ok: true });
    }
    if (path === '/api/me/permissions' || path.startsWith('/api/admin/permissions')) {
      const user = requireUser(options.token);
      const result = routeDemoPermissions(db, method, path, body, user);
      if (result) {
        if (result.status === 200 && method === 'PUT') {
          pushAudit(db, { actorId: user.id, actorName: user.name, role: user.role, action: path.includes('/users/') ? 'permission.user' : 'permission.role', target: path.split('/').pop() ?? '', ip: 'local', device: 'Web', userAgent: '', outcome: 'ok', jobNumber: '', detail: 'Permissions saved' });
        }
        return result;
      }
    }
  } catch (error) {
    if (error instanceof DemoDeliveryHttp) throw new DemoHttp(error.status, error.message);
    if (error instanceof DemoScheduleHttp) throw new DemoHttp(error.status, error.message);
    if (error instanceof DemoImportHttp) throw new DemoHttp(error.status, error.message);
    if (error instanceof DemoLiftHttp) throw new DemoHttp(error.status, error.message);
    throw error;
  }
  if (path.startsWith('/api/backups')) return routeDemoBackups(db, method, path, body, options.token);
  if (method === 'GET' && path === '/api/shop/receipts') {
    const user = requireUser(options.token);
    const view = activeView(user);
    if (view === 'worker' || view === 'safetyCoordinator') throw new DemoHttp(403, 'You do not have access to that.');
    return json(200, { receipts: db.shopReceipts ?? [] });
  }
  const receiptMatch = path.match(/^\/api\/shop\/receipts\/([^/]+)$/);
  if (receiptMatch && method === 'PUT') {
    const user = requireUser(options.token);
    const view = activeView(user);
    if (view !== 'shop' && view !== 'admin' && view !== 'fieldSuperintendent' && view !== 'projectManager') {
      throw new DemoHttp(403, 'You do not have access to that.');
    }
    const receipt = (db.shopReceipts ?? []).find((item) => item.id === decodeURIComponent(receiptMatch[1]));
    if (!receipt) throw new DemoHttp(404, 'Delivery not found.');
    const status = String(body.status ?? '');
    if (!['expected', 'received', 'partial', 'issue'].includes(status)) throw new DemoHttp(400, 'Pick a status.');
    receipt.status = status as typeof receipt.status;
    if (status === 'received' || status === 'partial') receipt.receivedOn = localISODate(new Date());
    return json(200, { receipt });
  }

  if (path.startsWith('/api/integrations/workmax')) {
    if (method === 'POST' && path === '/api/integrations/workmax/sync') {
      const user = requireUser(options.token);
      if (user.role !== 'admin') throw new DemoHttp(403, 'You do not have access to that.');
      return (async () => {
        applyPull(db, await new DemoWorkMaxAdapter().pull());
        return json(200, { lastSync: db.workmaxSyncedAt, source: 'workmax' });
      })();
    }
    return routeWorkmax(db, method, path, url, body, options.token);
  }

  if (method === 'POST' && path === '/api/companies/lookup') {
    const company = companyByCode(String(body.code ?? ''));
    if (!company) throw new DemoHttp(401, 'That access code is not right.');
    return json(200, { company });
  }
  if (method === 'GET' && path === '/api/company') {
    const user = requireUser(options.token);
    const found = companyById(user.companyId ?? CO_MULL);
    if (!found) throw new DemoHttp(404, 'Company not found.');
    return json(200, { company: { ...found, assistantName: db.assistantName ?? found.assistantName, assistantEnabled: db.assistantEnabled !== false, assistantInstructions: db.assistantInstructions ?? '', features: { ...found.features, schedule: found.features.schedule !== false }, delivery: db.deliverySettings ?? defaultDeliverySettings(found.shortName) } });
  }
  if (method === 'PUT' && path === '/api/company') {
    const user = requireUser(options.token);
    if (user.role !== 'admin' || activeView(user) !== 'admin') throw new DemoHttp(403, 'You do not have access to that.');
    assertDemoStepUp(options.token, user, options.stepUpPin ?? String(body.stepUpPin ?? ''));
    const current = companyById(user.companyId ?? CO_MULL);
    if (!current) throw new DemoHttp(404, 'Company not found.');
    const delivery = readDeliverySettings(body.delivery, String(body.shortName ?? current.shortName));
    db.deliverySettings = delivery;
    db.assistantEnabled = body.assistantEnabled !== false;
    db.assistantInstructions = String(body.assistantInstructions ?? '').slice(0, 500);
    if (typeof body.assistantName === 'string' && body.assistantName.trim()) db.assistantName = body.assistantName.trim().slice(0, 40);
    const next = { ...current, ...body, id: current.id, code: current.code, assistantName: db.assistantName ?? current.assistantName, assistantEnabled: db.assistantEnabled, assistantInstructions: db.assistantInstructions, features: { ...current.features, ...(body.features as object) }, delivery };
    return json(200, { company: next });
  }
  if (method === 'POST' && path === '/api/auth/role-directory') {
    const company = companyByCode(String(body.code ?? ''));
    if (!company) throw new DemoHttp(401, 'That access code is not right.');
    const people = usersForCompany(company.id).map((person) => publicUser(person));
    return json(200, {
      roles: VIEW_ROLES.map((role) => ({
        id: role.id,
        label: role.label,
        hint: role.hint,
        people: people.filter((person) => holds(person, role.id)).map((person) => ({ id: person.id, name: person.name })),
      })),
    });
  }

  if (method === 'POST' && path === '/api/auth/pin') {
    const userId = String(body.userId ?? '');
    const pin = String(body.pin ?? '');
    const view = String(body.view ?? '') as ViewRole;
    const limited = demoLimit('account', `pin:${userId || 'unknown'}`);
    if (!limited.allowed) throw new DemoHttp(429, 'Too many requests. Try again shortly.');
    const user = findTenantUser(userId);
    const companyId = user?.companyId ?? 'unknown';
    const key = `pin:${userId || 'missing'}`;
    const existing = db.lockouts?.[key];
    if (existing?.lockedUntil && existing.lockedUntil > Date.now()) throw new DemoHttp(401, lockMessage(existing.lockedUntil, 'America/New_York'));
    const code = String(body.code ?? '');
    const expected = pinOverrides.get(userId) ?? DEMO_PIN;
    const ok = Boolean(user) && (!code || companyByCode(code)?.id === user?.companyId) && pin === expected;
    if (!ok) {
      const failed = noteFailure(existing ?? null, Date.now());
      db.lockouts![key] = failed.state;
      pushAudit(db, { companyId, actorId: userId, actorName: '', role: '', action: 'auth.login', target: userId, ip: 'local', device: 'Web', userAgent: '', outcome: 'denied', jobNumber: '', detail: failed.locked ? 'PIN lockout' : 'PIN rejected' });
      throw new DemoHttp(401, failed.locked && failed.state.lockedUntil ? lockMessage(failed.state.lockedUntil, 'America/New_York') : GENERIC_AUTH_ERROR);
    }
    const person = publicUser(user!);
    if (!holds(person, view)) throw new DemoHttp(403, 'That person does not hold this role.');
    db.lockouts![key] = clearLock(existing ?? null);
    const sessionId = `s-${(db.sessions?.length ?? 0) + 1}`;
    const now = Date.now();
    db.sessions!.unshift({ id: sessionId, userId: user!.id, device: 'Web', ip: 'local', createdAt: now, lastSeen: now, lastAuth: now, revoked: false });
    pushAudit(db, { companyId, actorId: user!.id, actorName: user!.name, role: user!.role, action: 'auth.login', target: user!.id, ip: 'local', device: 'Web', userAgent: '', outcome: 'ok', jobNumber: '', detail: 'PIN sign-in' });
    return json(200, { token: `demo.${user!.id}.${sessionId}`, refreshToken: `refresh.${sessionId}`, user: person, view });
  }

  if (method === 'POST' && path === '/api/me/pin') {
    const user = requireUser(options.token);
    const pin = String(body.pin ?? '');
    if (!/^\d{4}$/.test(pin)) throw new DemoHttp(400, 'Use a 4-digit PIN.');
    pinOverrides.set(user.id, pin);
    pinTries.delete(user.id);
    return json(200, { ok: true });
  }

  if (method === 'POST' && path === '/api/auth/login') {
    const email = String(body.email ?? '').trim().toLowerCase();
    const password = String(body.password ?? '');
    const limited = demoLimit('account', email || 'unknown');
    if (!limited.allowed) throw new DemoHttp(429, 'Too many requests. Try again shortly.');
    const user = findTenantUserByEmail(email);
    const companyId = user?.companyId ?? db.companyId ?? 'unknown';
    const existing = db.lockouts?.[email];
    if (existing?.lockedUntil && existing.lockedUntil > Date.now()) throw new DemoHttp(401, lockMessage(existing.lockedUntil, 'America/New_York'));
    const expected = (user && db.passwordOverrides?.[user.id]) || DEMO_PASSWORD;
    if (!user || password !== expected) {
      const failed = noteFailure(existing ?? null, Date.now());
      db.lockouts![email || 'missing'] = failed.state;
      pushAudit(db, { companyId, actorId: user?.id ?? '', actorName: '', role: '', action: 'auth.login', target: email, ip: 'local', device: 'Web', userAgent: '', outcome: 'denied', jobNumber: '', detail: failed.locked ? 'Password lockout' : 'Password rejected' });
      throw new DemoHttp(401, failed.locked && failed.state.lockedUntil ? lockMessage(failed.state.lockedUntil, 'America/New_York') : GENERIC_AUTH_ERROR);
    }
    db.lockouts![email] = clearLock(existing ?? null);
    const sessionId = `s-${(db.sessions?.length ?? 0) + 1}`;
    const now = Date.now();
    db.sessions!.unshift({ id: sessionId, userId: user.id, device: deviceName('demo'), ip: 'local', createdAt: now, lastSeen: now, lastAuth: now, revoked: false });
    pushAudit(db, { companyId, actorId: user.id, actorName: user.name, role: user.role, action: 'auth.login', target: user.id, ip: 'local', device: 'Web', userAgent: '', outcome: 'ok', jobNumber: '', detail: 'Password sign-in' });
    const company = companyById(user.companyId ?? CO_MULL);
    const pairingToken = `pair.${user.id}.${sessionId}`;
    db.pairings = [...(db.pairings ?? []).filter((item) => item.token !== pairingToken), { token: pairingToken, userId: user.id, revoked: false }];
    pushAudit(db, { companyId, actorId: user.id, actorName: user.name, role: user.role, action: 'device.pair', target: user.id, ip: 'local', device: 'Web', userAgent: '', outcome: 'ok', jobNumber: '', detail: 'Device linked' });
    return json(200, { token: `demo.${user.id}.${sessionId}`, refreshToken: `refresh.${sessionId}`, user: publicUser(user), pairingToken, company });
  }

  if (method === 'GET' && path === '/api/auth/pairing') {
    const token = url.searchParams.get('token') ?? '';
    const pairing = (db.pairings ?? []).find((item) => item.token === token && !item.revoked);
    if (!pairing) throw new DemoHttp(401, 'This device is not linked.');
    const user = findTenantUser(pairing.userId);
    const company = companyById(user?.companyId ?? db.companyId ?? CO_MULL);
    if (!user || !company) throw new DemoHttp(401, 'This device is not linked.');
    return json(200, { company, userId: user.id, name: user.name });
  }

  if (method === 'POST' && path === '/api/auth/unlink') {
    const token = String(body.pairingToken ?? '');
    const pairing = (db.pairings ?? []).find((item) => item.token === token);
    if (pairing) pairing.revoked = true;
    pushAudit(db, { actorId: pairing?.userId ?? '', actorName: '', role: '', action: 'device.unlink', target: pairing?.userId ?? '', ip: 'local', device: 'Web', userAgent: '', outcome: 'ok', jobNumber: '', detail: 'Device unlinked' });
    return json(200, { ok: true });
  }

  if (method === 'POST' && path === '/api/auth/microsoft/demo') {
    const email = String(body.email ?? '').trim().toLowerCase();
    const user = findTenantUserByEmail(email);
    if (!user) throw new DemoHttp(401, GENERIC_AUTH_ERROR);
    const person = publicUser(user);
    const office = person.role === 'admin' || person.role === 'pm' || person.projectManager || person.fieldSuperintendent || person.safetyCoordinator;
    if (!office) throw new DemoHttp(403, 'Microsoft sign-in is for office roles.');
    const sessionId = `s-${(db.sessions?.length ?? 0) + 1}`;
    const now = Date.now();
    db.sessions!.unshift({ id: sessionId, userId: user.id, device: 'Web', ip: 'local', createdAt: now, lastSeen: now, lastAuth: now, revoked: false });
    const pairingToken = `pair.${user.id}.${sessionId}`;
    db.pairings = [...(db.pairings ?? []), { token: pairingToken, userId: user.id, revoked: false }];
    pushAudit(db, { actorId: user.id, actorName: user.name, role: user.role, action: 'auth.microsoft', target: user.id, ip: 'local', device: 'Web', userAgent: '', outcome: 'ok', jobNumber: '', detail: 'Demo Microsoft sign-in' });
    return json(200, { token: `demo.${user.id}.${sessionId}`, user: person, pairingToken, company: companyById(user.companyId ?? CO_MULL) });
  }

  if (method === 'GET' && path === '/api/me') {
    return json(200, { user: requireUser(options.token) });
  }

  if (method === 'GET' && path === '/api/admin/activity') {
    const user = requireUser(options.token);
    if (activeView(user) !== 'admin') throw new DemoHttp(403, 'You do not have access to that.');
    const events = filterAudit(db.audit ?? [], {
      person: url.searchParams.get('person') ?? '',
      action: url.searchParams.get('action') ?? '',
      from: url.searchParams.get('from') ?? '',
      to: url.searchParams.get('to') ?? '',
      job: url.searchParams.get('job') ?? '',
      q: url.searchParams.get('q') ?? '',
    });
    return json(200, { events, alerts: events.filter((event) => event.action === 'security.alert').slice(0, 8) });
  }

  if (method === 'POST' && path === '/api/admin/unlock') {
    const user = requireUser(options.token);
    if (activeView(user) !== 'admin') throw new DemoHttp(403, 'You do not have access to that.');
    const account = String(body.account ?? '').trim().toLowerCase();
    db.lockouts![account] = clearLock(db.lockouts?.[account] ?? null);
    db.lockouts![`pin:${account}`] = clearLock(db.lockouts?.[`pin:${account}`] ?? null);
    pushAudit(db, { actorId: user.id, actorName: user.name, role: user.role, action: 'auth.unlock', target: account, ip: 'local', device: 'Web', userAgent: '', outcome: 'ok', jobNumber: '', detail: 'Account unlocked' });
    return json(200, { ok: true });
  }

  const personSessions = path.match(/^\/api\/people\/([^/]+)\/sessions$/);
  if (personSessions && method === 'GET') {
    const user = requireUser(options.token);
    if (activeView(user) !== 'admin') throw new DemoHttp(403, 'You do not have access to that.');
    const id = decodeURIComponent(personSessions[1]);
    return json(200, { sessions: (db.sessions ?? []).filter((item) => item.userId === id) });
  }
  const revokeAll = path.match(/^\/api\/people\/([^/]+)\/sessions\/revoke-all$/);
  if (revokeAll && method === 'POST') {
    const user = requireUser(options.token);
    if (activeView(user) !== 'admin') throw new DemoHttp(403, 'You do not have access to that.');
    const id = decodeURIComponent(revokeAll[1]);
    for (const session of db.sessions ?? []) if (session.userId === id) session.revoked = true;
    for (const pairing of db.pairings ?? []) if (pairing.userId === id) pairing.revoked = true;
    pushAudit(db, { actorId: user.id, actorName: user.name, role: user.role, action: 'session.revoke', target: id, ip: 'local', device: 'Web', userAgent: '', outcome: 'ok', jobNumber: '', detail: 'Admin signed out every session and unlinked devices' });
    return json(200, { ok: true });
  }
  if (method === 'POST' && path === '/api/me/sessions/revoke-all') {
    const user = requireUser(options.token);
    for (const session of db.sessions ?? []) if (session.userId === user.id) session.revoked = true;
    return json(200, { ok: true });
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
    const alerts = nextStatus === 'approved' || nextStatus === 'draft' ? checkDemoHours(db) : [];
    return json(200, { week: toWeek(next), alerts });
  }

  const pinReset = path.match(/^\/api\/people\/([^/]+)\/pin$/);
  if (pinReset && method === 'POST') {
    const user = requireUser(options.token);
    if (user.role !== 'admin' || activeView(user) !== 'admin') throw new DemoHttp(403, 'You do not have access to that.');
    assertDemoStepUp(options.token, user, options.stepUpPin ?? String(body.stepUpPin ?? ''));
    const pin = String(body.pin ?? '');
    if (!/^\d{4}$/.test(pin)) throw new DemoHttp(400, 'Use a 4-digit PIN.');
    const id = decodeURIComponent(pinReset[1]);
    if (!SEED_USERS.some((person) => person.id === id)) throw new DemoHttp(404, 'Person not found.');
    pinOverrides.set(id, pin);
    pinTries.delete(id);
    return json(200, { ok: true });
  }

  if (path.startsWith('/api/office/') || path.startsWith('/api/job-hours') || path === '/api/assistant' || path === '/api/assistant/ask' || path === '/api/assistant/confirm-action' || path === '/api/assistant/status' || path === '/api/assistant/export' || path === '/api/assistant/log' || path === '/api/reports/job-hour-alerts' || path === '/api/notifications' || path.startsWith('/api/notifications/') || path === '/api/demo/log-hours') {
    return routeOffice(db, method, path, url, body, options.token);
  }

  try {
    const extra = routeField(db, method, url, body, options.token) ?? routeReport(db, method, url, body, options.token);
    if (extra) {
      if (method === 'POST' && path === '/api/daily-reports') {
        const alerts = checkDemoHours(db);
        return { status: extra.status, json: { ...(extra.json as object), alerts } };
      }
      return { status: extra.status, json: extra.json };
    }
  } catch (error) {
    if (error instanceof FieldHttp) throw new DemoHttp(error.status, error.message);
    throw error;
  }

  const roleMatch = path.match(/^\/api\/people\/([^/]+)\/role$/);
  if (roleMatch && method === 'PUT') {
    const user = requireUser(options.token);
    if (user.role !== 'admin') throw new DemoHttp(403, 'You do not have access to that.');
    const id = decodeURIComponent(roleMatch[1]);
    const target = findTenantUser(id);
    if (!target || target.companyId !== (user.companyId ?? CO_MULL)) throw new DemoHttp(404, 'Person not found.');
    if (target.role === 'admin' && String(body.role ?? '') !== 'admin') {
      const admins = usersForCompany(user.companyId ?? CO_MULL).filter((person) => person.role === 'admin');
      if (admins.length <= 1) throw new DemoHttp(400, 'The last admin cannot be removed.');
    }
    return json(200, { ok: true });
  }

  throw new DemoHttp(404, 'Not found.');
}

function asDemoError(error: unknown): DemoResult | null {
  if (error instanceof DemoHttp) {
    return {
      status: error.status,
      json: {
        error: error.message,
        ...(error.details?.length ? { errors: error.details } : {}),
      },
    };
  }
  return null;
}

export function handleDemo(path: string, options: DemoOptions = {}): DemoResult | Promise<DemoResult> {
  const url = new URL(path, 'https://demo.invalid');
  const method = (options.method ?? 'GET').toUpperCase();
  const body = (options.body ?? {}) as Record<string, unknown>;
  let companyId = CO_MULL;
  if (options.token?.startsWith('demo.')) {
    companyId = findTenantUser(demoParts(options.token).id)?.companyId ?? CO_MULL;
  } else if (body.code) {
    companyId = companyByCode(String(body.code))?.id ?? CO_MULL;
  } else if (body.email) {
    companyId = findTenantUserByEmail(String(body.email).trim().toLowerCase())?.companyId ?? CO_MULL;
  }
  const db = load(companyId);
  hydrateFlags(db);
  try {
    const result = dispatch(db, method, url, options);
    if (result instanceof Promise) {
      return result
        .then((value) => {
          save(db);
          return value;
        })
        .catch((error: unknown) => {
          save(db);
          const mapped = asDemoError(error);
          if (mapped) return mapped;
          throw error;
        });
    }
    save(db);
    return result;
  } catch (error) {
    save(db);
    const mapped = asDemoError(error);
    if (mapped) return mapped;
    throw error;
  }
}
