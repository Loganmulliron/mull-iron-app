import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import type { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import type { Database } from './db';
import { hashRounds } from './auth';
import {
  clearLock,
  deviceName,
  GENERIC_AUTH_ERROR,
  hitLimit,
  limitFor,
  lockMessage,
  noteFailure,
  privilegedNewDevice,
  readSecuritySettings,
  sessionStatus,
  unusualExport,
  unusualFailureBurst,
  type AuditEvent,
  type LimitName,
  type LockState,
  type SecuritySettings,
  DEFAULT_SECURITY,
} from '../../shared/security';

let raw: Database | null = null;
const buckets = new Map<string, number[]>();

export function bindSecurity(db: Database): void {
  raw = db;
}

export function resetSecurityBuckets(): void {
  buckets.clear();
}

export function securityHeaders(): Record<string, string> {
  return {
    'Strict-Transport-Security': 'max-age=15552000; includeSubDomains',
    'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'; base-uri 'none'",
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  };
}

export function applySecurityHeaders(_req: Request, res: Response): void {
  for (const [key, value] of Object.entries(securityHeaders())) res.setHeader(key, value);
}

export function clientIp(req: Request): string {
  if (process.env.TRUST_PROXY === '1') {
    const forwarded = String(req.headers['x-forwarded-for'] ?? '').split(',')[0]?.trim();
    if (forwarded) return forwarded.slice(0, 80);
  }
  return String(req.ip || req.socket?.remoteAddress || 'local').slice(0, 80);
}

export function takeLimit(name: LimitName, key: string, now = Date.now()): { allowed: boolean; retryAfter: number } {
  const rule = limitFor(name);
  const id = `${name}:${key}`;
  const result = hitLimit(buckets.get(id) ?? [], now, rule.windowMs, rule.limit);
  buckets.set(id, result.hits);
  return result;
}

function db(): Database {
  if (!raw) throw new Error('Security store is not ready.');
  return raw;
}

function lockKey(companyId: string, account: string): string {
  return `${companyId}:${account.trim().toLowerCase()}`;
}

export async function readLock(companyId: string, account: string): Promise<LockState | null> {
  const rows = await db().query('SELECT failures, window_start, locked_until, lock_count FROM auth_lockouts WHERE id = $1', [lockKey(companyId, account)]);
  const row = rows[0];
  if (!row) return null;
  return {
    failures: Number(row.failures ?? 0),
    windowStart: Date.parse(String(row.window_start)),
    lockedUntil: row.locked_until ? Date.parse(String(row.locked_until)) : null,
    lockCount: Number(row.lock_count ?? 0),
  };
}

export async function writeLock(companyId: string, account: string, state: LockState): Promise<void> {
  const id = lockKey(companyId, account);
  await db().query(
    `INSERT INTO auth_lockouts (id, company_id, account_key, failures, window_start, locked_until, lock_count)
     VALUES ($1,$2,$3,$4,$5,$6,$7)
     ON CONFLICT (id) DO UPDATE SET failures = EXCLUDED.failures, window_start = EXCLUDED.window_start, locked_until = EXCLUDED.locked_until, lock_count = EXCLUDED.lock_count`,
    [id, companyId, account.trim().toLowerCase(), state.failures, new Date(state.windowStart).toISOString(), state.lockedUntil ? new Date(state.lockedUntil).toISOString() : null, state.lockCount],
  );
}

export async function registerFailure(companyId: string, account: string, timeZone: string): Promise<{ locked: boolean; message: string }> {
  const current = await readLock(companyId, account);
  if (current?.lockedUntil && current.lockedUntil > Date.now()) {
    return { locked: true, message: lockMessage(current.lockedUntil, timeZone) };
  }
  const next = noteFailure(current, Date.now());
  await writeLock(companyId, account, next.state);
  if (next.locked && next.state.lockedUntil) return { locked: true, message: lockMessage(next.state.lockedUntil, timeZone) };
  return { locked: false, message: GENERIC_AUTH_ERROR };
}

export async function unlockAccount(companyId: string, account: string): Promise<void> {
  const current = await readLock(companyId, account);
  await writeLock(companyId, account, clearLock(current));
}

export async function pinMatches(pin: string, salt: string, hash: string): Promise<boolean> {
  if (!pin || !hash) return false;
  if (hash.startsWith('$2')) return bcrypt.compare(pin, hash);
  if (!salt) return false;
  const digest = createHash('sha256').update(`${salt}:${pin}`).digest('hex');
  const left = Buffer.from(hash);
  const right = Buffer.from(digest);
  return left.length === right.length && timingSafeEqual(left, right);
}

export async function hashPin(pin: string): Promise<{ salt: string; hash: string }> {
  return { salt: 'bcrypt', hash: await bcrypt.hash(pin, hashRounds()) };
}

export function newRefreshToken(): { token: string; hash: string } {
  const token = randomBytes(32).toString('hex');
  return { token, hash: createHash('sha256').update(token).digest('hex') };
}

export async function createSession(input: {
  companyId: string;
  userId: string;
  role: string;
  device: string;
  ip: string;
  userAgent: string;
}): Promise<{ id: string; refreshToken: string }> {
  const id = randomUUID();
  const refresh = newRefreshToken();
  const now = new Date().toISOString();
  const seen = await db().query(
    'SELECT id FROM sessions WHERE company_id = $1 AND user_id = $2 AND device = $3 AND revoked_at IS NULL',
    [input.companyId, input.userId, input.device],
  );
  await db().query(
    `INSERT INTO sessions (id, company_id, user_id, refresh_hash, created_at, last_seen, last_auth, device, platform, ip, user_agent, revoked_at)
     VALUES ($1,$2,$3,$4,$5,$5,$5,$6,$6,$7,$8,NULL)`,
    [id, input.companyId, input.userId, refresh.hash, now, input.device, input.ip, input.userAgent.slice(0, 240)],
  );
  if (privilegedNewDevice(input.role, Boolean(seen[0]))) {
    await writeAudit({
      companyId: input.companyId,
      actorId: input.userId,
      actorName: '',
      role: input.role,
      action: 'security.alert',
      target: input.userId,
      ip: input.ip,
      device: input.device,
      userAgent: input.userAgent,
      outcome: 'ok',
      jobNumber: '',
      detail: 'Sign-in from a new device',
    });
  }
  return { id, refreshToken: refresh.token };
}

export async function touchSession(id: string, role: string, settings: SecuritySettings): Promise<'ok' | 'idle' | 'absolute' | 'revoked'> {
  const rows = await db().query('SELECT * FROM sessions WHERE id = $1', [id]);
  const row = rows[0];
  if (!row) return 'revoked';
  const status = sessionStatus(
    {
      createdAt: Date.parse(String(row.created_at)),
      lastSeen: Date.parse(String(row.last_seen)),
      revoked: row.revoked_at != null && row.revoked_at !== '',
    },
    Date.now(),
    role,
    settings,
  );
  if (status !== 'ok') return status;
  await db().query('UPDATE sessions SET last_seen = $1 WHERE id = $2', [new Date().toISOString(), id]);
  return 'ok';
}

export async function sessionAuthAt(id: string): Promise<number | null> {
  const rows = await db().query('SELECT last_auth FROM sessions WHERE id = $1 AND revoked_at IS NULL', [id]);
  if (!rows[0]) return null;
  return Date.parse(String(rows[0].last_auth));
}

export async function markAuthed(id: string): Promise<void> {
  const now = new Date().toISOString();
  await db().query('UPDATE sessions SET last_auth = $1, last_seen = $1 WHERE id = $2', [now, id]);
}

export async function revokeSession(companyId: string, id: string): Promise<boolean> {
  const rows = await db().query('UPDATE sessions SET revoked_at = $1 WHERE id = $2 AND company_id = $3 AND revoked_at IS NULL RETURNING id', [new Date().toISOString(), id, companyId]);
  return Boolean(rows[0]);
}

export async function revokeUserSessions(companyId: string, userId: string): Promise<number> {
  const rows = await db().query('UPDATE sessions SET revoked_at = $1 WHERE company_id = $2 AND user_id = $3 AND revoked_at IS NULL RETURNING id', [new Date().toISOString(), companyId, userId]);
  return rows.length;
}

export async function rotateRefresh(companyId: string, refreshToken: string): Promise<{ sessionId: string; userId: string; refreshToken: string } | null> {
  const hash = createHash('sha256').update(refreshToken).digest('hex');
  const rows = await db().query('SELECT * FROM sessions WHERE refresh_hash = $1 AND company_id = $2 AND revoked_at IS NULL', [hash, companyId]);
  const row = rows[0];
  if (!row) return null;
  const next = newRefreshToken();
  await db().query('UPDATE sessions SET refresh_hash = $1, last_seen = $2, last_auth = $2 WHERE id = $3', [next.hash, new Date().toISOString(), row.id]);
  return { sessionId: String(row.id), userId: String(row.user_id), refreshToken: next.token };
}

export async function listSessions(companyId: string, userId: string) {
  const rows = await db().query(
    'SELECT id, device, ip, created_at, last_seen, revoked_at, user_agent FROM sessions WHERE company_id = $1 AND user_id = $2 ORDER BY last_seen DESC',
    [companyId, userId],
  );
  return rows.map((row) => ({
    id: String(row.id),
    device: String(row.device ?? ''),
    ip: String(row.ip ?? ''),
    createdAt: String(row.created_at),
    lastSeen: String(row.last_seen),
    revoked: row.revoked_at != null && row.revoked_at !== '',
    userAgent: String(row.user_agent ?? ''),
  }));
}

export async function companySecurity(companyId: string): Promise<SecuritySettings> {
  const rows = await db().query('SELECT security_json FROM companies WHERE id = $1', [companyId]);
  if (!rows[0]) return DEFAULT_SECURITY;
  try {
    return readSecuritySettings(JSON.parse(String(rows[0].security_json || '{}')));
  } catch {
    return DEFAULT_SECURITY;
  }
}

export async function writeAudit(event: Omit<AuditEvent, 'id' | 'at'> & { at?: string }): Promise<void> {
  if (!raw) return;
  const detail = event.detail.replace(/\b[A-Za-z0-9_\-]{32,}\b/g, '[redacted]');
  await db().query(
    `INSERT INTO audit_events (id, company_id, actor_id, actor_name, role, action, target, ip, device, user_agent, at, outcome, job_number, detail)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
    [
      randomUUID(),
      event.companyId,
      event.actorId,
      event.actorName.slice(0, 120),
      event.role.slice(0, 40),
      event.action.slice(0, 80),
      event.target.slice(0, 160),
      event.ip.slice(0, 80),
      (event.device || deviceName(event.userAgent)).slice(0, 80),
      event.userAgent.slice(0, 240),
      event.at ?? new Date().toISOString(),
      event.outcome,
      event.jobNumber.slice(0, 40),
      detail.slice(0, 240),
    ],
  );
  if (event.action === 'auth.login' && event.outcome === 'denied') {
    const recent = await db().query(
      `SELECT COUNT(*)::int AS n FROM audit_events WHERE company_id = $1 AND action = 'auth.login' AND outcome = 'denied' AND at > $2`,
      [event.companyId, new Date(Date.now() - 15 * 60 * 1000).toISOString()],
    );
    if (unusualFailureBurst(Number(recent[0]?.n ?? 0))) {
      await db().query(
        `INSERT INTO audit_events (id, company_id, actor_id, actor_name, role, action, target, ip, device, user_agent, at, outcome, job_number, detail)
         VALUES ($1,$2,$3,$4,$5,'security.alert',$6,$7,$8,$9,$10,'ok','',$11)`,
        [randomUUID(), event.companyId, event.actorId, event.actorName, event.role, event.target, event.ip, event.device, event.userAgent.slice(0, 240), new Date().toISOString(), 'Burst of failed sign-ins'],
      );
    }
  }
}

export async function noteExport(companyId: string, actorId: string, rowCount: number): Promise<void> {
  const recent = await db().query(
    `SELECT COUNT(*)::int AS n FROM audit_events WHERE company_id = $1 AND action = 'export' AND at > $2`,
    [companyId, new Date(Date.now() - 10 * 60 * 1000).toISOString()],
  );
  if (unusualExport(Number(recent[0]?.n ?? 0), rowCount)) {
    await writeAudit({
      companyId,
      actorId,
      actorName: '',
      role: '',
      action: 'security.alert',
      target: actorId,
      ip: '',
      device: '',
      userAgent: '',
      outcome: 'ok',
      jobNumber: '',
      detail: 'Large or frequent export',
    });
  }
}

export { deviceName, GENERIC_AUTH_ERROR, lockMessage };
