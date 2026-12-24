import { zipSync, strToU8 } from 'fflate';
import { JOB_BUDGETS } from '../../../content/jobBudgetSeed';
import { DEMO_BUDGETS } from '../../../content/demoSteel';
import { companyById, CO_MULL } from '../../../shared/company';
import { botKitFiles } from '../../../shared/botKit';
import {
  allStatuses,
  asDeliveryRow,
  bulkTargets,
  defaultDeliverySettings,
  DELIVERY_COLUMNS,
  deliveryCells,
  fillFromJob,
  filterDeliveries,
  parseDeliveryCsv,
  rowsFromDeliveryTable,
  statusAllowed,
  toDeliveryCsv,
  TRUCK_TYPES,
  withDeliveredStamp,
} from '../../../shared/delivery';
import { readShipmentInput, type Shipment } from '../../../shared/fieldOps';
import { allows } from '../../../shared/permissions';
import { demoAccess } from './demoPermissions';
import { readXlsxTable, writeXlsxTable } from '../../../shared/xlsxTable';
import { defaultView, type ViewRole } from '../../../shared/roles';
import { usersForCompany } from '../../../shared/tenantUsers';
import { getActiveView } from './viewRole';
import type { User } from './domain';

type DemoDb = {
  companyId?: string;
  sites: { jobNumber: string; name: string; siteAddress: string; gcContact: string; foreman: string }[];
  plans: { jobNumber: string | null; address: string; name: string }[];
  budgets?: { jobNumber: string; jobName: string; pmUserId: string | null }[];
  crew: { jobNumber: string; userId: string }[];
  shipments: Shipment[];
  deliverySettings?: import('../../../shared/delivery').DeliverySettings;
  apiTokens?: { id: string; userId: string; name: string; token: string; prefix: string; createdAt: string; revoked: boolean }[];
  audit?: { actorId: string; actorName: string; role: string; action: string; target: string; device: string; detail: string; jobNumber: string; outcome: string; ip: string; userAgent: string }[];
  seq: number;
};

type Result = { status: number; json?: unknown };

export class DemoDeliveryHttp extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function viewOf(user: User): ViewRole {
  return (getActiveView() as ViewRole | null) ?? defaultView(user);
}

function allowedJobs(db: DemoDb, user: User): Set<string> {
  const view = viewOf(user);
  const access = demoAccess(db as never, user);
  if (!allows(access.deliveries, 'view')) return new Set();
  const budgets = db.budgets ?? (db.companyId === 'co-demo' ? DEMO_BUDGETS : JOB_BUDGETS);
  const all = budgets.map((item) => item.jobNumber);
  if (access.job_scope === 'all_company_jobs') return new Set(all);
  const pm = budgets.filter((item) => item.pmUserId === user.id).map((item) => item.jobNumber);
  const mine = db.crew.filter((row) => row.userId === user.id).map((row) => row.jobNumber);
  return new Set([...pm, ...mine]);
}

function settingsOf(db: DemoDb) {
  const company = companyById(db.companyId ?? CO_MULL);
  return db.deliverySettings ?? defaultDeliverySettings(company?.shortName ?? 'Company');
}

function audit(db: DemoDb, user: User, token: string | null | undefined, action: string, target: string, detail: string, jobNumber = '') {
  db.audit ??= [];
  db.audit.unshift({
    id: `audit-${db.audit.length + 1}`,
    companyId: db.companyId ?? 'co-mull',
    at: new Date().toISOString(),
    actorId: user.id,
    actorName: user.name,
    role: user.role,
    action,
    target,
    device: token?.startsWith('demo.bot.') ? 'API / Bot' : 'Web',
    detail,
    jobNumber,
    outcome: 'ok',
    ip: 'local',
    userAgent: '',
  } as never);
}

export function routeDemoDeliveries(
  db: DemoDb,
  method: string,
  path: string,
  url: URL,
  body: Record<string, unknown>,
  token: string | null | undefined,
  requireUser: (token: string | null | undefined) => User,
): Result | null {
  const wanted = path === '/api/deliveries' || path.startsWith('/api/deliveries/') || path === '/api/shop/delivery-options' || path === '/api/shop/deliveries/export' || path === '/api/shop/deliveries/import' || path === '/api/me/tokens' || path.startsWith('/api/me/tokens/') || path === '/api/tokens' || path === '/api/bot-kit';
  if (!wanted) return null;
  const user = requireUser(token);
  const view = viewOf(user);

  if (method === 'GET' && path === '/api/bot-kit') {
    const files = Object.fromEntries(Object.entries(botKitFiles()).map(([name, text]) => [name, strToU8(text)]));
    const zip = zipSync(files);
    let binary = '';
    zip.forEach((byte) => { binary += String.fromCharCode(byte); });
    return { status: 200, json: { filename: 'fieldops-bot-kit.zip', contentType: 'application/zip', base64: btoa(binary) } };
  }

  if (method === 'GET' && path === '/api/me/tokens') {
    return { status: 200, json: { tokens: (db.apiTokens ?? []).filter((item) => item.userId === user.id).map(publicToken) } };
  }
  if (method === 'POST' && path === '/api/me/tokens') {
    const secret = Math.random().toString(16).slice(2) + Math.random().toString(16).slice(2);
    const value = `demo.bot.${user.id}.${secret}`;
    db.apiTokens ??= [];
    const row = { id: `tok-${db.apiTokens.length + 1}`, userId: user.id, name: String(body.name ?? 'Bot'), token: value, prefix: value.slice(0, 18), createdAt: new Date().toISOString(), revoked: false };
    db.apiTokens.unshift(row);
    audit(db, user, token, 'token.create', row.id, 'API token created');
    return { status: 201, json: { id: row.id, token: value, prefix: row.prefix } };
  }
  const revoke = path.match(/^\/api\/me\/tokens\/([^/]+)$/);
  if (revoke && method === 'DELETE') {
    const row = (db.apiTokens ?? []).find((item) => item.id === decodeURIComponent(revoke[1]) && item.userId === user.id);
    if (row) row.revoked = true;
    return { status: 200, json: { ok: true } };
  }
  if (method === 'GET' && path === '/api/tokens') {
    if (user.role !== 'admin' || view !== 'admin') throw new DemoDeliveryHttp(403, 'You do not have access to that.');
    return { status: 200, json: { tokens: (db.apiTokens ?? []).map((item) => ({ ...publicToken(item), userId: item.userId })) } };
  }

  if (!allows(demoAccess(db as never, user).deliveries, 'view')) throw new DemoDeliveryHttp(403, 'You do not have access to that.');
  const allowed = allowedJobs(db, user);
  const visible = db.shipments.filter((item) => allowed.has(item.jobNumber));

  if (method === 'GET' && path === '/api/deliveries') {
    const include = url.searchParams.get('includeDelivered');
    const deliveries = filterDeliveries(visible, {
      jobNumber: url.searchParams.get('jobNumber') ?? '',
      status: url.searchParams.get('status') ?? '',
      shipper: url.searchParams.get('shipper') ?? '',
      dueDate: url.searchParams.get('dueDate') ?? '',
      includeDelivered: include === 'true' || include === '1',
    });
    return { status: 200, json: { deliveries } };
  }

  if (method === 'GET' && path === '/api/shop/delivery-options') {
    const settings = settingsOf(db);
    const budgets = db.budgets ?? (db.companyId === 'co-demo' ? DEMO_BUDGETS : JOB_BUDGETS);
    const people = usersForCompany(db.companyId ?? CO_MULL);
    const jobs = budgets.filter((item) => allowed.has(item.jobNumber)).map((item) => {
      const site = db.sites.find((row) => row.jobNumber === item.jobNumber);
      const plan = db.plans.find((row) => row.jobNumber === item.jobNumber);
      const fill = fillFromJob(item.jobNumber, item.jobName, site, people.find((person) => person.id === item.pmUserId)?.name ?? '');
      if (!fill.deliveryAddress && plan?.address) fill.deliveryAddress = plan.address;
      return fill;
    });
    const company = companyById(db.companyId ?? CO_MULL);
    return {
      status: 200,
      json: {
        statuses: allStatuses(settings),
        vendorStatuses: settings.vendorStatuses,
        shippers: settings.shippers,
        truckTypes: [...TRUCK_TYPES],
        pms: people.filter((person) => person.role === 'pm' || person.role === 'admin' || person.projectManager).map((person) => ({ id: person.id, name: person.name })),
        jobs,
        pmLabel: `${company?.shortName ?? 'Company'} PM`,
      },
    };
  }

  if (method === 'GET' && path === '/api/shop/deliveries/export') {
    const rows = visible.map(asDeliveryRow);
    if (url.searchParams.get('format') === 'xlsx') {
      const bytes = writeXlsxTable([[...DELIVERY_COLUMNS], ...rows.map(deliveryCells)]);
      let binary = '';
      bytes.forEach((byte) => { binary += String.fromCharCode(byte); });
      return { status: 200, json: { filename: 'deliveries.xlsx', contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', base64: btoa(binary) } };
    }
    return { status: 200, json: { filename: 'deliveries.csv', contentType: 'text/csv', text: toDeliveryCsv(rows) } };
  }

  if (!allows(demoAccess(db as never, user).deliveries, 'edit')) throw new DemoDeliveryHttp(403, 'You do not have access to that.');
  const settings = settingsOf(db);

  if (method === 'POST' && path === '/api/deliveries') {
    const parsed = readShipmentInput(body);
    if (!parsed.ok) throw new DemoDeliveryHttp(400, parsed.error);
    if (!statusAllowed(parsed.value.status, settings)) throw new DemoDeliveryHttp(400, 'Pick a status.');
    if (!allowed.has(parsed.value.jobNumber)) throw new DemoDeliveryHttp(403, 'You do not have access to that job.');
    db.seq += 1;
    const shipment: Shipment = { id: `load-${db.seq}`, ...parsed.value, deliveryNote: '', deliveryPhoto: null, deliveredAt: null, deliveredBy: null, source: 'demo', history: [{ status: parsed.value.status, at: new Date().toISOString(), by: user.name, note: 'Added' }] };
    db.shipments.unshift(shipment);
    audit(db, user, token, 'delivery.create', shipment.id, shipment.loadNumber, shipment.jobNumber);
    return { status: 201, json: { delivery: shipment } };
  }

  const patch = path.match(/^\/api\/deliveries\/([^/]+)$/);
  if (patch && method === 'PATCH') {
    const shipment = db.shipments.find((item) => item.id === decodeURIComponent(patch[1]) && allowed.has(item.jobNumber));
    if (!shipment) throw new DemoDeliveryHttp(404, 'Load not found.');
    const nextJob = String(body.jobNumber ?? shipment.jobNumber);
    if (!allowed.has(nextJob)) throw new DemoDeliveryHttp(403, 'You do not have access to that job.');
    const parsed = readShipmentInput({ ...shipment, ...body, jobNumber: nextJob, shipDate: body.shipDate ?? shipment.shipDate, loadNumber: body.loadNumber ?? shipment.loadNumber });
    if (!parsed.ok) throw new DemoDeliveryHttp(400, parsed.error);
    if (!statusAllowed(parsed.value.status, settings)) throw new DemoDeliveryHttp(400, 'Pick a status.');
    const previousStatus = shipment.status;
    Object.assign(shipment, parsed.value);
    Object.assign(shipment, withDeliveredStamp(shipment, previousStatus, user.name));
    shipment.history = [...(shipment.history ?? []), { status: shipment.status, at: new Date().toISOString(), by: user.name, note: 'Updated' }];
    audit(db, user, token, 'delivery.update', shipment.id, shipment.status, shipment.jobNumber);
    return { status: 200, json: { delivery: shipment } };
  }

  if (patch && method === 'DELETE') {
    const index = db.shipments.findIndex((item) => item.id === decodeURIComponent(patch[1]) && allowed.has(item.jobNumber));
    if (index < 0) throw new DemoDeliveryHttp(404, 'Load not found.');
    const [removed] = db.shipments.splice(index, 1);
    audit(db, user, token, 'delivery.remove', removed.id, removed.loadNumber, removed.jobNumber);
    return { status: 200, json: { ok: true } };
  }

  if (method === 'POST' && path === '/api/deliveries/bulk-status') {
    const toStatus = String(body.toStatus ?? '');
    if (!statusAllowed(toStatus, settings)) throw new DemoDeliveryHttp(400, 'Pick a status.');
    const jobNumber = String(body.jobNumber ?? '');
    const loadIds = Array.isArray(body.loadIds) ? body.loadIds.map(String) : [];
    if (!jobNumber && !loadIds.length) throw new DemoDeliveryHttp(400, 'Name a job or the loads to update.');
    const targets = bulkTargets(visible, { jobNumber, loadIds, fromStatus: String(body.fromStatus ?? '') || undefined });
    const dryRun = body.dryRun === true;
    if (!dryRun) {
      for (const load of targets) {
        const previousStatus = load.status;
        load.status = toStatus;
        Object.assign(load, withDeliveredStamp(load, previousStatus, user.name));
        load.history = [...(load.history ?? []), { status: toStatus, at: new Date().toISOString(), by: user.name, note: toStatus }];
      }
      audit(db, user, token, 'delivery.bulk', jobNumber || loadIds.join(','), `Updated ${targets.length} to ${toStatus}`, jobNumber);
    }
    return { status: 200, json: { dryRun, count: targets.length, deliveries: targets } };
  }

  if (method === 'POST' && path === '/api/shop/deliveries/import') {
    let table: string[][] = [];
    if (typeof body.csv === 'string') table = parseDeliveryCsv(body.csv);
    else if (typeof body.xlsxBase64 === 'string') {
      const binary = atob(body.xlsxBase64);
      const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
      table = readXlsxTable(bytes);
    } else throw new DemoDeliveryHttp(400, 'Send a CSV or Excel sheet.');
    const parsed = rowsFromDeliveryTable(table);
    if (!parsed.ok) throw new DemoDeliveryHttp(400, parsed.error);
    const saved: Shipment[] = [];
    for (const row of parsed.rows) {
      if (!allowed.has(row.jobNumber)) throw new DemoDeliveryHttp(403, 'You do not have access to that job.');
      if (!statusAllowed(row.status, settings)) throw new DemoDeliveryHttp(400, `Unknown status ${row.status}.`);
      const existing = db.shipments.find((item) => item.jobNumber === row.jobNumber && item.loadNumber === row.loadNumber);
      if (existing) {
        Object.assign(existing, { ...row, truck: row.trailer, shipTime: row.deliveryTime });
        saved.push(existing);
      } else {
        db.seq += 1;
        const shipment: Shipment = { id: `load-${db.seq}`, ...row, truck: row.trailer, shipTime: row.deliveryTime, pieces: '', driver: '', deliveryNote: '', deliveryPhoto: null, deliveredAt: null, deliveredBy: null, source: 'import', history: [] };
        db.shipments.unshift(shipment);
        saved.push(shipment);
      }
    }
    audit(db, user, token, 'delivery.import', user.companyId ?? '', `${saved.length} loads`);
    return { status: 200, json: { count: saved.length, deliveries: saved } };
  }

  return null;
}

function publicToken(item: { id: string; name: string; prefix: string; createdAt: string; revoked: boolean }) {
  return { id: item.id, name: item.name, prefix: item.prefix, createdAt: item.createdAt, revoked: item.revoked };
}

