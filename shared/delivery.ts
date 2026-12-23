import type { JobSite } from '../content/types';
import { findPhones } from './phoneText';

export const CORE_STATUSES = ['Not started', 'Fabrication', 'Loading', 'Ready to Ship', 'Delivered'] as const;
export const TRUCK_TYPES = ['Trailer', 'Stake Bed', 'Pickup', 'Boom Truck'] as const;
export const DEFAULT_VENDOR_STATUSES = ['At Galvanizer', 'To Pick Up - Galvanizer', 'To Pick Up - Coater'];

export const DELIVERY_COLUMNS = [
  'Job #',
  'Project Name',
  'Load',
  'Trailer #',
  'Status',
  'Shipper / Carrier',
  'Truck Type',
  'Due Date',
  'Delivery Time',
  'Delivery Address',
  'Site Contact(s)',
  'Site Contact Number(s)',
  'PM',
] as const;

export type DeliverySettings = {
  vendorStatuses: string[];
  shippers: string[];
};

export type JobFill = {
  jobNumber: string;
  jobName: string;
  deliveryAddress: string;
  siteContacts: string;
  siteContactPhones: string;
  pmName: string;
};

export function defaultDeliverySettings(companyName: string): DeliverySettings {
  return {
    vendorStatuses: [...DEFAULT_VENDOR_STATUSES],
    shippers: [companyName, 'Regional Freight', 'Other'],
  };
}

export function readDeliverySettings(value: unknown, companyName: string): DeliverySettings {
  const raw = (value ?? {}) as { vendorStatuses?: unknown; shippers?: unknown };
  const vendorStatuses = list(raw.vendorStatuses, DEFAULT_VENDOR_STATUSES);
  const shippers = list(raw.shippers, [companyName, 'Regional Freight', 'Other']);
  if (!shippers.includes(companyName)) shippers.unshift(companyName);
  return { vendorStatuses, shippers };
}

function list(value: unknown, fallback: string[]): string[] {
  if (!Array.isArray(value)) return [...fallback];
  const items = value.map((item) => String(item ?? '').trim()).filter(Boolean).slice(0, 20);
  return items.length ? [...new Set(items)] : [...fallback];
}

export function allStatuses(settings: DeliverySettings): string[] {
  return ['Not started', 'Fabrication', ...settings.vendorStatuses, 'Loading', 'Ready to Ship', 'Delivered'];
}

export function normalizeStatus(value: unknown): string {
  const raw = String(value ?? '').trim();
  if (raw === 'scheduled') return 'Ready to Ship';
  if (raw === 'Scheduled') return 'Not started';
  if (raw === 'loaded') return 'Loading';
  if (raw === 'in_transit') return 'Ready to Ship';
  if (raw === 'delivered') return 'Delivered';
  return raw || 'Not started';
}

export function isCoreStatus(status: string): boolean {
  return (CORE_STATUSES as readonly string[]).includes(status);
}

export function isVendorStatus(status: string, settings: DeliverySettings): boolean {
  return settings.vendorStatuses.includes(status) || (!isCoreStatus(status) && status.length > 0);
}

export function boardColumn(status: string, settings: DeliverySettings): string {
  if (status === 'Delivered') return 'delivered';
  if (status === 'Ready to Ship') return 'ready';
  if (status === 'Loading') return 'loading';
  if (status === 'Not started' || status === 'Scheduled') return 'not_started';
  if (status === 'Fabrication') return 'fabrication';
  if (isVendorStatus(status, settings)) return 'vendor';
  return 'not_started';
}

export function nextDeliveryStatus(status: string, settings: DeliverySettings): string | null {
  if (status === 'Not started' || status === 'Scheduled') return 'Fabrication';
  if (status === 'Fabrication') return 'Loading';
  if (isVendorStatus(status, settings)) {
    const index = settings.vendorStatuses.indexOf(status);
    if (index >= 0 && index < settings.vendorStatuses.length - 1) return settings.vendorStatuses[index + 1];
    return 'Loading';
  }
  if (status === 'Loading') return 'Ready to Ship';
  if (status === 'Ready to Ship') return 'Delivered';
  return null;
}

export function statusAllowed(status: string, settings: DeliverySettings): boolean {
  return isCoreStatus(status) || settings.vendorStatuses.includes(status);
}

export function deliveryTimeLabel(value: string | undefined): string {
  const raw = String(value ?? '').trim();
  if (!raw) return 'TBD';
  if (/^tbd$/i.test(raw)) return 'TBD';
  const clock = /^(\d{1,2}):(\d{2})$/.exec(raw);
  if (!clock) return raw.slice(0, 20);
  let hour = Number(clock[1]);
  const minute = clock[2];
  const suffix = hour >= 12 ? 'PM' : 'AM';
  hour = hour % 12 || 12;
  return `${hour}:${minute} ${suffix}`;
}

export function deliveryMinutes(value: string | undefined): number | null {
  const raw = String(value ?? '').trim();
  if (!raw || /^tbd$/i.test(raw)) return null;
  const twelve = /^(\d{1,2}):(\d{2})\s*(AM|PM)$/i.exec(raw);
  if (twelve) {
    let hour = Number(twelve[1]) % 12;
    if (twelve[3].toUpperCase() === 'PM') hour += 12;
    return hour * 60 + Number(twelve[2]);
  }
  const clock = /^(\d{1,2}):(\d{2})$/.exec(raw);
  if (!clock) return null;
  return Number(clock[1]) * 60 + Number(clock[2]);
}

export function contactName(text: string): string {
  return text.replace(/^EXAMPLE\s*[—-]\s*/i, '').replace(/,?\s*\(?\d{3}\)?[\s.-]*\d{3}[\s.-]*\d{4}.*$/, '').trim();
}

export function fillFromJob(
  jobNumber: string,
  jobName: string,
  site: Pick<JobSite, 'siteAddress' | 'gcContact' | 'foreman'> | undefined,
  pmName: string,
): JobFill {
  const contactSource = site?.gcContact || site?.foreman || '';
  const phones = findPhones(contactSource);
  return {
    jobNumber,
    jobName,
    deliveryAddress: site?.siteAddress ?? '',
    siteContacts: contactName(contactSource),
    siteContactPhones: phones.join(', '),
    pmName,
  };
}

export function hideDelivered<T extends { status: string }>(rows: T[], hide: boolean): T[] {
  return hide ? rows.filter((row) => normalizeStatus(row.status) !== 'Delivered') : rows;
}

export function deliverySearchText(load: {
  jobNumber: string;
  jobName: string;
  loadNumber: string;
  trailer?: string;
  truck?: string;
  siteContacts?: string;
  siteContactPhones?: string;
  deliveryAddress?: string;
  pmName?: string;
}): string {
  return `${load.jobNumber} ${load.jobName} ${load.loadNumber} ${load.trailer || load.truck || ''} ${load.siteContacts ?? ''} ${load.siteContactPhones ?? ''} ${load.deliveryAddress ?? ''} ${load.pmName ?? ''}`.toLowerCase();
}

export type DeliveryRow = {
  jobNumber: string;
  jobName: string;
  loadNumber: string;
  trailer: string;
  status: string;
  shipper: string;
  truckType: string;
  shipDate: string;
  deliveryTime: string;
  deliveryAddress: string;
  siteContacts: string;
  siteContactPhones: string;
  pmName: string;
};

export function asDeliveryRow(load: {
  jobNumber: string;
  jobName: string;
  loadNumber: string;
  truck?: string;
  trailer?: string;
  status: string;
  shipper?: string;
  truckType?: string;
  shipDate: string;
  shipTime?: string;
  deliveryTime?: string;
  deliveryAddress?: string;
  siteContacts?: string;
  siteContactPhones?: string;
  pmName?: string;
}): DeliveryRow {
  return {
    jobNumber: load.jobNumber,
    jobName: load.jobName,
    loadNumber: load.loadNumber,
    trailer: load.trailer || load.truck || '',
    status: normalizeStatus(load.status),
    shipper: load.shipper ?? '',
    truckType: load.truckType ?? '',
    shipDate: load.shipDate,
    deliveryTime: deliveryTimeLabel(load.deliveryTime || load.shipTime),
    deliveryAddress: load.deliveryAddress ?? '',
    siteContacts: load.siteContacts ?? '',
    siteContactPhones: load.siteContactPhones ?? '',
    pmName: load.pmName ?? '',
  };
}

export function deliveryCells(load: DeliveryRow): string[] {
  return [
    load.jobNumber,
    load.jobName,
    load.loadNumber,
    load.trailer,
    normalizeStatus(load.status),
    load.shipper,
    load.truckType,
    load.shipDate,
    deliveryTimeLabel(load.deliveryTime),
    load.deliveryAddress,
    load.siteContacts,
    load.siteContactPhones,
    load.pmName,
  ];
}

export function toDeliveryCsv(loads: DeliveryRow[]): string {
  const lines = [DELIVERY_COLUMNS.join(','), ...loads.map((load) => deliveryCells(load).map(csvCell).join(','))];
  return `${lines.join('\n')}\n`;
}

function csvCell(value: string): string {
  return /[",\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

export function parseDeliveryCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const source = text.replace(/^\uFEFF/, '');
  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    if (quoted) {
      if (char === '"' && source[index + 1] === '"') {
        cell += '"';
        index += 1;
      } else if (char === '"') quoted = false;
      else cell += char;
      continue;
    }
    if (char === '"') quoted = true;
    else if (char === ',') {
      row.push(cell);
      cell = '';
    } else if (char === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else if (char !== '\r') cell += char;
  }
  if (cell || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((item) => item.some((value) => value.trim()));
}

export type DeliveryFilter = {
  jobNumber?: string;
  status?: string;
  shipper?: string;
  dueDate?: string;
  includeDelivered?: boolean;
};

export function filterDeliveries<T extends { jobNumber: string; status: string; shipper?: string; shipDate: string }>(rows: T[], filter: DeliveryFilter): T[] {
  return rows.filter((row) => {
    const status = normalizeStatus(row.status);
    if (!filter.includeDelivered && status === 'Delivered') return false;
    if (filter.jobNumber && row.jobNumber !== filter.jobNumber) return false;
    if (filter.status && status !== normalizeStatus(filter.status)) return false;
    if (filter.shipper && (row.shipper ?? '') !== filter.shipper) return false;
    if (filter.dueDate && row.shipDate !== filter.dueDate) return false;
    return true;
  });
}

export function bulkTargets<T extends { id: string; jobNumber: string; status: string }>(
  rows: T[],
  input: { jobNumber?: string; loadIds?: string[]; fromStatus?: string },
): T[] {
  const ids = new Set((input.loadIds ?? []).map(String));
  return rows.filter((row) => {
    if (input.jobNumber && row.jobNumber !== input.jobNumber) return false;
    if (ids.size && !ids.has(row.id)) return false;
    if (input.fromStatus && normalizeStatus(row.status) !== normalizeStatus(input.fromStatus)) return false;
    return Boolean(input.jobNumber || ids.size);
  });
}

export function rowsFromDeliveryTable(table: string[][]): { ok: true; rows: DeliveryRow[] } | { ok: false; error: string } {
  if (!table.length) return { ok: false, error: 'The sheet is empty.' };
  const header = table[0].map((cell) => cell.trim().toLowerCase());
  const indexes = DELIVERY_COLUMNS.map((name) => header.indexOf(name.toLowerCase()));
  if (indexes.some((index) => index < 0)) return { ok: false, error: 'Use the 13 delivery columns, starting with Job #.' };
  const rows: DeliveryRow[] = [];
  for (const line of table.slice(1)) {
    const cell = (index: number) => String(line[indexes[index]] ?? '').trim();
    const jobNumber = cell(0);
    const loadNumber = cell(2);
    if (!jobNumber || !loadNumber) continue;
    rows.push({
      jobNumber,
      jobName: cell(1),
      loadNumber,
      trailer: cell(3),
      status: normalizeStatus(cell(4)),
      shipper: cell(5),
      truckType: cell(6),
      shipDate: cell(7),
      deliveryTime: cell(8) || 'TBD',
      deliveryAddress: cell(9),
      siteContacts: cell(10),
      siteContactPhones: cell(11),
      pmName: cell(12),
    });
  }
  if (!rows.length) return { ok: false, error: 'No loads were found in that sheet.' };
  return { ok: true, rows };
}
