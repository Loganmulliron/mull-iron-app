import { randomUUID } from 'node:crypto';
import type { Express, Request } from 'express';
import { companyById, MULL_COMPANY } from '../../shared/company';
import { readDeliverySettings, TRUCK_TYPES } from '../../shared/delivery';
import {
  canonicalCategory,
  DEFAULT_CATEGORIES,
  readScheduleCategories,
  recalculateSchedule,
  renumberWbs,
  type ScheduleCategory,
  type ScheduleHoliday,
  type ScheduleTask,
} from '../../shared/schedule';
import {
  decodeImportBytes,
  previewSpreadsheet,
  type ImportKind,
  type ImportPayload,
  type ImportPreview,
} from '../../shared/spreadsheetImport';
import { SEED_HOLIDAYS, SEED_SCHEDULE, DEMO_SCHEDULE } from '../../content/scheduleSeed';
import type { User } from '../../shared/types';
import { clientIp, deviceName, writeAudit } from './security';
import type { Database } from './db';
import { HttpError } from './http';
import { viewFrom } from './hoursRoutes';

type Auth = { requireUser(req: Request): Promise<User> };

type StoredPreview = {
  previewId: string;
  companyId: string;
  userId: string;
  expiresAt: number;
  preview: ImportPreview;
};

const PREVIEWS = new Map<string, StoredPreview>();
const TTL_MS = 15 * 60 * 1000;
const MAX_BYTES = 10 * 1024 * 1024;

function sweepPreviews() {
  const now = Date.now();
  for (const [id, row] of PREVIEWS) {
    if (row.expiresAt <= now) PREVIEWS.delete(id);
  }
}

function readKind(value: unknown): ImportKind {
  return value === 'deliveries' || value === 'schedule' ? value : 'auto';
}

function readSkipHiddenRows(value: unknown): boolean {
  return value !== false && value !== 'false' && value !== 0;
}

function numberImportedWbs(kept: ScheduleTask[], imported: ScheduleTask[]): ScheduleTask[] {
  const maxJob = kept
    .filter((task) => task.level === 1)
    .reduce((max, task) => Math.max(max, Number(String(task.wbs).split('.')[0]) || 0), 0);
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
  return numbered;
}

export function mountImportRoutes(app: Express, db: Database, rawDb: Database, auth: Auth) {
  async function requireAdmin(req: Request): Promise<User> {
    const user = await auth.requireUser(req);
    if (viewFrom(req, user) !== 'admin' && user.role !== 'admin') {
      throw new HttpError(403, 'You do not have access to that.');
    }
    if (user.role !== 'admin') throw new HttpError(403, 'You do not have access to that.');
    return user;
  }

  async function companyCategories(user: User): Promise<ScheduleCategory[]> {
    const companyId = user.companyId ?? MULL_COMPANY.id;
    const rows = await db.query('SELECT categories_json FROM schedule_books WHERE company_id = $1', [companyId]);
    if (!rows[0]) return DEFAULT_CATEGORIES;
    return readScheduleCategories(JSON.parse(String(rows[0].categories_json || '[]')));
  }

  async function deliverySettings(user: User) {
    const company = companyById(user.companyId ?? '') ?? MULL_COMPANY;
    const rows = await rawDb.query('SELECT delivery_json, short_name FROM companies WHERE id = $1', [user.companyId ?? company.id]);
    return readDeliverySettings(JSON.parse(String(rows[0]?.delivery_json || '{}')), String(rows[0]?.short_name || company.shortName));
  }

  async function ensureBook(user: User): Promise<{ tasks: ScheduleTask[]; holidays: ScheduleHoliday[]; categories: ScheduleCategory[] }> {
    const companyId = user.companyId ?? MULL_COMPANY.id;
    const rows = await db.query('SELECT tasks_json, holidays_json, categories_json FROM schedule_books WHERE company_id = $1', [companyId]);
    if (!rows[0]) {
      const tasks = companyId === 'co-demo' ? DEMO_SCHEDULE : SEED_SCHEDULE;
      await db.query(
        'INSERT INTO schedule_books (company_id, tasks_json, holidays_json, categories_json) VALUES ($1,$2,$3,$4)',
        [companyId, JSON.stringify(tasks), JSON.stringify(SEED_HOLIDAYS), JSON.stringify(DEFAULT_CATEGORIES)],
      );
      return { tasks, holidays: SEED_HOLIDAYS, categories: DEFAULT_CATEGORIES };
    }
    const categories = readScheduleCategories(JSON.parse(String(rows[0].categories_json || '[]')));
    const tasks = (JSON.parse(String(rows[0].tasks_json)) as ScheduleTask[]).map((task) => ({
      ...task,
      category: canonicalCategory(task.category, categories),
    }));
    return { tasks, holidays: JSON.parse(String(rows[0].holidays_json)), categories };
  }

  async function upsertJobs(jobs: ImportPayload['jobs']): Promise<number> {
    let imported = 0;
    for (const job of jobs) {
      const jobNumber = job.jobNumber.trim();
      const jobName = (job.jobName || `Job ${jobNumber}`).slice(0, 120);
      if (!jobNumber) continue;
      const site = await db.query('SELECT id, name FROM job_sites WHERE job_number = $1', [jobNumber]);
      if (!site[0]) {
        try {
          await db.query(
            `INSERT INTO job_sites (id, name, job_number, active, foreman) VALUES ($1,$2,$3,TRUE,$4)`,
            [randomUUID(), jobName, jobNumber, job.foreman.slice(0, 80)],
          );
        } catch (error) {
          if ((error as { code?: string }).code !== '23505') throw error;
        }
      } else if (jobName && String(site[0].name) !== jobName) {
        await db.query('UPDATE job_sites SET name = $1, active = TRUE WHERE job_number = $2', [jobName, jobNumber]);
      }
      const budget = await db.query('SELECT job_number, job_name FROM job_budgets WHERE job_number = $1', [jobNumber]);
      if (!budget[0]) {
        try {
          await db.query(
            'INSERT INTO job_budgets (job_number, job_name, field_hours, shop_hours, pm_user_id) VALUES ($1,$2,0,0,NULL)',
            [jobNumber, jobName],
          );
          imported += 1;
        } catch (error) {
          if ((error as { code?: string }).code !== '23505') throw error;
        }
      } else {
        if (jobName) await db.query('UPDATE job_budgets SET job_name = $1 WHERE job_number = $2', [jobName, jobNumber]);
        imported += 1;
      }
    }
    return imported;
  }

  async function applyDeliveries(payload: ImportPayload, mode: 'merge' | 'replace'): Promise<number> {
    if (mode === 'replace') await db.query('DELETE FROM shipments');
    let count = 0;
    for (const row of payload.deliveries) {
      const truckType = (TRUCK_TYPES as readonly string[]).includes(row.truckType) ? row.truckType : (row.truckType || 'Trailer');
      const existing = mode === 'merge'
        ? await db.query('SELECT id FROM shipments WHERE job_number = $1 AND load_number = $2', [row.jobNumber, row.loadNumber])
        : [];
      if (existing[0]) {
        await db.query(
          `UPDATE shipments SET job_name=$1, truck=$2, trailer=$2, status=$3, shipper=$4, truck_type=$5, ship_date=$6, ship_time=$7, delivery_time=$7, delivery_address=$8, site_contacts=$9, site_contact_phones=$10, pm_name=$11, pieces=$12, notes=$13, weight_lb=$14, source='import' WHERE id=$15`,
          [row.jobName, row.trailer, row.status, row.shipper, truckType, row.shipDate, row.deliveryTime, row.deliveryAddress, row.siteContacts, row.siteContactPhones, row.pmName, row.pieces, row.notes, row.weightLb ?? null, existing[0].id],
        );
      } else {
        await db.query(
          `INSERT INTO shipments (id, job_number, job_name, load_number, pieces, truck, trailer, driver, ship_date, ship_time, delivery_time, status, delivery_note, source, shipper, truck_type, delivery_address, site_contacts, site_contact_phones, pm_name, notes, weight_lb, history_json)
           VALUES ($1,$2,$3,$4,$5,$6,$6,'',$7,$8,$8,$9,'','import',$10,$11,$12,$13,$14,$15,$16,$17,'[]')`,
          [randomUUID(), row.jobNumber, row.jobName, row.loadNumber, row.pieces, row.trailer, row.shipDate, row.deliveryTime, row.status, row.shipper, truckType, row.deliveryAddress, row.siteContacts, row.siteContactPhones, row.pmName, row.notes, row.weightLb ?? null],
        );
      }
      count += 1;
    }
    return count;
  }

  async function applySchedule(user: User, payload: ImportPayload, mode: 'merge' | 'replace'): Promise<number> {
    const book = await ensureBook(user);
    const imported = payload.schedule.map((task) => ({
      ...task,
      id: randomUUID(),
      category: canonicalCategory(task.category, book.categories),
    }));
    const importedJobs = new Set(imported.map((task) => task.jobNumber));
    const kept = mode === 'replace' ? [] : book.tasks.filter((task) => !importedJobs.has(task.jobNumber));
    const importedRows = mode === 'replace' ? renumberWbs(imported) : numberImportedWbs(kept, imported);
    const next = recalculateSchedule(importedRows, book.holidays);
    const importedReady = next.ok ? next.tasks : importedRows;
    const tasks = mode === 'replace' ? importedReady : [...kept, ...importedReady];
    await db.query(
      'UPDATE schedule_books SET tasks_json = $1, holidays_json = $2 WHERE company_id = $3',
      [JSON.stringify(tasks), JSON.stringify(book.holidays), user.companyId ?? MULL_COMPANY.id],
    );
    return imported.length;
  }

  app.post('/api/import/preview', async (req, res) => {
    const user = await requireAdmin(req);
    sweepPreviews();
    const filename = String(req.body?.filename ?? '').trim();
    const contentBase64 = String(req.body?.contentBase64 ?? '');
    if (!filename || !contentBase64) throw new HttpError(400, 'Send a file name and the file contents.');
    if (!/\.(xlsx|csv)$/i.test(filename)) throw new HttpError(400, 'Upload an .xlsx or .csv file.');
    let bytes: Uint8Array;
    try {
      bytes = decodeImportBytes(contentBase64);
    } catch {
      throw new HttpError(400, 'The file could not be read.');
    }
    if (!bytes.length) throw new HttpError(400, 'The file is empty.');
    if (bytes.length > MAX_BYTES) throw new HttpError(400, 'The file is larger than 10 MB.');
    let preview: ImportPreview;
    try {
      preview = previewSpreadsheet(bytes, filename, {
        kind: readKind(req.body?.kind),
        skipHiddenRows: readSkipHiddenRows(req.body?.skipHiddenRows),
        categories: await companyCategories(user),
        deliverySettings: await deliverySettings(user),
      });
    } catch (error) {
      const detail = error instanceof Error ? error.message : 'unknown error';
      console.error(`Import preview failed for ${filename}: ${detail}`);
      throw new HttpError(400, 'That spreadsheet could not be read. Check that it is a valid .xlsx or .csv file and try again.');
    }
    const previewId = randomUUID();
    PREVIEWS.set(previewId, {
      previewId,
      companyId: user.companyId ?? MULL_COMPANY.id,
      userId: user.id,
      expiresAt: Date.now() + TTL_MS,
      preview,
    });
    res.json({ previewId, ...preview });
  });

  app.post('/api/import/apply', async (req, res) => {
    const user = await requireAdmin(req);
    sweepPreviews();
    const previewId = String(req.body?.previewId ?? '').trim();
    const mode = req.body?.mode === 'replace' ? 'replace' : 'merge';
    const stored = PREVIEWS.get(previewId);
    if (!stored || stored.expiresAt <= Date.now()) throw new HttpError(400, 'That preview expired. Upload the file again.');
    if (stored.companyId !== (user.companyId ?? MULL_COMPANY.id) || stored.userId !== user.id) {
      throw new HttpError(403, 'You do not have access to that.');
    }
    PREVIEWS.delete(previewId);
    const payload = stored.preview.parsedPayload;
    const importedJobs = await upsertJobs(payload.jobs);
    let importedDeliveries = 0;
    let importedScheduleRows = 0;
    if (stored.preview.detectedType === 'deliveries') importedDeliveries = await applyDeliveries(payload, mode);
    else importedScheduleRows = await applySchedule(user, payload, mode);
    await writeAudit({
      companyId: user.companyId ?? MULL_COMPANY.id,
      actorId: user.id,
      actorName: user.name,
      role: user.role,
      action: 'import.applied',
      target: stored.preview.detectedType,
      ip: clientIp(req),
      device: deviceName(String(req.headers['user-agent'] ?? '')),
      userAgent: String(req.headers['user-agent'] ?? ''),
      outcome: 'ok',
      jobNumber: '',
      detail: `${mode}: ${importedJobs} jobs, ${importedDeliveries} deliveries, ${importedScheduleRows} schedule rows`,
    });
    res.json({ importedJobs, importedDeliveries, importedScheduleRows, mode });
  });
}
