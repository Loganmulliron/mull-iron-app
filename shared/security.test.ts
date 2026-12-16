import assert from 'node:assert/strict';
import test from 'node:test';
import {
  clearLock,
  filterAudit,
  GENERIC_AUTH_ERROR,
  hitLimit,
  lockDurationMs,
  lockMessage,
  needsStepUp,
  noteFailure,
  privilegedNewDevice,
  sessionStatus,
  unusualExport,
  unusualFailureBurst,
  type AuditEvent,
} from './security';

test('lockout waits for five failures, then escalates', () => {
  let state = null as ReturnType<typeof noteFailure>['state'] | null;
  const start = Date.parse('2026-12-16T12:00:00Z');
  for (let i = 0; i < 4; i += 1) {
    const next = noteFailure(state, start + i);
    assert.equal(next.locked, false);
    state = next.state;
  }
  const locked = noteFailure(state, start + 4);
  assert.equal(locked.locked, true);
  assert.equal(locked.state.lockedUntil, start + 4 + lockDurationMs(0));
  assert.match(lockMessage(locked.state.lockedUntil!, 'UTC'), /locked/i);
  const later = (locked.state.lockedUntil ?? 0) + 1000;
  let next = { ...locked.state, lockedUntil: null, failures: 0, windowStart: later };
  for (let i = 0; i < 4; i += 1) next = noteFailure(next, later + i).state;
  const escalated = noteFailure(next, later + 4);
  assert.equal(escalated.locked, true);
  assert.equal(escalated.state.lockedUntil, later + 4 + lockDurationMs(1));
  assert.equal(clearLock(escalated.state).lockedUntil, null);
  assert.equal(GENERIC_AUTH_ERROR.includes('email'), false);
  assert.equal(unusualFailureBurst(5), true);
  assert.equal(unusualExport(3, 1), true);
  assert.equal(privilegedNewDevice('admin', false), true);
  assert.equal(privilegedNewDevice('foreman', false), false);
});

test('rate limit, session expiry, and audit filters', () => {
  let hits: number[] = [];
  const now = 1_000_000;
  for (let i = 0; i < 3; i += 1) {
    const step = hitLimit(hits, now + i, 60_000, 3);
    hits = step.hits;
    assert.equal(step.allowed, i < 2 ? true : i === 2);
  }
  const blocked = hitLimit(hits, now + 3, 60_000, 3);
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfter > 0);
  const created = now;
  assert.equal(sessionStatus({ createdAt: created, lastSeen: now, revoked: true }, now, 'worker'), 'revoked');
  assert.equal(sessionStatus({ createdAt: created, lastSeen: now - 9 * 60 * 60 * 1000, revoked: false }, now, 'admin'), 'idle');
  assert.equal(sessionStatus({ createdAt: created, lastSeen: now - 9 * 60 * 60 * 1000, revoked: false }, now, 'foreman'), 'ok');
  assert.equal(sessionStatus({ createdAt: now - 31 * 24 * 60 * 60 * 1000, lastSeen: now, revoked: false }, now, 'worker'), 'absolute');
  assert.equal(needsStepUp(now - 16 * 60 * 1000, now), true);
  assert.equal(needsStepUp(now - 5 * 60 * 1000, now), false);
  const events: AuditEvent[] = [
    { id: '1', companyId: 'co-mull', actorId: 'user-avery', actorName: 'Avery Chen', role: 'admin', action: 'auth.login', target: 'user-avery', ip: '1.1.1.1', device: 'Mac', userAgent: '', at: '2026-12-16T12:00:00Z', outcome: 'ok', jobNumber: '', detail: '' },
    { id: '2', companyId: 'co-demo', actorId: 'user-riley', actorName: 'Riley Brooks', role: 'admin', action: 'export', target: 'hours', ip: '2.2.2.2', device: 'Web', userAgent: '', at: '2026-12-16T13:00:00Z', outcome: 'ok', jobNumber: '270101', detail: '' },
  ];
  assert.equal(filterAudit(events, { person: 'Avery' }).length, 1);
  assert.equal(filterAudit(events, { job: '270101' })[0].companyId, 'co-demo');
  assert.equal(filterAudit(events, { action: 'auth.login' }).length, 1);
});
