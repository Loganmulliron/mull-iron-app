import { randomUUID } from 'node:crypto';
import type { Express, Request } from 'express';
import {
  DEFAULT_ALERTS,
  decideAlerts,
  emailsFor,
  parseCc,
  parseThresholds,
  type AlertPerson,
  type JobCheck,
  type StoredAlert,
} from '../../shared/hourAlerts';
import { countableLines, usedHours, type HourLine } from '../../shared/jobHours';
import { isFieldSuperintendent } from '../../shared/compliance';
import { addDays } from '../../shared/hourAlerts';
import { localISODate } from '../../shared/timesheet';
import type { User } from '../../shared/types';
import type { Database } from './db';
import { createEmailSender } from './email';
import { companyStore } from './companyScope';
import { companyById, MULL_COMPANY } from '../../shared/company';
import { HttpError } from './http';

type Auth = { requireUser(req: Request): Promise<User> };

const LOGO = String(process.env.EMAIL_LOGO_URL ?? 'https://loganmulliron.github.io/mull-iron-app/favicon.ico');
const LINK_BASE = String(process.env.APP_PUBLIC_URL ?? 'https://loganmulliron.github.io/mull-iron-app');

export async function loadAlertSettings(db: Database) {
  const stored = await db.query<{ key: string; value: string }>(
    `SELECT key, value FROM app_settings WHERE key IN ('hour_alerts_enabled', 'hour_alert_thresholds', 'hour_alert_cc')`,
  );
  const map = Object.fromEntries(stored.map((row) => [row.key, row.value]));
  return {
    enabled: map.hour_alerts_enabled == null ? DEFAULT_ALERTS.enabled : map.hour_alerts_enabled !== 'false',
    thresholds: map.hour_alert_thresholds ? parseThresholds(map.hour_alert_thresholds) : DEFAULT_ALERTS.thresholds,
    cc: map.hour_alert_cc ? parseCc(map.hour_alert_cc) : [],
  };
}

export async function runHourAlertCheck(db: Database) {
  const settings = await loadAlertSettings(db);
  const today = localISODate(new Date());
  const from = addDays(today, -6);
  const budgets = await db.query(`SELECT job_number, job_name, field_hours, shop_hours, pm_user_id FROM job_budgets`);
  const weeks = await db.query(
    `SELECT w.foreman_id, w.status, l.job_number, l.worker_name, l.work_date, l.regular_hours, l.overtime_hours
     FROM timesheet_weeks w JOIN timesheet_lines l ON l.week_id = w.id`,
  );
  const grouped = new Map<string, HourLine[]>();
  for (const row of weeks) {
    const key = `${row.foreman_id}|${row.status}`;
    const list = grouped.get(key) ?? [];
    list.push({
      jobNumber: String(row.job_number),
      workerName: String(row.worker_name),
      workDate: String(row.work_date),
      regularHours: Number(row.regular_hours),
      overtimeHours: Number(row.overtime_hours),
    });
    grouped.set(key, list);
  }
  const lines = countableLines([...grouped.entries()].map(([key, group]) => ({ foremanId: key.split('|')[0], status: key.split('|')[1], lines: group })));
  const workmax = await db.query(`SELECT job_number, employee_name, work_date, regular_hours, overtime_hours FROM workmax_time`);
  for (const row of workmax) {
    lines.push({
      jobNumber: String(row.job_number),
      workerName: String(row.employee_name),
      workDate: String(row.work_date),
      regularHours: Number(row.regular_hours),
      overtimeHours: Number(row.overtime_hours),
    });
  }
  const jobs: JobCheck[] = budgets.map((row) => {
    const jobNumber = String(row.job_number);
    return {
      jobNumber,
      jobName: String(row.job_name),
      allotted: Number(row.field_hours) + Number(row.shop_hours),
      used: usedHours(lines, jobNumber),
      last7: usedHours(lines, jobNumber, from, today),
      pmUserId: row.pm_user_id == null ? null : String(row.pm_user_id),
    };
  });
  const existingRows = await db.query(`SELECT job_number, threshold, sent_at, recipients FROM job_hour_alerts`);
  const existing: StoredAlert[] = existingRows.map((row) => ({
    jobNumber: String(row.job_number),
    threshold: Number(row.threshold),
    sentAt: String(row.sent_at),
    recipients: String(row.recipients).split(', ').filter(Boolean),
  }));
  const change = decideAlerts(jobs, existing, settings, today);
  for (const item of change.reset) {
    await db.query(`DELETE FROM job_hour_alerts WHERE job_number = $1 AND threshold = $2`, [item.jobNumber, item.threshold]);
  }
  const users = await db.query(`SELECT id, name, email, role, field_superintendent, project_manager FROM users WHERE active = TRUE`);
  const people: AlertPerson[] = users.map((row) => ({
    id: String(row.id),
    name: String(row.name),
    email: String(row.email),
    role: String(row.role) as AlertPerson['role'],
    fieldSuperintendent: row.field_superintendent === true || row.field_superintendent === 1,
    projectManager: row.project_manager === true || row.project_manager === 1 || row.role === 'pm',
  }));
  const company = companyById(companyStore.getStore() ?? '') ?? MULL_COMPANY;
  const emails = emailsFor(change, people, settings, LINK_BASE, LOGO, { name: company.shortName, color: company.primaryColor });
  const sender = createEmailSender();
  const sent = [];
  for (const email of emails) {
    if (email.to.length) await sender.send({ to: email.to, cc: email.cc, subject: email.subject, html: email.html, text: email.text });
    const now = new Date().toISOString();
    await db.query(
      `INSERT INTO job_hour_alerts (job_number, threshold, sent_at, recipients) VALUES ($1,$2,$3,$4)`,
      [email.jobNumber, email.threshold, now, email.sentTo],
    );
    for (const userId of email.userIds) {
      await db.query(
        `INSERT INTO notifications (id, user_id, job_number, threshold, title, body, created_at, subject, html, text_body, sent_to)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
        [randomUUID(), userId, email.jobNumber, email.threshold, email.subject, email.text, now, email.subject, email.html, email.text, email.sentTo],
      );
    }
    sent.push({ jobNumber: email.jobNumber, threshold: email.threshold, sentTo: email.sentTo, subject: email.subject, provider: sender.provider });
  }
  return { sent, reset: change.reset, provider: sender.provider };
}

export function mountHourAlertRoutes(app: Express, db: Database, auth: Auth) {
  app.get('/api/reports/job-hour-alerts', async (req, res) => {
    const user = await auth.requireUser(req);
    if (user.role !== 'admin' && !isFieldSuperintendent(user)) throw new HttpError(403, 'You do not have access to that.');
    res.json(await runHourAlertCheck(db));
  });

  app.get('/api/notifications', async (req, res) => {
    const user = await auth.requireUser(req);
    const rows = await db.query(
      `SELECT id, job_number, threshold, title, body, created_at, read_at, subject, html, text_body, sent_to
       FROM notifications WHERE user_id = $1 ORDER BY created_at DESC`,
      [user.id],
    );
    res.json({
      notifications: rows.map((row) => ({
        id: String(row.id),
        jobNumber: String(row.job_number),
        threshold: Number(row.threshold),
        title: String(row.title),
        body: String(row.body),
        createdAt: String(row.created_at),
        readAt: row.read_at == null ? null : String(row.read_at),
        subject: String(row.subject ?? ''),
        html: String(row.html ?? ''),
        text: String(row.text_body ?? ''),
        sentTo: String(row.sent_to ?? ''),
      })),
    });
  });

  app.post('/api/notifications/:id/read', async (req, res) => {
    const user = await auth.requireUser(req);
    await db.query(`UPDATE notifications SET read_at = $1 WHERE id = $2 AND user_id = $3`, [new Date().toISOString(), String(req.params.id), user.id]);
    res.json({ ok: true });
  });
}
