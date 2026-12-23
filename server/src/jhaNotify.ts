import { randomUUID } from 'node:crypto';
import type { Request } from 'express';
import type { Jha } from '../../shared/fieldOps';
import {
  isAssignedForemanRole,
  jhaAlertBody,
  jhaAlertMatches,
  jhaAlertTitle,
  JHA_NOTIFY_THRESHOLD,
  siteForemanMatches,
  withJhaSignOff,
  type NotifiedForeman,
} from '../../shared/jhaNotify';
import type { User } from '../../shared/types';
import type { Database } from './db';
import { createEmailSender } from './email';
import { clientIp, deviceName, writeAudit } from './security';

export type AssignedForeman = { id: string; name: string; email: string };

function appOrigin(): string {
  return String(process.env.APP_ORIGIN || process.env.APP_PUBLIC_URL || 'http://localhost:8081').replace(/\/+$/, '');
}

function truthy(value: unknown): boolean {
  return value === true || value === 1 || value === 't' || value === 'true';
}

export async function assignedForemenForJob(db: Database, jobNumber: string): Promise<AssignedForeman[]> {
  const crew = await db.query(
    `SELECT u.id, u.name, u.email, u.role, u.field_superintendent, u.active
     FROM users u
     JOIN crew_assignments c ON c.user_id = u.id
     WHERE c.job_number = $1 AND u.active = TRUE`,
    [jobNumber],
  );
  const found = new Map<string, AssignedForeman>();
  for (const row of crew) {
    if (!isAssignedForemanRole({ role: String(row.role), fieldSuperintendent: truthy(row.field_superintendent) })) continue;
    found.set(String(row.id), { id: String(row.id), name: String(row.name), email: String(row.email ?? '') });
  }

  const sites = await db.query(`SELECT foreman FROM job_sites WHERE job_number = $1`, [jobNumber]);
  const siteForeman = String(sites[0]?.foreman ?? '');
  if (siteForeman.trim()) {
    const people = await db.query(
      `SELECT id, name, email, role, field_superintendent FROM users WHERE active = TRUE`,
    );
    for (const row of people) {
      if (!isAssignedForemanRole({ role: String(row.role), fieldSuperintendent: truthy(row.field_superintendent) })) continue;
      if (!siteForemanMatches(String(row.name), siteForeman)) continue;
      found.set(String(row.id), { id: String(row.id), name: String(row.name), email: String(row.email ?? '') });
    }
  }
  return [...found.values()];
}

export async function notifyForemenOfJha(
  db: Database,
  input: { jha: Jha; creator: User; req: Request },
): Promise<{ jha: Jha; notifiedForemen: NotifiedForeman[] }> {
  const assigned = await assignedForemenForJob(db, input.jha.jobNumber);
  const pendingIds = assigned.map((person) => person.id);
  await db.query(`UPDATE jhas SET pending_foreman_ids_json = $1 WHERE id = $2`, [JSON.stringify(pendingIds), input.jha.id]);

  const recipients = assigned.filter((person) => person.id !== input.creator.id);
  const title = jhaAlertTitle(input.jha.jobNumber);
  const body = jhaAlertBody(input.jha.id, input.jha.title, input.jha.jobNumber, input.creator.name);
  const link = `${appOrigin()}/jha`;
  const text = `${body}\n\nOpen JHAs: ${link}`;
  const html = `<p>${escapeHtml(body)}</p><p><a href="${escapeHtml(link)}">Open JHAs</a></p>`;
  const sender = createEmailSender();
  const now = new Date().toISOString();
  const notifiedForemen: NotifiedForeman[] = [];

  for (const person of recipients) {
    let emailed = false;
    if (person.email) {
      try {
        await sender.send({ to: [person.email], cc: [], subject: title, html, text });
        emailed = true;
      } catch {
        emailed = false;
      }
    }
    await db.query(
      `INSERT INTO notifications (id, user_id, job_number, threshold, title, body, created_at, subject, html, text_body, sent_to)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
      [randomUUID(), person.id, input.jha.jobNumber, JHA_NOTIFY_THRESHOLD, title, body, now, title, html, text, emailed ? person.email : ''],
    );
    notifiedForemen.push({ id: person.id, name: person.name, email: person.email, emailed, inApp: true });
  }

  await writeAudit({
    companyId: input.creator.companyId ?? 'co-mull',
    actorId: input.creator.id,
    actorName: input.creator.name,
    role: input.creator.role,
    action: 'jha.create',
    target: input.jha.id,
    ip: clientIp(input.req),
    device: deviceName(String(input.req.headers['user-agent'] ?? '')),
    userAgent: String(input.req.headers['user-agent'] ?? ''),
    outcome: 'ok',
    jobNumber: input.jha.jobNumber,
    detail: notifiedForemen.length
      ? `JHA saved. Notified ${notifiedForemen.map((person) => person.name).join(', ')}`
      : 'JHA saved. No assigned foreman to notify',
  });

  return { jha: withJhaSignOff({ ...input.jha, pendingForemanIds: pendingIds }), notifiedForemen };
}

export async function clearForemanSignOff(db: Database, jha: Jha, userId: string): Promise<string[]> {
  const pending = (jha.pendingForemanIds ?? []).filter((id) => id !== userId);
  await db.query(`UPDATE jhas SET pending_foreman_ids_json = $1 WHERE id = $2`, [JSON.stringify(pending), jha.id]);
  const notes = await db.query(
    `SELECT id, body FROM notifications WHERE user_id = $1 AND job_number = $2 AND threshold = $3 AND read_at IS NULL`,
    [userId, jha.jobNumber, JHA_NOTIFY_THRESHOLD],
  );
  const now = new Date().toISOString();
  for (const note of notes) {
    if (!jhaAlertMatches(String(note.body ?? ''), jha.id)) continue;
    await db.query(`UPDATE notifications SET read_at = $1 WHERE id = $2 AND user_id = $3`, [now, String(note.id), userId]);
  }
  return pending;
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
