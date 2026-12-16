import type { ViewRole } from './roles';

export const GENERIC_AUTH_ERROR = 'Those credentials were not recognized.';

export const LOCK_FAILS = 5;
export const LOCK_WINDOW_MS = 15 * 60 * 1000;

export type LockState = {
  failures: number;
  windowStart: number;
  lockedUntil: number | null;
  lockCount: number;
};

export type SecuritySettings = {
  fieldIdleHours: number;
  officeIdleHours: number;
  absoluteDays: number;
  stepUpMinutes: number;
};

export const DEFAULT_SECURITY: SecuritySettings = {
  fieldIdleHours: 12,
  officeIdleHours: 8,
  absoluteDays: 30,
  stepUpMinutes: 15,
};

export type AuditEvent = {
  id: string;
  companyId: string;
  actorId: string;
  actorName: string;
  role: string;
  action: string;
  target: string;
  ip: string;
  device: string;
  userAgent: string;
  at: string;
  outcome: 'ok' | 'denied';
  jobNumber: string;
  detail: string;
};

export function lockDurationMs(priorLocks: number): number {
  const minutes = 15 * 2 ** Math.min(Math.max(priorLocks, 0), 6);
  return Math.min(minutes, 24 * 60) * 60 * 1000;
}

export function noteFailure(state: LockState | null, now: number): { state: LockState; locked: boolean } {
  const prior = state ?? { failures: 0, windowStart: now, lockedUntil: null, lockCount: 0 };
  if (prior.lockedUntil && prior.lockedUntil > now) return { state: prior, locked: true };
  const fresh = now - prior.windowStart > LOCK_WINDOW_MS;
  const failures = (fresh ? 0 : prior.failures) + 1;
  if (failures >= LOCK_FAILS) {
    const lockCount = prior.lockCount + 1;
    return {
      locked: true,
      state: { failures: 0, windowStart: now, lockedUntil: now + lockDurationMs(prior.lockCount), lockCount },
    };
  }
  return {
    locked: false,
    state: { failures, windowStart: fresh ? now : prior.windowStart, lockedUntil: null, lockCount: prior.lockCount },
  };
}

export function clearLock(state: LockState | null): LockState {
  return { failures: 0, windowStart: Date.now(), lockedUntil: null, lockCount: state?.lockCount ?? 0 };
}

export function lockMessage(until: number, timeZone = 'America/New_York'): string {
  const clock = new Intl.DateTimeFormat('en-US', { timeZone, hour: 'numeric', minute: '2-digit' }).format(new Date(until));
  return `This account is locked. Try again at ${clock}.`;
}

export function hitLimit(hits: number[], now: number, windowMs: number, limit: number): { allowed: boolean; retryAfter: number; hits: number[] } {
  const fresh = hits.filter((stamp) => now - stamp < windowMs);
  if (fresh.length >= limit) {
    const retryAfter = Math.max(1, Math.ceil((fresh[0] + windowMs - now) / 1000));
    return { allowed: false, retryAfter, hits: fresh };
  }
  fresh.push(now);
  return { allowed: true, retryAfter: 0, hits: fresh };
}

export function isOfficeRole(role: string): boolean {
  return role === 'admin' || role === 'pm' || role === 'projectManager' || role === 'fieldSuperintendent' || role === 'safetyCoordinator';
}

export function idleMs(role: string, settings: SecuritySettings = DEFAULT_SECURITY): number {
  const hours = isOfficeRole(role) ? settings.officeIdleHours : settings.fieldIdleHours;
  return Math.max(1, hours) * 60 * 60 * 1000;
}

export function sessionStatus(
  session: { createdAt: number; lastSeen: number; revoked: boolean },
  now: number,
  role: string,
  settings: SecuritySettings = DEFAULT_SECURITY,
): 'ok' | 'idle' | 'absolute' | 'revoked' {
  if (session.revoked) return 'revoked';
  if (now - session.createdAt > settings.absoluteDays * 24 * 60 * 60 * 1000) return 'absolute';
  if (now - session.lastSeen > idleMs(role, settings)) return 'idle';
  return 'ok';
}

export function needsStepUp(lastAuth: number, now: number, settings: SecuritySettings = DEFAULT_SECURITY): boolean {
  return now - lastAuth > settings.stepUpMinutes * 60 * 1000;
}

export function deviceName(userAgent: string): string {
  const ua = userAgent.toLowerCase();
  const platform = ua.includes('iphone') ? 'iPhone' : ua.includes('ipad') ? 'iPad' : ua.includes('android') ? 'Android' : ua.includes('mac') ? 'Mac' : ua.includes('windows') ? 'Windows' : 'Web';
  return platform;
}

export function readSecuritySettings(value: unknown): SecuritySettings {
  const raw = (value ?? {}) as Partial<SecuritySettings>;
  const num = (item: unknown, fallback: number, min: number, max: number) => {
    const parsed = Number(item);
    if (!Number.isFinite(parsed)) return fallback;
    return Math.min(max, Math.max(min, parsed));
  };
  return {
    fieldIdleHours: num(raw.fieldIdleHours, DEFAULT_SECURITY.fieldIdleHours, 1, 72),
    officeIdleHours: num(raw.officeIdleHours, DEFAULT_SECURITY.officeIdleHours, 1, 72),
    absoluteDays: num(raw.absoluteDays, DEFAULT_SECURITY.absoluteDays, 1, 90),
    stepUpMinutes: num(raw.stepUpMinutes, DEFAULT_SECURITY.stepUpMinutes, 1, 240),
  };
}

export function unusualFailureBurst(failures: number): boolean {
  return failures >= LOCK_FAILS;
}

export function unusualExport(exportsInWindow: number, rowCount: number): boolean {
  return exportsInWindow >= 3 || rowCount >= 500;
}

export function privilegedNewDevice(role: string, seenDevice: boolean): boolean {
  return !seenDevice && (role === 'admin' || role === 'pm' || role === 'projectManager');
}

export function filterAudit(
  events: AuditEvent[],
  query: { person?: string; action?: string; from?: string; to?: string; job?: string; q?: string },
): AuditEvent[] {
  return events.filter((event) => {
    if (query.person && event.actorId !== query.person && !event.actorName.toLowerCase().includes(query.person.toLowerCase())) return false;
    if (query.action && event.action !== query.action) return false;
    if (query.from && event.at.slice(0, 10) < query.from) return false;
    if (query.to && event.at.slice(0, 10) > query.to) return false;
    if (query.job && event.jobNumber !== query.job) return false;
    if (query.q) {
      const hay = `${event.action} ${event.actorName} ${event.target} ${event.detail} ${event.ip}`.toLowerCase();
      if (!hay.includes(query.q.toLowerCase())) return false;
    }
    return true;
  });
}

export type LimitName = 'ip' | 'account' | 'export' | 'assistant' | 'pinReset' | 'photo';

export function limitFor(name: LimitName, env: Record<string, string | undefined> = process.env): { limit: number; windowMs: number } {
  const test = env.NODE_ENV === 'test' && env.SECURITY_LIMITS !== 'strict';
  const scale = test ? 100 : 1;
  const num = (key: string, fallback: number) => {
    const parsed = Number(env[key]);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
  };
  if (name === 'ip') return { limit: num('RATE_IP_PER_MIN', 10) * scale, windowMs: 60_000 };
  if (name === 'account') return { limit: num('RATE_ACCOUNT_PER_15MIN', 20) * scale, windowMs: 15 * 60_000 };
  if (name === 'export') return { limit: num('RATE_EXPORT_PER_MIN', 10) * scale, windowMs: 60_000 };
  if (name === 'assistant') return { limit: num('RATE_ASSISTANT_PER_MIN', 10) * scale, windowMs: 60_000 };
  if (name === 'pinReset') return { limit: num('RATE_PIN_RESET_PER_15MIN', 5) * scale, windowMs: 15 * 60_000 };
  return { limit: num('RATE_PHOTO_PER_MIN', 10) * scale, windowMs: 60_000 };
}

export function officeView(view: ViewRole | string): boolean {
  return isOfficeRole(view);
}
