import { randomUUID } from 'node:crypto';
import type { Express, Request } from 'express';
import { SITE_PLANS } from '../../content/sitePlans';
import {
  DEFAULT_DIGEST,
  DEFAULT_WIND,
  INSPECTION_LISTS,
  expiringCerts,
  groupByPerson,
  isFieldSuperintendent,
  isSafetyCoordinator,
  notifyFieldSuperintendent,
  notifySafetyCoordinator,
  type Certification,
  type DailyReport,
  type Inspection,
  type InspectionKind,
  type NearMiss,
} from '../../shared/compliance';
import type { User } from '../../shared/types';
import { meteoUrl, parseForecast } from '../../shared/weather';
import { DEFAULT_ALERTS, parseCc, parseThresholds } from '../../shared/hourAlerts';
import type { Database, Row } from './db';
import { HttpError } from './http';

type Auth = {
  requireUser(req: Request): Promise<User>;
  requireRole(user: User, ...roles: User['role'][]): void;
};

async function rows(db: Database, kind: string): Promise<Row[]> {
  return db.query('SELECT id, payload FROM ops_records WHERE kind = $1', [kind]);
}

function read<T>(row: Row): T {
  return JSON.parse(String(row.payload)) as T;
}

function today(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

async function windLimits(db: Database) {
  const stored = await db.query<{ key: string; value: string }>(
    `SELECT key, value FROM app_settings WHERE key IN ('wind_caution', 'wind_stop', 'digest_time', 'hour_alerts_enabled', 'hour_alert_thresholds', 'hour_alert_cc', 'ncr_digest_schedule')`,
  );
  const map = Object.fromEntries(stored.map((row) => [row.key, row.value]));
  return {
    wind: {
      cautionMph: Number(map.wind_caution ?? DEFAULT_WIND.cautionMph),
      stopMph: Number(map.wind_stop ?? DEFAULT_WIND.stopMph),
    },
    digest: { time: map.digest_time ?? DEFAULT_DIGEST.time, timezone: DEFAULT_DIGEST.timezone },
    nonconformanceDigestSchedule: map.ncr_digest_schedule === 'friday' || map.ncr_digest_schedule === 'both' || map.ncr_digest_schedule === 'off' ? map.ncr_digest_schedule : 'monday',
    alerts: {
      enabled: map.hour_alerts_enabled == null ? DEFAULT_ALERTS.enabled : map.hour_alerts_enabled !== 'false',
      thresholds: map.hour_alert_thresholds ? parseThresholds(map.hour_alert_thresholds) : DEFAULT_ALERTS.thresholds,
      cc: map.hour_alert_cc ? parseCc(map.hour_alert_cc) : [],
    },
  };
}

export function mountReportRoutes(app: Express, db: Database, auth: Auth) {
  app.get('/api/certifications', async (req, res) => {
    const user = await auth.requireUser(req);
    const certs = (await rows(db, 'cert')).map((row) => read<Certification>(row));
    const visible = isSafetyCoordinator(user) ? certs : certs.filter((cert) => cert.userId === user.id);
    res.json({ certifications: visible });
  });

  app.post('/api/certifications', async (req, res) => {
    const user = await auth.requireUser(req);
    if (!isSafetyCoordinator(user)) throw new HttpError(403, 'You do not have access to that.');
    const cert: Certification = {
      id: randomUUID(),
      userId: String(req.body?.userId ?? ''),
      personName: String(req.body?.personName ?? ''),
      type: (req.body?.type as Certification['type']) || 'other',
      otherLabel: String(req.body?.otherLabel ?? ''),
      issuedOn: String(req.body?.issuedOn ?? today()),
      expiresOn: String(req.body?.expiresOn ?? ''),
      photoDataUrl: req.body?.photoDataUrl ? String(req.body.photoDataUrl) : null,
      renewalScheduled: false,
    };
    if (!cert.userId || !/^\d{4}-\d{2}-\d{2}$/.test(cert.expiresOn)) throw new HttpError(400, 'Pick a person and an expiration date.');
    await db.query('INSERT INTO ops_records (id, kind, payload) VALUES ($1,$2,$3)', [cert.id, 'cert', JSON.stringify(cert)]);
    res.status(201).json({ certification: cert });
  });

  app.post('/api/certifications/:id/renewal', async (req, res) => {
    const user = await auth.requireUser(req);
    if (!isSafetyCoordinator(user)) throw new HttpError(403, 'You do not have access to that.');
    const id = String(req.params.id);
    const found = await db.query('SELECT payload FROM ops_records WHERE id = $1 AND kind = $2', [id, 'cert']);
    if (!found[0]) throw new HttpError(404, 'Certification not found.');
    const cert = read<Certification>(found[0]);
    cert.renewalScheduled = true;
    await db.query('UPDATE ops_records SET payload = $1 WHERE id = $2', [JSON.stringify(cert), id]);
    res.json({ certification: cert });
  });

  app.get('/api/reports/expiring-certs', async (req, res) => {
    const user = await auth.requireUser(req);
    if (!isSafetyCoordinator(user)) throw new HttpError(403, 'You do not have access to that.');
    const windowDays = Number(req.query.days ?? 30);
    const certs = expiringCerts((await rows(db, 'cert')).map((row) => read<Certification>(row)), today(), windowDays);
    const report = { windowDays, groups: groupByPerson(certs), certs };
    res.json({ ...report, notification: notifySafetyCoordinator(report) });
  });

  app.get('/api/people', async (req, res) => {
    await auth.requireUser(req);
    const people = await db.query(
      `SELECT id, name, role, title, safety_coordinator, field_superintendent, project_manager FROM users WHERE active = TRUE ORDER BY name`,
    );
    res.json({
      people: people.map((row) => ({
        id: String(row.id),
        name: String(row.name),
        role: String(row.role),
        title: String(row.title ?? ''),
        safetyCoordinator: row.safety_coordinator === true || row.safety_coordinator === 1,
        fieldSuperintendent: row.field_superintendent === true || row.field_superintendent === 1,
        projectManager: row.project_manager === true || row.project_manager === 1 || row.role === 'pm',
      })),
    });
  });

  app.put('/api/people/:id/permissions', async (req, res) => {
    const user = await auth.requireUser(req);
    auth.requireRole(user, 'admin');
    const id = String(req.params.id);
    const safety = req.body?.safetyCoordinator === true;
    const field = req.body?.fieldSuperintendent === true;
    const manager = req.body?.projectManager === true;
    const updated = await db.query(
      `UPDATE users SET safety_coordinator = $1, field_superintendent = $2, project_manager = $3 WHERE id = $4 RETURNING id`,
      [safety, field, manager, id],
    );
    if (!updated[0]) throw new HttpError(404, 'Person not found.');
    const { writeAudit, clientIp, deviceName } = await import('./security');
    await writeAudit({ companyId: user.companyId ?? 'co-mull', actorId: user.id, actorName: user.name, role: user.role, action: 'role.change', target: id, ip: clientIp(req), device: deviceName(String(req.headers['user-agent'] ?? '')), userAgent: String(req.headers['user-agent'] ?? ''), outcome: 'ok', jobNumber: '', detail: 'Role flags updated' });
    res.json({ ok: true, permissions: { safetyCoordinator: safety, fieldSuperintendent: field, projectManager: manager } });
  });

  app.get('/api/daily-reports', async (req, res) => {
    await auth.requireUser(req);
    const job = String(req.query.job ?? '');
    const reports = (await rows(db, 'daily'))
      .map((row) => read<DailyReport>(row))
      .filter((item) => !job || item.jobNumber === job);
    res.json({ reports });
  });

  app.post('/api/daily-reports', async (req, res) => {
    const user = await auth.requireUser(req);
    auth.requireRole(user, 'foreman', 'admin');
    const report: DailyReport = {
      id: randomUUID(),
      jobNumber: String(req.body?.jobNumber ?? ''),
      jobName: String(req.body?.jobName ?? ''),
      reportDate: String(req.body?.reportDate ?? today()),
      foremanId: user.id,
      foremanName: user.name,
      crew: Array.isArray(req.body?.crew) ? req.body.crew : [],
      workCompleted: String(req.body?.workCompleted ?? ''),
      delays: String(req.body?.delays ?? ''),
      deliveries: String(req.body?.deliveries ?? ''),
      visitors: String(req.body?.visitors ?? ''),
      notes: String(req.body?.notes ?? ''),
      photos: Array.isArray(req.body?.photos) ? req.body.photos.map(String) : [],
    };
    if (!report.jobNumber) throw new HttpError(400, 'Pick a job.');
    await db.query('INSERT INTO ops_records (id, kind, payload) VALUES ($1,$2,$3)', [report.id, 'daily', JSON.stringify(report)]);
    const { runHourAlertCheck } = await import('./hourAlerts');
    const alerts = await runHourAlertCheck(db);
    res.status(201).json({ report, alerts });
  });

  app.get('/api/inspections', async (req, res) => {
    await auth.requireUser(req);
    const job = String(req.query.job ?? '');
    const tagged = String(req.query.tagged ?? '') === '1';
    let inspections = (await rows(db, 'inspection')).map((row) => read<Inspection>(row)).filter((item) => !job || item.jobNumber === job);
    if (tagged) inspections = inspections.filter((item) => item.taggedOut && !item.clearedAt);
    res.json({ inspections });
  });

  app.post('/api/inspections', async (req, res) => {
    const user = await auth.requireUser(req);
    const kind = String(req.body?.kind ?? 'harness') as InspectionKind;
    const list = INSPECTION_LISTS[kind];
    if (!list) throw new HttpError(400, 'Pick a checklist.');
    const incoming = Array.isArray(req.body?.items) ? req.body.items : [];
    const items = list.items.map((label, index) => incoming[index] ?? { id: label, label, result: 'pass', note: '' });
    const inspection: Inspection = {
      id: randomUUID(),
      jobNumber: String(req.body?.jobNumber ?? ''),
      jobName: String(req.body?.jobName ?? ''),
      kind,
      equipmentLabel: String(req.body?.equipmentLabel ?? list.label),
      inspectedOn: String(req.body?.inspectedOn ?? today()),
      inspectorId: user.id,
      inspectorName: user.name,
      items,
      notes: String(req.body?.notes ?? ''),
      photoDataUrl: req.body?.photoDataUrl ? String(req.body.photoDataUrl) : null,
      taggedOut: items.some((item) => item.result === 'fail'),
      clearedAt: null,
      clearedBy: null,
    };
    if (!inspection.jobNumber) throw new HttpError(400, 'Pick a job.');
    await db.query('INSERT INTO ops_records (id, kind, payload) VALUES ($1,$2,$3)', [inspection.id, 'inspection', JSON.stringify(inspection)]);
    res.status(201).json({ inspection });
  });

  app.post('/api/inspections/:id/clear', async (req, res) => {
    const user = await auth.requireUser(req);
    if (user.role !== 'foreman' && !isSafetyCoordinator(user)) throw new HttpError(403, 'You do not have access to that.');
    const id = String(req.params.id);
    const found = await db.query('SELECT payload FROM ops_records WHERE id = $1 AND kind = $2', [id, 'inspection']);
    if (!found[0]) throw new HttpError(404, 'Inspection not found.');
    const inspection = read<Inspection>(found[0]);
    inspection.taggedOut = false;
    inspection.clearedAt = new Date().toISOString();
    inspection.clearedBy = user.name;
    await db.query('UPDATE ops_records SET payload = $1 WHERE id = $2', [JSON.stringify(inspection), id]);
    res.json({ inspection });
  });

  app.get('/api/near-misses', async (req, res) => {
    const user = await auth.requireUser(req);
    if (!isSafetyCoordinator(user)) throw new HttpError(403, 'You do not have access to that.');
    res.json({ nearMisses: (await rows(db, 'near')).map((row) => read<NearMiss>(row)) });
  });

  app.post('/api/near-misses', async (req, res) => {
    const user = await auth.requireUser(req);
    const anonymous = req.body?.anonymous === true;
    const report: NearMiss = {
      id: randomUUID(),
      jobNumber: String(req.body?.jobNumber ?? ''),
      jobName: String(req.body?.jobName ?? ''),
      whatHappened: String(req.body?.whatHappened ?? '').trim(),
      whatCouldHave: String(req.body?.whatCouldHave ?? '').trim(),
      photoDataUrl: req.body?.photoDataUrl ? String(req.body.photoDataUrl) : null,
      anonymous,
      reportedBy: anonymous ? null : user.name,
      createdAt: new Date().toISOString(),
    };
    if (!report.jobNumber || report.whatHappened.length < 4) throw new HttpError(400, 'Say what happened and pick a job.');
    await db.query('INSERT INTO ops_records (id, kind, payload) VALUES ($1,$2,$3)', [report.id, 'near', JSON.stringify(report)]);
    res.status(201).json({ nearMiss: report });
  });

  app.get('/api/reports/daily-compliance', async (req, res) => {
    await auth.requireUser(req);
    const date = String(req.query.date ?? today());
    const foremen = await db.query(`SELECT id, name FROM users WHERE role = 'foreman' AND active = TRUE`);
    const talks = await db.query(`SELECT created_by_id, talk_date FROM toolbox_talks`);
    const dailies = (await rows(db, 'daily')).map((row) => read<DailyReport>(row));
    const jhas = await db.query('SELECT job_number, jha_date, source, acknowledgements_json FROM jhas');
    const crew = await db.query('SELECT job_number, user_id FROM crew_assignments');
    const workmax = await db.query(`SELECT job_number, work_date FROM workmax_time`);
    const submitted = await db.query(
      `SELECT w.foreman_id FROM timesheet_weeks w JOIN timesheet_lines l ON l.week_id = w.id
       WHERE l.work_date = $1 AND w.status IN ('submitted', 'approved')`,
      [date],
    );
    const result = foremen.map((foreman) => {
      const jobs = crew.filter((row) => String(row.user_id) === String(foreman.id)).map((row) => String(row.job_number));
      return {
        foremanId: String(foreman.id),
        foremanName: String(foreman.name),
        date,
        toolboxTalk: talks.some((row) => String(row.created_by_id) === String(foreman.id) && String(row.talk_date) === date),
        dailyReport: dailies.some((report) => report.foremanId === String(foreman.id) && report.reportDate === date),
        timesheet: submitted.some((row) => String(row.foreman_id) === String(foreman.id)) || workmax.some((row) => String(row.work_date) === date && jobs.includes(String(row.job_number))),
        jha: jhas.some((row) => String(row.jha_date) === date && jobs.includes(String(row.job_number))),
        openJhaAcks: jhas.filter((row) => {
          const acks = JSON.parse(String(row.acknowledgements_json ?? '[]')) as unknown[];
          return row.source !== 'photo' && String(row.jha_date) <= date && acks.length === 0;
        }).length,
      };
    });
    res.json({ date, foremen: result });
  });

  app.get('/api/reports/morning-weather', async (req, res) => {
    const user = await auth.requireUser(req);
    if (!isFieldSuperintendent(user)) throw new HttpError(403, 'You do not have access to that.');
    const settings = await windLimits(db);
    const jobs = SITE_PLANS.filter((plan) => plan.kind === 'job' && plan.latitude != null && plan.longitude != null);
    const forecasts = [];
    for (const plan of jobs) {
      try {
        const response = await fetch(meteoUrl(plan.latitude as number, plan.longitude as number));
        if (!response.ok) continue;
        forecasts.push(
          parseForecast(
            { jobNumber: plan.jobNumber, jobName: plan.name, latitude: plan.latitude as number, longitude: plan.longitude as number },
            await response.json(),
            settings.wind,
          ),
        );
      } catch {
        /* the job is omitted when the forecast cannot be reached */
      }
    }
    const digest = { jobs: forecasts, offline: forecasts.length === 0, limits: settings.wind };
    res.json({ ...digest, notification: notifyFieldSuperintendent(digest, settings.digest) });
  });

  app.get('/api/settings/operations', async (req, res) => {
    await auth.requireUser(req);
    res.json(await windLimits(db));
  });

  app.put('/api/settings/operations', async (req, res) => {
    const user = await auth.requireUser(req);
    auth.requireRole(user, 'admin');
    const pairs: [string, string][] = [];
    if (req.body?.cautionMph != null) pairs.push(['wind_caution', String(req.body.cautionMph)]);
    if (req.body?.stopMph != null) pairs.push(['wind_stop', String(req.body.stopMph)]);
    if (req.body?.digestTime) pairs.push(['digest_time', String(req.body.digestTime)]);
    if (req.body?.nonconformanceDigestSchedule) {
      const schedule = String(req.body.nonconformanceDigestSchedule);
      if (!['monday', 'friday', 'both', 'off'].includes(schedule)) throw new HttpError(400, 'Pick Monday, Friday, both, or off.');
      pairs.push(['ncr_digest_schedule', schedule]);
    }
    if (req.body?.alertEnabled != null) pairs.push(['hour_alerts_enabled', req.body.alertEnabled === false ? 'false' : 'true']);
    if (req.body?.alertThresholds != null) pairs.push(['hour_alert_thresholds', parseThresholds(req.body.alertThresholds).join(',')]);
    if (req.body?.alertCc != null) pairs.push(['hour_alert_cc', parseCc(req.body.alertCc).join(',')]);
    for (const [key, value] of pairs) {
      await db.query(
        `INSERT INTO app_settings (key, value) VALUES ($1,$2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
        [key, value],
      );
    }
    res.json(await windLimits(db));
  });
}
