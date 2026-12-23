import { randomUUID } from 'node:crypto';
import type { Express, Request } from 'express';
import { companyDirectory } from '../../content/publicSeed';
import { canCloseNcrs, jobsForOffice } from '../../shared/desktop';
import { readNonconformanceInput, readNonconformanceUpdate, type Nonconformance } from '../../shared/nonconformance';
import {
  readJhaInput,
  readShipmentInput,
  readTalkInput,
  type Jha,
  type JhaAck,
  type Shipment,
  type ToolboxTalk,
} from '../../shared/fieldOps';
import { canSeeJha, canSubmitJhaPhoto, readPhotoJha } from '../../shared/jhaPhoto';
import { companyById, MULL_COMPANY } from '../../shared/company';
import { applyBoardChange, readBoardCreate } from '../../shared/shop';
import { allows } from '../../shared/permissions';
import { accessFor } from './access';
import { readDeliverySettings, statusAllowed } from '../../shared/delivery';
import { clientIp, deviceName, writeAudit } from './security';
import type { User } from '../../shared/types';
import type { Database, Row } from './db';
import { HttpError } from './http';
import { loadHoursContext, viewFrom } from './hoursRoutes';
import { withJhaSignOff } from '../../shared/jhaNotify';
import { clearForemanSignOff, notifyForemenOfJha } from './jhaNotify';

type Auth = {
  requireUser(req: Request): Promise<User>;
  requireRole(user: User, ...roles: User['role'][]): void;
};

function param(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0] ?? '';
  return value ?? '';
}

function queryValue(value: unknown): string {
  if (Array.isArray(value)) return String(value[0] ?? '');
  if (value == null) return '';
  return String(value);
}

function parseJson<T>(raw: unknown, fallback: T): T {
  try {
    return JSON.parse(String(raw ?? '')) as T;
  } catch {
    return fallback;
  }
}

function mapNc(row: Row): Nonconformance {
  return {
    id: String(row.id),
    jobNumber: String(row.job_number),
    jobName: String(row.job_name ?? ''),
    description: String(row.description),
    photoDataUrl: row.photo_data == null || row.photo_data === '' ? null : String(row.photo_data),
    reportedBy: String(row.reported_by),
    reportedById: row.reported_by_id == null ? null : String(row.reported_by_id),
    reportedAt: String(row.reported_at),
    notifyPm: 'later',
    closedAt: row.closed_at == null || row.closed_at === '' ? null : String(row.closed_at),
    occurredIn: String(row.occurred_in ?? ''),
    correctiveAction: String(row.corrective_action ?? ''),
    improvementNote: String(row.improvement_note ?? ''),
  };
}

function mapTalk(row: Row): ToolboxTalk {
  return {
    id: String(row.id),
    jobNumber: String(row.job_number),
    jobName: String(row.job_name ?? ''),
    topic: String(row.topic),
    talkDate: String(row.talk_date),
    createdById: String(row.created_by_id),
    createdByName: String(row.created_by_name),
    attendeeIds: parseJson<string[]>(row.attendee_ids, []),
    createdAt: String(row.created_at),
  };
}

function mapJha(row: Row): Jha {
  const jha: Jha = {
    id: String(row.id),
    jobNumber: String(row.job_number),
    jobName: String(row.job_name ?? ''),
    title: String(row.title),
    jhaDate: String(row.jha_date),
    tasks: parseJson(row.tasks_json, []),
    ppe: String(row.ppe ?? ''),
    tieOffPlan: String(row.tie_off_plan ?? ''),
    competentPerson: String(row.competent_person ?? ''),
    signedOffBy: String(row.signed_off_by ?? ''),
    signedOffAt: row.signed_off_at == null ? null : String(row.signed_off_at),
    source: row.source === 'import' ? 'import' : row.source === 'photo' ? 'photo' : 'app',
    sourceNote: String(row.source_note ?? ''),
    acknowledgements: parseJson<JhaAck[]>(row.acknowledgements_json, []),
    photos: parseJson<string[]>(row.photos_json, []),
    submittedById: row.submitted_by_id == null ? null : String(row.submitted_by_id),
    pendingForemanIds: parseJson<string[]>(row.pending_foreman_ids_json, []),
  };
  return withJhaSignOff(jha);
}

export function mapShipment(row: Row): Shipment {
  return {
    id: String(row.id),
    jobNumber: String(row.job_number),
    jobName: String(row.job_name ?? ''),
    loadNumber: String(row.load_number),
    pieces: String(row.pieces),
    truck: String(row.trailer || row.truck || ''),
    trailer: String(row.trailer || row.truck || ''),
    driver: String(row.driver ?? ''),
    shipDate: String(row.ship_date),
    shipTime: String(row.delivery_time || row.ship_time || ''),
    deliveryTime: String(row.delivery_time || row.ship_time || ''),
    status: String(row.status) as Shipment['status'],
    shipper: String(row.shipper ?? ''),
    truckType: String(row.truck_type ?? ''),
    deliveryAddress: String(row.delivery_address ?? ''),
    siteContacts: String(row.site_contacts ?? ''),
    siteContactPhones: String(row.site_contact_phones ?? ''),
    pmName: String(row.pm_name ?? ''),
    deliveryNote: String(row.delivery_note ?? ''),
    deliveryPhoto: row.delivery_photo == null || row.delivery_photo === '' ? null : String(row.delivery_photo),
    deliveredAt: row.delivered_at == null ? null : String(row.delivered_at),
    deliveredBy: row.delivered_by == null ? null : String(row.delivered_by),
    source: row.source === 'import' ? 'import' : 'demo',
    weightLb: row.weight_lb == null ? undefined : Number(row.weight_lb),
    notes: String(row.notes ?? ''),
    pieceList: parseJson(row.pieces_json, []),
    history: parseJson(row.history_json, []),
  };
}

export function mountFieldRoutes(app: Express, db: Database, auth: Auth) {
  app.get('/api/nonconformances', async (req, res) => {
    await auth.requireUser(req);
    const job = queryValue(req.query.job);
    const rows = await db.query(
      `SELECT * FROM nonconformances WHERE ($1 = '' OR job_number = $1) ORDER BY reported_at DESC, id DESC`,
      [job],
    );
    res.json({ nonconformances: rows.map(mapNc) });
  });

  app.post('/api/nonconformances', async (req, res) => {
    const user = await auth.requireUser(req);
    const parsed = readNonconformanceInput(req.body, user);
    if (!parsed.ok) throw new HttpError(400, parsed.error);
    const id = randomUUID();
    const value = parsed.value;
    await db.query(
      `INSERT INTO nonconformances
        (id, job_number, job_name, description, photo_data, reported_by, reported_by_id, reported_at, notify_pm, occurred_in, corrective_action, improvement_note)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'later',$9,$10,$11)`,
      [id, value.jobNumber, value.jobName, value.description, value.photoDataUrl, value.reportedBy, value.reportedById, value.reportedAt, value.occurredIn, value.correctiveAction, value.improvementNote],
    );
    const rows = await db.query('SELECT * FROM nonconformances WHERE id = $1', [id]);
    res.status(201).json({ nonconformance: mapNc(rows[0]) });
  });

  app.post('/api/nonconformances/close', async (req, res) => {
    const user = await auth.requireUser(req);
    const view = viewFrom(req, user);
    if (!canCloseNcrs(view)) throw new HttpError(403, 'You do not have access to that.');
    const ids = Array.isArray(req.body?.ids) ? req.body.ids.map((id: unknown) => String(id)) : [];
    if (!ids.length) throw new HttpError(400, 'Select at least one nonconformance.');
    const ctx = await loadHoursContext(db);
    const allowed = new Set(jobsForOffice(view, user.id, ctx.budgets).map((job) => job.jobNumber));
    const closedAt = new Date().toISOString();
    let closed = 0;
    for (const id of ids) {
      const rows = await db.query(`SELECT job_number FROM nonconformances WHERE id = $1`, [id]);
      if (!rows[0] || !allowed.has(String(rows[0].job_number))) continue;
      await db.query(`UPDATE nonconformances SET closed_at = $1 WHERE id = $2`, [closedAt, id]);
      await writeAudit({ companyId: user.companyId ?? 'co-mull', actorId: user.id, actorName: user.name, role: user.role, action: 'ncr.status', target: id, ip: clientIp(req), device: deviceName(String(req.headers['user-agent'] ?? '')), userAgent: String(req.headers['user-agent'] ?? ''), outcome: 'ok', jobNumber: '', detail: closedAt ? 'NCR closed' : 'NCR reopened' });
      closed += 1;
    }
    res.json({ ok: true, closed });
  });

  async function updateNonconformance(req: Request, res: { json(body: unknown): void }) {
    const user = await auth.requireUser(req);
    const id = param(req.params.id);
    const existing = await db.query('SELECT * FROM nonconformances WHERE id = $1', [id]);
    if (!existing[0]) throw new HttpError(404, 'Nonconformance not found.');
    const parsed = readNonconformanceUpdate(req.body);
    if (!parsed.ok) throw new HttpError(400, parsed.error);
    const view = viewFrom(req, user);
    if (parsed.value.closed && !canCloseNcrs(view)) throw new HttpError(403, 'You do not have access to that.');
    const nextOccurred = parsed.value.occurredIn ?? String(existing[0].occurred_in ?? '');
    const nextCorrective = parsed.value.correctiveAction ?? String(existing[0].corrective_action ?? '');
    const nextImprove = parsed.value.improvementNote ?? String(existing[0].improvement_note ?? '');
    const closedAt = parsed.value.closed ? (existing[0].closed_at ? String(existing[0].closed_at) : new Date().toISOString()) : (existing[0].closed_at == null || existing[0].closed_at === '' ? null : String(existing[0].closed_at));
    await db.query(
      `UPDATE nonconformances SET occurred_in = $1, corrective_action = $2, improvement_note = $3, closed_at = $4 WHERE id = $5`,
      [nextOccurred, nextCorrective, nextImprove, closedAt, id],
    );
    if (parsed.value.closed) {
      await writeAudit({ companyId: user.companyId ?? 'co-mull', actorId: user.id, actorName: user.name, role: user.role, action: 'ncr.status', target: id, ip: clientIp(req), device: deviceName(String(req.headers['user-agent'] ?? '')), userAgent: String(req.headers['user-agent'] ?? ''), outcome: 'ok', jobNumber: String(existing[0].job_number), detail: 'NCR closed' });
    }
    const rows = await db.query('SELECT * FROM nonconformances WHERE id = $1', [id]);
    res.json({ nonconformance: mapNc(rows[0]) });
  }

  app.patch('/api/nonconformances/:id', async (req, res) => {
    await updateNonconformance(req, res);
  });
  app.put('/api/nonconformances/:id', async (req, res) => {
    await updateNonconformance(req, res);
  });

  app.get('/api/crew-assignments', async (req, res) => {
    await auth.requireUser(req);
    const job = queryValue(req.query.job);
    const rows = await db.query(
      `SELECT job_number, user_id FROM crew_assignments WHERE ($1 = '' OR job_number = $1) ORDER BY job_number`,
      [job],
    );
    const extras = await db.query('SELECT id, name, trade FROM directory_people ORDER BY name');
    const people = [
      ...companyDirectory(),
      ...extras.map((row) => ({ id: String(row.id), name: String(row.name), trade: String(row.trade) })),
    ].map((person) => ({ ...person, role: person.trade, title: person.trade }));
    res.json({
      assignments: rows.map((row) => ({ jobNumber: String(row.job_number), userId: String(row.user_id) })),
      people,
    });
  });

  app.post('/api/directory-people', async (req, res) => {
    const user = await auth.requireUser(req);
    auth.requireRole(user, 'foreman', 'admin');
    const name = String(req.body?.name ?? '').trim();
    const trade = String(req.body?.trade ?? '').trim();
    if (name.length < 2) throw new HttpError(400, 'Enter the person\'s name.');
    if (name.length > 80 || trade.length > 80) throw new HttpError(400, 'Name or trade is too long.');
    const id = randomUUID();
    await db.query('INSERT INTO directory_people (id, name, trade) VALUES ($1,$2,$3)', [id, name, trade]);
    res.status(201).json({ person: { id, name, trade } });
  });

  app.put('/api/crew-assignments/:jobNumber', async (req, res) => {
    const user = await auth.requireUser(req);
    auth.requireRole(user, 'foreman', 'admin');
    const jobNumber = param(req.params.jobNumber);
    const userIds = Array.isArray(req.body?.userIds) ? req.body.userIds.map((id: unknown) => String(id)) : [];
    const extras = await db.query('SELECT id FROM directory_people');
    const known = new Set([...companyDirectory().map((person) => person.id), ...extras.map((row) => String(row.id))]);
    await db.transaction(async (query) => {
      await query('DELETE FROM crew_assignments WHERE job_number = $1', [jobNumber]);
      for (const userId of userIds) {
        if (!known.has(userId)) continue;
        await query('INSERT INTO crew_assignments (job_number, user_id) VALUES ($1,$2)', [jobNumber, userId]);
      }
    });
    const rows = await db.query('SELECT job_number, user_id FROM crew_assignments WHERE job_number = $1', [jobNumber]);
    res.json({ assignments: rows.map((row) => ({ jobNumber: String(row.job_number), userId: String(row.user_id) })) });
  });

  app.get('/api/toolbox', async (req, res) => {
    await auth.requireUser(req);
    const job = queryValue(req.query.job);
    const rows = await db.query(
      `SELECT * FROM toolbox_talks WHERE ($1 = '' OR job_number = $1) ORDER BY talk_date DESC, created_at DESC`,
      [job],
    );
    res.json({ talks: rows.map(mapTalk) });
  });

  app.post('/api/toolbox', async (req, res) => {
    const user = await auth.requireUser(req);
    auth.requireRole(user, 'foreman', 'admin');
    const parsed = readTalkInput(req.body);
    if (!parsed.ok) throw new HttpError(400, parsed.error);
    const assigned = await db.query('SELECT user_id FROM crew_assignments WHERE job_number = $1', [parsed.value.jobNumber]);
    const workmaxPeople = await db.query('SELECT workmax_id FROM workmax_employees');
    const allowed = new Set([...assigned.map((row) => String(row.user_id)), ...workmaxPeople.map((row) => `wm:${row.workmax_id}`)]);
    if (!allowed.size) throw new HttpError(400, 'No one is assigned to this job yet.');
    const attendeeIds = parsed.value.attendeeIds.filter((id) => allowed.has(id));
    if (!attendeeIds.length) throw new HttpError(400, 'Mark people who are assigned to this job.');
    const id = randomUUID();
    const now = new Date().toISOString();
    await db.query(
      `INSERT INTO toolbox_talks
        (id, job_number, job_name, topic, talk_date, created_by_id, created_by_name, attendee_ids, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [id, parsed.value.jobNumber, parsed.value.jobName, parsed.value.topic, parsed.value.talkDate, user.id, user.name, JSON.stringify(attendeeIds), now],
    );
    const rows = await db.query('SELECT * FROM toolbox_talks WHERE id = $1', [id]);
    res.status(201).json({ talk: mapTalk(rows[0]) });
  });

  app.get('/api/jhas', async (req, res) => {
    const user = await auth.requireUser(req);
    const view = viewFrom(req, user);
    const job = queryValue(req.query.job);
    const rows = await db.query(
      `SELECT * FROM jhas WHERE ($1 = '' OR job_number = $1) ORDER BY jha_date DESC`,
      [job],
    );
    const crew = await db.query('SELECT job_number FROM crew_assignments WHERE user_id = $1', [user.id]);
    const budgets = await db.query('SELECT job_number FROM job_budgets WHERE pm_user_id = $1', [user.id]);
    const crewJobNumbers = crew.map((row) => String(row.job_number));
    const pmJobNumbers = budgets.map((row) => String(row.job_number));
    const jhas = rows.map(mapJha).filter((item) =>
      canSeeJha({ view, userId: user.id, jobNumber: item.jobNumber, submittedById: item.submittedById, crewJobNumbers, pmJobNumbers }),
    );
    res.json({ jhas });
  });

  app.post('/api/jhas/photo', async (req, res) => {
    const user = await auth.requireUser(req);
    const view = viewFrom(req, user);
    const parsed = readPhotoJha(req.body);
    if (!parsed.ok) throw new HttpError(400, parsed.error);
    const crew = await db.query('SELECT job_number FROM crew_assignments WHERE user_id = $1', [user.id]);
    const budgets = await db.query('SELECT job_number FROM job_budgets WHERE pm_user_id = $1', [user.id]);
    const crewJobNumbers = crew.map((row) => String(row.job_number));
    const pmJobNumbers = budgets.map((row) => String(row.job_number));
    if (!canSubmitJhaPhoto({ view, jobNumber: parsed.value.jobNumber, crewJobNumbers, pmJobNumbers })) {
      throw new HttpError(403, 'You do not have access to that job.');
    }
    const id = randomUUID();
    const now = new Date().toISOString();
    const value = parsed.value;
    await db.query(
      `INSERT INTO jhas
        (id, job_number, job_name, title, jha_date, tasks_json, ppe, tie_off_plan, competent_person, signed_off_by, signed_off_at, source, source_note, acknowledgements_json, photos_json, submitted_by_id, pending_foreman_ids_json)
       VALUES ($1,$2,$3,$4,$5,'[]','','','',$6,$7,'photo',$8,'[]',$9,$10,'[]')`,
      [id, value.jobNumber, value.jobName, value.note || 'Photo proof', value.jhaDate, user.name, now, value.note, JSON.stringify(value.photos), user.id],
    );
    const rows = await db.query('SELECT * FROM jhas WHERE id = $1', [id]);
    const notified = await notifyForemenOfJha(db, { jha: mapJha(rows[0]), creator: user, req });
    const next = await db.query('SELECT * FROM jhas WHERE id = $1', [id]);
    res.status(201).json({ jha: mapJha(next[0]), notifiedForemen: notified.notifiedForemen });
  });

  app.post('/api/jhas', async (req, res) => {
    const user = await auth.requireUser(req);
    auth.requireRole(user, 'admin');
    const parsed = readJhaInput(req.body);
    if (!parsed.ok) throw new HttpError(400, parsed.error);
    const id = randomUUID();
    const value = parsed.value;
    await db.query(
      `INSERT INTO jhas
        (id, job_number, job_name, title, jha_date, tasks_json, ppe, tie_off_plan, competent_person, signed_off_by, signed_off_at, source, source_note, acknowledgements_json, pending_foreman_ids_json)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,'[]','[]')`,
      [id, value.jobNumber, value.jobName, value.title, value.jhaDate, JSON.stringify(value.tasks), value.ppe, value.tieOffPlan, value.competentPerson, value.signedOffBy || user.name, value.signedOffAt, value.source, value.sourceNote],
    );
    const rows = await db.query('SELECT * FROM jhas WHERE id = $1', [id]);
    const notified = await notifyForemenOfJha(db, { jha: mapJha(rows[0]), creator: user, req });
    const next = await db.query('SELECT * FROM jhas WHERE id = $1', [id]);
    res.status(201).json({ jha: mapJha(next[0]), notifiedForemen: notified.notifiedForemen });
  });

  app.post('/api/jhas/:id/ack', async (req, res) => {
    const user = await auth.requireUser(req);
    const id = param(req.params.id);
    const rows = await db.query('SELECT * FROM jhas WHERE id = $1', [id]);
    if (!rows[0]) throw new HttpError(404, 'JHA not found.');
    const jha = mapJha(rows[0]);
    if (user.role !== 'admin') {
      const assigned = await db.query(
        'SELECT user_id FROM crew_assignments WHERE job_number = $1 AND user_id = $2',
        [jha.jobNumber, user.id],
      );
      if (!assigned[0]) throw new HttpError(403, 'You are not assigned to this job.');
    }
    if (!jha.acknowledgements.some((ack) => ack.userId === user.id)) {
      jha.acknowledgements.push({ userId: user.id, name: user.name, at: new Date().toISOString() });
      await db.query('UPDATE jhas SET acknowledgements_json = $1 WHERE id = $2', [JSON.stringify(jha.acknowledgements), id]);
    }
    await clearForemanSignOff(db, jha, user.id);
    const next = await db.query('SELECT * FROM jhas WHERE id = $1', [id]);
    res.json({ jha: mapJha(next[0]) });
  });

  async function allowedJobs(user: User, view: ReturnType<typeof viewFrom>) {
    const access = await accessFor(db, user, view);
    if (!allows(access.deliveries, 'view')) return new Set<string>();
    const budgets = await db.query('SELECT job_number, pm_user_id FROM job_budgets');
    const crew = await db.query('SELECT job_number FROM crew_assignments WHERE user_id = $1', [user.id]);
    const all = budgets.map((row) => String(row.job_number));
    if (access.job_scope === 'all_company_jobs') return new Set(all);
    return new Set([
      ...budgets.filter((row) => String(row.pm_user_id ?? '') === user.id).map((row) => String(row.job_number)),
      ...crew.map((row) => String(row.job_number)),
    ]);
  }

  app.get('/api/shipments', async (req, res) => {
    const user = await auth.requireUser(req);
    const view = viewFrom(req, user);
    const allowed = await allowedJobs(user, view);
    const job = queryValue(req.query.job);
    const rows = await db.query(
      `SELECT * FROM shipments WHERE ($1 = '' OR job_number = $1) ORDER BY ship_date DESC, load_number`,
      [job],
    );
    res.json({ shipments: rows.map(mapShipment).filter((item) => allowed.has(item.jobNumber)) });
  });

  app.post('/api/shipments', async (req, res) => {
    const user = await auth.requireUser(req);
    const view = viewFrom(req, user);
    if (!allows((await accessFor(db, user, view)).deliveries, 'edit')) throw new HttpError(403, 'You do not have access to that.');
    const parsed = req.body?.board ? readBoardCreate(req.body) : readShipmentInput(req.body);
    if (!parsed.ok) throw new HttpError(400, parsed.error);
    const allowed = await allowedJobs(user, view);
    if (!allowed.has(parsed.value.jobNumber)) throw new HttpError(403, 'You do not have access to that job.');
    const id = randomUUID();
    const value = parsed.value;
    const now = new Date().toISOString();
    await db.query(
      `INSERT INTO shipments
        (id, job_number, job_name, load_number, pieces, truck, driver, ship_date, ship_time, status, delivery_note, delivery_photo, delivered_at, delivered_by, source, weight_lb, notes, history_json, trailer, shipper, truck_type, delivery_time, delivery_address, site_contacts, site_contact_phones, pm_name)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'',NULL,NULL,NULL,'demo',$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21)`,
      [id, value.jobNumber, value.jobName, value.loadNumber, value.pieces, value.trailer || value.truck, value.driver, value.shipDate, value.deliveryTime || value.shipTime || '', value.status, value.weightLb ?? null, value.notes ?? '', JSON.stringify([{ status: value.status, at: now, by: user.name, note: 'Added' }]), value.trailer || value.truck, value.shipper ?? '', value.truckType ?? '', value.deliveryTime || value.shipTime || '', value.deliveryAddress ?? '', value.siteContacts ?? '', value.siteContactPhones ?? '', value.pmName ?? ''],
    );
    const rows = await db.query('SELECT * FROM shipments WHERE id = $1', [id]);
    res.status(201).json({ shipment: mapShipment(rows[0]) });
  });

  app.put('/api/shipments/:id', async (req, res) => {
    const user = await auth.requireUser(req);
    const view = viewFrom(req, user);
    if (!allows((await accessFor(db, user, view)).deliveries, 'edit')) throw new HttpError(403, 'You do not have access to that.');
    const id = param(req.params.id);
    const existing = await db.query('SELECT * FROM shipments WHERE id = $1', [id]);
    if (!existing[0]) throw new HttpError(404, 'Load not found.');
    const allowed = await allowedJobs(user, view);
    if (!allowed.has(String(existing[0].job_number))) throw new HttpError(404, 'Load not found.');
    const current = mapShipment(existing[0]);
    let next = current;
    if (req.body?.board) {
      const companyRows = await db.query('SELECT delivery_json, short_name FROM companies WHERE id = $1', [user.companyId]);
      const settings = readDeliverySettings(JSON.parse(String(companyRows[0]?.delivery_json || '{}')), String(companyRows[0]?.short_name || 'Company'));
      const board = applyBoardChange(current, req.body, user.name, new Date().toISOString(), settings);
      if (!board.ok) throw new HttpError(400, board.error);
      next = board.shipment;
    } else {
      const parsed = readShipmentInput({ ...req.body, jobNumber: existing[0].job_number, jobName: existing[0].job_name });
      if (!parsed.ok) throw new HttpError(400, parsed.error);
      const history = [...(current.history ?? [])];
      if (parsed.value.status !== current.status) history.push({ status: parsed.value.status, at: new Date().toISOString(), by: user.name });
      next = { ...current, ...parsed.value, history };
    }
    const rows = await db.query(
      `UPDATE shipments SET load_number=$1, pieces=$2, truck=$3, driver=$4, ship_date=$5, ship_time=$6, status=$7, notes=$8, weight_lb=$9, history_json=$10, trailer=$11, shipper=$12, truck_type=$13, delivery_time=$14, delivery_address=$15, site_contacts=$16, site_contact_phones=$17, pm_name=$18, job_name=$19 WHERE id=$20 RETURNING *`,
      [next.loadNumber, next.pieces, next.trailer || next.truck, next.driver, next.shipDate, next.deliveryTime || next.shipTime || '', next.status, next.notes ?? '', next.weightLb ?? null, JSON.stringify(next.history ?? []), next.trailer || next.truck, next.shipper ?? '', next.truckType ?? '', next.deliveryTime || next.shipTime || '', next.deliveryAddress ?? '', next.siteContacts ?? '', next.siteContactPhones ?? '', next.pmName ?? '', next.jobName, id],
    );
    const shipment = mapShipment(rows[0]);
    if (shipment.status !== current.status) {
      await writeAudit({ companyId: user.companyId ?? 'co-mull', actorId: user.id, actorName: user.name, role: user.role, action: 'load.status', target: shipment.id, ip: clientIp(req), device: deviceName(String(req.headers['user-agent'] ?? '')), userAgent: String(req.headers['user-agent'] ?? ''), outcome: 'ok', jobNumber: shipment.jobNumber, detail: shipment.status });
    }
    res.json({ shipment });
  });

  app.get('/api/shop/receipts', async (req, res) => {
    const user = await auth.requireUser(req);
    const view = viewFrom(req, user);
    const company = companyById(user.companyId) ?? MULL_COMPANY;
    if (!allows((await accessFor(db, user, view)).deliveries, 'view')) throw new HttpError(403, 'You do not have access to that.');
    const rows = await db.query(`SELECT * FROM shop_receipts ORDER BY expected_on DESC`);
    res.json({
      receipts: rows.map((row) => ({
        id: String(row.id),
        supplier: String(row.supplier),
        poNumber: String(row.po_number),
        description: String(row.description),
        expectedOn: String(row.expected_on),
        receivedOn: row.received_on == null ? null : String(row.received_on),
        status: String(row.status),
        notes: String(row.notes ?? ''),
      })),
    });
  });

  app.put('/api/shop/receipts/:id', async (req, res) => {
    const user = await auth.requireUser(req);
    const view = viewFrom(req, user);
    if (!allows((await accessFor(db, user, view)).deliveries, 'edit')) throw new HttpError(403, 'You do not have access to that.');
    const id = param(req.params.id);
    const status = String(req.body?.status ?? '');
    if (!['expected', 'received', 'partial', 'issue'].includes(status)) throw new HttpError(400, 'Pick a status.');
    const existing = await db.query('SELECT id FROM shop_receipts WHERE id = $1', [id]);
    if (!existing[0]) throw new HttpError(404, 'Delivery not found.');
    const receivedOn = status === 'received' || status === 'partial' ? new Date().toISOString().slice(0, 10) : null;
    await db.query(`UPDATE shop_receipts SET status = $1, received_on = COALESCE($2, received_on) WHERE id = $3`, [status, receivedOn, id]);
    const rows = await db.query('SELECT * FROM shop_receipts WHERE id = $1', [id]);
    const row = rows[0];
    res.json({
      receipt: {
        id: String(row.id),
        supplier: String(row.supplier),
        poNumber: String(row.po_number),
        description: String(row.description),
        expectedOn: String(row.expected_on),
        receivedOn: row.received_on == null ? null : String(row.received_on),
        status: String(row.status),
        notes: String(row.notes ?? ''),
      },
    });
  });

  app.post('/api/shipments/:id/deliver', async (req, res) => {
    const user = await auth.requireUser(req);
    auth.requireRole(user, 'worker', 'foreman', 'admin');
    const id = param(req.params.id);
    const existing = await db.query('SELECT * FROM shipments WHERE id = $1', [id]);
    if (!existing[0]) throw new HttpError(404, 'Load not found.');
    const note = String(req.body?.note ?? '').trim().slice(0, 500);
    const photo = req.body?.photoDataUrl ? String(req.body.photoDataUrl) : null;
    if (photo && (!photo.startsWith('data:image/') || photo.length > 500_000)) {
      throw new HttpError(400, 'Photo is too large.');
    }
    const now = new Date().toISOString();
    await db.query(
      `UPDATE shipments SET status='Delivered', delivery_note=$1, delivery_photo=$2, delivered_at=$3, delivered_by=$4 WHERE id=$5`,
      [note, photo, now, user.name, id],
    );
    const rows = await db.query('SELECT * FROM shipments WHERE id = $1', [id]);
    res.json({ shipment: mapShipment(rows[0]) });
  });
}
