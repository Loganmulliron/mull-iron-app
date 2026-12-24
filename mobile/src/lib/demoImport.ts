import { DEFAULT_CATEGORIES, recalculateSchedule, renumberWbs, type ScheduleHoliday, type ScheduleTask } from '../../../shared/schedule';
import { decodeImportBytes, previewSpreadsheet, type ImportPreview } from '../../../shared/spreadsheetImport';
import type { Shipment } from '../../../shared/fieldOps';
import type { JobBudget } from '../../../shared/jobHours';
import type { JobSite } from '../../../content/types';
import type { User } from './domain';

type DemoDb = {
  companyId?: string;
  sites: JobSite[];
  budgets?: JobBudget[];
  shipments: Shipment[];
  scheduleTasks?: ScheduleTask[];
  scheduleHolidays?: ScheduleHoliday[];
  seq: number;
};

type Result = { status: number; json?: unknown };

export class DemoImportHttp extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const PREVIEWS = new Map<string, { companyId: string; userId: string; expiresAt: number; filename: string; preview: ImportPreview }>();

type DemoSnapshot = {
  sites: JobSite[];
  budgets: JobBudget[];
  shipments: Shipment[];
  scheduleTasks: ScheduleTask[];
};

type DemoHistory = {
  id: string;
  companyId: string;
  actorId: string;
  actorName: string;
  createdAt: string;
  action: 'import' | 'clear';
  kind: 'schedule' | 'deliveries' | 'jobs' | 'all';
  filename: string;
  summary: string;
  snapshot: DemoSnapshot;
  undoneAt: string | null;
};

const HISTORY = new Map<string, DemoHistory[]>();

function cloneSnapshot(db: DemoDb): DemoSnapshot {
  return {
    sites: structuredClone(db.sites),
    budgets: structuredClone(db.budgets ?? []),
    shipments: structuredClone(db.shipments),
    scheduleTasks: structuredClone(db.scheduleTasks ?? []),
  };
}

function remember(companyId: string, row: DemoHistory) {
  const next = [row, ...(HISTORY.get(companyId) ?? [])].slice(0, 10);
  HISTORY.set(companyId, next);
  return row.id;
}

export function routeDemoImport(
  db: DemoDb,
  method: string,
  path: string,
  body: Record<string, unknown>,
  token: string | null | undefined,
  requireUser: (token: string | null | undefined) => User,
): Result | null {
  const undoMatch = path.match(/^\/api\/import\/undo\/([^/]+)$/);
  if (path !== '/api/import/preview' && path !== '/api/import/apply' && path !== '/api/import/history' && path !== '/api/import/clear' && !undoMatch) return null;
  const user = requireUser(token);
  if (user.role !== 'admin') throw new DemoImportHttp(403, 'You do not have access to that.');
  const companyId = user.companyId ?? db.companyId ?? 'co-mull';

  if (method === 'POST' && path === '/api/import/preview') {
    const filename = String(body.filename ?? '');
    const contentBase64 = String(body.contentBase64 ?? '');
    if (!filename || !contentBase64) throw new DemoImportHttp(400, 'Send a file name and the file contents.');
    const preview = previewSpreadsheet(decodeImportBytes(contentBase64), filename, {
      kind: body.kind === 'deliveries' || body.kind === 'schedule' ? body.kind : 'auto',
      skipHiddenRows: body.skipHiddenRows !== false && body.skipHiddenRows !== 'false' && body.skipHiddenRows !== 0,
      categories: DEFAULT_CATEGORIES,
    });
    const previewId = `imp-${Date.now()}-${Math.random().toString(16).slice(2)}`;
    PREVIEWS.set(previewId, { companyId, userId: user.id, expiresAt: Date.now() + 15 * 60 * 1000, filename, preview });
    return { status: 200, json: { previewId, ...preview } };
  }

  if (method === 'POST' && path === '/api/import/apply') {
    const previewId = String(body.previewId ?? '');
    const mode = body.mode === 'replace' ? 'replace' : 'merge';
    const stored = PREVIEWS.get(previewId);
    if (!stored || stored.expiresAt <= Date.now()) throw new DemoImportHttp(400, 'That preview expired. Upload the file again.');
    if (stored.companyId !== companyId || stored.userId !== user.id) throw new DemoImportHttp(403, 'You do not have access to that.');
    PREVIEWS.delete(previewId);
    const payload = stored.preview.parsedPayload;
    const snapshot = cloneSnapshot(db);
    if (!db.budgets) db.budgets = [];
    let importedJobs = 0;
    for (const job of payload.jobs) {
      if (!db.sites.some((site) => site.jobNumber === job.jobNumber)) {
        db.sites.push({
          id: `site-${job.jobNumber}`,
          name: job.jobName,
          jobNumber: job.jobNumber,
          active: true,
          siteAddress: '',
          gateGps: '',
          hospital: '',
          trauma: '',
          aed: '',
          kit: '',
          eyewash: '',
          coolingShelter: '',
          firstAiders: '',
          foreman: job.foreman,
          safetyMgr: '',
          gcContact: '',
          steward: '',
          companyOffice: '',
          rescue: '',
        });
      }
      const budget = db.budgets.find((row) => row.jobNumber === job.jobNumber);
      if (!budget) {
        db.budgets.push({ jobNumber: job.jobNumber, jobName: job.jobName, fieldHours: 0, shopHours: 0, pmUserId: null });
      } else budget.jobName = job.jobName;
      importedJobs += 1;
    }
    let importedDeliveries = 0;
    let importedScheduleRows = 0;
    if (stored.preview.detectedType === 'deliveries') {
      if (mode === 'replace') db.shipments = [];
      for (const row of payload.deliveries) {
        const existing = mode === 'merge' ? db.shipments.find((item) => item.jobNumber === row.jobNumber && item.loadNumber === row.loadNumber) : undefined;
        if (existing) Object.assign(existing, { ...row, truck: row.trailer, shipTime: row.deliveryTime, source: 'import' });
        else {
          db.seq += 1;
          db.shipments.unshift({
            id: `load-${db.seq}`,
            ...row,
            truck: row.trailer,
            shipTime: row.deliveryTime,
            driver: '',
            deliveryNote: '',
            deliveryPhoto: null,
            deliveredAt: null,
            deliveredBy: null,
            source: 'import',
            history: [],
          });
        }
        importedDeliveries += 1;
      }
    } else {
      const importedJobsSet = new Set(payload.schedule.map((task) => task.jobNumber));
      const kept = mode === 'replace' ? [] : (db.scheduleTasks ?? []).filter((task) => !importedJobsSet.has(task.jobNumber));
      const imported = payload.schedule.map((task, index) => ({ ...task, id: `imp-${Date.now()}-${index}` }));
      const maxJob = kept.filter((task) => task.level === 1).reduce((max, task) => Math.max(max, Number(String(task.wbs).split('.')[0]) || 0), 0);
      const jobs = [...new Set(imported.map((task) => task.jobNumber))];
      const numbered: ScheduleTask[] = [];
      jobs.forEach((jobNumber, jobIndex) => {
        const wbs = maxJob + jobIndex + 1;
        const rows = imported.filter((task) => task.jobNumber === jobNumber);
        const summary = rows.find((task) => task.level === 1);
        const kids = rows.filter((task) => task.level === 2);
        if (summary) numbered.push({ ...summary, wbs: String(wbs), level: 1 });
        kids.forEach((task, index) => numbered.push({ ...task, wbs: `${wbs}.${index + 1}`, level: 2 }));
      });
      const importedRows = mode === 'replace' ? renumberWbs(imported) : numbered;
      const next = recalculateSchedule(importedRows, db.scheduleHolidays ?? []);
      const importedReady = next.ok ? next.tasks : importedRows;
      db.scheduleTasks = mode === 'replace' ? importedReady : [...kept, ...importedReady];
      importedScheduleRows = imported.length;
    }
    const summary = `${mode}: ${importedJobs} jobs, ${importedDeliveries} deliveries, ${importedScheduleRows} schedule rows`;
    const historyId = remember(companyId, {
      id: `hist-${Date.now()}-${Math.random().toString(16).slice(2)}`,
      companyId,
      actorId: user.id,
      actorName: user.name,
      createdAt: new Date().toISOString(),
      action: 'import',
      kind: stored.preview.detectedType,
      filename: stored.filename,
      summary,
      snapshot,
      undoneAt: null,
    });
    return { status: 200, json: { importedJobs, importedDeliveries, importedScheduleRows, mode, historyId } };
  }

  if (method === 'GET' && path === '/api/import/history') {
    const history = (HISTORY.get(companyId) ?? []).map(({ snapshot: _snapshot, companyId: _companyId, ...row }) => row);
    return { status: 200, json: { history } };
  }

  if (method === 'POST' && undoMatch) {
    const id = decodeURIComponent(undoMatch[1] ?? '');
    const rows = HISTORY.get(companyId) ?? [];
    const item = rows.find((row) => row.id === id);
    if (!item) throw new DemoImportHttp(404, 'That import history item was not found.');
    if (item.undoneAt) throw new DemoImportHttp(400, 'That import was already undone.');
    db.sites = structuredClone(item.snapshot.sites);
    db.budgets = structuredClone(item.snapshot.budgets);
    db.shipments = structuredClone(item.snapshot.shipments);
    db.scheduleTasks = structuredClone(item.snapshot.scheduleTasks);
    item.undoneAt = new Date().toISOString();
    return { status: 200, json: { ok: true, id, undoneAt: item.undoneAt } };
  }

  if (method === 'POST' && path === '/api/import/clear') {
    const target = body.target;
    if (target !== 'schedule' && target !== 'deliveries' && target !== 'jobs' && target !== 'all') {
      throw new DemoImportHttp(400, 'Choose schedule, deliveries, jobs, or all.');
    }
    const snapshot = cloneSnapshot(db);
    if (target === 'schedule' || target === 'all') db.scheduleTasks = [];
    if (target === 'deliveries' || target === 'all') db.shipments = [];
    if (target === 'jobs' || target === 'all') {
      db.sites = [];
      db.budgets = [];
    }
    const alsoSchedule = target === 'jobs' && body.alsoSchedule === true;
    if (alsoSchedule) db.scheduleTasks = [];
    const summary = target === 'all' ? 'Cleared schedule, deliveries, and jobs' : alsoSchedule ? 'Cleared jobs and schedule' : `Cleared ${target}`;
    const historyId = remember(companyId, {
      id: `hist-${Date.now()}-${Math.random().toString(16).slice(2)}`,
      companyId,
      actorId: user.id,
      actorName: user.name,
      createdAt: new Date().toISOString(),
      action: 'clear',
      kind: target,
      filename: '',
      summary,
      snapshot,
      undoneAt: null,
    });
    return { status: 200, json: { ok: true, target, historyId } };
  }

  throw new DemoImportHttp(404, 'Not found.');
}
