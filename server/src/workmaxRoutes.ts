import type { Express, Request } from 'express';
import { canSeeInjury, canSeeOnboarding, canSeeTm, parseWorkMaxCsv, type WorkMaxPull } from '../../shared/workmax';
import { DemoWorkMaxAdapter, ApiWorkMaxAdapter } from '../../shared/workmax';
import type { User } from '../../shared/types';
import type { Database } from './db';
import { HttpError } from './http';
import { viewFrom } from './hoursRoutes';

type Auth = { requireUser(req: Request): Promise<User> };

async function upsert(db: Database, pull: WorkMaxPull) {
  for (const row of pull.timeEntries) {
    await db.query(
      `INSERT INTO workmax_time (workmax_id, employee_name, job_number, cost_code, work_date, regular_hours, overtime_hours, source)
       VALUES ($1,$2,$3,$4,$5,$6,$7,'workmax')
       ON CONFLICT (workmax_id) DO UPDATE SET employee_name=$2, job_number=$3, cost_code=$4, work_date=$5, regular_hours=$6, overtime_hours=$7`,
      [row.workmaxId, row.employeeName, row.jobNumber, row.costCode, row.workDate, row.regularHours, row.overtimeHours],
    );
  }
  for (const row of pull.tmTickets) {
    await db.query(
      `INSERT INTO workmax_tm (workmax_id, job_number, ticket_date, description, hours, status, source)
       VALUES ($1,$2,$3,$4,$5,$6,'workmax')
       ON CONFLICT (workmax_id) DO UPDATE SET job_number=$2, ticket_date=$3, description=$4, hours=$5, status=$6`,
      [row.workmaxId, row.jobNumber, row.ticketDate, row.description, row.hours, row.status],
    );
  }
  for (const row of pull.injuries) {
    await db.query(
      `INSERT INTO workmax_injuries (workmax_id, job_number, occurred_on, employee_name, summary, source)
       VALUES ($1,$2,$3,$4,$5,'workmax')
       ON CONFLICT (workmax_id) DO UPDATE SET job_number=$2, occurred_on=$3, employee_name=$4, summary=$5`,
      [row.workmaxId, row.jobNumber, row.occurredOn, row.employeeName, row.summary],
    );
  }
  for (const row of pull.employees) {
    await db.query(
      `INSERT INTO workmax_employees (workmax_id, name, email, onboarding_status, source)
       VALUES ($1,$2,$3,$4,'workmax')
       ON CONFLICT (workmax_id) DO UPDATE SET name=$2, email=$3, onboarding_status=$4`,
      [row.workmaxId, row.name, row.email, row.onboardingStatus],
    );
  }
  const counts = {
    time: pull.timeEntries.length,
    tm: pull.tmTickets.length,
    injuries: pull.injuries.length,
    employees: pull.employees.length,
  };
  const syncedAt = new Date().toISOString();
  await db.query(
    `INSERT INTO workmax_sync (id, synced_at, counts_json) VALUES ('latest',$1,$2)
     ON CONFLICT (id) DO UPDATE SET synced_at=$1, counts_json=$2`,
    [syncedAt, JSON.stringify(counts)],
  );
  return { syncedAt, counts };
}

export function mountWorkmaxRoutes(app: Express, db: Database, auth: Auth) {
  app.get('/api/integrations/workmax/status', async (req, res) => {
    const user = await auth.requireUser(req);
    if (viewFrom(req, user) !== 'admin') throw new HttpError(403, 'You do not have access to that.');
    const sync = await db.query(`SELECT synced_at FROM workmax_sync WHERE id = 'latest'`);
    const [time, tm, injuries, employees] = await Promise.all([
      db.query(`SELECT workmax_id FROM workmax_time`),
      db.query(`SELECT workmax_id FROM workmax_tm`),
      db.query(`SELECT workmax_id FROM workmax_injuries`),
      db.query(`SELECT workmax_id FROM workmax_employees`),
    ]);
    const counts = { time: time.length, tm: tm.length, injuries: injuries.length, employees: employees.length };
    res.json({
      connected: Boolean(process.env.WORKMAX_API_KEY || process.env.WORKMAX_PASSWORD),
      adapter: process.env.WORKMAX_ADAPTER || 'demo',
      lastSync: sync[0] ? String(sync[0].synced_at) : null,
      counts,
    });
  });

  app.post('/api/integrations/workmax/sync', async (req, res) => {
    const user = await auth.requireUser(req);
    if (viewFrom(req, user) !== 'admin') throw new HttpError(403, 'You do not have access to that.');
    const mode = String(process.env.WORKMAX_ADAPTER || 'demo');
    const adapter = mode === 'api'
      ? new ApiWorkMaxAdapter(Boolean(process.env.WORKMAX_API_KEY || process.env.WORKMAX_PASSWORD))
      : new DemoWorkMaxAdapter();
    const pull = await adapter.pull();
    res.json({ ...(await upsert(db, pull)), source: 'workmax' });
  });

  app.post('/api/integrations/workmax/import', async (req, res) => {
    const user = await auth.requireUser(req);
    if (user.role !== 'admin') throw new HttpError(403, 'You do not have access to that.');
    const kind = String(req.body?.kind ?? 'time') as 'time' | 'tm' | 'injury' | 'employee';
    const pull = parseWorkMaxCsv(kind, String(req.body?.csv ?? ''));
    res.json(await upsert(db, pull));
  });

  app.get('/api/integrations/workmax/tm', async (req, res) => {
    const user = await auth.requireUser(req);
    const view = viewFrom(req, user);
    if (!canSeeTm(view)) throw new HttpError(403, 'You do not have access to that.');
    const job = String(req.query.job ?? '');
    const rows = await db.query(`SELECT * FROM workmax_tm WHERE ($1 = '' OR job_number = $1) ORDER BY ticket_date DESC`, [job]);
    res.json({
      tickets: rows.map((row) => ({
        workmaxId: String(row.workmax_id),
        jobNumber: String(row.job_number),
        ticketDate: String(row.ticket_date),
        description: String(row.description),
        hours: Number(row.hours),
        status: String(row.status),
        source: 'workmax',
      })),
    });
  });

  app.get('/api/integrations/workmax/injuries', async (req, res) => {
    const user = await auth.requireUser(req);
    const view = viewFrom(req, user);
    if (!canSeeInjury(view)) throw new HttpError(403, 'You do not have access to that.');
    const rows = await db.query(`SELECT * FROM workmax_injuries ORDER BY occurred_on DESC`);
    res.json({
      injuries: rows.map((row) => ({
        workmaxId: String(row.workmax_id),
        jobNumber: String(row.job_number),
        occurredOn: String(row.occurred_on),
        employeeName: String(row.employee_name),
        summary: String(row.summary),
        source: 'workmax',
      })),
    });
  });

  app.get('/api/integrations/workmax/employees', async (req, res) => {
    const user = await auth.requireUser(req);
    const view = viewFrom(req, user);
    const rows = await db.query(`SELECT * FROM workmax_employees ORDER BY name`);
    const showStatus = canSeeOnboarding(view);
    res.json({
      employees: rows.map((row) => ({
        workmaxId: String(row.workmax_id),
        name: String(row.name),
        email: showStatus ? String(row.email) : '',
        onboardingStatus: showStatus ? String(row.onboarding_status) : null,
        source: 'workmax',
      })),
    });
  });
}
