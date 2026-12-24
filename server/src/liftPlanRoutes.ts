import { randomUUID } from 'node:crypto';
import type { Express, Request } from 'express';
import {
  canReviewLiftPlans,
  canUseLiftPlans,
  computeLiftPlan,
  readLiftPlanConfig,
  type LiftPlanStatus,
} from '../../shared/liftPlan';
import type { User } from '../../shared/types';
import { clientIp, deviceName, writeAudit } from './security';
import type { Database } from './db';
import { HttpError } from './http';
import { viewFrom } from './hoursRoutes';
import { MULL_COMPANY } from '../../shared/company';

type Auth = { requireUser(req: Request): Promise<User> };

const STATUSES: LiftPlanStatus[] = ['draft', 'submitted', 'approved', 'revision_requested'];
const LIFT_ALERT = 9101;

function companyIdOf(user: User): string {
  return user.companyId ?? MULL_COMPANY.id;
}

function readStatus(value: unknown, fallback: LiftPlanStatus = 'draft'): LiftPlanStatus {
  return STATUSES.includes(value as LiftPlanStatus) ? (value as LiftPlanStatus) : fallback;
}

function mapPlan(row: Record<string, unknown>, full: boolean) {
  const base = {
    id: String(row.id),
    jobNumber: String(row.job_number),
    title: String(row.title),
    status: String(row.status),
    createdBy: String(row.created_by),
    createdByName: String(row.created_by_name ?? ''),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
    reviewedBy: row.reviewed_by ? String(row.reviewed_by) : null,
    reviewedByName: row.reviewed_by_name ? String(row.reviewed_by_name) : null,
    reviewedAt: row.reviewed_at ? String(row.reviewed_at) : null,
    reviewNotes: String(row.review_notes ?? ''),
  };
  if (!full) return base;
  return {
    ...base,
    config: JSON.parse(String(row.config_json || '{}')),
    calcs: JSON.parse(String(row.calcs_json || '{}')),
    snapshots: JSON.parse(String(row.snapshots_json || '{}')),
  };
}

export function mountLiftPlanRoutes(app: Express, db: Database, auth: Auth) {
  async function requireLiftUser(req: Request): Promise<{ user: User; view: string }> {
    const user = await auth.requireUser(req);
    const view = viewFrom(req, user);
    if (!canUseLiftPlans(view) && user.role !== 'admin' && user.safetyCoordinator !== true) {
      throw new HttpError(403, 'You do not have access to that.');
    }
    return { user, view };
  }

  async function loadPlan(id: string, companyId: string) {
    const rows = await db.query('SELECT * FROM crane_lift_plans WHERE id = $1 AND company_id = $2', [id, companyId]);
    if (!rows[0]) throw new HttpError(404, 'That lift plan was not found.');
    return rows[0];
  }

  async function notifySafety(companyId: string, jobNumber: string, title: string, planId: string) {
    const people = await db.query(
      `SELECT id FROM users WHERE company_id = $1 AND active = TRUE AND (safety_coordinator = TRUE OR role = 'admin')`,
      [companyId],
    );
    const coordinators = people.filter((row) => true);
    const now = new Date().toISOString();
    const body = `Lift plan "${title}" for job ${jobNumber} is ready for safety review.`;
    for (const person of coordinators) {
      await db.query(
        `INSERT INTO notifications (id, user_id, job_number, threshold, title, body, created_at, subject, html, text_body, sent_to)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
        [randomUUID(), String(person.id), jobNumber, LIFT_ALERT, 'Lift plan submitted', body, now, 'Lift plan submitted', `<p>${body}</p>`, body, ''],
      );
    }
    return planId;
  }

  app.get('/api/lift-plans', async (req, res) => {
    const { user } = await requireLiftUser(req);
    const jobNumber = String(req.query.jobNumber ?? '').trim();
    const rows = jobNumber
      ? await db.query('SELECT * FROM crane_lift_plans WHERE company_id = $1 AND job_number = $2 ORDER BY updated_at DESC', [companyIdOf(user), jobNumber])
      : await db.query('SELECT * FROM crane_lift_plans WHERE company_id = $1 ORDER BY updated_at DESC', [companyIdOf(user)]);
    res.json({ plans: rows.map((row) => mapPlan(row, false)) });
  });

  app.get('/api/lift-plans/:id', async (req, res) => {
    const { user } = await requireLiftUser(req);
    const row = await loadPlan(String(req.params.id), companyIdOf(user));
    res.json({ plan: mapPlan(row, true) });
  });

  app.post('/api/lift-plans', async (req, res) => {
    const { user } = await requireLiftUser(req);
    const jobNumber = String(req.body?.jobNumber ?? '').trim();
    const title = String(req.body?.title ?? '').trim() || 'Lift plan';
    if (!jobNumber) throw new HttpError(400, 'Choose a job number.');
    const config = readLiftPlanConfig(req.body?.config);
    const calcs = computeLiftPlan(config);
    const status = readStatus(req.body?.status);
    const snapshots = req.body?.snapshots && typeof req.body.snapshots === 'object' ? req.body.snapshots : {};
    const now = new Date().toISOString();
    const id = randomUUID();
    await db.query(
      `INSERT INTO crane_lift_plans (id, company_id, job_number, title, status, config_json, calcs_json, snapshots_json, created_by, created_by_name, created_at, updated_at, review_notes)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'')`,
      [id, companyIdOf(user), jobNumber, title.slice(0, 120), status, JSON.stringify(config), JSON.stringify(calcs), JSON.stringify(snapshots), user.id, user.name, now, now],
    );
    if (status === 'submitted') await notifySafety(companyIdOf(user), jobNumber, title, id);
    await writeAudit({
      companyId: companyIdOf(user),
      actorId: user.id,
      actorName: user.name,
      role: user.role,
      action: 'liftplan.save',
      target: id,
      ip: clientIp(req),
      device: deviceName(String(req.headers['user-agent'] ?? '')),
      userAgent: String(req.headers['user-agent'] ?? ''),
      outcome: 'ok',
      jobNumber,
      detail: `${title} · ${status}`,
    });
    const row = await loadPlan(id, companyIdOf(user));
    res.json({ plan: mapPlan(row, true) });
  });

  app.put('/api/lift-plans/:id', async (req, res) => {
    const { user } = await requireLiftUser(req);
    const companyId = companyIdOf(user);
    const existing = await loadPlan(String(req.params.id), companyId);
    const config = req.body?.config ? readLiftPlanConfig(req.body.config) : readLiftPlanConfig(JSON.parse(String(existing.config_json || '{}')));
    const calcs = computeLiftPlan(config);
    const status = req.body?.status ? readStatus(req.body.status, readStatus(existing.status)) : readStatus(existing.status);
    const title = String(req.body?.title ?? existing.title).trim() || String(existing.title);
    const jobNumber = String(req.body?.jobNumber ?? existing.job_number).trim() || String(existing.job_number);
    const snapshots = req.body?.snapshots && typeof req.body.snapshots === 'object'
      ? req.body.snapshots
      : JSON.parse(String(existing.snapshots_json || '{}'));
    const now = new Date().toISOString();
    await db.query(
      `UPDATE crane_lift_plans SET job_number = $1, title = $2, status = $3, config_json = $4, calcs_json = $5, snapshots_json = $6, updated_at = $7 WHERE id = $8 AND company_id = $9`,
      [jobNumber, title.slice(0, 120), status, JSON.stringify(config), JSON.stringify(calcs), JSON.stringify(snapshots), now, String(existing.id), companyId],
    );
    if (status === 'submitted' && String(existing.status) !== 'submitted') {
      await notifySafety(companyId, jobNumber, title, String(existing.id));
    }
    const row = await loadPlan(String(existing.id), companyId);
    res.json({ plan: mapPlan(row, true) });
  });

  app.post('/api/lift-plans/:id/review', async (req, res) => {
    const { user, view } = await requireLiftUser(req);
    if (!canReviewLiftPlans(user, view)) throw new HttpError(403, 'You do not have access to that.');
    const companyId = companyIdOf(user);
    const existing = await loadPlan(String(req.params.id), companyId);
    const decision = req.body?.decision === 'revision_requested' ? 'revision_requested' : req.body?.decision === 'approved' ? 'approved' : '';
    if (!decision) throw new HttpError(400, 'Approve the plan or request a revision.');
    const notes = String(req.body?.notes ?? '').slice(0, 2000);
    const now = new Date().toISOString();
    await db.query(
      `UPDATE crane_lift_plans SET status = $1, reviewed_by = $2, reviewed_by_name = $3, reviewed_at = $4, review_notes = $5, updated_at = $4 WHERE id = $6 AND company_id = $7`,
      [decision, user.id, user.name, now, notes, String(existing.id), companyId],
    );
    await writeAudit({
      companyId,
      actorId: user.id,
      actorName: user.name,
      role: user.role,
      action: 'liftplan.review',
      target: String(existing.id),
      ip: clientIp(req),
      device: deviceName(String(req.headers['user-agent'] ?? '')),
      userAgent: String(req.headers['user-agent'] ?? ''),
      outcome: 'ok',
      jobNumber: String(existing.job_number),
      detail: `${decision}${notes ? ` · ${notes}` : ''}`,
    });
    const row = await loadPlan(String(existing.id), companyId);
    res.json({ plan: mapPlan(row, true) });
  });

  app.delete('/api/lift-plans/:id', async (req, res) => {
    const { user } = await requireLiftUser(req);
    const companyId = companyIdOf(user);
    const existing = await loadPlan(String(req.params.id), companyId);
    if (user.role !== 'admin' && String(existing.created_by) !== user.id) {
      throw new HttpError(403, 'You do not have access to that.');
    }
    await db.query('DELETE FROM crane_lift_plans WHERE id = $1 AND company_id = $2', [String(existing.id), companyId]);
    res.json({ ok: true });
  });
}
