import { SITE_PLANS } from '../../content/sitePlans';
import { certLabel, daysUntil, expiringCerts, type Certification } from '../../shared/compliance';
import { byPerson, jobSnapshot } from '../../shared/jobHours';
import { composeReport, deliveryAddress, exportAllowed, reportMessage, type HoursJob, type ReportQuery } from '../../shared/reports';
import { companyById, MULL_COMPANY } from '../../shared/company';
import type { ViewRole } from '../../shared/roles';
import { localISODate } from '../../shared/timesheet';
import { meteoUrl, parseForecast, rainLabel } from '../../shared/weather';
import type { User } from '../../shared/types';
import type { Database } from './db';
import { createEmailSender } from './email';
import { HttpError } from './http';
import { loadHoursContext } from './hoursRoutes';
import { renderReport } from './reportFiles';

function today(): string {
  return localISODate(new Date());
}

export async function exportReport(db: Database, user: User, view: ViewRole, body: Record<string, unknown>) {
  const kind = String(body.kind ?? '') as ReportQuery['kind'];
  const format = body.format === 'xlsx' ? 'xlsx' : 'pdf';
  const query: ReportQuery = {
    kind,
    jobNumber: body.jobNumber ? String(body.jobNumber) : undefined,
    from: body.from ? String(body.from) : undefined,
    to: body.to ? String(body.to) : undefined,
    days: body.days != null ? Number(body.days) : 60,
    format,
  };
  if (!exportAllowed(view, kind)) throw new HttpError(403, 'You do not have access to that report.');
  const generatedAt = new Date().toISOString();
  const ctx = await loadHoursContext(db);
  const jobs: HoursJob[] = ctx.budgets.map((budget) => {
    const snap = jobSnapshot(budget, ctx.lines, query.from, query.to);
    return { ...snap, pmUserId: budget.pmUserId };
  });
  const people = ctx.budgets.flatMap((budget) => byPerson(ctx.lines, budget.jobNumber, query.from, query.to).map((row) => ({ jobNumber: budget.jobNumber, ...row })));
  const foremanJobs = ctx.crew.filter((row) => row.userId === user.id).map((row) => row.jobNumber);
  const date = query.from ?? today();
  const foremen = await db.query(`SELECT id, name FROM users WHERE role = 'foreman' AND active = TRUE`);
  const dayLines = await db.query(
    `SELECT w.foreman_id, w.status, l.work_date FROM timesheet_weeks w JOIN timesheet_lines l ON l.week_id = w.id WHERE l.work_date = $1`,
    [date],
  );
  const talks = await db.query(`SELECT created_by_id FROM toolbox_talks WHERE talk_date = $1`, [date]);
  const dailies = await db.query(`SELECT payload FROM ops_records WHERE kind = 'daily'`);
  const dailyRows = dailies.map((row) => JSON.parse(String(row.payload)) as { foremanId: string; reportDate: string });
  const jhaRows = await db.query(`SELECT job_number, jha_date FROM jhas`);
  const crewRows = await db.query(`SELECT job_number, user_id FROM crew_assignments`);
  const workmaxDay = await db.query(`SELECT job_number FROM workmax_time WHERE work_date = $1`, [date]);
  const compliance = foremen.map((foreman) => ({
    name: String(foreman.name),
    timesheet:
      dayLines.some((row) => String(row.foreman_id) === String(foreman.id) && (row.status === 'submitted' || row.status === 'approved')) ||
      workmaxDay.some((row) => crewRows.some((crew) => String(crew.user_id) === String(foreman.id) && String(crew.job_number) === String(row.job_number))),
    toolbox: talks.some((row) => String(row.created_by_id) === String(foreman.id)),
    daily: dailyRows.some((row) => row.foremanId === String(foreman.id) && row.reportDate === date),
    jha: jhaRows.some((row) => String(row.jha_date) === date && crewRows.some((crew) => String(crew.user_id) === String(foreman.id) && String(crew.job_number) === String(row.job_number))),
  }));
  const certRows = await db.query(`SELECT payload FROM ops_records WHERE kind = 'cert'`);
  const certs = expiringCerts(certRows.map((row) => JSON.parse(String(row.payload)) as Certification), today(), query.days ?? 60).map((cert) => ({
    person: cert.personName,
    label: certLabel(cert.type, cert.otherLabel),
    expires: cert.expiresOn,
    days: daysUntil(cert.expiresOn, today()),
  }));
  const weather = [];
  if (query.kind === 'weather') {
    for (const plan of SITE_PLANS.filter((item) => item.kind === 'job' && item.latitude != null)) {
      try {
        const response = await fetch(meteoUrl(plan.latitude as number, plan.longitude as number));
        if (!response.ok) throw new Error('weather');
        const cast = parseForecast(
          { jobNumber: plan.jobNumber, jobName: plan.name, latitude: plan.latitude as number, longitude: plan.longitude as number },
          await response.json(),
        );
        weather.push({ jobNumber: plan.jobNumber, jobName: plan.name, line: `${cast.level} · sustained ${cast.sustainedMph ?? '—'} mph · gust ${cast.gustMph ?? '—'} mph · ${rainLabel(cast.precipChance)}` });
      } catch {
        weather.push({ jobNumber: plan.jobNumber, jobName: plan.name, line: 'Forecast unavailable. Caution 20 mph, stop 30 mph. Rain —' });
      }
    }
  }
  const tmRows = query.kind === 'tm' ? await db.query(`SELECT * FROM workmax_tm`) : [];
  const injuryRows = query.kind === 'injury' ? await db.query(`SELECT * FROM workmax_injuries`) : [];
  const shipmentRows = query.kind === 'shipping' ? await db.query(`SELECT job_number, load_number, ship_date, status, pieces FROM shipments ORDER BY ship_date`) : [];
  const composed = composeReport(query, {
    view,
    userId: user.id,
    requesterName: user.name,
    generatedAt,
    jobs,
    people,
    foremanJobs,
    compliance,
    certs,
    weather,
    tm: tmRows.map((row) => ({
      jobNumber: String(row.job_number),
      ticketDate: String(row.ticket_date),
      description: String(row.description),
      hours: Number(row.hours),
      status: String(row.status),
    })),
    ncrs: (query.kind === 'ncr' ? await db.query(`SELECT job_number, description, reported_at, reported_by, closed_at, occurred_in, corrective_action, improvement_note FROM nonconformances`) : []).map((row) => ({
      jobNumber: String(row.job_number),
      description: String(row.description),
      reportedAt: String(row.reported_at),
      reportedBy: String(row.reported_by),
      closedAt: row.closed_at == null || row.closed_at === '' ? null : String(row.closed_at),
      occurredIn: String(row.occurred_in ?? ''),
      correctiveAction: String(row.corrective_action ?? ''),
      improvementNote: String(row.improvement_note ?? ''),
    })),
    shipments: shipmentRows.map((row) => ({
      jobNumber: String(row.job_number),
      loadNumber: String(row.load_number),
      shipDate: String(row.ship_date),
      status: String(row.status),
      pieces: String(row.pieces),
    })),
    injuries: injuryRows.map((row) => ({
      jobNumber: String(row.job_number),
      occurredOn: String(row.occurred_on),
      employeeName: String(row.employee_name),
      summary: String(row.summary),
    })),
  });
  if (!composed.ok) throw new HttpError(403, composed.error);
  const company = companyById(user.companyId) ?? MULL_COMPANY;
  const brand = { name: company.shortName, color: company.primaryColor };
  const file = renderReport(composed.document, format, brand);
  const sentTo = deliveryAddress(user.email);
  const mail = reportMessage(composed.document, file.filename, sentTo, brand);
  await createEmailSender().send({
    to: [sentTo],
    cc: [],
    subject: mail.subject,
    html: mail.html,
    text: mail.text,
    attachments: [{ filename: file.filename, contentType: file.contentType, content: Buffer.from(file.bytes) }],
  });
  return {
    sentTo,
    filename: file.filename,
    contentType: file.contentType,
    subject: mail.subject,
    text: mail.text,
    base64: Buffer.from(file.bytes).toString('base64'),
  };
}
