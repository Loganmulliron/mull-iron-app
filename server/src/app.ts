import { createHash, createPublicKey, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import cors from 'cors';
import jwt from 'jsonwebtoken';
import { EMERGENCY_FIELDS } from '../../content/injuryGuide';
import type { Contact, JobSite } from '../../content/types';
import type { ExportRow, HoursLine, TimesheetLine, TimesheetWeek, User, WeekStatus } from '../../shared/types';
import { readPlanInput, type PlanStep, type SitePlan } from '../../shared/plans';
import { holds, VIEW_ROLES, type ViewRole } from '../../shared/roles';
import { viewFrom } from './hoursRoutes';
import {
  canTransition,
  exportFilename,
  filterExportRows,
  mondayOf,
  summarize,
  toCsv,
  validateWeek,
} from '../../shared/timesheet';
import { checkPassword, hashPassword, readToken, signToken } from './auth';
import {
  applySecurityHeaders,
  bindSecurity,
  clientIp,
  companySecurity,
  createSession,
  deviceName,
  GENERIC_AUTH_ERROR,
  lockMessage,
  hashPin,
  listSessions,
  markAuthed,
  pinMatches,
  readLock,
  registerFailure,
  resetSecurityBuckets,
  revokeSession,
  revokeUserSessions,
  rotateRefresh,
  sessionAuthAt,
  takeLimit,
  touchSession,
  unlockAccount,
  writeAudit,
} from './security';
import { filterAudit, needsStepUp, readSecuritySettings, type AuditEvent } from '../../shared/security';
import { assertMicrosoftClaims, demoModeEnabled, isOfficeAccount, microsoftConfigReady, productionProblems, readMicrosoftConfig } from '../../shared/entra';
import { readDeliverySettings } from '../../shared/delivery';
import { bindPairing, issuePairing, readPairing, revokePairing, revokeUserPairings } from './pairing';
import { companyStore, wrapCompany } from './companyScope';
import { CO_MULL, type Company } from '../../shared/company';
import type { Database, Row } from './db';
import { closeDb, getDb, migrate } from './db';
import { mountAssistant } from './assistant';
import { apiCallbackUri, frontendOrigin, microsoftExchanges, microsoftTokenBody, takeMicrosoftExchange } from './microsoftAuth';
import { mountBackupRoutes, startBackupScheduler } from './backupRoutes';
import { mountHourAlertRoutes, runHourAlertCheck } from './hourAlerts';
import { mountFieldRoutes } from './fieldRoutes';
import { mountDeliveryRoutes, userFromApiToken } from './deliveryRoutes';
import { mountScheduleRoutes } from './scheduleRoutes';
import { mountPermissionRoutes } from './permissionRoutes';
import { mountHoursRoutes } from './hoursRoutes';
import { mountReportRoutes } from './reports';
import { mountWorkmaxRoutes } from './workmaxRoutes';
import { mountOfficeRoutes } from './officeRoutes';
import { mountImportRoutes } from './importRoutes';
import { mountNcrDigestRoutes, startNcrDigestScheduler } from './ncrDigest';
import { mountLiftPlanRoutes } from './liftPlanRoutes';
import { HttpError } from './http';
import { seed } from './seed';

export { HttpError };

function snake(key: string): string {
  return key.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);
}

function param(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0] ?? '';
  return value ?? '';
}

function queryValue(value: unknown): string {
  if (Array.isArray(value)) return String(value[0] ?? '');
  if (value == null) return '';
  return String(value);
}

function mapUser(row: Row): User {
  return {
    id: String(row.id),
    email: String(row.email),
    name: String(row.name),
    role: String(row.role) as User['role'],
    phone: String(row.phone ?? ''),
    title: String(row.title ?? ''),
    department: String(row.department ?? ''),
    safetyCoordinator: row.safety_coordinator === true || row.safety_coordinator === 1,
    fieldSuperintendent: row.field_superintendent === true || row.field_superintendent === 1,
    projectManager: row.project_manager === true || row.project_manager === 1 || row.role === 'pm',
    companyId: String(row.company_id ?? CO_MULL),
  };
}

function mapSite(row: Row): JobSite {
  const emergency = Object.fromEntries(
    EMERGENCY_FIELDS.map((field) => [field.key, String(row[snake(field.key)] ?? '')]),
  );
  return {
    ...(emergency as unknown as JobSite),
    id: String(row.id),
    name: String(row.name),
    jobNumber: String(row.job_number),
    active: row.active === true || row.active === 1,
  };
}

function mapPlan(row: Row): SitePlan {
  let steps: PlanStep[] = [];
  try {
    const parsed = JSON.parse(String(row.steps_json ?? '[]'));
    if (Array.isArray(parsed)) steps = parsed as PlanStep[];
  } catch {
    steps = [];
  }
  return {
    id: String(row.id),
    name: String(row.name),
    kind: String(row.kind) as SitePlan['kind'],
    jobNumber: String(row.job_number ?? ''),
    example: row.example === true || row.example === 1,
    exampleLabel: String(row.example_label ?? ''),
    address: String(row.address ?? ''),
    hospital: String(row.hospital ?? ''),
    notes: String(row.notes ?? ''),
    latitude: row.latitude == null ? undefined : Number(row.latitude),
    longitude: row.longitude == null ? undefined : Number(row.longitude),
    sortOrder: Number(row.sort_order ?? 0),
    steps,
  };
}

function mapContact(row: Row): Contact {
  return {
    id: String(row.id),
    name: String(row.name),
    title: String(row.title ?? ''),
    department: String(row.department ?? ''),
    phone: String(row.phone ?? ''),
    email: String(row.email ?? ''),
    active: row.active === true || row.active === 1,
  };
}

function mapLine(row: Row): TimesheetLine {
  return {
    id: String(row.id),
    workerId: row.worker_id == null ? null : String(row.worker_id),
    workerName: String(row.worker_name),
    jobNumber: String(row.job_number),
    jobName: String(row.job_name ?? ''),
    costCode: String(row.cost_code ?? ''),
    workDate: String(row.work_date),
    regularHours: Number(row.regular_hours),
    overtimeHours: Number(row.overtime_hours),
    notes: String(row.notes ?? ''),
  };
}

function mapWeek(row: Row, lines: TimesheetLine[]): TimesheetWeek {
  const totals = summarize(lines);
  return {
    id: String(row.id),
    foremanId: String(row.foreman_id),
    foremanName: String(row.foreman_name ?? ''),
    weekStart: String(row.week_start),
    status: String(row.status) as WeekStatus,
    reviewNote: String(row.review_note ?? ''),
    submittedAt: row.submitted_at == null ? null : String(row.submitted_at),
    reviewedAt: row.reviewed_at == null ? null : String(row.reviewed_at),
    lines,
    totals: { regular: totals.regular, overtime: totals.overtime },
  };
}

function normalizeLines(input: unknown): HoursLine[] {
  if (!Array.isArray(input)) throw new HttpError(400, 'Hours are missing.');
  return input.map((raw) => {
    const row = (raw ?? {}) as Record<string, unknown>;
    return {
      workerName: String(row.workerName ?? ''),
      workerId: row.workerId ? String(row.workerId) : null,
      jobNumber: String(row.jobNumber ?? ''),
      jobName: String(row.jobName ?? ''),
      costCode: String(row.costCode ?? ''),
      workDate: String(row.workDate ?? ''),
      regularHours: Number(row.regularHours),
      overtimeHours: Number(row.overtimeHours),
      notes: String(row.notes ?? ''),
    };
  });
}

function cleanText(value: unknown, label: string, max: number): string {
  const text = String(value ?? '').trim();
  if (text.length > max) throw new HttpError(400, `${label} is too long.`);
  return text;
}

function mapCompany(row: Row): Company {
  const features = JSON.parse(String(row.features_json ?? '{}')) as Company['features'] & { assistantEnabled?: boolean; assistantInstructions?: string };
  return {
    id: String(row.id),
    displayName: String(row.display_name),
    shortName: String(row.short_name),
    code: String(row.code),
    logoFull: String(row.logo_full ?? ''),
    logoMark: String(row.logo_mark ?? ''),
    primaryColor: String(row.primary_color),
    accentColor: String(row.accent_color),
    timezone: String(row.timezone),
    address: String(row.address ?? ''),
    assistantName: String(row.assistant_name),
    assistantEnabled: features.assistantEnabled !== false,
    assistantInstructions: String(features.assistantInstructions ?? ''),
    emailFromName: String(row.email_from_name),
    emailReplyTo: String(row.email_reply_to),
    tagline: String(row.tagline ?? ''),
    features: {
      weather: features.weather !== false,
      workmax: features.workmax !== false,
      shop: features.shop !== false,
      schedule: features.schedule !== false,
    },
    security: readSecuritySettings(JSON.parse(String(row.security_json || '{}'))),
    microsoft: readMicrosoftConfig(JSON.parse(String(row.microsoft_json || '{}'))),
    delivery: readDeliverySettings(JSON.parse(String(row.delivery_json || '{}')), String(row.short_name || row.display_name || 'Company')),
  };
}

const microsoftPending = new Map<string, { verifier: string; nonce: string; companyHint: string; exp: number }>();

export function buildApp(rawDb: Database) {
  bindSecurity(rawDb);
  bindPairing(rawDb);
  const db = wrapCompany(rawDb);
  const app = express();
  const origins = (process.env.CORS_ORIGINS ?? '').split(',').map((item) => item.trim()).filter(Boolean);
  app.use(cors({ origin: origins.length ? origins : true, allowedHeaders: ['Content-Type', 'Authorization', 'x-view-as', 'x-step-up-pin'] }));
  app.use(express.json({ limit: '16mb' }));
  app.use((req, res, next) => {
    applySecurityHeaders(req, res);
    const path = req.path;
    const method = req.method.toUpperCase();
    const kind = method === 'POST' && (path === '/api/auth/login' || path === '/api/auth/pin' || path === '/api/access/verify')
      ? 'ip'
      : path.startsWith('/api/assistant')
        ? 'assistant'
        : path.includes('/pin')
          ? 'pinReset'
          : path.includes('/export')
            ? 'export'
            : path.includes('/photo')
              ? 'photo'
              : null;
    if (!kind) return next();
    const limit = takeLimit(kind, clientIp(req));
    if (!limit.allowed) {
      res.setHeader('Retry-After', String(limit.retryAfter));
      res.status(429).json({ error: 'Too many requests. Try again shortly.' });
      return;
    }
    next();
  });
  app.use((req, _res, next) => {
    const header = String(req.headers.authorization ?? '');
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    void (async () => {
      let companyId = '';
      if (token.startsWith('fops_')) {
        const found = await userFromApiToken(rawDb, token);
        companyId = found?.companyId ?? '';
        if (found) (req as typeof req & { apiBot?: boolean }).apiBot = true;
      } else if (token) {
        try {
          companyId = readToken(token).companyId ?? '';
        } catch {
          companyId = '';
        }
      }
      companyStore.run(companyId, () => next());
    })().catch(next);
  });

  async function requireUser(req: Request): Promise<User> {
    const header = String(req.headers.authorization ?? '');
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    if (!token) throw new HttpError(401, 'Sign in required.');
    if (token.startsWith('fops_')) {
      const found = await userFromApiToken(rawDb, token);
      if (!found) throw new HttpError(401, 'Sign in required.');
      const tokenRows = await rawDb.query('SELECT * FROM users WHERE id = $1 AND active = TRUE', [found.userId]);
      if (!tokenRows[0]) throw new HttpError(401, 'Sign in required.');
      (req as Request & { apiBot?: boolean }).apiBot = true;
      return mapUser(tokenRows[0]);
    }
    let payload: ReturnType<typeof readToken>;
    try {
      payload = readToken(token);
    } catch {
      throw new HttpError(401, 'Sign in required.');
    }
    const rows = await db.query('SELECT * FROM users WHERE id = $1 AND active = TRUE', [payload.sub]);
    if (!rows[0]) throw new HttpError(401, 'Sign in required.');
    const user = mapUser(rows[0]);
    if (payload.sid) {
      const settings = await companySecurity(user.companyId ?? CO_MULL);
      const office = user.role === 'admin' || user.role === 'pm' || user.projectManager || user.fieldSuperintendent || user.safetyCoordinator;
      const status = await touchSession(payload.sid, office ? 'admin' : user.role, settings);
      if (status !== 'ok') throw new HttpError(401, 'This session has ended. Sign in again.');
    }
    return user;
  }

  async function issueSession(req: Request, user: User) {
    const settings = await companySecurity(user.companyId ?? CO_MULL);
    const created = await createSession({
      companyId: user.companyId ?? CO_MULL,
      userId: user.id,
      role: user.role,
      device: deviceName(String(req.headers['user-agent'] ?? '')),
      ip: clientIp(req),
      userAgent: String(req.headers['user-agent'] ?? ''),
    });
    const authAt = new Date().toISOString();
    return { token: signToken(user, { sid: created.id, authAt }), refreshToken: created.refreshToken, sessionId: created.id, settings };
  }

  async function assertStepUp(req: Request, user: User) {
    const header = String(req.headers.authorization ?? '');
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    const payload = readToken(token);
    if (!payload.sid) return;
    const settings = await companySecurity(user.companyId ?? CO_MULL);
    const at = await sessionAuthAt(payload.sid);
    if (at == null || !needsStepUp(at, Date.now(), settings)) return;
    const pin = String(req.headers['x-step-up-pin'] ?? req.body?.stepUpPin ?? '');
    const rows = await db.query('SELECT pin_salt, pin_hash FROM users WHERE id = $1', [user.id]);
    const ok = await pinMatches(pin, String(rows[0]?.pin_salt ?? ''), String(rows[0]?.pin_hash ?? ''));
    if (!ok) throw new HttpError(401, 'Confirm with your PIN. The last sign-in is older than the step-up window.');
    await markAuthed(payload.sid);
  }

  function requireRole(user: User, ...roles: User['role'][]) {
    if (!roles.includes(user.role)) throw new HttpError(403, 'You do not have access to that.');
  }

  async function linesForWeeks(whereSql: string, params: unknown[]): Promise<Map<string, TimesheetLine[]>> {
    const rows = await db.query(
      `SELECT l.* FROM timesheet_lines l
       JOIN timesheet_weeks w ON w.id = l.week_id
       WHERE ${whereSql}
       ORDER BY l.work_date, l.worker_name`,
      params,
    );
    const grouped = new Map<string, TimesheetLine[]>();
    for (const row of rows) {
      const id = String(row.week_id);
      const list = grouped.get(id) ?? [];
      list.push(mapLine(row));
      grouped.set(id, list);
    }
    return grouped;
  }

  async function loadWeekById(id: string): Promise<TimesheetWeek> {
    const rows = await db.query(
      `SELECT w.*, u.name AS foreman_name
       FROM timesheet_weeks w JOIN users u ON u.id = w.foreman_id
       WHERE w.id = $1`,
      [id],
    );
    if (!rows[0]) throw new HttpError(404, 'Timesheet not found.');
    const lines = await db.query(
      'SELECT * FROM timesheet_lines WHERE week_id = $1 ORDER BY work_date, worker_name',
      [id],
    );
    return mapWeek(rows[0], lines.map(mapLine));
  }

  app.get('/', (_req, res) => {
    res.json({ service: 'fieldops', health: '/api/health' });
  });

  app.get('/api/health', async (_req, res) => {
    await db.query('SELECT 1 AS ok');
    res.json({ ok: true, service: 'fieldops', database: db.label });
  });

  app.post('/api/companies/lookup', async (req, res) => {
    const code = String(req.body?.code ?? '').trim();
    const rows = await db.query(`SELECT * FROM companies WHERE code = $1`, [code]);
    if (!rows[0]) throw new HttpError(401, 'That access code is not right.');
    res.json({ company: mapCompany(rows[0]) });
  });

  app.get('/api/company', async (req, res) => {
    const user = await requireUser(req);
    const rows = await db.query(`SELECT * FROM companies WHERE id = $1`, [user.companyId]);
    if (!rows[0]) throw new HttpError(404, 'Company not found.');
    res.json({ company: mapCompany(rows[0]) });
  });

  app.put('/api/company', async (req, res) => {
    const user = await requireUser(req);
    requireRole(user, 'admin');
    const current = await db.query(`SELECT * FROM companies WHERE id = $1`, [user.companyId]);
    if (!current[0]) throw new HttpError(404, 'Company not found.');
    const displayName = cleanText(req.body?.displayName, 'Display name', 80);
    const shortName = cleanText(req.body?.shortName, 'Short name', 40);
    const timezone = cleanText(req.body?.timezone, 'Timezone', 64);
    const address = cleanText(req.body?.address, 'Address', 200);
    const assistantName = cleanText(req.body?.assistantName, 'Assistant name', 40);
    const emailFromName = cleanText(req.body?.emailFromName, 'From name', 80);
    const emailReplyTo = cleanText(req.body?.emailReplyTo, 'Reply-to', 120);
    const tagline = cleanText(req.body?.tagline, 'Tagline', 80);
    const primaryColor = cleanText(req.body?.primaryColor, 'Primary color', 7);
    const accentColor = cleanText(req.body?.accentColor, 'Accent color', 7);
    if (!/^#[0-9A-Fa-f]{6}$/.test(primaryColor) || !/^#[0-9A-Fa-f]{6}$/.test(accentColor)) {
      throw new HttpError(400, 'Colors are hex values like #2A3E8E.');
    }
    const logoMark = String(req.body?.logoMark ?? current[0].logo_mark ?? '');
    const logoFull = String(req.body?.logoFull ?? current[0].logo_full ?? '');
    if (logoMark.length > 300_000 || logoFull.length > 300_000) throw new HttpError(400, 'Logo is too large.');
    const features = {
      weather: req.body?.features?.weather !== false,
      workmax: req.body?.features?.workmax !== false,
      shop: req.body?.features?.shop !== false,
      schedule: req.body?.features?.schedule !== false,
      assistantEnabled: req.body?.assistantEnabled !== false,
      assistantInstructions: String(req.body?.assistantInstructions ?? '').slice(0, 500),
    };
    await assertStepUp(req, user);
    const security = readSecuritySettings(req.body?.security);
    const microsoft = readMicrosoftConfig(req.body?.microsoft);
    const delivery = readDeliverySettings(req.body?.delivery, shortName);
    await db.query(
      `UPDATE companies SET display_name=$1, short_name=$2, logo_full=$3, logo_mark=$4, primary_color=$5, accent_color=$6, timezone=$7, address=$8, assistant_name=$9, email_from_name=$10, email_reply_to=$11, tagline=$12, features_json=$13, security_json=$14, microsoft_json=$15, delivery_json=$16 WHERE id=$17`,
      [displayName, shortName, logoFull, logoMark, primaryColor, accentColor, timezone, address, assistantName, emailFromName, emailReplyTo, tagline, JSON.stringify(features), JSON.stringify(security), JSON.stringify(microsoft), JSON.stringify(delivery), user.companyId],
    );
    const saved = await db.query(`SELECT * FROM companies WHERE id = $1`, [user.companyId]);
    await writeAudit({ companyId: user.companyId ?? CO_MULL, actorId: user.id, actorName: user.name, role: user.role, action: 'company.settings', target: user.companyId ?? '', ip: clientIp(req), device: deviceName(String(req.headers['user-agent'] ?? '')), userAgent: String(req.headers['user-agent'] ?? ''), outcome: 'ok', jobNumber: '', detail: 'Company settings saved' });
    res.json({ company: mapCompany(saved[0]) });
  });

  const accessAttempts = new Map<string, { count: number; resetAt: number }>();

  function clientKey(req: Request): string {
    const forwarded = req.headers['x-forwarded-for'];
    const raw = Array.isArray(forwarded) ? forwarded[0] : forwarded;
    return String(raw || req.socket.remoteAddress || 'local').split(',')[0].trim();
  }

  function tooManyAttempts(key: string): boolean {
    const now = Date.now();
    const row = accessAttempts.get(key);
    if (!row || row.resetAt < now) return false;
    return row.count >= 8;
  }

  function noteFailedAttempt(key: string) {
    const now = Date.now();
    const row = accessAttempts.get(key);
    if (!row || row.resetAt < now) {
      accessAttempts.set(key, { count: 1, resetAt: now + 15 * 60 * 1000 });
      return;
    }
    row.count += 1;
  }

  app.post('/api/access/verify', async (req, res) => {
    const key = clientKey(req);
    if (tooManyAttempts(key)) throw new HttpError(429, 'Too many tries. Wait 15 minutes and try again.');
    const given = String(req.body?.code ?? '').trim();
    const rows = await db.query(`SELECT id, code FROM companies WHERE code = $1`, [given]);
    if (!rows[0]) {
      noteFailedAttempt(key);
      throw new HttpError(401, 'That access code is not right.');
    }
    accessAttempts.delete(key);
    res.json({ ok: true, companyId: String(rows[0].id) });
  });

  app.put('/api/settings/access-code', async (req, res) => {
    const user = await requireUser(req);
    requireRole(user, 'admin');
    const code = String(req.body?.code ?? '').trim();
    if (code.length < 4 || code.length > 32) throw new HttpError(400, 'Use 4 to 32 characters.');
    await db.query(`UPDATE companies SET code = $1 WHERE id = $2`, [code, user.companyId ?? CO_MULL]);
    res.json({ ok: true });
  });

  const pinAttempts = new Map<string, number>();

  function pinDigest(salt: string, pin: string): string {
    return createHash('sha256').update(`${salt}:${pin}`).digest('hex');
  }

  app.post('/api/auth/role-directory', async (req, res) => {
    const given = String(req.body?.code ?? '').trim();
    const company = await db.query(`SELECT id FROM companies WHERE code = $1`, [given]);
    if (!company[0]) throw new HttpError(401, 'That access code is not right.');
    const rows = await db.query(
      `SELECT id, name, role, safety_coordinator, field_superintendent, project_manager FROM users WHERE company_id = $1 AND active = TRUE ORDER BY name`,
      [String(company[0].id)],
    );
    const people = rows.map((row) => ({
      id: String(row.id),
      name: String(row.name),
      role: String(row.role) as User['role'],
      safetyCoordinator: row.safety_coordinator === true || row.safety_coordinator === 1,
      fieldSuperintendent: row.field_superintendent === true || row.field_superintendent === 1,
      projectManager: row.project_manager === true || row.project_manager === 1 || row.role === 'pm',
    }));
    res.json({
      roles: VIEW_ROLES.map((role) => ({
        id: role.id,
        label: role.label,
        hint: role.hint,
        people: people.filter((person) => holds(person, role.id)).map((person) => ({ id: person.id, name: person.name })),
      })),
    });
  });

  app.post('/api/auth/pin', async (req, res) => {
    const userId = String(req.body?.userId ?? '');
    const pin = String(req.body?.pin ?? '');
    const view = String(req.body?.view ?? '') as ViewRole;
    const accountLimit = takeLimit('account', `pin:${userId || 'unknown'}`);
    if (!accountLimit.allowed) {
      res.setHeader('Retry-After', String(accountLimit.retryAfter));
      throw new HttpError(429, 'Too many requests. Try again shortly.');
    }
    const rows = await db.query('SELECT * FROM users WHERE id = $1 AND active = TRUE', [userId]);
    const row = rows[0];
    const companyId = row ? String(row.company_id ?? CO_MULL) : 'unknown';
    const key = `pin:${userId || 'missing'}`;
    const existing = await readLock(companyId, key);
    if (existing?.lockedUntil && existing.lockedUntil > Date.now()) throw new HttpError(401, lockMessage(existing.lockedUntil));
    const ok = row ? await pinMatches(pin, String(row.pin_salt ?? ''), String(row.pin_hash ?? '')) : false;
    if (!ok) {
      const failed = await registerFailure(companyId, key, 'America/New_York');
      await writeAudit({ companyId, actorId: userId, actorName: '', role: '', action: 'auth.login', target: userId, ip: clientIp(req), device: deviceName(String(req.headers['user-agent'] ?? '')), userAgent: String(req.headers['user-agent'] ?? ''), outcome: 'denied', jobNumber: '', detail: failed.locked ? 'PIN lockout' : 'PIN rejected' });
      throw new HttpError(401, failed.locked ? failed.message : GENERIC_AUTH_ERROR);
    }
    const user = mapUser(row!);
    const pairingTokenIn = String(req.body?.pairingToken ?? '');
    if (pairingTokenIn) {
      const pairing = await readPairing(pairingTokenIn);
      if (!pairing || pairing.userId !== user.id) throw new HttpError(401, 'This device is not linked.');
    }
    if (!holds(user, view)) throw new HttpError(403, 'That person does not hold this role.');
    await unlockAccount(companyId, key);
    const session = await issueSession(req, user);
    await writeAudit({ companyId, actorId: user.id, actorName: user.name, role: user.role, action: 'auth.login', target: user.id, ip: clientIp(req), device: deviceName(String(req.headers['user-agent'] ?? '')), userAgent: String(req.headers['user-agent'] ?? ''), outcome: 'ok', jobNumber: '', detail: 'PIN sign-in' });
    const pairingToken = pairingTokenIn || (await issuePairing(companyId, user.id, deviceName(String(req.headers['user-agent'] ?? ''))));
    res.json({ token: session.token, refreshToken: session.refreshToken, user, view, pairingToken });
  });

  app.post('/api/admin/users/:id/reset-password', async (req, res) => {
    const user = await requireUser(req);
    if (user.role !== 'admin' || viewFrom(req, user) !== 'admin') throw new HttpError(403, 'You do not have access to that.');
    const password = String(req.body?.password ?? '').trim();
    if (password.length < 10) throw new HttpError(400, 'Use a password of at least 10 characters.');
    const id = param(req.params.id);
    const companyId = user.companyId ?? CO_MULL;
    const found = await rawDb.query('SELECT id, name FROM users WHERE id = $1 AND company_id = $2 AND active = TRUE', [id, companyId]);
    if (!found[0]) throw new HttpError(404, 'Person not found.');
    const passwordHash = await hashPassword(password);
    await rawDb.query('UPDATE users SET password_hash = $1 WHERE id = $2 AND company_id = $3', [passwordHash, id, companyId]);
    const token = String(req.headers.authorization ?? '').replace(/^Bearer\s+/i, '');
    const sid = token ? readToken(token).sid : '';
    if (id === user.id && sid) {
      await rawDb.query('UPDATE sessions SET revoked_at = $1 WHERE company_id = $2 AND user_id = $3 AND id <> $4 AND revoked_at IS NULL', [new Date().toISOString(), companyId, id, sid]);
    } else {
      await rawDb.query('UPDATE sessions SET revoked_at = $1 WHERE company_id = $2 AND user_id = $3 AND revoked_at IS NULL', [new Date().toISOString(), companyId, id]);
    }
    await writeAudit({ companyId, actorId: user.id, actorName: user.name, role: 'admin', action: 'auth.password_reset', target: id, ip: clientIp(req), device: deviceName(String(req.headers['user-agent'] ?? '')), userAgent: String(req.headers['user-agent'] ?? ''), outcome: 'ok', jobNumber: '', detail: 'Password reset' });
    res.json({ ok: true });
  });

  app.post('/api/auth/change-password', async (req, res) => {
    const user = await requireUser(req);
    const currentPassword = String(req.body?.currentPassword ?? '');
    const newPassword = String(req.body?.newPassword ?? '').trim();
    if (newPassword.length < 10) throw new HttpError(400, 'Use a password of at least 10 characters.');
    const rows = await rawDb.query('SELECT password_hash FROM users WHERE id = $1 AND company_id = $2', [user.id, user.companyId ?? CO_MULL]);
    const ok = rows[0] ? await checkPassword(currentPassword, String(rows[0].password_hash)) : false;
    if (!ok) throw new HttpError(401, 'The current password is not right.');
    const passwordHash = await hashPassword(newPassword);
    await rawDb.query('UPDATE users SET password_hash = $1 WHERE id = $2 AND company_id = $3', [passwordHash, user.id, user.companyId ?? CO_MULL]);
    await writeAudit({ companyId: user.companyId ?? CO_MULL, actorId: user.id, actorName: user.name, role: user.role, action: 'auth.password_changed', target: user.id, ip: clientIp(req), device: deviceName(String(req.headers['user-agent'] ?? '')), userAgent: String(req.headers['user-agent'] ?? ''), outcome: 'ok', jobNumber: '', detail: 'Password changed' });
    res.json({ ok: true });
  });

  app.post('/api/me/pin', async (req, res) => {
    const user = await requireUser(req);
    const pin = String(req.body?.pin ?? '');
    if (!/^\d{4}$/.test(pin)) throw new HttpError(400, 'Use a 4-digit PIN.');
    const next = await hashPin(pin);
    await db.query('UPDATE users SET pin_salt = $1, pin_hash = $2 WHERE id = $3', [next.salt, next.hash, user.id]);
    res.json({ ok: true });
  });

  app.post('/api/people/:id/pin', async (req, res) => {
    const user = await requireUser(req);
    if (viewFrom(req, user) !== 'admin') throw new HttpError(403, 'You do not have access to that.');
    const pin = String(req.body?.pin ?? '');
    if (!/^\d{4}$/.test(pin)) throw new HttpError(400, 'Use a 4-digit PIN.');
    const id = param(req.params.id);
    const found = await db.query('SELECT id FROM users WHERE id = $1 AND active = TRUE', [id]);
    if (!found[0]) throw new HttpError(404, 'Person not found.');
    await assertStepUp(req, user);
    const next = await hashPin(pin);
    await db.query('UPDATE users SET pin_salt = $1, pin_hash = $2 WHERE id = $3', [next.salt, next.hash, id]);
    await unlockAccount(String(found[0] ? user.companyId : CO_MULL), `pin:${id}`);
    await writeAudit({ companyId: user.companyId ?? CO_MULL, actorId: user.id, actorName: user.name, role: user.role, action: 'pin.reset', target: id, ip: clientIp(req), device: deviceName(String(req.headers['user-agent'] ?? '')), userAgent: String(req.headers['user-agent'] ?? ''), outcome: 'ok', jobNumber: '', detail: 'PIN reset' });
    res.json({ ok: true });
  });

  app.post('/api/auth/login', async (req, res) => {
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    const password = String(req.body?.password ?? '');
    const accountLimit = takeLimit('account', email || 'unknown');
    if (!accountLimit.allowed) {
      res.setHeader('Retry-After', String(accountLimit.retryAfter));
      throw new HttpError(429, 'Too many requests. Try again shortly.');
    }
    const rows = await db.query('SELECT * FROM users WHERE lower(email) = $1 AND active = TRUE', [email]);
    const row = rows[0];
    const companyId = row ? String(row.company_id ?? CO_MULL) : 'unknown';
    const existing = await readLock(companyId, email || 'missing');
    if (existing?.lockedUntil && existing.lockedUntil > Date.now()) throw new HttpError(401, lockMessage(existing.lockedUntil));
    const ok = row ? await checkPassword(password, String(row.password_hash)) : false;
    if (!ok) {
      const failed = await registerFailure(companyId, email || 'missing', 'America/New_York');
      await writeAudit({ companyId, actorId: row ? String(row.id) : '', actorName: '', role: '', action: 'auth.login', target: email, ip: clientIp(req), device: deviceName(String(req.headers['user-agent'] ?? '')), userAgent: String(req.headers['user-agent'] ?? ''), outcome: 'denied', jobNumber: '', detail: failed.locked ? 'Password lockout' : 'Password rejected' });
      throw new HttpError(401, failed.locked ? failed.message : GENERIC_AUTH_ERROR);
    }
    const user = mapUser(row!);
    const companyRows = await rawDb.query('SELECT * FROM companies WHERE id = $1', [companyId]);
    const microsoft = readMicrosoftConfig(JSON.parse(String(companyRows[0]?.microsoft_json || '{}')));
    if (microsoft.requireOffice && isOfficeAccount(user)) {
      throw new HttpError(403, 'Use Sign in with Microsoft for this office account.');
    }
    await unlockAccount(companyId, email);
    const session = await issueSession(req, user);
    const pairingToken = await issuePairing(companyId, user.id, deviceName(String(req.headers['user-agent'] ?? '')));
    await writeAudit({ companyId, actorId: user.id, actorName: user.name, role: user.role, action: 'auth.login', target: user.id, ip: clientIp(req), device: deviceName(String(req.headers['user-agent'] ?? '')), userAgent: String(req.headers['user-agent'] ?? ''), outcome: 'ok', jobNumber: '', detail: 'Password sign-in' });
    await writeAudit({ companyId, actorId: user.id, actorName: user.name, role: user.role, action: 'device.pair', target: user.id, ip: clientIp(req), device: deviceName(String(req.headers['user-agent'] ?? '')), userAgent: String(req.headers['user-agent'] ?? ''), outcome: 'ok', jobNumber: '', detail: 'Device linked' });
    res.json({ token: session.token, refreshToken: session.refreshToken, user, pairingToken, company: companyRows[0] ? mapCompany(companyRows[0]) : null });
  });

  app.get('/api/auth/pairing', async (req, res) => {
    const token = String(req.headers['x-pairing-token'] ?? '');
    const pairing = await readPairing(token);
    if (!pairing) throw new HttpError(401, 'This device is not linked.');
    const rows = await rawDb.query('SELECT * FROM companies WHERE id = $1', [pairing.companyId]);
    const users = await rawDb.query('SELECT id, name FROM users WHERE id = $1 AND active = TRUE', [pairing.userId]);
    if (!rows[0] || !users[0]) throw new HttpError(401, 'This device is not linked.');
    res.json({ company: mapCompany(rows[0]), userId: pairing.userId, name: String(users[0].name) });
  });

  app.post('/api/auth/unlink', async (req, res) => {
    const token = String(req.headers['x-pairing-token'] ?? req.body?.pairingToken ?? '');
    const pairing = await readPairing(token);
    await revokePairing(token);
    if (pairing) {
      await writeAudit({ companyId: pairing.companyId, actorId: pairing.userId, actorName: '', role: '', action: 'device.unlink', target: pairing.userId, ip: clientIp(req), device: '', userAgent: String(req.headers['user-agent'] ?? ''), outcome: 'ok', jobNumber: '', detail: 'Device unlinked' });
    }
    res.json({ ok: true });
  });

  app.post('/api/auth/microsoft/start', async (req, res) => {
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    const rows = email ? await rawDb.query('SELECT company_id FROM users WHERE lower(email) = $1 AND active = TRUE', [email]) : [];
    const companyId = rows[0] ? String(rows[0].company_id) : '';
    const company = companyId ? await rawDb.query('SELECT microsoft_json FROM companies WHERE id = $1', [companyId]) : [];
    const config = readMicrosoftConfig(JSON.parse(String(company[0]?.microsoft_json || '{}')));
    if (!microsoftConfigReady(config)) throw new HttpError(400, 'Microsoft sign-in is not set up for this account.');
    const state = randomBytes(16).toString('hex');
    const nonce = randomBytes(16).toString('hex');
    const verifier = randomBytes(32).toString('base64url');
    const challenge = createHash('sha256').update(verifier).digest('base64url');
    microsoftPending.set(state, { verifier, nonce, companyHint: companyId, exp: Date.now() + 10 * 60 * 1000 });
    const redirect = apiCallbackUri();
    const url = new URL(`https://login.microsoftonline.com/${config.tenantId}/oauth2/v2.0/authorize`);
    url.searchParams.set('client_id', config.clientId);
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('redirect_uri', redirect);
    url.searchParams.set('response_mode', 'query');
    url.searchParams.set('scope', 'openid profile email');
    url.searchParams.set('state', state);
    url.searchParams.set('nonce', nonce);
    url.searchParams.set('code_challenge', challenge);
    url.searchParams.set('code_challenge_method', 'S256');
    res.json({ url: url.toString() });
  });

  app.get('/api/auth/microsoft/callback', async (req, res) => {
    const origin = frontendOrigin();
    const fail = () => {
      if (origin) {
        res.redirect(`${origin}/?ms_error=1`);
        return;
      }
      throw new HttpError(401, 'Microsoft sign-in did not finish.');
    };
    if (queryValue(req.query.error)) {
      console.error('Microsoft callback error', queryValue(req.query.error), queryValue(req.query.error_description).slice(0, 200));
      fail();
      return;
    }
    const state = queryValue(req.query.state);
    const code = queryValue(req.query.code);
    const pending = microsoftPending.get(state);
    microsoftPending.delete(state);
    if (!pending || pending.exp < Date.now() || !code) {
      console.error('Microsoft callback state missing or expired');
      fail();
      return;
    }
    const company = await rawDb.query('SELECT * FROM companies WHERE id = $1', [pending.companyHint]);
    const config = readMicrosoftConfig(JSON.parse(String(company[0]?.microsoft_json || '{}')));
    const redirect = apiCallbackUri();
    const tokenResponse = await fetch(`https://login.microsoftonline.com/${config.tenantId}/oauth2/v2.0/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: microsoftTokenBody({ clientId: config.clientId, code, redirectUri: redirect, verifier: pending.verifier }),
    });
    if (!tokenResponse.ok) {
      let tokenError = '';
      let tokenDetail = '';
      try {
        const payload = await tokenResponse.json() as { error?: string; error_description?: string };
        tokenError = String(payload.error ?? '');
        tokenDetail = String(payload.error_description ?? '').slice(0, 200);
      } catch {
        tokenError = 'unreadable';
      }
      console.error('Microsoft token exchange failed', tokenResponse.status, tokenError, tokenDetail);
      fail();
      return;
    }
    let user;
    let session;
    let pairingToken;
    try {
      const tokens = (await tokenResponse.json()) as { id_token?: string };
      const idToken = String(tokens.id_token ?? '');
      const [head] = idToken.split('.');
      const header = JSON.parse(Buffer.from(head, 'base64url').toString()) as { kid?: string };
      const jwksResponse = await fetch(`https://login.microsoftonline.com/${config.tenantId}/discovery/v2.0/keys`);
      const jwks = (await jwksResponse.json()) as { keys: JsonWebKey[] };
      const jwk = jwks.keys.find((key) => (key as { kid?: string }).kid === header.kid);
      if (!jwk) throw new HttpError(401, 'Microsoft sign-in could not be verified.');
      const key = createPublicKey({ key: jwk, format: 'jwk' });
      const claims = jwt.verify(idToken, key, { algorithms: ['RS256'] }) as Record<string, unknown>;
      const email = assertMicrosoftClaims(claims, { tenantId: config.tenantId, clientId: config.clientId, nonce: pending.nonce, domains: config.domains });
      const users = await rawDb.query('SELECT * FROM users WHERE lower(email) = $1 AND company_id = $2 AND active = TRUE', [email, pending.companyHint]);
      if (!users[0]) throw new HttpError(403, 'No account in this company matches that Microsoft sign-in.');
      user = mapUser(users[0]);
      session = await issueSession(req, user);
      pairingToken = await issuePairing(user.companyId ?? pending.companyHint, user.id, deviceName(String(req.headers['user-agent'] ?? '')));
      await writeAudit({ companyId: user.companyId ?? pending.companyHint, actorId: user.id, actorName: user.name, role: user.role, action: 'auth.microsoft', target: user.id, ip: clientIp(req), device: deviceName(String(req.headers['user-agent'] ?? '')), userAgent: String(req.headers['user-agent'] ?? ''), outcome: 'ok', jobNumber: '', detail: 'Microsoft sign-in' });
    } catch (error) {
      console.error('Microsoft sign-in verification failed', error instanceof Error ? error.message : 'unknown error');
      if (origin) {
        res.redirect(`${origin}/?ms_error=1`);
        return;
      }
      throw error;
    }
    if (origin) {
      const msCode = randomBytes(24).toString('hex');
      microsoftExchanges.set(msCode, {
        token: session.token,
        refreshToken: session.refreshToken,
        user,
        pairingToken,
        company: mapCompany(company[0]),
        exp: Date.now() + 60_000,
      });
      res.redirect(`${origin}/?ms_code=${msCode}`);
      return;
    }
    res.json({ token: session.token, refreshToken: session.refreshToken, user, pairingToken, company: mapCompany(company[0]) });
  });

  app.post('/api/auth/microsoft/exchange', async (req, res) => {
    const code = String(req.body?.code ?? '');
    const row = code ? takeMicrosoftExchange(code) : null;
    if (!row) throw new HttpError(401, 'Microsoft sign-in did not finish.');
    res.json({ token: row.token, refreshToken: row.refreshToken, user: row.user, pairingToken: row.pairingToken, company: row.company });
  });

  app.post('/api/auth/microsoft/demo', async (req, res) => {
    if (!demoModeEnabled()) throw new HttpError(404, 'Not found.');
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    const users = await rawDb.query('SELECT * FROM users WHERE lower(email) = $1 AND active = TRUE', [email]);
    if (!users[0]) throw new HttpError(401, GENERIC_AUTH_ERROR);
    const user = mapUser(users[0]);
    if (!isOfficeAccount(user)) throw new HttpError(403, 'Microsoft sign-in is for office roles.');
    const company = await rawDb.query('SELECT * FROM companies WHERE id = $1', [user.companyId]);
    const session = await issueSession(req, user);
    const pairingToken = await issuePairing(user.companyId ?? CO_MULL, user.id, deviceName(String(req.headers['user-agent'] ?? '')));
    await writeAudit({ companyId: user.companyId ?? CO_MULL, actorId: user.id, actorName: user.name, role: user.role, action: 'auth.microsoft', target: user.id, ip: clientIp(req), device: deviceName(String(req.headers['user-agent'] ?? '')), userAgent: String(req.headers['user-agent'] ?? ''), outcome: 'ok', jobNumber: '', detail: 'Demo Microsoft sign-in' });
    res.json({ token: session.token, refreshToken: session.refreshToken, user, pairingToken, company: company[0] ? mapCompany(company[0]) : null });
  });

  app.post('/api/auth/refresh', async (req, res) => {
    const refreshToken = String(req.body?.refreshToken ?? '');
    const companyId = String(req.body?.companyId ?? '');
    const rotated = await rotateRefresh(companyId, refreshToken);
    if (!rotated) throw new HttpError(401, 'This session has ended. Sign in again.');
    const rows = await db.query('SELECT * FROM users WHERE id = $1 AND active = TRUE', [rotated.userId]);
    if (!rows[0]) throw new HttpError(401, 'This session has ended. Sign in again.');
    const user = mapUser(rows[0]);
    const authAt = new Date().toISOString();
    res.json({ token: signToken(user, { sid: rotated.sessionId, authAt }), refreshToken: rotated.refreshToken, user });
  });

  app.post('/api/auth/logout', async (req, res) => {
    const user = await requireUser(req);
    const header = String(req.headers.authorization ?? '');
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    const sid = readToken(token).sid;
    if (sid) await revokeSession(user.companyId ?? CO_MULL, sid);
    await writeAudit({ companyId: user.companyId ?? CO_MULL, actorId: user.id, actorName: user.name, role: user.role, action: 'auth.logout', target: user.id, ip: clientIp(req), device: deviceName(String(req.headers['user-agent'] ?? '')), userAgent: String(req.headers['user-agent'] ?? ''), outcome: 'ok', jobNumber: '', detail: 'Signed out' });
    res.json({ ok: true });
  });

  app.get('/api/me/sessions', async (req, res) => {
    const user = await requireUser(req);
    res.json({ sessions: await listSessions(user.companyId ?? CO_MULL, user.id) });
  });

  app.delete('/api/me/sessions/:id', async (req, res) => {
    const user = await requireUser(req);
    const id = param(req.params.id);
    const ok = await revokeSession(user.companyId ?? CO_MULL, id);
    if (!ok) throw new HttpError(404, 'Session not found.');
    await writeAudit({ companyId: user.companyId ?? CO_MULL, actorId: user.id, actorName: user.name, role: user.role, action: 'session.revoke', target: id, ip: clientIp(req), device: '', userAgent: String(req.headers['user-agent'] ?? ''), outcome: 'ok', jobNumber: '', detail: 'Signed out a device' });
    res.json({ ok: true });
  });

  app.post('/api/me/sessions/revoke-all', async (req, res) => {
    const user = await requireUser(req);
    const count = await revokeUserSessions(user.companyId ?? CO_MULL, user.id);
    await writeAudit({ companyId: user.companyId ?? CO_MULL, actorId: user.id, actorName: user.name, role: user.role, action: 'session.revoke', target: user.id, ip: clientIp(req), device: '', userAgent: '', outcome: 'ok', jobNumber: '', detail: 'Signed out everywhere' });
    res.json({ ok: true, count });
  });

  app.get('/api/admin/activity', async (req, res) => {
    const user = await requireUser(req);
    if (viewFrom(req, user) !== 'admin') throw new HttpError(403, 'You do not have access to that.');
    const rows = await rawDb.query(
      `SELECT * FROM audit_events WHERE company_id = $1 ORDER BY at DESC LIMIT 500`,
      [user.companyId ?? CO_MULL],
    );
    const events: AuditEvent[] = rows.map((row) => ({
      id: String(row.id),
      companyId: String(row.company_id),
      actorId: String(row.actor_id ?? ''),
      actorName: String(row.actor_name ?? ''),
      role: String(row.role ?? ''),
      action: String(row.action),
      target: String(row.target ?? ''),
      ip: String(row.ip ?? ''),
      device: String(row.device ?? ''),
      userAgent: String(row.user_agent ?? ''),
      at: String(row.at),
      outcome: row.outcome === 'denied' ? 'denied' : 'ok',
      jobNumber: String(row.job_number ?? ''),
      detail: String(row.detail ?? ''),
    }));
    const filtered = filterAudit(events, {
      person: queryValue(req.query.person),
      action: queryValue(req.query.action),
      from: queryValue(req.query.from),
      to: queryValue(req.query.to),
      job: queryValue(req.query.job),
      q: queryValue(req.query.q),
    });
    res.json({ events: filtered, alerts: filtered.filter((event) => event.action === 'security.alert').slice(0, 8) });
  });

  app.get('/api/people/:id/sessions', async (req, res) => {
    const user = await requireUser(req);
    if (viewFrom(req, user) !== 'admin') throw new HttpError(403, 'You do not have access to that.');
    const id = param(req.params.id);
    res.json({ sessions: await listSessions(user.companyId ?? CO_MULL, id) });
  });

  app.post('/api/people/:id/sessions/revoke-all', async (req, res) => {
    const user = await requireUser(req);
    if (viewFrom(req, user) !== 'admin') throw new HttpError(403, 'You do not have access to that.');
    const id = param(req.params.id);
    const count = await revokeUserSessions(user.companyId ?? CO_MULL, id);
    await revokeUserPairings(user.companyId ?? CO_MULL, id);
    await writeAudit({ companyId: user.companyId ?? CO_MULL, actorId: user.id, actorName: user.name, role: user.role, action: 'session.revoke', target: id, ip: clientIp(req), device: '', userAgent: '', outcome: 'ok', jobNumber: '', detail: 'Admin signed out every session and unlinked devices' });
    res.json({ ok: true, count });
  });

  app.post('/api/admin/unlock', async (req, res) => {
    const user = await requireUser(req);
    if (viewFrom(req, user) !== 'admin') throw new HttpError(403, 'You do not have access to that.');
    const account = String(req.body?.account ?? '').trim().toLowerCase();
    if (!account) throw new HttpError(400, 'Name the account to unlock.');
    await unlockAccount(user.companyId ?? CO_MULL, account);
    await unlockAccount(user.companyId ?? CO_MULL, `pin:${account}`);
    await writeAudit({ companyId: user.companyId ?? CO_MULL, actorId: user.id, actorName: user.name, role: user.role, action: 'auth.unlock', target: account, ip: clientIp(req), device: '', userAgent: '', outcome: 'ok', jobNumber: '', detail: 'Account unlocked' });
    res.json({ ok: true });
  });

  app.get('/api/me', async (req, res) => {
    res.json({ user: await requireUser(req) });
  });

  app.get('/api/sites', async (_req, res) => {
    const rows = await db.query(
      'SELECT * FROM job_sites WHERE active = TRUE ORDER BY job_number',
    );
    res.json({ sites: rows.map(mapSite) });
  });

  app.put('/api/sites/:id', async (req, res) => {
    const user = await requireUser(req);
    requireRole(user, 'admin');
    const id = param(req.params.id);
    const existing = await db.query('SELECT id FROM job_sites WHERE id = $1', [id]);
    if (!existing[0]) throw new HttpError(404, 'Job site not found.');
    const name = cleanText(req.body?.name, 'Site name', 120);
    const jobNumber = cleanText(req.body?.jobNumber, 'Job number', 40);
    if (name.length < 2) throw new HttpError(400, 'Enter a site name.');
    if (!jobNumber) throw new HttpError(400, 'Enter a job number.');
    const sets = ['name = $1', 'job_number = $2'];
    const params: unknown[] = [name, jobNumber];
    for (const field of EMERGENCY_FIELDS) {
      const text = cleanText(req.body?.[field.key], field.label, 600);
      params.push(text);
      sets.push(`${snake(field.key)} = $${params.length}`);
    }
    params.push(id);
    try {
      await db.query(`UPDATE job_sites SET ${sets.join(', ')} WHERE id = $${params.length}`, params);
    } catch (error) {
      if ((error as { code?: string }).code === '23505') {
        throw new HttpError(409, 'That job number is already used.');
      }
      throw error;
    }
    const rows = await db.query('SELECT * FROM job_sites WHERE id = $1', [id]);
    res.json({ site: mapSite(rows[0]) });
  });

  app.get('/api/contacts', async (_req, res) => {
    const rows = await db.query(
      'SELECT * FROM contacts WHERE active = TRUE ORDER BY name',
    );
    res.json({ contacts: rows.map(mapContact) });
  });

  app.post('/api/contacts', async (req, res) => {
    const user = await requireUser(req);
    requireRole(user, 'admin');
    const value = readContact(req.body);
    const id = randomUUID();
    await db.query(
      `INSERT INTO contacts (id, name, title, department, phone, email, active)
       VALUES ($1,$2,$3,$4,$5,$6,TRUE)`,
      [id, value.name, value.title, value.department, value.phone, value.email],
    );
    const rows = await db.query('SELECT * FROM contacts WHERE id = $1', [id]);
    res.status(201).json({ contact: mapContact(rows[0]) });
  });

  app.put('/api/contacts/:id', async (req, res) => {
    const user = await requireUser(req);
    requireRole(user, 'admin');
    const id = param(req.params.id);
    const existing = await db.query('SELECT id FROM contacts WHERE id = $1 AND active = TRUE', [id]);
    if (!existing[0]) throw new HttpError(404, 'Contact not found.');
    const value = readContact(req.body);
    await db.query(
      `UPDATE contacts SET name=$1, title=$2, department=$3, phone=$4, email=$5 WHERE id=$6`,
      [value.name, value.title, value.department, value.phone, value.email, id],
    );
    const rows = await db.query('SELECT * FROM contacts WHERE id = $1', [id]);
    res.json({ contact: mapContact(rows[0]) });
  });

  app.delete('/api/contacts/:id', async (req, res) => {
    const user = await requireUser(req);
    requireRole(user, 'admin');
    const id = param(req.params.id);
    const rows = await db.query(
      'UPDATE contacts SET active = FALSE WHERE id = $1 AND active = TRUE RETURNING id',
      [id],
    );
    if (!rows[0]) throw new HttpError(404, 'Contact not found.');
    res.json({ ok: true });
  });

  app.get('/api/plans', async (req, res) => {
    let companyId = companyStore.getStore() || '';
    if (!companyId) {
      const code = String(req.query.company ?? '');
      if (code) {
        const found = await db.query(`SELECT id FROM companies WHERE code = $1`, [code]);
        companyId = found[0] ? String(found[0].id) : '';
      }
    }
    if (!companyId) companyId = CO_MULL;
    const rows = await db.query(
      'SELECT * FROM site_plans WHERE company_id = $1 AND active = TRUE ORDER BY sort_order, name',
      [companyId],
    );
    res.json({ plans: rows.map(mapPlan) });
  });

  app.post('/api/plans', async (req, res) => {
    const user = await requireUser(req);
    requireRole(user, 'admin');
    const parsed = readPlanInput(req.body);
    if (!parsed.ok) throw new HttpError(400, parsed.error);
    if (parsed.value.kind !== 'job') {
      throw new HttpError(400, 'New plans are for job sites. Shop and Other are already in the app.');
    }
    if (!parsed.value.jobNumber) throw new HttpError(400, 'Enter a job number.');
    const taken = await db.query(
      'SELECT id FROM site_plans WHERE active = TRUE AND job_number = $1',
      [parsed.value.jobNumber],
    );
    if (taken[0]) throw new HttpError(409, 'That job number already has a plan.');
    const max = await db.query<{ n: number }>(
      `SELECT COALESCE(MAX(sort_order), 0)::int AS n FROM site_plans WHERE kind = 'job' AND active = TRUE`,
    );
    const sortOrder = Math.min(99, Number(max[0]?.n ?? 0) + 10);
    const id = randomUUID();
    const value = parsed.value;
    await db.query(
      `INSERT INTO site_plans
        (id, name, kind, job_number, example, example_label, address, hospital, notes, steps_json, sort_order, active)
       VALUES ($1,$2,'job',$3,$4,$5,$6,$7,$8,$9,$10,TRUE)`,
      [
        id,
        value.name,
        value.jobNumber,
        value.example,
        value.exampleLabel,
        value.address,
        value.hospital,
        value.notes,
        JSON.stringify(value.steps),
        sortOrder,
      ],
    );
    const rows = await db.query('SELECT * FROM site_plans WHERE id = $1', [id]);
    res.status(201).json({ plan: mapPlan(rows[0]) });
  });

  app.put('/api/plans/:id', async (req, res) => {
    const user = await requireUser(req);
    requireRole(user, 'admin');
    const id = param(req.params.id);
    const existingRows = await db.query('SELECT * FROM site_plans WHERE id = $1 AND active = TRUE', [id]);
    if (!existingRows[0]) throw new HttpError(404, 'Site plan not found.');
    const existing = mapPlan(existingRows[0]);
    const parsed = readPlanInput({ ...(req.body ?? {}), kind: existing.kind === 'job' ? 'job' : existing.kind });
    if (!parsed.ok) throw new HttpError(400, parsed.error);
    const value = parsed.value;
    const kind = existing.kind === 'job' ? 'job' : existing.kind;
    const jobNumber = kind === 'job' ? value.jobNumber : '';
    if (kind === 'job' && !jobNumber) throw new HttpError(400, 'Enter a job number.');
    if (jobNumber) {
      const taken = await db.query(
        'SELECT id FROM site_plans WHERE active = TRUE AND job_number = $1 AND id <> $2',
        [jobNumber, id],
      );
      if (taken[0]) throw new HttpError(409, 'That job number already has a plan.');
    }
    await db.query(
      `UPDATE site_plans
       SET name=$1, kind=$2, job_number=$3, example=$4, example_label=$5, address=$6, hospital=$7, notes=$8, steps_json=$9
       WHERE id=$10`,
      [
        value.name,
        kind,
        jobNumber,
        value.example,
        value.exampleLabel,
        value.address,
        value.hospital,
        value.notes,
        JSON.stringify(value.steps),
        id,
      ],
    );
    const rows = await db.query('SELECT * FROM site_plans WHERE id = $1', [id]);
    res.json({ plan: mapPlan(rows[0]) });
  });

  app.delete('/api/plans/:id', async (req, res) => {
    const user = await requireUser(req);
    requireRole(user, 'admin');
    const id = param(req.params.id);
    const rows = await db.query('SELECT kind FROM site_plans WHERE id = $1 AND active = TRUE', [id]);
    if (!rows[0]) throw new HttpError(404, 'Site plan not found.');
    if (rows[0].kind !== 'job') {
      throw new HttpError(409, 'The shop plan and the company plan stay in the app.');
    }
    await db.query('UPDATE site_plans SET active = FALSE WHERE id = $1', [id]);
    res.json({ ok: true });
  });

  app.get('/api/crew', async (req, res) => {
    const user = await requireUser(req);
    requireRole(user, 'foreman', 'admin');
    const rows = await db.query(
      `SELECT id, name, role, title, phone FROM users
       WHERE active = TRUE AND role IN ('worker', 'foreman')
       ORDER BY name`,
    );
    res.json({
      crew: rows.map((row) => ({
        id: String(row.id),
        name: String(row.name),
        role: String(row.role),
        title: String(row.title ?? ''),
        phone: String(row.phone ?? ''),
      })),
    });
  });

  app.get('/api/timesheets/week/:weekStart', async (req, res) => {
    const user = await requireUser(req);
    requireRole(user, 'foreman');
    let weekStart = '';
    try {
      weekStart = mondayOf(param(req.params.weekStart));
    } catch {
      throw new HttpError(400, 'Week date is not valid.');
    }
    const rows = await db.query(
      'SELECT id FROM timesheet_weeks WHERE foreman_id = $1 AND week_start = $2',
      [user.id, weekStart],
    );
    if (!rows[0]) {
      res.json({ week: null });
      return;
    }
    res.json({ week: await loadWeekById(String(rows[0].id)) });
  });

  app.put('/api/timesheets/week/:weekStart', async (req, res) => {
    const user = await requireUser(req);
    requireRole(user, 'foreman');
    let weekStart = '';
    try {
      weekStart = mondayOf(param(req.params.weekStart));
    } catch {
      throw new HttpError(400, 'Week date is not valid.');
    }
    const action = req.body?.action === 'submit' ? 'submit' : 'save';
    const lines = normalizeLines(req.body?.lines);
    const errors = validateWeek(lines, weekStart);
    if (action === 'submit' && lines.length === 0) errors.push('Add hours before submitting the week.');
    if (errors.length) throw new HttpError(400, 'Fix the hours before saving.', errors);

    const weekId = await db.transaction(async (query) => {
      const found = await query<Row>(
        'SELECT * FROM timesheet_weeks WHERE foreman_id = $1 AND week_start = $2',
        [user.id, weekStart],
      );
      let status: WeekStatus = 'draft';
      let id = '';
      if (!found[0]) {
        id = randomUUID();
        const now = new Date().toISOString();
        await query(
          `INSERT INTO timesheet_weeks
            (id, foreman_id, week_start, status, review_note, updated_at)
           VALUES ($1,$2,$3,'draft','',$4)`,
          [id, user.id, weekStart, now],
        );
      } else {
        id = String(found[0].id);
        status = String(found[0].status) as WeekStatus;
      }
      if (status === 'approved') {
        throw new HttpError(409, 'This week is approved. Ask an admin to reopen it.');
      }
      if (status === 'submitted') {
        throw new HttpError(409, 'This week is with the office. Ask them to reject it before you change it.');
      }
      const next: WeekStatus = action === 'submit' ? 'submitted' : 'draft';
      if (status !== next && !canTransition(status, next, user.role)) {
        throw new HttpError(403, 'You cannot change this timesheet.');
      }
      await query('DELETE FROM timesheet_lines WHERE week_id = $1', [id]);
      for (const line of lines) {
        let jobName = (line.jobName ?? '').trim();
        if (!jobName) {
          const sites = await query<Row>('SELECT name FROM job_sites WHERE job_number = $1', [
            line.jobNumber.trim(),
          ]);
          jobName = sites[0] ? String(sites[0].name) : '';
        }
        let workerId = line.workerId ? String(line.workerId) : null;
        if (workerId) {
          const workers = await query<Row>('SELECT id FROM users WHERE id = $1', [workerId]);
          if (!workers[0]) workerId = null;
        }
        await query(
          `INSERT INTO timesheet_lines
            (id, week_id, worker_id, worker_name, job_number, job_name, cost_code, work_date, regular_hours, overtime_hours, notes)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
          [
            randomUUID(),
            id,
            workerId,
            line.workerName.trim(),
            line.jobNumber.trim(),
            jobName,
            (line.costCode ?? '').trim(),
            line.workDate,
            Number(line.regularHours),
            Number(line.overtimeHours),
            (line.notes ?? '').trim(),
          ],
        );
      }
      const now = new Date().toISOString();
      if (action === 'submit') {
        await query(
          `UPDATE timesheet_weeks
           SET status = 'submitted', submitted_at = $1, review_note = '', reviewed_at = NULL, reviewed_by = NULL, updated_at = $1
           WHERE id = $2`,
          [now, id],
        );
      } else {
        await query(
          `UPDATE timesheet_weeks SET status = 'draft', updated_at = $1 WHERE id = $2`,
          [now, id],
        );
      }
      return id;
    });

    if (action === 'submit') await runHourAlertCheck(db);
    res.json({ week: await loadWeekById(weekId) });
  });

  app.get('/api/timesheets/mine', async (req, res) => {
    const user = await requireUser(req);
    const rows = await db.query(
      `SELECT l.*, w.week_start, w.status, u.name AS foreman_name
       FROM timesheet_lines l
       JOIN timesheet_weeks w ON w.id = l.week_id
       JOIN users u ON u.id = w.foreman_id
       WHERE l.worker_id = $1
       ORDER BY w.week_start DESC, l.work_date, l.job_number`,
      [user.id],
    );
    res.json({
      lines: rows.map((row) => ({
        ...mapLine(row),
        weekStart: String(row.week_start),
        status: String(row.status),
        foremanName: String(row.foreman_name),
      })),
    });
  });

  app.get('/api/timesheets/export.csv', async (req, res) => {
    const user = await requireUser(req);
    requireRole(user, 'admin');
    const weekRaw = queryValue(req.query.week);
    const job = queryValue(req.query.job).trim();
    const approvedOnly = !['0', 'false', 'no'].includes(queryValue(req.query.approvedOnly || '1'));
    let weekStart = '';
    if (weekRaw) {
      try {
        weekStart = mondayOf(weekRaw);
      } catch {
        throw new HttpError(400, 'Week date is not valid.');
      }
    }
    const rows = await db.query(
      `SELECT w.week_start, l.work_date, u.name AS foreman, l.worker_name AS worker,
              l.job_number, l.job_name, l.cost_code, l.regular_hours, l.overtime_hours, l.notes, w.status
       FROM timesheet_lines l
       JOIN timesheet_weeks w ON w.id = l.week_id
       JOIN users u ON u.id = w.foreman_id
       ORDER BY w.week_start, l.work_date, l.worker_name`,
    );
    const exportRows: ExportRow[] = rows.map((row) => ({
      week_start: String(row.week_start),
      work_date: String(row.work_date),
      foreman: String(row.foreman),
      worker: String(row.worker),
      job_number: String(row.job_number),
      job_name: String(row.job_name ?? ''),
      cost_code: String(row.cost_code ?? ''),
      regular_hours: Number(row.regular_hours),
      overtime_hours: Number(row.overtime_hours),
      notes: String(row.notes ?? ''),
      status: String(row.status),
    }));
    const filtered = filterExportRows(exportRows, {
      weekStart: weekStart || undefined,
      jobNumber: job || undefined,
      approvedOnly,
    });
    const filename = exportFilename({ weekStart: weekStart || undefined, jobNumber: job || undefined });
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(toCsv(filtered));
  });

  app.get('/api/timesheets', async (req, res) => {
    const user = await requireUser(req);
    requireRole(user, 'foreman', 'admin');
    const weekRaw = queryValue(req.query.week);
    const status = queryValue(req.query.status);
    let weekStart = '';
    if (weekRaw) {
      try {
        weekStart = mondayOf(weekRaw);
      } catch {
        throw new HttpError(400, 'Week date is not valid.');
      }
    }
    const foremanId = user.role === 'foreman' ? user.id : '';
    const weeks = await db.query(
      `SELECT w.*, u.name AS foreman_name
       FROM timesheet_weeks w JOIN users u ON u.id = w.foreman_id
       WHERE ($1 = '' OR w.week_start = $1)
         AND ($2 = '' OR w.status = $2)
         AND ($3 = '' OR w.foreman_id = $3)
       ORDER BY w.week_start DESC, u.name`,
      [weekStart, status, foremanId],
    );
    const grouped = await linesForWeeks(
      `($1 = '' OR w.week_start = $1) AND ($2 = '' OR w.status = $2) AND ($3 = '' OR w.foreman_id = $3)`,
      [weekStart, status, foremanId],
    );
    res.json({
      weeks: weeks.map((row) => mapWeek(row, grouped.get(String(row.id)) ?? [])),
    });
  });

  app.post('/api/timesheets/:id/review', async (req, res) => {
    const user = await requireUser(req);
    requireRole(user, 'admin');
    const decision = String(req.body?.decision ?? '');
    const note = String(req.body?.note ?? '').trim();
    if (!['approved', 'rejected', 'reopen'].includes(decision)) {
      throw new HttpError(400, 'Choose approve, reject, or reopen.');
    }
    if (decision === 'rejected' && !note) {
      throw new HttpError(400, 'Enter a reason for the rejection.');
    }
    const id = param(req.params.id);
    const rows = await db.query('SELECT * FROM timesheet_weeks WHERE id = $1', [id]);
    if (!rows[0]) throw new HttpError(404, 'Timesheet not found.');
    const status = String(rows[0].status) as WeekStatus;
    const next: WeekStatus = decision === 'reopen' ? 'draft' : (decision as WeekStatus);
    if (!canTransition(status, next, 'admin')) {
      throw new HttpError(409, `This week is ${status} and cannot move to ${next}.`);
    }
    const now = new Date().toISOString();
    await db.query(
      `UPDATE timesheet_weeks
       SET status = $1, review_note = $2, reviewed_at = $3, reviewed_by = $4, updated_at = $5
       WHERE id = $6`,
      [
        next,
        decision === 'reopen' ? '' : note,
        decision === 'reopen' ? null : now,
        decision === 'reopen' ? null : user.id,
        now,
        id,
      ],
    );
    if (next === 'approved' || next === 'draft') await runHourAlertCheck(db);
    res.json({ week: await loadWeekById(id) });
  });

  mountFieldRoutes(app, db, { requireUser, requireRole });
  mountDeliveryRoutes(app, db, rawDb, { requireUser });
  mountScheduleRoutes(app, db, { requireUser });
  mountPermissionRoutes(app, db, { requireUser });
  mountReportRoutes(app, db, { requireUser, requireRole });
  mountHoursRoutes(app, db, { requireUser });
  mountAssistant(app, db, { requireUser });
  mountBackupRoutes(app, db, { requireUser });
  mountHourAlertRoutes(app, db, { requireUser });
  mountWorkmaxRoutes(app, db, { requireUser });
  mountOfficeRoutes(app, db, { requireUser });
  mountImportRoutes(app, db, rawDb, { requireUser });
  mountNcrDigestRoutes(app, db, rawDb, { requireUser });
  mountLiftPlanRoutes(app, db, { requireUser });

  app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (error instanceof HttpError) {
      res.status(error.status).json({ error: error.message, errors: error.details });
      return;
    }
    console.error(error);
    res.status(500).json({ error: 'Something went wrong on the server.' });
  });

  return app;
}

function readContact(body: Record<string, unknown> | undefined) {
  const name = cleanText(body?.name, 'Name', 80);
  const title = cleanText(body?.title, 'Title', 80);
  const department = cleanText(body?.department, 'Department', 80);
  const phone = cleanText(body?.phone, 'Phone', 40);
  const email = cleanText(body?.email, 'Email', 120);
  if (name.length < 2) throw new HttpError(400, 'Enter a name.');
  if (phone.replace(/\D/g, '').length < 7) throw new HttpError(400, 'Enter a phone number.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, 'Enter an email address.');
  return { name, title, department, phone, email };
}

export async function start(port = Number(process.env.PORT ?? 4000)) {
  const problems = productionProblems();
  if (problems.length) throw new Error(`Production mode is missing required settings: ${problems.join(' ')}`);
  const db = await getDb();
  await migrate(db);
  const seeded = demoModeEnabled() ? await seed(db) : false;
  if (seeded && process.env.NODE_ENV !== 'production') {
    const { DEMO_LOGINS, DEMO_PASSWORD } = await import('../../content/publicSeed');
    console.log(`Seeded demo data. Password for every sample account: ${DEMO_PASSWORD}`);
    for (const account of Object.values(DEMO_LOGINS)) {
      console.log(`  ${account.role}: ${account.email}`);
    }
  }
  const app = buildApp(db);
  startBackupScheduler(db);
  startNcrDigestScheduler(db);
  const { createServer } = await import('node:http');
  const server = createServer(app);
  await new Promise<void>((resolve) => {
    server.listen(port, '0.0.0.0', () => resolve());
  });
  const address = server.address();
  const actual = typeof address === 'object' && address ? address.port : port;
  console.log(`FieldOps API listening on http://0.0.0.0:${actual} (${db.label})`);
  return server;
}

export async function shutdown(): Promise<void> {
  await closeDb();
}
