import { statusLabel, type Shipment, type ShipmentStatus } from './fieldOps';
import { boardColumn, defaultDeliverySettings, deliveryMinutes, isVendorStatus, nextDeliveryStatus, normalizeStatus, statusAllowed, type DeliverySettings } from './delivery';
import type { ViewRole } from './roles';
import { mondayOf } from './timesheet';

export type ReceiptStatus = 'expected' | 'received' | 'partial' | 'issue';

export type ShopReceipt = {
  id: string;
  supplier: string;
  poNumber: string;
  description: string;
  expectedOn: string;
  receivedOn: string | null;
  status: ReceiptStatus;
  notes: string;
};

export const RECEIPT_STATUSES: { id: ReceiptStatus; label: string }[] = [
  { id: 'expected', label: 'Expected' },
  { id: 'received', label: 'Received' },
  { id: 'partial', label: 'Partial' },
  { id: 'issue', label: 'Issue' },
];

export function canSeeDeliveries(view: ViewRole): boolean {
  return view === 'shop' || view === 'fieldSuperintendent' || view === 'projectManager' || view === 'admin' || view === 'foreman';
}

export function canEditDeliveries(view: ViewRole): boolean {
  return view === 'shop' || view === 'fieldSuperintendent' || view === 'projectManager' || view === 'admin';
}

export function visibleJobNumbers(view: ViewRole, userId: string, allJobs: string[], crewJobs: string[], pmJobs: string[]): string[] | null {
  if (!canSeeDeliveries(view)) return [];
  if (view === 'foreman') return crewJobs;
  if (view === 'projectManager') return pmJobs;
  if (view === 'shop' || view === 'admin' || view === 'fieldSuperintendent') return allJobs;
  return [];
}

export type DeliverySection = 'today' | 'week' | 'later' | 'past';

function addDays(iso: string, days: number): string {
  const [year, month, day] = iso.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  date.setDate(date.getDate() + days);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function deliverySection(shipDate: string, today: string): DeliverySection {
  if (shipDate < today) return 'past';
  if (shipDate === today) return 'today';
  const weekEnd = addDays(mondayOf(today), 6);
  if (shipDate <= weekEnd) return 'week';
  return 'later';
}

export function inThisWeek(shipDate: string, today: string): boolean {
  const start = mondayOf(today);
  const end = addDays(start, 6);
  return shipDate >= start && shipDate <= end;
}

export function nextStatus(status: ShipmentStatus, settings: DeliverySettings = defaultDeliverySettings('Shop')): ShipmentStatus | null {
  return nextDeliveryStatus(normalizeStatus(status), settings);
}

export const BOARD_COLUMNS: { status: string; label: string }[] = [
  { status: 'not_started', label: 'Not started' },
  { status: 'fabrication', label: 'Fabrication' },
  { status: 'vendor', label: 'At Vendor / Pick Up' },
  { status: 'loading', label: 'Loading' },
  { status: 'ready', label: 'Ready to Ship' },
  { status: 'delivered', label: 'Delivered' },
];

export function loadColumn(status: string, settings: DeliverySettings): string {
  return boardColumn(normalizeStatus(status), settings);
}

export function dropStatus(column: string, current: string, settings: DeliverySettings): string {
  if (column === 'not_started' || column === 'scheduled') return 'Not started';
  if (column === 'fabrication') return 'Fabrication';
  if (column === 'loading') return 'Loading';
  if (column === 'ready') return 'Ready to Ship';
  if (column === 'delivered') return 'Delivered';
  if (column === 'vendor') return isVendorStatus(normalizeStatus(current), settings) ? normalizeStatus(current) : settings.vendorStatuses[0] ?? 'Loading';
  return normalizeStatus(current);
}

export type BoardRange = 'today' | 'tomorrow' | 'week';

export function boardEditable(view: ViewRole, displayOnly: boolean): boolean {
  return canEditDeliveries(view) && !displayOnly;
}

export function companyClock(now: Date, timeZone: string): { date: string; minutes: number } {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(now).map((part) => [part.type, part.value]),
  );
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    minutes: Number(parts.hour) * 60 + Number(parts.minute),
  };
}

export function onBoard(load: { shipDate: string; status: ShipmentStatus }, range: BoardRange, today: string): boolean {
  const status = normalizeStatus(load.status);
  if (range === 'today') {
    if (load.shipDate === today) return true;
    return load.shipDate < today && status !== 'Delivered';
  }
  if (range === 'tomorrow') return load.shipDate === addDays(today, 1);
  return inThisWeek(load.shipDate, today);
}

export function isLate(load: { shipDate: string; shipTime?: string; deliveryTime?: string; status: ShipmentStatus }, now: Date, timeZone: string): boolean {
  if (normalizeStatus(load.status) === 'Delivered') return false;
  const clock = companyClock(now, timeZone);
  if (load.shipDate < clock.date) return true;
  if (load.shipDate > clock.date) return false;
  const minutes = deliveryMinutes(load.deliveryTime || load.shipTime);
  if (minutes == null) return false;
  return minutes < clock.minutes;
}

export function pieceCount(load: { pieces: string; pieceList?: { qty: number }[] }): number {
  if (load.pieceList?.length) return load.pieceList.reduce((sum, piece) => sum + (Number(piece.qty) || 0), 0);
  return load.pieces.split(',').map((part) => part.trim()).filter(Boolean).length;
}

export function shortJobName(name: string): string {
  const clean = name.replace(/\s*\(example\)\s*/gi, '').trim();
  return clean.length > 28 ? `${clean.slice(0, 27)}…` : clean;
}

export type BoardPatch = {
  status?: ShipmentStatus;
  truck?: string;
  trailer?: string;
  driver?: string;
  shipTime?: string;
  deliveryTime?: string;
  shipper?: string;
  truckType?: string;
  deliveryAddress?: string;
  siteContacts?: string;
  siteContactPhones?: string;
  pmName?: string;
  jobName?: string;
  notes?: string;
  pieces?: string;
  weightLb?: number | null;
  shipDate?: string;
  loadNumber?: string;
};

export function applyBoardChange(
  load: Shipment,
  patch: BoardPatch,
  by: string,
  at: string,
  settings: DeliverySettings = defaultDeliverySettings('Shop'),
): { ok: true; shipment: Shipment } | { ok: false; error: string } {
  const next: Shipment = {
    ...load,
    pieceList: load.pieceList?.map((piece) => ({ ...piece })),
    history: (load.history ?? []).map((event) => ({ ...event })),
  };
  const notes: string[] = [];
  if (patch.status != null && normalizeStatus(patch.status) !== normalizeStatus(load.status)) {
    const status = normalizeStatus(patch.status);
    if (!statusAllowed(status, settings) && !isVendorStatus(status, settings)) return { ok: false, error: 'Pick a status.' };
    next.status = status;
    notes.push(statusLabel(status));
  }
  if (patch.loadNumber != null && patch.loadNumber.trim() !== load.loadNumber) {
    const loadNumber = patch.loadNumber.trim().slice(0, 40);
    if (!loadNumber) return { ok: false, error: 'Enter a load number.' };
    next.loadNumber = loadNumber;
    notes.push(`Load ${loadNumber}`);
  }
  if (patch.pieces != null && patch.pieces.trim() !== load.pieces) {
    next.pieces = patch.pieces.trim().slice(0, 400);
    notes.push(next.pieces ? `Pieces ${next.pieces}` : 'Pieces cleared');
  }
  const trailer = patch.trailer ?? patch.truck;
  if (trailer != null && trailer.trim() !== (load.trailer || load.truck)) {
    next.trailer = trailer.trim().slice(0, 80);
    next.truck = next.trailer;
    notes.push(next.trailer ? `Trailer ${next.trailer}` : 'Trailer cleared');
  }
  if (patch.driver != null && patch.driver.trim() !== load.driver) {
    next.driver = patch.driver.trim().slice(0, 80);
    notes.push(next.driver ? `Driver ${next.driver}` : 'Driver cleared');
  }
  const deliveryTime = patch.deliveryTime ?? patch.shipTime;
  if (deliveryTime != null && deliveryTime.trim() !== (load.deliveryTime || load.shipTime || '')) {
    const nextTime = deliveryTime.trim().slice(0, 20) || 'TBD';
    next.deliveryTime = nextTime;
    next.shipTime = nextTime;
    notes.push(`Time ${nextTime}`);
  }
  if (patch.shipper != null && patch.shipper.trim() !== (load.shipper ?? '')) {
    next.shipper = patch.shipper.trim().slice(0, 80);
    notes.push(next.shipper ? `Shipper ${next.shipper}` : 'Shipper cleared');
  }
  if (patch.truckType != null && patch.truckType.trim() !== (load.truckType ?? '')) {
    next.truckType = patch.truckType.trim().slice(0, 40);
    notes.push(next.truckType ? `Truck ${next.truckType}` : 'Truck type cleared');
  }
  if (patch.deliveryAddress != null && patch.deliveryAddress.trim() !== (load.deliveryAddress ?? '')) {
    next.deliveryAddress = patch.deliveryAddress.trim().slice(0, 200);
    notes.push('Address');
  }
  if (patch.siteContacts != null && patch.siteContacts.trim() !== (load.siteContacts ?? '')) {
    next.siteContacts = patch.siteContacts.trim().slice(0, 160);
    notes.push('Contact');
  }
  if (patch.siteContactPhones != null && patch.siteContactPhones.trim() !== (load.siteContactPhones ?? '')) {
    next.siteContactPhones = patch.siteContactPhones.trim().slice(0, 80);
    notes.push('Contact number');
  }
  if (patch.pmName != null && patch.pmName.trim() !== (load.pmName ?? '')) {
    next.pmName = patch.pmName.trim().slice(0, 80);
    notes.push('PM');
  }
  if (patch.jobName != null && patch.jobName.trim() !== load.jobName) {
    next.jobName = patch.jobName.trim().slice(0, 120);
    notes.push('Project');
  }
  if (patch.shipDate != null && patch.shipDate !== load.shipDate) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(patch.shipDate)) return { ok: false, error: 'Enter the ship date as YYYY-MM-DD.' };
    next.shipDate = patch.shipDate;
    notes.push(`Date ${patch.shipDate}`);
  }
  if (patch.notes != null && patch.notes.trim() !== (load.notes ?? '')) {
    next.notes = patch.notes.trim().slice(0, 240);
    notes.push('Notes');
  }
  if (patch.weightLb != null && patch.weightLb !== load.weightLb) {
    if (!Number.isFinite(patch.weightLb) || patch.weightLb < 0) return { ok: false, error: 'Enter the weight in pounds.' };
    next.weightLb = Math.round(patch.weightLb);
    notes.push(`Weight ${next.weightLb} lb`);
  }
  if (notes.length) next.history?.push({ status: next.status, at, by, note: notes.join(' · ') });
  return { ok: true, shipment: next };
}

export function readBoardCreate(body: unknown): { ok: true; value: Omit<Shipment, 'id' | 'deliveryPhoto' | 'deliveredAt' | 'deliveredBy' | 'source' | 'history' | 'pieceList'> } | { ok: false; error: string } {
  const raw = (body ?? {}) as Record<string, unknown>;
  const jobNumber = String(raw.jobNumber ?? '').trim().slice(0, 40);
  const loadNumber = String(raw.loadNumber ?? '').trim().slice(0, 40);
  const pieces = String(raw.pieces ?? '').trim().slice(0, 400);
  const shipDate = String(raw.shipDate ?? '').trim();
  const status = normalizeStatus(raw.status ?? 'Not started');
  const shipTime = String(raw.deliveryTime ?? raw.shipTime ?? 'TBD').trim() || 'TBD';
  if (!jobNumber) return { ok: false, error: 'Pick a job.' };
  if (!loadNumber) return { ok: false, error: 'Enter a load number.' };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(shipDate)) return { ok: false, error: 'Enter the due date as YYYY-MM-DD.' };
  if (!status) return { ok: false, error: 'Pick a status.' };
  const weight = raw.weightLb == null || raw.weightLb === '' ? undefined : Number(raw.weightLb);
  if (weight != null && (!Number.isFinite(weight) || weight < 0)) return { ok: false, error: 'Enter the weight in pounds.' };
  return {
    ok: true,
    value: {
      jobNumber,
      jobName: String(raw.jobName ?? '').trim().slice(0, 120),
      loadNumber,
      pieces,
      truck: String(raw.trailer ?? raw.truck ?? '').trim().slice(0, 80),
      trailer: String(raw.trailer ?? raw.truck ?? '').trim().slice(0, 80),
      driver: String(raw.driver ?? '').trim().slice(0, 80),
      shipDate,
      shipTime,
      deliveryTime: shipTime,
      status,
      deliveryNote: '',
      weightLb: weight == null ? undefined : Math.round(weight),
      notes: String(raw.notes ?? '').trim().slice(0, 240),
      shipper: String(raw.shipper ?? '').trim().slice(0, 80),
      truckType: String(raw.truckType ?? '').trim().slice(0, 40),
      deliveryAddress: String(raw.deliveryAddress ?? '').trim().slice(0, 200),
      siteContacts: String(raw.siteContacts ?? '').trim().slice(0, 160),
      siteContactPhones: String(raw.siteContactPhones ?? '').trim().slice(0, 80),
      pmName: String(raw.pmName ?? '').trim().slice(0, 80),
    },
  };
}
