import { SEED_CERTS, SEED_DAILY, SEED_INSPECTIONS, SEED_NEAR } from '../../../content/complianceSeed';
import { SEED_USERS } from '../../../content/publicSeed';
import { CO_MULL } from '../../../shared/company';
import { findTenantUser, usersForCompany } from '../../../shared/tenantUsers';
import { SITE_PLANS } from '../../../content/sitePlans';
import {
  DEFAULT_DIGEST,
  DEFAULT_WIND,
  INSPECTION_LISTS,
  expiringCerts,
  groupByPerson,
  isFieldSuperintendent,
  isSafetyCoordinator,
  notifyFieldSuperintendent,
  notifySafetyCoordinator,
  type Certification,
  type DailyReport,
  type Inspection,
  type InspectionKind,
  type NearMiss,
} from '../../../shared/compliance';
import type { FieldState } from './fieldDemo';
import { FieldHttp } from './fieldDemo';

export const permissionFlags: Record<string, { safetyCoordinator?: boolean; fieldSuperintendent?: boolean; projectManager?: boolean }> = {};

type Store = FieldState & {
  certs?: Certification[];
  dailyReports?: DailyReport[];
  inspections?: Inspection[];
  nearMisses?: NearMiss[];
  permissions?: Record<string, { safetyCoordinator?: boolean; fieldSuperintendent?: boolean; projectManager?: boolean }>;
  windCaution?: number;
  windStop?: number;
  digestTime?: string;
  ncrDigestSchedule?: 'monday' | 'friday' | 'both' | 'off';
  alertEnabled?: boolean;
  alertThresholds?: number[];
  alertCc?: string[];
};

function alertSettings(db: Store) {
  return {
    enabled: db.alertEnabled !== false,
    thresholds: db.alertThresholds?.length ? db.alertThresholds : [90, 100],
    cc: db.alertCc ?? [],
  };
}

export function hydrateFlags(db: Store) {
  for (const key of Object.keys(permissionFlags)) delete permissionFlags[key];
  Object.assign(permissionFlags, db.permissions ?? {});
}

function bag<T>(db: Store, key: 'certs' | 'dailyReports' | 'inspections' | 'nearMisses', seed: T[]): T[] {
  const store = db as unknown as Record<string, T[] | undefined>;
  if (!Array.isArray(store[key])) store[key] = JSON.parse(JSON.stringify(seed)) as T[];
  return store[key] as T[];
}

function userFrom(token: string | null | undefined) {
  const id = token?.startsWith('demo.') ? token.slice('demo.'.length).split('.')[0] : '';
  const base = findTenantUser(id) ?? SEED_USERS.find((item) => item.id === id);
  if (!base) throw new FieldHttp(401, 'Sign in required.');
  const extra = permissionFlags[base.id] ?? {};
  return {
    ...base,
    safetyCoordinator: extra.safetyCoordinator ?? base.safetyCoordinator === true,
    fieldSuperintendent: extra.fieldSuperintendent ?? base.fieldSuperintendent === true,
    projectManager: extra.projectManager ?? base.projectManager === true,
  };
}

function limits(db: Store) {
  return { cautionMph: db.windCaution ?? DEFAULT_WIND.cautionMph, stopMph: db.windStop ?? DEFAULT_WIND.stopMph };
}

function today() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

export function routeReport(db: Store, method: string, url: URL, body: Record<string, unknown>, token?: string | null) {
  const path = url.pathname;
  const job = url.searchParams.get('job') ?? '';

  if (method === 'GET' && path === '/api/certifications') {
    const user = userFrom(token);
    const certs = bag(db, 'certs', SEED_CERTS);
    const visible = isSafetyCoordinator(user) ? certs : certs.filter((cert) => cert.userId === user.id);
    return { status: 200, json: { certifications: visible } };
  }
  if (method === 'POST' && path === '/api/certifications') {
    const user = userFrom(token);
    if (!isSafetyCoordinator(user)) throw new FieldHttp(403, 'You do not have access to that.');
    const person = SEED_USERS.find((item) => item.id === String(body.userId ?? ''));
    if (!person) throw new FieldHttp(400, 'Pick a person.');
    const cert: Certification = {
      id: `cert-${db.seq + 1}`,
      userId: person.id,
      personName: person.name,
      type: (body.type as Certification['type']) || 'other',
      otherLabel: String(body.otherLabel ?? ''),
      issuedOn: String(body.issuedOn ?? today()),
      expiresOn: String(body.expiresOn ?? ''),
      photoDataUrl: body.photoDataUrl ? String(body.photoDataUrl) : null,
      renewalScheduled: false,
    };
    db.seq += 1;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(cert.expiresOn)) throw new FieldHttp(400, 'Enter an expiration date.');
    bag(db, 'certs', SEED_CERTS).unshift(cert);
    return { status: 201, json: { certification: cert } };
  }
  const renew = path.match(/^\/api\/certifications\/([^/]+)\/renewal$/);
  if (renew && method === 'POST') {
    const user = userFrom(token);
    if (!isSafetyCoordinator(user)) throw new FieldHttp(403, 'You do not have access to that.');
    const cert = bag(db, 'certs', SEED_CERTS).find((item) => item.id === decodeURIComponent(renew[1]));
    if (!cert) throw new FieldHttp(404, 'Certification not found.');
    cert.renewalScheduled = true;
    return { status: 200, json: { certification: cert } };
  }
  if (method === 'GET' && path === '/api/reports/expiring-certs') {
    const user = userFrom(token);
    if (!isSafetyCoordinator(user)) throw new FieldHttp(403, 'You do not have access to that.');
    const windowDays = Number(url.searchParams.get('days') ?? 30);
    const certs = expiringCerts(bag(db, 'certs', SEED_CERTS), today(), windowDays);
    const report = { windowDays, groups: groupByPerson(certs), certs };
    return { status: 200, json: { ...report, notification: notifySafetyCoordinator(report) } };
  }

  if (method === 'GET' && path === '/api/people') {
    userFrom(token);
    const people = usersForCompany((db as { companyId?: string }).companyId ?? CO_MULL).map((person) => {
      const extra = permissionFlags[person.id] ?? {};
      return {
        id: person.id,
        name: person.name,
        role: person.role,
        title: person.title,
        safetyCoordinator: extra.safetyCoordinator ?? person.safetyCoordinator === true,
        fieldSuperintendent: extra.fieldSuperintendent ?? person.fieldSuperintendent === true,
        projectManager: extra.projectManager ?? person.projectManager === true,
      };
    });
    return { status: 200, json: { people } };
  }

  if (method === 'PUT' && path.startsWith('/api/people/') && path.endsWith('/permissions')) {
    const user = userFrom(token);
    if (user.role !== 'admin') throw new FieldHttp(403, 'You do not have access to that.');
    const id = decodeURIComponent(path.slice('/api/people/'.length, -'/permissions'.length));
    if (!SEED_USERS.some((person) => person.id === id)) throw new FieldHttp(404, 'Person not found.');
    db.permissions = db.permissions ?? {};
    db.permissions[id] = {
      safetyCoordinator: body.safetyCoordinator === true,
      fieldSuperintendent: body.fieldSuperintendent === true,
      projectManager: body.projectManager === true,
    };
    permissionFlags[id] = db.permissions[id];
    return { status: 200, json: { ok: true, permissions: db.permissions[id] } };
  }

  if (method === 'GET' && path === '/api/daily-reports') {
    userFrom(token);
    const reports = bag(db, 'dailyReports', SEED_DAILY).filter((item) => !job || item.jobNumber === job);
    return { status: 200, json: { reports } };
  }
  if (method === 'POST' && path === '/api/daily-reports') {
    const user = userFrom(token);
    if (user.role !== 'foreman' && user.role !== 'admin') throw new FieldHttp(403, 'You do not have access to that.');
    const report: DailyReport = {
      id: `daily-${++db.seq}`,
      jobNumber: String(body.jobNumber ?? ''),
      jobName: String(body.jobName ?? ''),
      reportDate: String(body.reportDate ?? today()),
      foremanId: user.id,
      foremanName: user.name,
      crew: Array.isArray(body.crew) ? (body.crew as DailyReport['crew']) : [],
      workCompleted: String(body.workCompleted ?? ''),
      delays: String(body.delays ?? ''),
      deliveries: String(body.deliveries ?? ''),
      visitors: String(body.visitors ?? ''),
      notes: String(body.notes ?? ''),
      photos: Array.isArray(body.photos) ? body.photos.map(String) : [],
    };
    if (!report.jobNumber) throw new FieldHttp(400, 'Pick a job.');
    bag(db, 'dailyReports', SEED_DAILY).unshift(report);
    return { status: 201, json: { report } };
  }

  if (method === 'GET' && path === '/api/inspections') {
    userFrom(token);
    const tagged = url.searchParams.get('tagged') === '1';
    let rows = bag(db, 'inspections', SEED_INSPECTIONS).filter((item) => !job || item.jobNumber === job);
    if (tagged) rows = rows.filter((item) => item.taggedOut && !item.clearedAt);
    return { status: 200, json: { inspections: rows } };
  }
  if (method === 'POST' && path === '/api/inspections') {
    const user = userFrom(token);
    const kind = String(body.kind ?? 'harness') as InspectionKind;
    const list = INSPECTION_LISTS[kind];
    if (!list) throw new FieldHttp(400, 'Pick a checklist.');
    const incoming = Array.isArray(body.items) ? (body.items as Inspection['items']) : [];
    const items = list.items.map((label, index) => incoming[index] ?? { id: label, label, result: 'pass' as const, note: '' });
    const failed = items.some((item) => item.result === 'fail');
    const inspection: Inspection = {
      id: `insp-${++db.seq}`,
      jobNumber: String(body.jobNumber ?? ''),
      jobName: String(body.jobName ?? ''),
      kind,
      equipmentLabel: String(body.equipmentLabel ?? list.label),
      inspectedOn: String(body.inspectedOn ?? today()),
      inspectorId: user.id,
      inspectorName: user.name,
      items,
      notes: String(body.notes ?? ''),
      photoDataUrl: body.photoDataUrl ? String(body.photoDataUrl) : null,
      taggedOut: failed,
      clearedAt: null,
      clearedBy: null,
    };
    if (!inspection.jobNumber) throw new FieldHttp(400, 'Pick a job.');
    bag(db, 'inspections', SEED_INSPECTIONS).unshift(inspection);
    return { status: 201, json: { inspection } };
  }
  const clear = path.match(/^\/api\/inspections\/([^/]+)\/clear$/);
  if (clear && method === 'POST') {
    const user = userFrom(token);
    if (user.role !== 'foreman' && !isSafetyCoordinator(user)) throw new FieldHttp(403, 'You do not have access to that.');
    const inspection = bag(db, 'inspections', SEED_INSPECTIONS).find((item) => item.id === decodeURIComponent(clear[1]));
    if (!inspection) throw new FieldHttp(404, 'Inspection not found.');
    inspection.taggedOut = false;
    inspection.clearedAt = new Date().toISOString();
    inspection.clearedBy = user.name;
    return { status: 200, json: { inspection } };
  }

  if (method === 'GET' && path === '/api/near-misses') {
    const user = userFrom(token);
    if (!isSafetyCoordinator(user)) throw new FieldHttp(403, 'You do not have access to that.');
    return { status: 200, json: { nearMisses: bag(db, 'nearMisses', SEED_NEAR) } };
  }
  if (method === 'POST' && path === '/api/near-misses') {
    const user = userFrom(token);
    const anonymous = body.anonymous === true;
    const report: NearMiss = {
      id: `nm-${++db.seq}`,
      jobNumber: String(body.jobNumber ?? ''),
      jobName: String(body.jobName ?? ''),
      whatHappened: String(body.whatHappened ?? '').trim(),
      whatCouldHave: String(body.whatCouldHave ?? '').trim(),
      photoDataUrl: body.photoDataUrl ? String(body.photoDataUrl) : null,
      anonymous,
      reportedBy: anonymous ? null : user.name,
      createdAt: new Date().toISOString(),
    };
    if (!report.jobNumber || report.whatHappened.length < 4) throw new FieldHttp(400, 'Say what happened and pick a job.');
    bag(db, 'nearMisses', SEED_NEAR).unshift(report);
    return { status: 201, json: { nearMiss: report } };
  }

  if (method === 'GET' && path === '/api/reports/daily-compliance') {
    userFrom(token);
    const date = url.searchParams.get('date') || today();
    const foremen = SEED_USERS.filter((person) => person.role === 'foreman');
    const rows = foremen.map((foreman) => ({
      foremanId: foreman.id,
      foremanName: foreman.name,
      date,
      timesheet: ((db as Store & { workmaxTime?: { jobNumber: string; workDate: string }[] }).workmaxTime ?? []).some(
        (row) => row.workDate === date && (db.crew ?? []).some((crew) => crew.userId === foreman.id && crew.jobNumber === row.jobNumber),
      ),
      toolboxTalk: (db.talks ?? []).some((talk) => talk.talkDate === date && talk.createdById === foreman.id),
      dailyReport: bag(db, 'dailyReports', SEED_DAILY).some((report) => report.reportDate === date && report.foremanId === foreman.id),
      jha: (db.jhas ?? []).some((jha) => jha.jhaDate === date && (db.crew ?? []).some((row) => row.userId === foreman.id && row.jobNumber === jha.jobNumber)),
      openJhaAcks: (db.jhas ?? []).filter((jha) => jha.source !== 'photo' && jha.acknowledgements.length === 0 && jha.jhaDate <= date).length,
    }));
    return { status: 200, json: { date, foremen: rows, notification: notifySafetyCoordinator({ windowDays: 0, certs: [] }) } };
  }

  if (method === 'GET' && path === '/api/reports/morning-weather') {
    const user = userFrom(token);
    if (!isFieldSuperintendent(user)) throw new FieldHttp(403, 'You do not have access to that.');
    const jobs = SITE_PLANS.filter((plan) => plan.kind === 'job' && plan.latitude != null && plan.longitude != null).map((plan) => ({
      jobNumber: plan.jobNumber,
      jobName: plan.name,
      latitude: plan.latitude,
      longitude: plan.longitude,
    }));
    const digest = { jobs, limits: limits(db), digest: { time: db.digestTime ?? DEFAULT_DIGEST.time, timezone: DEFAULT_DIGEST.timezone } };
    return { status: 200, json: { ...digest, notification: notifyFieldSuperintendent(digest, digest.digest) } };
  }

  if (method === 'GET' && path === '/api/settings/operations') {
    userFrom(token);
    return {
      status: 200,
      json: {
        wind: limits(db),
        digest: { time: db.digestTime ?? DEFAULT_DIGEST.time, timezone: DEFAULT_DIGEST.timezone },
        alerts: alertSettings(db),
        nonconformanceDigestSchedule: db.ncrDigestSchedule ?? 'monday',
      },
    };
  }
  if (method === 'PUT' && path === '/api/settings/operations') {
    const user = userFrom(token);
    if (user.role !== 'admin') throw new FieldHttp(403, 'You do not have access to that.');
    if (body.cautionMph != null) db.windCaution = Number(body.cautionMph);
    if (body.stopMph != null) db.windStop = Number(body.stopMph);
    if (body.digestTime) db.digestTime = String(body.digestTime);
    if (body.alertEnabled != null) db.alertEnabled = body.alertEnabled !== false;
    if (body.alertThresholds != null) db.alertThresholds = String(body.alertThresholds).split(/[^0-9.]+/).map(Number).filter((value) => value > 0);
    if (body.alertCc != null) db.alertCc = String(body.alertCc).split(/[,;\s]+/).map((item) => item.trim().toLowerCase()).filter((item) => item.includes('@'));
    if (body.nonconformanceDigestSchedule === 'monday' || body.nonconformanceDigestSchedule === 'friday' || body.nonconformanceDigestSchedule === 'both' || body.nonconformanceDigestSchedule === 'off') {
      db.ncrDigestSchedule = body.nonconformanceDigestSchedule;
    }
    return { status: 200, json: { wind: limits(db), digest: { time: db.digestTime ?? DEFAULT_DIGEST.time, timezone: DEFAULT_DIGEST.timezone }, alerts: alertSettings(db), nonconformanceDigestSchedule: db.ncrDigestSchedule ?? 'monday' } };
  }

  return null;
}
