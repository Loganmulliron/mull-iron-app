import { SEED_CREW, SEED_JHAS, SEED_SHIPMENTS, SEED_TALKS } from '../../../content/fieldOpsSeed';
import { SEED_NONCONFORMANCES } from '../../../content/nonconformanceSeed';
import { companyDirectory, SEED_USERS } from '../../../content/publicSeed';
import { findTenantUser } from '../../../shared/tenantUsers';
import { readNonconformanceInput, readNonconformanceUpdate, type Nonconformance } from '../../../shared/nonconformance';
import { buildNcrDigest, isDigestRecipient, ncrDigestWindow } from '../../../shared/ncrDigest';
import { localISODate } from '../../../shared/timesheet';
import {
  readJhaInput,
  readShipmentInput,
  readTalkInput,
  type CrewAssignment,
  type Jha,
  type Shipment,
  type ToolboxTalk,
} from '../../../shared/fieldOps';
import { JOB_BUDGETS } from '../../../content/jobBudgetSeed';
import { applyBoardChange, readBoardCreate } from '../../../shared/shop';
import { allows } from '../../../shared/permissions';
import { demoAccess } from './demoPermissions';
import { canCloseNcrs, jobsForOffice } from '../../../shared/desktop';
import { canSeeJha, canSubmitJhaPhoto, readPhotoJha } from '../../../shared/jhaPhoto';
import { defaultView, type ViewRole } from '../../../shared/roles';
import type { Role } from '../../../shared/types';
import { getActiveView } from './viewRole';
import type { WorkMaxEmployee } from '../../../shared/workmax';

export class FieldHttp extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export type ExtraPerson = { id: string; name: string; trade: string };

export type FieldState = {
  seq: number;
  nonconformances: Nonconformance[];
  crew: CrewAssignment[];
  talks: ToolboxTalk[];
  jhas: Jha[];
  shipments: Shipment[];
  extraPeople?: ExtraPerson[];
  workmaxEmployees?: WorkMaxEmployee[];
};

export function freshField(): Omit<FieldState, 'seq'> {
  return {
    nonconformances: JSON.parse(JSON.stringify(SEED_NONCONFORMANCES)) as Nonconformance[],
    crew: JSON.parse(JSON.stringify(SEED_CREW)) as CrewAssignment[],
    talks: JSON.parse(JSON.stringify(SEED_TALKS)) as ToolboxTalk[],
    jhas: JSON.parse(JSON.stringify(SEED_JHAS)) as Jha[],
    shipments: JSON.parse(JSON.stringify(SEED_SHIPMENTS)) as Shipment[],
    extraPeople: [],
  };
}

function extras(db: FieldState): ExtraPerson[] {
  if (!Array.isArray(db.extraPeople)) db.extraPeople = [];
  return db.extraPeople;
}

function knownPeople(db: FieldState): Set<string> {
  return new Set([...companyDirectory().map((person) => person.id), ...extras(db).map((person) => person.id)]);
}

function allPeople(db: FieldState) {
  return [...companyDirectory(), ...extras(db)];
}

function userFrom(token?: string | null) {
  const id = token?.startsWith('demo.') ? token.slice('demo.'.length).split('.')[0] : '';
  const user = findTenantUser(id) ?? SEED_USERS.find((item) => item.id === id);
  if (!user) throw new FieldHttp(401, 'Sign in required.');
  return user;
}

function need(role: Role, ...roles: Role[]) {
  if (!roles.includes(role)) throw new FieldHttp(403, 'You do not have access to that.');
}

function nid(db: FieldState, prefix: string) {
  db.seq += 1;
  return `${prefix}-${db.seq}`;
}

export function routeField(
  db: FieldState,
  method: string,
  url: URL,
  body: Record<string, unknown>,
  token?: string | null,
): { status: number; json: unknown } | null {
  const path = url.pathname;
  const job = url.searchParams.get('job') ?? '';

  if (method === 'GET' && path === '/api/nonconformances') {
    userFrom(token);
    const nonconformances = db.nonconformances
      .filter((item) => !job || item.jobNumber === job)
      .sort((a, b) => b.reportedAt.localeCompare(a.reportedAt));
    return { status: 200, json: { nonconformances } };
  }
  if (method === 'POST' && path === '/api/nonconformances') {
    const user = userFrom(token);
    const parsed = readNonconformanceInput(body, user);
    if (!parsed.ok) throw new FieldHttp(400, parsed.error);
    const nonconformance = { id: nid(db, 'nc'), ...parsed.value };
    db.nonconformances.unshift(nonconformance);
    return { status: 201, json: { nonconformance } };
  }
  if (method === 'POST' && path === '/api/nonconformances/close') {
    const user = userFrom(token);
    const view = (getActiveView() as ViewRole | null) ?? defaultView(user);
    if (!canCloseNcrs(view)) throw new FieldHttp(403, 'You do not have access to that.');
    const ids = Array.isArray(body.ids) ? body.ids.map((id) => String(id)) : [];
    const allowed = new Set(jobsForOffice(view, user.id, JOB_BUDGETS).map((job) => job.jobNumber));
    const closedAt = new Date().toISOString();
    let closed = 0;
    for (const item of db.nonconformances) {
      if (ids.includes(item.id) && allowed.has(item.jobNumber)) {
        item.closedAt = closedAt;
        closed += 1;
      }
    }
    return { status: 200, json: { ok: true, closed } };
  }
  if (method === 'POST' && path === '/api/nonconformances/digest/send') {
    const user = userFrom(token);
    if (user.role !== 'admin') throw new FieldHttp(403, 'You do not have access to that.');
    const kind = body.window === 'current' ? 'current' : 'previous';
    const window = ncrDigestWindow(localISODate(new Date()), kind);
    const items = db.nonconformances.map((row) => ({
      jobNumber: row.jobNumber,
      description: row.description,
      occurredIn: row.occurredIn ?? '',
      correctiveAction: row.correctiveAction ?? '',
      improvementNote: row.improvementNote ?? '',
      reportedAt: row.reportedAt,
      closedAt: row.closedAt,
    }));
    const summary = buildNcrDigest(items, window.from, window.to, kind, 'Company');
    const people = SEED_USERS.filter((person) => isDigestRecipient({ role: person.role, fieldSuperintendent: person.fieldSuperintendent })).map((person) => ({ id: person.id, email: person.email, name: person.name }));
    return { status: 200, json: { ...summary, recipients: people, sent: false, provider: 'demo', message: people.length ? `Digest ready for ${people.map((person) => person.email).join(', ')}.` : 'No Field Superintendent is assigned yet.' } };
  }
  const ncrUpdate = path.match(/^\/api\/nonconformances\/([^/]+)$/);
  if (ncrUpdate && (method === 'PATCH' || method === 'PUT')) {
    const user = userFrom(token);
    const item = db.nonconformances.find((row) => row.id === decodeURIComponent(ncrUpdate[1]));
    if (!item) throw new FieldHttp(404, 'Nonconformance not found.');
    const parsed = readNonconformanceUpdate(body);
    if (!parsed.ok) throw new FieldHttp(400, parsed.error);
    const view = (getActiveView() as ViewRole | null) ?? defaultView(user);
    if (parsed.value.closed && !canCloseNcrs(view)) throw new FieldHttp(403, 'You do not have access to that.');
    if (parsed.value.occurredIn != null) item.occurredIn = parsed.value.occurredIn;
    if (parsed.value.correctiveAction != null) item.correctiveAction = parsed.value.correctiveAction;
    if (parsed.value.improvementNote != null) item.improvementNote = parsed.value.improvementNote;
    if (parsed.value.closed && !item.closedAt) item.closedAt = new Date().toISOString();
    return { status: 200, json: { nonconformance: item } };
  }

  if (method === 'GET' && path === '/api/crew-assignments') {
    userFrom(token);
    return {
      status: 200,
      json: {
        assignments: db.crew.filter((row) => !job || row.jobNumber === job),
        people: allPeople(db).map((person) => ({ ...person, role: person.trade, title: person.trade })),
      },
    };
  }
  if (method === 'POST' && path === '/api/directory-people') {
    const user = userFrom(token);
    need(user.role, 'foreman', 'admin');
    const name = String(body.name ?? '').trim();
    const trade = String(body.trade ?? '').trim();
    if (name.length < 2) throw new FieldHttp(400, "Enter the person's name.");
    if (name.length > 80 || trade.length > 80) throw new FieldHttp(400, 'Name or trade is too long.');
    const person = { id: nid(db, 'person'), name, trade };
    extras(db).push(person);
    return { status: 201, json: { person } };
  }
  const crewMatch = path.match(/^\/api\/crew-assignments\/([^/]+)$/);
  if (crewMatch && method === 'PUT') {
    const user = userFrom(token);
    need(user.role, 'foreman', 'admin');
    const jobNumber = decodeURIComponent(crewMatch[1]);
    const userIds = Array.isArray(body.userIds) ? body.userIds.map((id) => String(id)) : [];
    const known = knownPeople(db);
    db.crew = db.crew.filter((row) => row.jobNumber !== jobNumber);
    for (const userId of userIds) {
      if (known.has(userId)) db.crew.push({ jobNumber, userId });
    }
    return { status: 200, json: { assignments: db.crew.filter((row) => row.jobNumber === jobNumber) } };
  }

  if (method === 'GET' && path === '/api/toolbox') {
    userFrom(token);
    const talks = db.talks.filter((talk) => !job || talk.jobNumber === job).sort((a, b) => b.talkDate.localeCompare(a.talkDate));
    return { status: 200, json: { talks } };
  }
  if (method === 'POST' && path === '/api/toolbox') {
    const user = userFrom(token);
    need(user.role, 'foreman', 'admin');
    const parsed = readTalkInput(body);
    if (!parsed.ok) throw new FieldHttp(400, parsed.error);
    const allowed = new Set([
      ...db.crew.filter((row) => row.jobNumber === parsed.value.jobNumber).map((row) => row.userId),
      ...(db.workmaxEmployees ?? []).map((row) => `wm:${row.workmaxId}`),
    ]);
    if (!allowed.size) throw new FieldHttp(400, 'No one is assigned to this job yet.');
    const attendeeIds = parsed.value.attendeeIds.filter((id) => allowed.has(id));
    if (!attendeeIds.length) throw new FieldHttp(400, 'Mark people who are assigned to this job.');
    const talk: ToolboxTalk = {
      id: nid(db, 'talk'),
      ...parsed.value,
      attendeeIds,
      createdById: user.id,
      createdByName: user.name,
      createdAt: new Date().toISOString(),
    };
    db.talks.unshift(talk);
    return { status: 201, json: { talk } };
  }

  if (method === 'GET' && path === '/api/jhas') {
    const user = userFrom(token);
    const view = (getActiveView() as ViewRole | null) ?? defaultView(user);
    const crewJobNumbers = db.crew.filter((row) => row.userId === user.id).map((row) => row.jobNumber);
    const pmJobNumbers = JOB_BUDGETS.filter((item) => item.pmUserId === user.id).map((item) => item.jobNumber);
    const jhas = db.jhas
      .filter((item) => !job || item.jobNumber === job)
      .filter((item) => canSeeJha({ view, userId: user.id, jobNumber: item.jobNumber, submittedById: item.submittedById, crewJobNumbers, pmJobNumbers }))
      .sort((a, b) => b.jhaDate.localeCompare(a.jhaDate));
    return { status: 200, json: { jhas } };
  }
  if (method === 'POST' && path === '/api/jhas/photo') {
    const user = userFrom(token);
    const view = (getActiveView() as ViewRole | null) ?? defaultView(user);
    const parsed = readPhotoJha(body);
    if (!parsed.ok) throw new FieldHttp(400, parsed.error);
    const crewJobNumbers = db.crew.filter((row) => row.userId === user.id).map((row) => row.jobNumber);
    const pmJobNumbers = JOB_BUDGETS.filter((item) => item.pmUserId === user.id).map((item) => item.jobNumber);
    if (!canSubmitJhaPhoto({ view, jobNumber: parsed.value.jobNumber, crewJobNumbers, pmJobNumbers })) {
      throw new FieldHttp(403, 'You do not have access to that job.');
    }
    const now = new Date().toISOString();
    const jha: Jha = {
      id: nid(db, 'jha'),
      jobNumber: parsed.value.jobNumber,
      jobName: parsed.value.jobName,
      title: parsed.value.note || 'Photo proof',
      jhaDate: parsed.value.jhaDate,
      tasks: [],
      ppe: '',
      tieOffPlan: '',
      competentPerson: '',
      signedOffBy: user.name,
      signedOffAt: now,
      source: 'photo',
      sourceNote: parsed.value.note,
      acknowledgements: [],
      photos: parsed.value.photos,
      submittedById: user.id,
    };
    db.jhas.unshift(jha);
    return { status: 201, json: { jha } };
  }
  if (method === 'POST' && path === '/api/jhas') {
    const user = userFrom(token);
    need(user.role, 'admin');
    const parsed = readJhaInput(body);
    if (!parsed.ok) throw new FieldHttp(400, parsed.error);
    const jha: Jha = { id: nid(db, 'jha'), ...parsed.value, signedOffBy: parsed.value.signedOffBy || user.name, acknowledgements: [] };
    db.jhas.unshift(jha);
    return { status: 201, json: { jha } };
  }
  const ackMatch = path.match(/^\/api\/jhas\/([^/]+)\/ack$/);
  if (ackMatch && method === 'POST') {
    const user = userFrom(token);
    const jha = db.jhas.find((item) => item.id === decodeURIComponent(ackMatch[1]));
    if (!jha) throw new FieldHttp(404, 'JHA not found.');
    if (user.role !== 'admin' && !db.crew.some((row) => row.jobNumber === jha.jobNumber && row.userId === user.id)) {
      throw new FieldHttp(403, 'You are not assigned to this job.');
    }
    if (!jha.acknowledgements.some((ack) => ack.userId === user.id)) {
      jha.acknowledgements.push({ userId: user.id, name: user.name, at: new Date().toISOString() });
    }
    return { status: 200, json: { jha } };
  }

  if ((method === 'GET' && path === '/api/shipments') || path === '/api/shop/deliveries') {
    const user = userFrom(token);
    const view = (getActiveView() as ViewRole | null) ?? defaultView(user);
    const access = demoAccess(db as never, user);
    if (!allows(access.deliveries, 'view')) {
      if (path === '/api/shop/deliveries') throw new FieldHttp(403, 'You do not have access to that.');
      return { status: 200, json: { shipments: [] } };
    }
    const budgets = (db as { budgets?: { jobNumber: string; pmUserId: string | null }[] }).budgets ?? JOB_BUDGETS;
    const all = budgets.map((item) => item.jobNumber);
    const pm = budgets.filter((item) => item.pmUserId === user.id).map((item) => item.jobNumber);
    const mine = db.crew.filter((row) => row.userId === user.id).map((row) => row.jobNumber);
    const allowed = new Set(access.job_scope === 'all_company_jobs' ? all : [...pm, ...mine]);
    const shipments = db.shipments.filter((item) => allowed.has(item.jobNumber) && (!job || item.jobNumber === job)).sort((a, b) => a.shipDate.localeCompare(b.shipDate));
    return { status: 200, json: { shipments } };
  }
  if (method === 'POST' && path === '/api/shipments') {
    const user = userFrom(token);
    const view = (getActiveView() as ViewRole | null) ?? defaultView(user);
    if (!allows(demoAccess(db as never, user).deliveries, 'edit')) throw new FieldHttp(403, 'You do not have access to that.');
    if (body.board) {
      const created = readBoardCreate(body);
      if (!created.ok) throw new FieldHttp(400, created.error);
      const shipment: Shipment = {
        id: nid(db, 'load'),
        ...created.value,
        deliveryPhoto: null,
        deliveredAt: null,
        deliveredBy: null,
        source: 'demo',
        history: [{ status: created.value.status, at: new Date().toISOString(), by: user.name, note: 'Added' }],
      };
      db.shipments.unshift(shipment);
      return { status: 201, json: { shipment } };
    }
    const parsed = readShipmentInput(body);
    if (!parsed.ok) throw new FieldHttp(400, parsed.error);
    const shipment: Shipment = {
      id: nid(db, 'load'),
      ...parsed.value,
      deliveryNote: '',
      deliveryPhoto: null,
      deliveredAt: null,
      deliveredBy: null,
      source: 'demo',
    };
    db.shipments.unshift(shipment);
    return { status: 201, json: { shipment } };
  }
  const deliverMatch = path.match(/^\/api\/shipments\/([^/]+)\/deliver$/);
  if (deliverMatch && method === 'POST') {
    const user = userFrom(token);
    need(user.role, 'worker', 'foreman', 'admin');
    const shipment = db.shipments.find((item) => item.id === decodeURIComponent(deliverMatch[1]));
    if (!shipment) throw new FieldHttp(404, 'Load not found.');
    const photo = body.photoDataUrl ? String(body.photoDataUrl) : null;
    if (photo && (!photo.startsWith('data:image/') || photo.length > 500_000)) throw new FieldHttp(400, 'Photo is too large.');
    shipment.status = 'Delivered';
    shipment.deliveryNote = String(body.note ?? '').trim().slice(0, 500);
    shipment.deliveryPhoto = photo;
    shipment.deliveredAt = new Date().toISOString();
    shipment.deliveredBy = user.name;
    return { status: 200, json: { shipment } };
  }
  const shipMatch = path.match(/^\/api\/shipments\/([^/]+)$/);
  if (shipMatch && method === 'PUT') {
    const user = userFrom(token);
    const view = (getActiveView() as ViewRole | null) ?? defaultView(user);
    if (!allows(demoAccess(db as never, user).deliveries, 'edit')) throw new FieldHttp(403, 'You do not have access to that.');
    const shipment = db.shipments.find((item) => item.id === decodeURIComponent(shipMatch[1]));
    if (!shipment) throw new FieldHttp(404, 'Load not found.');
    if (body.board) {
      const changed = applyBoardChange(shipment, body, user.name, new Date().toISOString());
      if (!changed.ok) throw new FieldHttp(400, changed.error);
      Object.assign(shipment, changed.shipment);
      return { status: 200, json: { shipment } };
    }
    const parsed = readShipmentInput({ ...body, jobNumber: shipment.jobNumber, jobName: shipment.jobName });
    if (!parsed.ok) throw new FieldHttp(400, parsed.error);
    Object.assign(shipment, parsed.value);
    return { status: 200, json: { shipment } };
  }

  return null;
}
