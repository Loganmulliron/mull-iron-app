import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import type { Express, Request } from 'express';
import { DEMO_SCHEDULE, SEED_SCHEDULE } from '../../content/scheduleSeed';
import {
  buildBackupZip,
  bytesToBase64,
  companySlug,
  DEFAULT_BACKUP_SETTINGS,
  publicEmployee,
  readBackupSettings,
  verifySnapshot,
  type BackupSettings,
  type BackupSource,
} from '../../shared/backupBundle';
import { companyById, MULL_COMPANY } from '../../shared/company';
import type { ScheduleTask } from '../../shared/schedule';
import type { User } from '../../shared/types';
import type { Database } from './db';
import { HttpError } from './http';
import { viewFrom } from './hoursRoutes';
import { clientIp, deviceName, writeAudit } from './security';

type Auth = { requireUser(req: Request): Promise<User> };

function requireAdmin(req: Request, user: User) {
  if (user.role !== 'admin' || viewFrom(req, user) !== 'admin') throw new HttpError(403, 'Backups are for this company admin.');
}

async function readOps(db: Database, kind: string): Promise<Record<string, unknown>[]> {
  const rows = await db.query('SELECT payload FROM ops_records WHERE kind = $1', [kind]);
  return rows.map((row) => JSON.parse(String(row.payload)) as Record<string, unknown>);
}

export async function loadBackupSource(db: Database, companyId: string): Promise<BackupSource> {
  const company = companyById(companyId) ?? MULL_COMPANY;
  const named = await db.query('SELECT short_name, display_name FROM companies WHERE id = $1', [companyId]);
  const companyName = String(named[0]?.short_name || company.shortName);
  const deliveries = await db.query('SELECT id, job_number, job_name, load_number, pieces, ship_date, status, trailer, shipper, truck_type, delivery_time, delivery_address, site_contacts, pm_name, notes FROM shipments ORDER BY ship_date, load_number');
  const jobs = await db.query('SELECT id, job_number, name, active, site_address FROM job_sites ORDER BY job_number');
  const jhas = await db.query('SELECT id, job_number, job_name, title, jha_date, ppe, source FROM jhas ORDER BY jha_date');
  const ncrs = await db.query('SELECT id, job_number, job_name, description, reported_by, reported_at, occurred_in, corrective_action, improvement_note, closed_at FROM nonconformances ORDER BY reported_at');
  const employees = await db.query('SELECT id, email, name, role, phone, title, department, active, safety_coordinator, field_superintendent, project_manager FROM users ORDER BY name');
  const books = await db.query('SELECT tasks_json FROM schedule_books WHERE company_id = $1', [companyId]);
  const tasks = books[0] ? JSON.parse(String(books[0].tasks_json)) as ScheduleTask[] : (companyId === 'co-demo' ? DEMO_SCHEDULE : SEED_SCHEDULE);
  const dailies = await readOps(db, 'daily');
  const certs = await readOps(db, 'cert');
  return {
    companyId,
    companySlug: companySlug(companyName),
    companyName,
    generatedAt: new Date().toISOString(),
    deliveries: deliveries.map((row) => ({
      id: row.id, jobNumber: row.job_number, jobName: row.job_name, loadNumber: row.load_number, pieces: row.pieces, shipDate: row.ship_date, status: row.status, trailer: row.trailer, shipper: row.shipper, truckType: row.truck_type, deliveryTime: row.delivery_time, deliveryAddress: row.delivery_address, siteContacts: row.site_contacts, pmName: row.pm_name, notes: row.notes,
    })),
    schedule: tasks.map((task) => ({
      id: task.id, wbs: task.wbs, level: task.level, jobNumber: task.jobNumber, task: task.task, tons: task.tons ?? '', assignedTo: task.assignedTo, predecessors: task.predecessors, startDate: task.startDate, endDate: task.endDate, category: task.category, percentDone: task.percentDone, priority: task.priority, notes: task.notes, Hidden: task.hidden ? 'yes' : 'no',
    })),
    jobs: jobs.map((row) => ({ id: row.id, jobNumber: row.job_number, name: row.name, active: row.active, siteAddress: row.site_address })),
    dailyReports: dailies.map((row) => ({ id: row.id, jobNumber: row.jobNumber, reportDate: row.reportDate, foremanName: row.foremanName, workCompleted: row.workCompleted, delays: row.delays, notes: row.notes })),
    jhas: jhas.map((row) => ({ id: row.id, jobNumber: row.job_number, jobName: row.job_name, title: row.title, jhaDate: row.jha_date, ppe: row.ppe, source: row.source })),
    certifications: certs.map((row) => ({ id: row.id, personName: row.personName, type: row.type, otherLabel: row.otherLabel, issuedOn: row.issuedOn, expiresOn: row.expiresOn })),
    nonconformances: ncrs.map((row) => ({ id: row.id, jobNumber: row.job_number, jobName: row.job_name, description: row.description, reportedBy: row.reported_by, reportedAt: row.reported_at, occurredIn: row.occurred_in, correctiveAction: row.corrective_action, improvementNote: row.improvement_note, closedAt: row.closed_at })),
    employees: employees.map((row) => publicEmployee({
      id: row.id, email: row.email, name: row.name, role: row.role, phone: row.phone, title: row.title, department: row.department, active: row.active, safetyCoordinator: row.safety_coordinator, fieldSuperintendent: row.field_superintendent, projectManager: row.project_manager,
    })),
  };
}

async function settingsFor(db: Database, companyId: string): Promise<BackupSettings> {
  const rows = await db.query('SELECT enabled, nightly_time, retention_days, destination FROM backup_settings WHERE company_id = $1', [companyId]);
  if (!rows[0]) return { ...DEFAULT_BACKUP_SETTINGS };
  return readBackupSettings({
    enabled: rows[0].enabled === true || rows[0].enabled === 't',
    nightlyTime: rows[0].nightly_time,
    retentionDays: rows[0].retention_days,
    destination: rows[0].destination,
  });
}

async function recordRun(db: Database, companyId: string, trigger: 'Manual' | 'Nightly', built: Awaited<ReturnType<typeof buildBackupZip>>) {
  const settings = await settingsFor(db, companyId);
  const id = randomUUID();
  const createdAt = new Date().toISOString();
  await db.query(
    'INSERT INTO backup_runs (id, company_id, created_at, trigger, row_counts_json, size_bytes, sha256, status, filename) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)',
    [id, companyId, createdAt, trigger, JSON.stringify(built.counts), built.bytes.length, built.sha256, 'ok', built.filename],
  );
  const cutoff = new Date(Date.now() - settings.retentionDays * 86_400_000).toISOString();
  await db.query('DELETE FROM backup_runs WHERE company_id = $1 AND created_at < $2', [companyId, cutoff]);
  const dir = String(process.env.BACKUP_DIR ?? '').trim();
  if (dir) {
    await mkdir(dir, { recursive: true });
    await writeFile(join(dir, `${companyId}-${built.filename}`), built.bytes);
  }
  return { id, createdAt, trigger, counts: built.counts, sizeBytes: built.bytes.length, sha256: built.sha256, status: 'ok', filename: built.filename };
}

export async function runCompanyBackup(db: Database, companyId: string, trigger: 'Manual' | 'Nightly') {
  const built = await buildBackupZip(await loadBackupSource(db, companyId));
  const run = await recordRun(db, companyId, trigger, built);
  return { built, run };
}

export function startBackupScheduler(db: Database) {
  if (process.env.NODE_ENV !== 'production') return;
  let lastKey = '';
  setInterval(() => {
    void (async () => {
      const companies = await db.query('SELECT company_id, nightly_time FROM backup_settings WHERE enabled = TRUE');
      const now = new Date();
      const stamp = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      const day = now.toISOString().slice(0, 10);
      for (const row of companies) {
        if (String(row.nightly_time) !== stamp) continue;
        const key = `${row.company_id}:${day}:${stamp}`;
        if (key === lastKey) continue;
        lastKey = key;
        await runCompanyBackup(db, String(row.company_id), 'Nightly');
      }
    })().catch((error) => console.error('Nightly backup failed', error));
  }, 30_000).unref?.();
}

export function mountBackupRoutes(app: Express, db: Database, auth: Auth) {
  app.get('/api/backups/export', async (req, res) => {
    const user = await auth.requireUser(req);
    requireAdmin(req, user);
    const companyId = user.companyId ?? MULL_COMPANY.id;
    const built = await buildBackupZip(await loadBackupSource(db, companyId));
    await writeAudit({ companyId, actorId: user.id, actorName: user.name, role: 'admin', action: 'backup.export', target: built.filename, ip: clientIp(req), device: deviceName(String(req.headers['user-agent'] ?? '')), userAgent: String(req.headers['user-agent'] ?? ''), outcome: 'ok', jobNumber: '', detail: `Downloaded backup ${built.sha256.slice(0, 12)}` });
    res.json({ filename: built.filename, contentType: 'application/zip', base64: bytesToBase64(built.bytes), sha256: built.sha256, counts: built.counts, sizeBytes: built.bytes.length });
  });

  app.get('/api/backups/settings', async (req, res) => {
    const user = await auth.requireUser(req);
    requireAdmin(req, user);
    res.json({ settings: await settingsFor(db, user.companyId ?? MULL_COMPANY.id), backupDir: Boolean(String(process.env.BACKUP_DIR ?? '').trim()) });
  });

  app.put('/api/backups/settings', async (req, res) => {
    const user = await auth.requireUser(req);
    requireAdmin(req, user);
    const companyId = user.companyId ?? MULL_COMPANY.id;
    const settings = readBackupSettings(req.body ?? {});
    await db.query(
      `INSERT INTO backup_settings (company_id, enabled, nightly_time, retention_days, destination) VALUES ($1,$2,$3,$4,$5)
       ON CONFLICT (company_id) DO UPDATE SET enabled = EXCLUDED.enabled, nightly_time = EXCLUDED.nightly_time, retention_days = EXCLUDED.retention_days, destination = EXCLUDED.destination`,
      [companyId, settings.enabled, settings.nightlyTime, settings.retentionDays, settings.destination],
    );
    await writeAudit({ companyId, actorId: user.id, actorName: user.name, role: 'admin', action: 'backup.settings', target: companyId, ip: clientIp(req), device: deviceName(String(req.headers['user-agent'] ?? '')), userAgent: String(req.headers['user-agent'] ?? ''), outcome: 'ok', jobNumber: '', detail: 'Backup settings saved' });
    res.json({ settings });
  });

  app.get('/api/backups/history', async (req, res) => {
    const user = await auth.requireUser(req);
    requireAdmin(req, user);
    const rows = await db.query('SELECT id, created_at, trigger, row_counts_json, size_bytes, sha256, status, filename FROM backup_runs WHERE company_id = $1 ORDER BY created_at DESC LIMIT 30', [user.companyId ?? MULL_COMPANY.id]);
    res.json({
      runs: rows.map((row) => ({
        id: row.id,
        createdAt: row.created_at,
        trigger: row.trigger,
        counts: JSON.parse(String(row.row_counts_json || '{}')),
        sizeBytes: Number(row.size_bytes),
        sha256: row.sha256,
        status: row.status,
        filename: row.filename,
      })),
    });
  });

  app.post('/api/backups/run', async (req, res) => {
    const user = await auth.requireUser(req);
    requireAdmin(req, user);
    const companyId = user.companyId ?? MULL_COMPANY.id;
    const { built, run } = await runCompanyBackup(db, companyId, 'Manual');
    await writeAudit({ companyId, actorId: user.id, actorName: user.name, role: 'admin', action: 'backup.run', target: built.filename, ip: clientIp(req), device: deviceName(String(req.headers['user-agent'] ?? '')), userAgent: String(req.headers['user-agent'] ?? ''), outcome: 'ok', jobNumber: '', detail: `Manual backup ${built.sha256.slice(0, 12)}` });
    res.json({ run, filename: built.filename, contentType: 'application/zip', base64: bytesToBase64(built.bytes) });
  });

  app.post('/api/backups/verify', async (req, res) => {
    const user = await auth.requireUser(req);
    requireAdmin(req, user);
    const snapshot = req.body?.snapshot ?? req.body;
    const result = verifySnapshot(snapshot);
    if (result.ok && snapshot && typeof snapshot === 'object' && 'companyId' in snapshot && String((snapshot as { companyId: string }).companyId) !== (user.companyId ?? MULL_COMPANY.id)) {
      throw new HttpError(403, 'That snapshot belongs to another company.');
    }
    res.json(result);
  });
}
