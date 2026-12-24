import type { JobSite } from '../content/types';
import { findPhones } from './phoneText';

export const CORE_STATUSES = ['Not started', 'Fabrication', 'Loading', 'Ready to Ship', 'Delivered'] as const;
export const TRUCK_TYPES = ['Trailer', 'Stake Bed', 'Pickup', 'Boom Truck'] as const;

export type DeliveryTone = { bg: string; fg: string };

const TRUCK_TONES = {
  blue: { bg: '#DBEAFE', fg: '#1E40AF' },
  amber: { bg: '#FEF3C7', fg: '#92400E' },
  teal: { bg: '#CCFBF1', fg: '#115E59' },
  purple: { bg: '#F3E8FF', fg: '#6B21A8' },
  rose: { bg: '#FFE4E6', fg: '#9F1239' },
  green: { bg: '#DCFCE7', fg: '#166534' },
  slate: { bg: '#E0E7FF', fg: '#3730A3' },
  blank: { bg: '#F3F4F6', fg: '#4B5563' },
} as const;

const TRUCK_HASH_TONES: DeliveryTone[] = [
  { bg: '#E0F2FE', fg: '#075985' },
  { bg: '#FCE7F3', fg: '#9D174D' },
  { bg: '#FFEDD5', fg: '#9A3412' },
  { bg: '#ECFCCB', fg: '#3F6212' },
  { bg: '#EDE9FE', fg: '#5B21B6' },
  { bg: '#CFFAFE', fg: '#155E75' },
  { bg: '#FEE2E2', fg: '#991B1B' },
  { bg: '#F1F5F9', fg: '#334155' },
];

function normalizeTruckType(value: string): string {
  return value.trim().toLowerCase().replace(/[_/]+/g, ' ').replace(/[^a-z0-9]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function hashTruckTone(value: string): DeliveryTone {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return TRUCK_HASH_TONES[hash % TRUCK_HASH_TONES.length] ?? TRUCK_TONES.blank;
}

export function truckTypeTone(value: string): DeliveryTone {
  const raw = normalizeTruckType(value);
  if (!raw || raw === 'blank') return TRUCK_TONES.blank;
  if (/\b(customer pickup|will call)\b/.test(raw)) return TRUCK_TONES.slate;
  if (/\b(step deck|stepdeck|lowboy|rgn)\b/.test(raw)) return TRUCK_TONES.purple;
  if (/\b(boom truck|crane truck|crane)\b/.test(raw) || raw.includes('boom')) return TRUCK_TONES.rose;
  if (/\b(stake bed|stakebed)\b/.test(raw) || raw === 'stake') return TRUCK_TONES.amber;
  if (/\bflat ?bed\b/.test(raw)) return TRUCK_TONES.teal;
  if (/\b(pickup|van|box truck|boxtruck)\b/.test(raw)) return TRUCK_TONES.green;
  if (/\b(trailer|semi|tractor trailer)\b/.test(raw)) return TRUCK_TONES.blue;
  return hashTruckTone(raw);
}

const NAME_TONES: DeliveryTone[] = [
  { bg: '#DBEAFE', fg: '#1E40AF' },
  { bg: '#FEF3C7', fg: '#92400E' },
  { bg: '#DCFCE7', fg: '#166534' },
  { bg: '#F3E8FF', fg: '#6B21A8' },
  { bg: '#FFE4E6', fg: '#9F1239' },
  { bg: '#CCFBF1', fg: '#115E59' },
  { bg: '#E0E7FF', fg: '#3730A3' },
  { bg: '#FFEDD5', fg: '#9A3412' },
  { bg: '#FCE7F3', fg: '#9D174D' },
  { bg: '#E0F2FE', fg: '#075985' },
  { bg: '#ECFCCB', fg: '#3F6212' },
  { bg: '#F1F5F9', fg: '#334155' },
];

export function deliveryNameTone(value: string): DeliveryTone {
  const raw = value.trim().toLowerCase();
  if (!raw || raw === '(blank)') return TRUCK_TONES.blank;
  let hash = 2166136261;
  for (let index = 0; index < raw.length; index += 1) {
    hash ^= raw.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return NAME_TONES[hash % NAME_TONES.length] ?? TRUCK_TONES.blank;
}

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

export type DeliveryListView = 'active' | 'delivered' | 'all';

export function deliveriesForListView<T extends { status: string }>(rows: T[], view: DeliveryListView): T[] {
  if (view === 'active') return hideDelivered(rows, true);
  if (view === 'delivered') return rows.filter((row) => normalizeStatus(row.status) === 'Delivered');
  return rows;
}

export type DeliveredSortLoad = {
  deliveredAt?: string | null;
  history?: { at?: string }[];
  shipDate?: string;
};

export function deliveredNewestKey(load: DeliveredSortLoad): string {
  if (load.deliveredAt) return load.deliveredAt;
  const history = load.history ?? [];
  for (let index = history.length - 1; index >= 0; index -= 1) {
    if (history[index]?.at) return String(history[index].at);
  }
  return String(load.shipDate ?? '');
}

export function sortDeliveredNewestFirst<T extends DeliveredSortLoad>(rows: T[]): T[] {
  return [...rows].sort((left, right) => deliveredNewestKey(right).localeCompare(deliveredNewestKey(left)));
}

export function withDeliveredStamp<T extends { status: string; deliveredAt?: string | null; deliveredBy?: string | null }>(
  row: T,
  previousStatus: string,
  by: string,
  at = new Date().toISOString(),
): T {
  const next = normalizeStatus(row.status);
  const prev = normalizeStatus(previousStatus);
  if (next === 'Delivered') {
    if (prev === 'Delivered') return row;
    return { ...row, deliveredAt: at, deliveredBy: by };
  }
  if (prev === 'Delivered') return { ...row, deliveredAt: null, deliveredBy: null };
  return row;
}

export const BLANK_FILTER = '(Blank)';

export const DELIVERY_FILTER_COLUMNS = [
  'done',
  'job',
  'project',
  'load',
  'trailer',
  'status',
  'shipper',
  'truck',
  'due',
  'time',
  'address',
  'contact',
  'phone',
  'pm',
] as const;

export type DeliveryFilterColumn = (typeof DELIVERY_FILTER_COLUMNS)[number];

export type DeliveryColumnFilters = Partial<Record<DeliveryFilterColumn, string[]>>;

export type DeliveryColumnSort = {
  column: DeliveryFilterColumn;
  dir: 'asc' | 'desc';
};

export type DeliveryFilterLoad = {
  jobNumber: string;
  jobName: string;
  loadNumber: string;
  trailer?: string;
  truck?: string;
  status: string;
  shipper?: string;
  truckType?: string;
  shipDate: string;
  deliveryTime?: string;
  shipTime?: string;
  deliveryAddress?: string;
  siteContacts?: string;
  siteContactPhones?: string;
  pmName?: string;
};

export function deliveryColumnKind(column: DeliveryFilterColumn): 'text' | 'date' | 'number' {
  if (column === 'due') return 'date';
  if (column === 'time') return 'number';
  return 'text';
}

export function deliveryColumnValue(load: DeliveryFilterLoad, column: DeliveryFilterColumn): string {
  if (column === 'done') return normalizeStatus(load.status) === 'Delivered' ? 'Delivered' : 'Not delivered';
  if (column === 'job') return load.jobNumber.trim();
  if (column === 'project') return load.jobName.trim();
  if (column === 'load') return load.loadNumber.trim();
  if (column === 'trailer') return String(load.trailer || load.truck || '').trim();
  if (column === 'status') return normalizeStatus(load.status);
  if (column === 'shipper') return String(load.shipper ?? '').trim();
  if (column === 'truck') return String(load.truckType ?? '').trim();
  if (column === 'due') return String(load.shipDate ?? '').trim();
  if (column === 'time') return deliveryTimeLabel(load.deliveryTime || load.shipTime);
  if (column === 'address') return String(load.deliveryAddress ?? '').trim();
  if (column === 'contact') return String(load.siteContacts ?? '').trim();
  if (column === 'phone') return String(load.siteContactPhones ?? '').trim();
  return String(load.pmName ?? '').trim();
}

export function deliveryFilterLabel(value: string): string {
  return value ? value : BLANK_FILTER;
}

export function uniqueDeliveryColumnValues(rows: DeliveryFilterLoad[], column: DeliveryFilterColumn): string[] {
  const values = new Set<string>();
  let blank = false;
  for (const row of rows) {
    const value = deliveryColumnValue(row, column);
    if (!value) blank = true;
    else values.add(value);
  }
  const sorted = [...values].sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }));
  return blank ? [...sorted, BLANK_FILTER] : sorted;
}

export function activeDeliveryFilterCount(filters: DeliveryColumnFilters): number {
  return DELIVERY_FILTER_COLUMNS.filter((column) => Array.isArray(filters[column])).length;
}

function compareDeliveryValues(left: string, right: string, column: DeliveryFilterColumn, dir: 'asc' | 'desc'): number {
  const leftBlank = !left;
  const rightBlank = !right;
  if (leftBlank || rightBlank) {
    if (leftBlank && rightBlank) return 0;
    const blankOrder = leftBlank ? 1 : -1;
    return dir === 'asc' ? blankOrder : -blankOrder;
  }
  let result = 0;
  if (column === 'due') result = left.localeCompare(right);
  else if (column === 'time') {
    const leftMin = deliveryMinutes(left);
    const rightMin = deliveryMinutes(right);
    if (leftMin != null && rightMin != null) result = leftMin - rightMin;
    else result = left.localeCompare(right, undefined, { numeric: true, sensitivity: 'base' });
  } else {
    const leftNum = Number(left);
    const rightNum = Number(right);
    if (left !== '' && right !== '' && Number.isFinite(leftNum) && Number.isFinite(rightNum) && /^-?\d+(\.\d+)?$/.test(left) && /^-?\d+(\.\d+)?$/.test(right)) {
      result = leftNum - rightNum;
    } else {
      result = left.localeCompare(right, undefined, { numeric: true, sensitivity: 'base' });
    }
  }
  return dir === 'asc' ? result : -result;
}

export function applyDeliveryColumnFilters<T extends DeliveryFilterLoad>(
  rows: T[],
  filters: DeliveryColumnFilters,
  sort: DeliveryColumnSort | null = null,
): T[] {
  const next = rows.filter((row) => DELIVERY_FILTER_COLUMNS.every((column) => {
    const selected = filters[column];
    if (!selected) return true;
    const label = deliveryFilterLabel(deliveryColumnValue(row, column));
    return selected.includes(label);
  }));
  if (!sort) return next;
  return [...next].sort((a, b) => compareDeliveryValues(deliveryColumnValue(a, sort.column), deliveryColumnValue(b, sort.column), sort.column, sort.dir));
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
