import type { Express, Request } from 'express';
import {
  buildNcrDigest,
  isDigestRecipient,
  manualDigestKind,
  ncrDigestWindow,
  readNcrDigestSchedule,
  scheduledDigestKinds,
  type NcrDigestItem,
  type NcrDigestSchedule,
  type NcrDigestWindowKind,
} from '../../shared/ncrDigest';
import { companyById, MULL_COMPANY } from '../../shared/company';
import type { User } from '../../shared/types';
import { createEmailSender } from './email';
import type { Database } from './db';
import { HttpError } from './http';
import { viewFrom } from './hoursRoutes';

type Auth = { requireUser(req: Request): Promise<User> };

function zonedNow(timeZone: string, now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    weekday: 'short',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const pick = (type: string) => parts.find((part) => part.type === type)?.value ?? '';
  const weekdayMap: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  return {
    today: `${pick('year')}-${pick('month')}-${pick('day')}`,
    weekday: weekdayMap[pick('weekday')] ?? now.getDay(),
    stamp: `${pick('hour')}:${pick('minute')}`,
  };
}

async function scheduleFor(db: Database, companyId: string): Promise<NcrDigestSchedule> {
  const rows = await db.query('SELECT value FROM app_settings WHERE key = $1 AND company_id = $2', ['ncr_digest_schedule', companyId]);
  return readNcrDigestSchedule(rows[0]?.value);
}

async function digestTime(db: Database, companyId: string): Promise<string> {
  const rows = await db.query('SELECT value FROM app_settings WHERE key = $1 AND company_id = $2', ['digest_time', companyId]);
  return String(rows[0]?.value ?? '05:30');
}

async function lastSent(db: Database, companyId: string): Promise<string> {
  const rows = await db.query('SELECT value FROM app_settings WHERE key = $1', [`ncr_digest_last:${companyId}`]);
  return String(rows[0]?.value ?? '');
}

async function markSent(db: Database, companyId: string, key: string) {
  await db.query(
    `INSERT INTO app_settings (key, value, company_id) VALUES ($1,$2,$3) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
    [`ncr_digest_last:${companyId}`, key, companyId],
  );
}

async function loadItems(db: Database, companyId: string): Promise<NcrDigestItem[]> {
  const rows = await db.query(
    'SELECT job_number, description, occurred_in, corrective_action, improvement_note, reported_at, closed_at FROM nonconformances WHERE company_id = $1',
    [companyId],
  );
  return rows.map((row) => ({
    jobNumber: String(row.job_number),
    description: String(row.description),
    occurredIn: String(row.occurred_in ?? ''),
    correctiveAction: String(row.corrective_action ?? ''),
    improvementNote: String(row.improvement_note ?? ''),
    reportedAt: String(row.reported_at),
    closedAt: row.closed_at == null || row.closed_at === '' ? null : String(row.closed_at),
  }));
}

async function recipients(db: Database, companyId: string) {
  const rows = await db.query(
    'SELECT id, email, name, role, field_superintendent, active FROM users WHERE company_id = $1 AND active = TRUE',
    [companyId],
  );
  return rows
    .filter((row) => isDigestRecipient({
      role: String(row.role),
      fieldSuperintendent: row.field_superintendent === true || row.field_superintendent === 1,
      active: true,
    }))
    .map((row) => ({ id: String(row.id), email: String(row.email), name: String(row.name) }));
}

export async function sendNcrDigest(db: Database, companyId: string, kind: NcrDigestWindowKind, today: string) {
  const company = companyById(companyId);
  const companyRows = await db.query('SELECT short_name, timezone FROM companies WHERE id = $1', [companyId]);
  const companyName = String(companyRows[0]?.short_name || company?.shortName || 'Company');
  const window = ncrDigestWindow(today, kind);
  const summary = buildNcrDigest(await loadItems(db, companyId), window.from, window.to, kind, companyName);
  const people = await recipients(db, companyId);
  const sender = createEmailSender();
  let sent = false;
  let mailError = '';
  if (!people.length) {
    mailError = 'No Field Superintendent is assigned yet.';
  } else {
    try {
      await sender.send({
        to: people.map((person) => person.email),
        cc: [],
        subject: summary.subject,
        html: summary.html,
        text: summary.text,
      });
      sent = sender.provider !== 'console' ? true : true;
    } catch (error) {
      mailError = error instanceof Error ? error.message : 'Email was not sent.';
      sent = false;
    }
  }
  return {
    ...summary,
    recipients: people,
    sent,
    provider: sender.provider,
    message: mailError || (people.length ? `Digest ready for ${people.map((person) => person.email).join(', ')}.` : 'No Field Superintendent is assigned yet.'),
  };
}

export function startNcrDigestScheduler(db: Database) {
  if (process.env.NODE_ENV === 'test') return;
  setInterval(() => {
    void (async () => {
      const companies = await db.query('SELECT id, timezone FROM companies');
      for (const company of companies) {
        const companyId = String(company.id);
        const zone = String(company.timezone || 'America/New_York');
        const clock = zonedNow(zone);
        const schedule = await scheduleFor(db, companyId);
        const kinds = scheduledDigestKinds(schedule, clock.weekday);
        if (!kinds.length) continue;
        if (clock.stamp !== await digestTime(db, companyId)) continue;
        for (const kind of kinds) {
          const key = `${clock.today}:${kind}`;
          const previous = await lastSent(db, companyId);
          if (previous.split(',').includes(key)) continue;
          await sendNcrDigest(db, companyId, kind, clock.today);
          const next = [...previous.split(',').filter(Boolean), key].slice(-8).join(',');
          await markSent(db, companyId, next);
        }
      }
    })().catch((error) => console.error('Nonconformance digest failed', error));
  }, 30_000).unref?.();
}

export function mountNcrDigestRoutes(app: Express, db: Database, rawDb: Database, auth: Auth) {
  app.post('/api/nonconformances/digest/send', async (req, res) => {
    const user = await auth.requireUser(req);
    if (user.role !== 'admin' || viewFrom(req, user) !== 'admin') throw new HttpError(403, 'You do not have access to that.');
    const companyId = user.companyId ?? MULL_COMPANY.id;
    const companyRows = await rawDb.query('SELECT timezone FROM companies WHERE id = $1', [companyId]);
    const clock = zonedNow(String(companyRows[0]?.timezone || 'America/New_York'));
    const schedule = await scheduleFor(rawDb, companyId);
    const kind = req.body?.window === 'current' || req.body?.window === 'previous'
      ? req.body.window
      : manualDigestKind(schedule, clock.weekday);
    const result = await sendNcrDigest(rawDb, companyId, kind, clock.today);
    res.json(result);
  });
}

export { scheduleFor };
