import type { Express, Request } from 'express';
import type { Certification, DailyReport, NearMiss } from '../../shared/compliance';
import { isSafetyCoordinator } from '../../shared/compliance';
import { composeOfficeBoard, isOfficeView, officeJobDetail, type OfficeBoardInput } from '../../shared/desktop';
import { localISODate } from '../../shared/timesheet';
import type { User } from '../../shared/types';
import type { Database } from './db';
import { HttpError } from './http';
import { loadHoursContext, viewFrom } from './hoursRoutes';

type Auth = { requireUser(req: Request): Promise<User> };

function read<T>(row: { payload: unknown }): T {
  return JSON.parse(String(row.payload)) as T;
}

async function boardInput(db: Database, user: User, view: ReturnType<typeof viewFrom>): Promise<OfficeBoardInput> {
  const ctx = await loadHoursContext(db);
  const people = await db.query(`SELECT id, name FROM users WHERE active = TRUE`);
  const ncrs = await db.query(`SELECT id, job_number, description, reported_at, reported_by, closed_at, occurred_in, corrective_action, improvement_note FROM nonconformances`);
  const dailies = await db.query(`SELECT payload FROM ops_records WHERE kind = 'daily'`);
  const jhas = await db.query(`SELECT id, job_number, jha_date, title, source FROM jhas`);
  const talks = await db.query(`SELECT id, job_number, talk_date, topic FROM toolbox_talks`);
  const certs = await db.query(`SELECT payload FROM ops_records WHERE kind = 'cert'`);
  const tm = await db.query(`SELECT job_number, ticket_date, description, hours, status FROM workmax_tm`);
  const injuries = await db.query(`SELECT job_number, occurred_on, employee_name, summary FROM workmax_injuries`);
  const nears = await db.query(`SELECT payload FROM ops_records WHERE kind = 'near'`);
  const shipments = await db.query(`SELECT id, job_number, load_number, pieces, status FROM shipments`);
  return {
    today: localISODate(new Date()),
    view,
    userId: user.id,
    people: people.map((row) => ({ id: String(row.id), name: String(row.name) })),
    budgets: ctx.budgets,
    lines: ctx.lines,
    ncrs: ncrs.map((row) => ({
      id: String(row.id),
      jobNumber: String(row.job_number),
      description: String(row.description),
      reportedAt: String(row.reported_at),
      reportedBy: String(row.reported_by),
      closedAt: row.closed_at == null || row.closed_at === '' ? null : String(row.closed_at),
      occurredIn: String(row.occurred_in ?? ''),
      correctiveAction: String(row.corrective_action ?? ''),
      improvementNote: String(row.improvement_note ?? ''),
    })),
    dailies: dailies.map((row) => {
      const report = read<DailyReport>(row);
      return {
        id: report.id,
        jobNumber: report.jobNumber,
        reportDate: report.reportDate,
        foremanName: report.foremanName,
        workCompleted: report.workCompleted,
        photoCount: report.photos?.length ?? 0,
      };
    }),
    jhas: jhas.map((row) => ({
      id: String(row.id),
      jobNumber: String(row.job_number),
      jhaDate: String(row.jha_date),
      title: String(row.title),
      source: String(row.source ?? 'app'),
    })),
    talks: talks.map((row) => ({
      id: String(row.id),
      jobNumber: String(row.job_number),
      talkDate: String(row.talk_date),
      topic: String(row.topic),
    })),
    certs: certs.map((row) => {
      const cert = read<Certification>(row);
      return { personName: cert.personName, expiresOn: cert.expiresOn };
    }),
    tm: tm.map((row) => ({
      jobNumber: String(row.job_number),
      ticketDate: String(row.ticket_date),
      description: String(row.description),
      hours: Number(row.hours),
      status: String(row.status),
    })),
    injuries: injuries.map((row) => ({
      jobNumber: String(row.job_number),
      occurredOn: String(row.occurred_on),
      employeeName: String(row.employee_name),
      summary: String(row.summary),
    })),
    nearMisses: nears.map((row) => {
      const item = read<NearMiss>(row);
      return { id: item.id, jobNumber: item.jobNumber, whatHappened: item.whatHappened };
    }),
    shipments: shipments.map((row) => ({
      id: String(row.id),
      jobNumber: String(row.job_number),
      loadNumber: String(row.load_number),
      pieces: String(row.pieces),
      status: String(row.status),
    })),
    showNear: isSafetyCoordinator(user),
  };
}

export function mountOfficeRoutes(app: Express, db: Database, auth: Auth) {
  app.get('/api/office/dashboard', async (req, res) => {
    const user = await auth.requireUser(req);
    const view = viewFrom(req, user);
    if (!isOfficeView(view)) throw new HttpError(403, 'You do not have access to that.');
    res.json(composeOfficeBoard(await boardInput(db, user, view)));
  });

  app.get('/api/office/jobs/:job', async (req, res) => {
    const user = await auth.requireUser(req);
    const view = viewFrom(req, user);
    if (!isOfficeView(view)) throw new HttpError(403, 'You do not have access to that.');
    const detail = officeJobDetail(await boardInput(db, user, view), String(req.params.job));
    if (!detail) throw new HttpError(404, 'That job is not on your list.');
    res.json(detail);
  });
}
