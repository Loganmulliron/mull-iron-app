import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { zipSync, strToU8 } from 'fflate';
import type { Express, Request } from 'express';
import { companyById, MULL_COMPANY } from '../../shared/company';
import {
  allStatuses,
  asDeliveryRow,
  bulkTargets,
  defaultDeliverySettings,
  fillFromJob,
  filterDeliveries,
  parseDeliveryCsv,
  readDeliverySettings,
  rowsFromDeliveryTable,
  statusAllowed,
  toDeliveryCsv,
  TRUCK_TYPES,
  withDeliveredStamp,
  type DeliverySettings,
} from '../../shared/delivery';
import { readShipmentInput, type Shipment } from '../../shared/fieldOps';
import { visibleJobNumbers } from '../../shared/shop';
import { allows } from '../../shared/permissions';
import { accessFor } from './access';
import { readXlsxTable, writeXlsxTable } from '../../shared/xlsxTable';
import { DELIVERY_COLUMNS, deliveryCells } from '../../shared/delivery';
import { botKitFiles } from '../../shared/botKit';
import type { User } from '../../shared/types';
import { clientIp, deviceName, writeAudit } from './security';
import type { Database, Row } from './db';
import { HttpError } from './http';
import { viewFrom } from './hoursRoutes';
import { mapShipment } from './fieldRoutes';

type Auth = { requireUser(req: Request): Promise<User> };

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

function queryText(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

export function mountDeliveryRoutes(app: Express, db: Database, rawDb: Database, auth: Auth) {
  async function settingsFor(user: User): Promise<DeliverySettings> {
    const company = companyById(user.companyId ?? '') ?? MULL_COMPANY;
    const rows = await rawDb.query('SELECT delivery_json, short_name FROM companies WHERE id = $1', [user.companyId ?? company.id]);
    return readDeliverySettings(JSON.parse(String(rows[0]?.delivery_json || '{}')), String(rows[0]?.short_name || company.shortName));
  }

  async function allowedJobs(user: User, view: ReturnType<typeof viewFrom>) {
    const access = await accessFor(db, user, view);
    if (!allows(access.deliveries, 'view')) return new Set<string>();
    const budgets = await db.query('SELECT job_number, pm_user_id FROM job_budgets');
    const crew = await db.query('SELECT job_number FROM crew_assignments WHERE user_id = $1', [user.id]);
    const all = budgets.map((row) => String(row.job_number));
    if (access.job_scope === 'all_company_jobs') return new Set(all);
    const pm = budgets.filter((row) => String(row.pm_user_id ?? '') === user.id).map((row) => String(row.job_number));
    const mine = crew.map((row) => String(row.job_number));
    return new Set([...pm, ...mine]);
  }

  async function visibleLoads(user: User, view: ReturnType<typeof viewFrom>): Promise<Shipment[]> {
    const allowed = await allowedJobs(user, view);
    const rows = await db.query('SELECT * FROM shipments ORDER BY ship_date, load_number');
    return rows.map(mapShipment).filter((item) => allowed.has(item.jobNumber));
  }

  function botDevice(req: Request): string {
    return (req as Request & { apiBot?: boolean }).apiBot ? 'API / Bot' : deviceName(String(req.headers['user-agent'] ?? ''));
  }

  async function audit(req: Request, user: User, action: string, target: string, detail: string, jobNumber = '') {
    await writeAudit({
      companyId: user.companyId ?? 'co-mull',
      actorId: user.id,
      actorName: user.name,
      role: user.role,
      action,
      target,
      ip: clientIp(req),
      device: botDevice(req),
      userAgent: String(req.headers['user-agent'] ?? ''),
      outcome: 'ok',
      jobNumber,
      detail,
    });
  }

  app.get('/api/deliveries', async (req, res) => {
    const user = await auth.requireUser(req);
    const view = viewFrom(req, user);
    if (!allows((await accessFor(db, user, view)).deliveries, 'view')) throw new HttpError(403, 'You do not have access to that.');
    const includeDelivered = queryText(req.query.includeDelivered) === 'true' || queryText(req.query.includeDelivered) === '1';
    const loads = filterDeliveries(await visibleLoads(user, view), {
      jobNumber: queryText(req.query.jobNumber),
      status: queryText(req.query.status),
      shipper: queryText(req.query.shipper),
      dueDate: queryText(req.query.dueDate),
      includeDelivered,
    });
    res.json({ deliveries: loads });
  });

  app.get('/api/shop/deliveries', async (req, res) => {
    const user = await auth.requireUser(req);
    const view = viewFrom(req, user);
    if (!allows((await accessFor(db, user, view)).deliveries, 'view')) throw new HttpError(403, 'You do not have access to that.');
    res.json({ shipments: await visibleLoads(user, view) });
  });

  app.get('/api/shop/delivery-options', async (req, res) => {
    const user = await auth.requireUser(req);
    const view = viewFrom(req, user);
    if (!allows((await accessFor(db, user, view)).deliveries, 'view')) throw new HttpError(403, 'You do not have access to that.');
    const settings = await settingsFor(user);
    const allowed = await allowedJobs(user, view);
    const budgets = await db.query('SELECT job_number, job_name, pm_user_id FROM job_budgets');
    const sites = await db.query('SELECT job_number, name, site_address, gc_contact, foreman FROM job_sites');
    const people = await db.query(`SELECT id, name, role, project_manager FROM users WHERE active = TRUE`);
    const pmName = (id: string) => String(people.find((row) => String(row.id) === id)?.name ?? '');
    const jobs = budgets
      .filter((row) => allowed.has(String(row.job_number)))
      .map((row) => {
        const site = sites.find((item) => String(item.job_number) === String(row.job_number));
        return fillFromJob(
          String(row.job_number),
          String(row.job_name || site?.name || ''),
          site ? { siteAddress: String(site.site_address ?? ''), gcContact: String(site.gc_contact ?? ''), foreman: String(site.foreman ?? '') } : undefined,
          pmName(String(row.pm_user_id ?? '')),
        );
      });
    res.json({
      statuses: allStatuses(settings),
      vendorStatuses: settings.vendorStatuses,
      shippers: settings.shippers,
      truckTypes: [...TRUCK_TYPES],
      pms: people.filter((row) => row.role === 'pm' || row.role === 'admin' || row.project_manager === true || row.project_manager === 1).map((row) => ({ id: String(row.id), name: String(row.name) })),
      jobs,
      pmLabel: `${(companyById(user.companyId ?? '') ?? MULL_COMPANY).shortName} PM`,
    });
  });

  app.post('/api/deliveries', async (req, res) => {
    const user = await auth.requireUser(req);
    const view = viewFrom(req, user);
    if (!allows((await accessFor(db, user, view)).deliveries, 'edit')) throw new HttpError(403, 'You do not have access to that.');
    const settings = await settingsFor(user);
    const parsed = readShipmentInput(req.body);
    if (!parsed.ok) throw new HttpError(400, parsed.error);
    if (!statusAllowed(parsed.value.status, settings)) throw new HttpError(400, 'Pick a status.');
    const allowed = await allowedJobs(user, view);
    if (!allowed.has(parsed.value.jobNumber)) throw new HttpError(403, 'You do not have access to that job.');
    const id = randomUUID();
    const value = parsed.value;
    const now = new Date().toISOString();
    await db.query(
      `INSERT INTO shipments
        (id, job_number, job_name, load_number, pieces, truck, driver, ship_date, ship_time, status, delivery_note, source, weight_lb, notes, history_json, trailer, shipper, truck_type, delivery_time, delivery_address, site_contacts, site_contact_phones, pm_name)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'','demo',$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21)`,
      [id, value.jobNumber, value.jobName, value.loadNumber, value.pieces, value.trailer || value.truck, value.driver, value.shipDate, value.deliveryTime || '', value.status, value.weightLb ?? null, value.notes ?? '', JSON.stringify([{ status: value.status, at: now, by: user.name, note: 'Added' }]), value.trailer || value.truck, value.shipper ?? '', value.truckType ?? '', value.deliveryTime || '', value.deliveryAddress ?? '', value.siteContacts ?? '', value.siteContactPhones ?? '', value.pmName ?? ''],
    );
    const rows = await db.query('SELECT * FROM shipments WHERE id = $1', [id]);
    await audit(req, user, 'delivery.create', id, value.loadNumber, value.jobNumber);
    res.status(201).json({ delivery: mapShipment(rows[0]) });
  });

  app.patch('/api/deliveries/:id', async (req, res) => {
    const user = await auth.requireUser(req);
    const view = viewFrom(req, user);
    if (!allows((await accessFor(db, user, view)).deliveries, 'edit')) throw new HttpError(403, 'You do not have access to that.');
    const id = String(req.params.id);
    const existing = await db.query('SELECT * FROM shipments WHERE id = $1', [id]);
    if (!existing[0]) throw new HttpError(404, 'Load not found.');
    const allowed = await allowedJobs(user, view);
    if (!allowed.has(String(existing[0].job_number))) throw new HttpError(404, 'Load not found.');
    const current = mapShipment(existing[0]);
    const nextJob = String(req.body?.jobNumber ?? current.jobNumber);
    if (!allowed.has(nextJob)) throw new HttpError(403, 'You do not have access to that job.');
    const parsed = readShipmentInput({ ...current, ...req.body, jobNumber: nextJob, jobName: req.body?.jobName ?? current.jobName, loadNumber: req.body?.loadNumber ?? current.loadNumber, shipDate: req.body?.shipDate ?? current.shipDate });
    if (!parsed.ok) throw new HttpError(400, parsed.error);
    const settings = await settingsFor(user);
    if (!statusAllowed(parsed.value.status, settings)) throw new HttpError(400, 'Pick a status.');
    const now = new Date().toISOString();
    const stamped = withDeliveredStamp({ ...current, ...parsed.value }, current.status, user.name, now);
    const history = [...(current.history ?? []), { status: parsed.value.status, at: now, by: user.name, note: 'Updated' }];
    await db.query(
      `UPDATE shipments SET job_number=$1, job_name=$2, load_number=$3, pieces=$4, truck=$5, trailer=$5, driver=$6, ship_date=$7, ship_time=$8, delivery_time=$8, status=$9, notes=$10, shipper=$11, truck_type=$12, delivery_address=$13, site_contacts=$14, site_contact_phones=$15, pm_name=$16, history_json=$17, delivered_at=$18, delivered_by=$19 WHERE id=$20`,
      [parsed.value.jobNumber, parsed.value.jobName, parsed.value.loadNumber, parsed.value.pieces, parsed.value.trailer || parsed.value.truck, parsed.value.driver, parsed.value.shipDate, parsed.value.deliveryTime || '', parsed.value.status, parsed.value.notes ?? '', parsed.value.shipper ?? '', parsed.value.truckType ?? '', parsed.value.deliveryAddress ?? '', parsed.value.siteContacts ?? '', parsed.value.siteContactPhones ?? '', parsed.value.pmName ?? '', JSON.stringify(history), stamped.deliveredAt ?? null, stamped.deliveredBy ?? null, id],
    );
    const rows = await db.query('SELECT * FROM shipments WHERE id = $1', [id]);
    await audit(req, user, 'delivery.update', id, parsed.value.status, parsed.value.jobNumber);
    res.json({ delivery: mapShipment(rows[0]) });
  });

  app.delete('/api/deliveries/:id', async (req, res) => {
    const user = await auth.requireUser(req);
    const view = viewFrom(req, user);
    if (!allows((await accessFor(db, user, view)).deliveries, 'edit')) throw new HttpError(403, 'You do not have access to that.');
    const id = String(req.params.id);
    const existing = await db.query('SELECT * FROM shipments WHERE id = $1', [id]);
    if (!existing[0]) throw new HttpError(404, 'Load not found.');
    const allowed = await allowedJobs(user, view);
    if (!allowed.has(String(existing[0].job_number))) throw new HttpError(404, 'Load not found.');
    await db.query('DELETE FROM shipments WHERE id = $1', [id]);
    await audit(req, user, 'delivery.remove', id, String(existing[0].load_number), String(existing[0].job_number));
    res.json({ ok: true });
  });

  app.post('/api/deliveries/bulk-status', async (req, res) => {
    const user = await auth.requireUser(req);
    const view = viewFrom(req, user);
    if (!allows((await accessFor(db, user, view)).deliveries, 'edit')) throw new HttpError(403, 'You do not have access to that.');
    const toStatus = String(req.body?.toStatus ?? '').trim();
    const settings = await settingsFor(user);
    if (!statusAllowed(toStatus, settings)) throw new HttpError(400, 'Pick a status.');
    const jobNumber = String(req.body?.jobNumber ?? '').trim();
    const loadIds = Array.isArray(req.body?.loadIds) ? req.body.loadIds.map(String) : [];
    if (!jobNumber && !loadIds.length) throw new HttpError(400, 'Name a job or the loads to update.');
    const targets = bulkTargets(await visibleLoads(user, view), { jobNumber, loadIds, fromStatus: String(req.body?.fromStatus ?? '').trim() || undefined });
    const dryRun = req.body?.dryRun === true;
    if (!dryRun) {
      for (const load of targets) {
        const now = new Date().toISOString();
        const stamped = withDeliveredStamp({ ...load, status: toStatus }, load.status, user.name, now);
        const history = [...(load.history ?? []), { status: toStatus, at: now, by: user.name, note: toStatus }];
        await db.query('UPDATE shipments SET status = $1, history_json = $2, delivered_at = $3, delivered_by = $4 WHERE id = $5', [toStatus, JSON.stringify(history), stamped.deliveredAt ?? null, stamped.deliveredBy ?? null, load.id]);
      }
      await audit(req, user, 'delivery.bulk', jobNumber || loadIds.join(','), `${dryRun ? 'Preview' : 'Updated'} ${targets.length} to ${toStatus}`, jobNumber);
    }
    res.json({ dryRun, count: targets.length, deliveries: targets.map((load) => ({ ...load, status: dryRun ? load.status : toStatus })) });
  });

  app.get('/api/shop/deliveries/export', async (req, res) => {
    const user = await auth.requireUser(req);
    const view = viewFrom(req, user);
    if (!allows((await accessFor(db, user, view)).deliveries, 'view')) throw new HttpError(403, 'You do not have access to that.');
    const loads = (await visibleLoads(user, view)).map(asDeliveryRow);
    const format = queryText(req.query.format) === 'xlsx' ? 'xlsx' : 'csv';
    if (format === 'csv') {
      res.json({ filename: 'deliveries.csv', contentType: 'text/csv', text: toDeliveryCsv(loads) });
      return;
    }
    const bytes = writeXlsxTable([[...DELIVERY_COLUMNS], ...loads.map(deliveryCells)]);
    res.json({ filename: 'deliveries.xlsx', contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', base64: Buffer.from(bytes).toString('base64') });
  });

  app.post('/api/shop/deliveries/import', async (req, res) => {
    const user = await auth.requireUser(req);
    const view = viewFrom(req, user);
    if (!allows((await accessFor(db, user, view)).deliveries, 'edit')) throw new HttpError(403, 'You do not have access to that.');
    const settings = await settingsFor(user);
    let table: string[][] = [];
    if (typeof req.body?.csv === 'string') table = parseDeliveryCsv(req.body.csv);
    else if (typeof req.body?.xlsxBase64 === 'string') table = readXlsxTable(Uint8Array.from(Buffer.from(req.body.xlsxBase64, 'base64')));
    else throw new HttpError(400, 'Send a CSV or Excel sheet.');
    const parsed = rowsFromDeliveryTable(table);
    if (!parsed.ok) throw new HttpError(400, parsed.error);
    const allowed = await allowedJobs(user, view);
    const saved: Shipment[] = [];
    for (const row of parsed.rows) {
      if (!allowed.has(row.jobNumber)) throw new HttpError(403, 'You do not have access to that job.');
      if (!statusAllowed(row.status, settings)) throw new HttpError(400, `Unknown status ${row.status}.`);
      if (row.truckType && !(TRUCK_TYPES as readonly string[]).includes(row.truckType)) throw new HttpError(400, 'Pick a truck type.');
      const existing = await db.query('SELECT id FROM shipments WHERE job_number = $1 AND load_number = $2', [row.jobNumber, row.loadNumber]);
      if (existing[0]) {
        await db.query(
          `UPDATE shipments SET job_name=$1, truck=$2, trailer=$2, status=$3, shipper=$4, truck_type=$5, ship_date=$6, ship_time=$7, delivery_time=$7, delivery_address=$8, site_contacts=$9, site_contact_phones=$10, pm_name=$11 WHERE id=$12`,
          [row.jobName, row.trailer, row.status, row.shipper, row.truckType, row.shipDate, row.deliveryTime, row.deliveryAddress, row.siteContacts, row.siteContactPhones, row.pmName, existing[0].id],
        );
        const next = await db.query('SELECT * FROM shipments WHERE id = $1', [existing[0].id]);
        saved.push(mapShipment(next[0]));
      } else {
        const id = randomUUID();
        await db.query(
          `INSERT INTO shipments (id, job_number, job_name, load_number, pieces, truck, trailer, driver, ship_date, ship_time, delivery_time, status, delivery_note, source, shipper, truck_type, delivery_address, site_contacts, site_contact_phones, pm_name, history_json)
           VALUES ($1,$2,$3,$4,'',$5,$5,'',$6,$7,$7,$8,'','import',$9,$10,$11,$12,$13,$14,'[]')`,
          [id, row.jobNumber, row.jobName, row.loadNumber, row.trailer, row.shipDate, row.deliveryTime, row.status, row.shipper, row.truckType, row.deliveryAddress, row.siteContacts, row.siteContactPhones, row.pmName],
        );
        const next = await db.query('SELECT * FROM shipments WHERE id = $1', [id]);
        saved.push(mapShipment(next[0]));
      }
    }
    await audit(req, user, 'delivery.import', user.companyId ?? '', `${saved.length} loads`);
    res.json({ count: saved.length, deliveries: saved });
  });

  app.get('/api/me/tokens', async (req, res) => {
    const user = await auth.requireUser(req);
    const rows = await db.query('SELECT id, name, prefix, created_at, revoked FROM api_tokens WHERE user_id = $1 ORDER BY created_at DESC', [user.id]);
    res.json({ tokens: rows.map(mapToken) });
  });

  app.post('/api/me/tokens', async (req, res) => {
    const user = await auth.requireUser(req);
    const view = viewFrom(req, user);
    if (!allows((await accessFor(db, user, view)).bot_api, 'use')) throw new HttpError(403, 'You do not have access to that.');
    const token = `fops_${randomBytes(24).toString('hex')}`;
    const id = randomUUID();
    await db.query(
      'INSERT INTO api_tokens (id, company_id, user_id, name, token_hash, prefix, created_at, revoked) VALUES ($1,$2,$3,$4,$5,$6,$7,FALSE)',
      [id, user.companyId ?? 'co-mull', user.id, String(req.body?.name ?? 'Bot').slice(0, 40), hashToken(token), token.slice(0, 12), new Date().toISOString()],
    );
    await audit(req, user, 'token.create', id, 'API token created');
    res.status(201).json({ id, token, prefix: token.slice(0, 12) });
  });

  app.delete('/api/me/tokens/:id', async (req, res) => {
    const user = await auth.requireUser(req);
    await db.query('UPDATE api_tokens SET revoked = TRUE WHERE id = $1 AND user_id = $2', [String(req.params.id), user.id]);
    res.json({ ok: true });
  });

  app.get('/api/tokens', async (req, res) => {
    const user = await auth.requireUser(req);
    if (user.role !== 'admin') throw new HttpError(403, 'You do not have access to that.');
    const rows = await db.query('SELECT id, user_id, name, prefix, created_at, revoked FROM api_tokens ORDER BY created_at DESC');
    res.json({ tokens: rows.map((row) => ({ ...mapToken(row), userId: String(row.user_id) })) });
  });

  app.get('/api/bot-kit', async (req, res) => {
    await auth.requireUser(req);
    const files = Object.fromEntries(Object.entries(botKitFiles()).map(([name, text]) => [name, strToU8(text)]));
    const zip = zipSync(files);
    res.json({ filename: 'fieldops-bot-kit.zip', contentType: 'application/zip', base64: Buffer.from(zip).toString('base64') });
  });
}

function mapToken(row: Row) {
  return {
    id: String(row.id),
    name: String(row.name),
    prefix: String(row.prefix),
    createdAt: String(row.created_at),
    revoked: row.revoked === true || row.revoked === 1,
  };
}

export async function userFromApiToken(rawDb: Database, token: string): Promise<{ userId: string; companyId: string } | null> {
  if (!token.startsWith('fops_')) return null;
  const rows = await rawDb.query('SELECT user_id, company_id FROM api_tokens WHERE token_hash = $1 AND revoked = FALSE', [hashToken(token)]);
  if (!rows[0]) return null;
  return { userId: String(rows[0].user_id), companyId: String(rows[0].company_id) };
}

export { defaultDeliverySettings };
