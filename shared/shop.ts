import { SHIPMENT_STATUSES, statusLabel, type Shipment, type ShipmentStatus } from './fieldOps';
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

export function nextStatus(status: ShipmentStatus): ShipmentStatus | null {
  if (status === 'scheduled') return 'loaded';
  if (status === 'loaded') return 'in_transit';
  if (status === 'in_transit') return 'delivered';
  return null;
}

export const BOARD_COLUMNS: { status: ShipmentStatus; label: string }[] = [
  { status: 'scheduled', label: 'Ready' },
  { status: 'loaded', label: 'Loaded' },
  { status: 'in_transit', label: 'Shipped' },
  { status: 'delivered', label: 'Delivered' },
];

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
  if (range === 'today') {
    if (load.shipDate === today) return true;
    return load.shipDate < today && load.status !== 'in_transit' && load.status !== 'delivered';
  }
  if (range === 'tomorrow') return load.shipDate === addDays(today, 1);
  return inThisWeek(load.shipDate, today);
}

export function isLate(load: { shipDate: string; shipTime?: string; status: ShipmentStatus }, now: Date, timeZone: string): boolean {
  if (load.status === 'in_transit' || load.status === 'delivered') return false;
  const clock = companyClock(now, timeZone);
  if (load.shipDate < clock.date) return true;
  if (load.shipDate > clock.date) return false;
  if (!load.shipTime || !/^\d{2}:\d{2}$/.test(load.shipTime)) return false;
  const [hour, minute] = load.shipTime.split(':').map(Number);
  return hour * 60 + minute < clock.minutes;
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
  driver?: string;
  shipTime?: string;
  notes?: string;
  pieces?: string;
  weightLb?: number | null;
  shipDate?: string;
  loadNumber?: string;
};

const TIME_RE = /^\d{2}:\d{2}$/;

export function applyBoardChange(
  load: Shipment,
  patch: BoardPatch,
  by: string,
  at: string,
): { ok: true; shipment: Shipment } | { ok: false; error: string } {
  const next: Shipment = {
    ...load,
    pieceList: load.pieceList?.map((piece) => ({ ...piece })),
    history: (load.history ?? []).map((event) => ({ ...event })),
  };
  const notes: string[] = [];
  if (patch.status != null && patch.status !== load.status) {
    if (!SHIPMENT_STATUSES.some((item) => item.id === patch.status)) return { ok: false, error: 'Pick a status.' };
    next.status = patch.status;
    notes.push(statusLabel(patch.status));
  }
  if (patch.loadNumber != null && patch.loadNumber.trim() !== load.loadNumber) {
    const loadNumber = patch.loadNumber.trim().slice(0, 40);
    if (!loadNumber) return { ok: false, error: 'Enter a load number.' };
    next.loadNumber = loadNumber;
    notes.push(`Load ${loadNumber}`);
  }
  if (patch.pieces != null && patch.pieces.trim() !== load.pieces) {
    const pieces = patch.pieces.trim().slice(0, 400);
    if (!pieces) return { ok: false, error: 'List the pieces or marks on this load.' };
    next.pieces = pieces;
    notes.push(`Pieces ${pieces}`);
  }
  if (patch.truck != null && patch.truck.trim() !== load.truck) {
    next.truck = patch.truck.trim().slice(0, 80);
    notes.push(next.truck ? `Truck ${next.truck}` : 'Truck cleared');
  }
  if (patch.driver != null && patch.driver.trim() !== load.driver) {
    next.driver = patch.driver.trim().slice(0, 80);
    notes.push(next.driver ? `Driver ${next.driver}` : 'Driver cleared');
  }
  if (patch.shipTime != null && patch.shipTime.trim() !== (load.shipTime ?? '')) {
    const shipTime = patch.shipTime.trim();
    if (shipTime && !TIME_RE.test(shipTime)) return { ok: false, error: 'Enter the time as HH:MM.' };
    next.shipTime = shipTime;
    notes.push(shipTime ? `Time ${shipTime}` : 'Time cleared');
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
  const pieces = String(raw.pieces ?? 'TBD').trim().slice(0, 400) || 'TBD';
  const shipDate = String(raw.shipDate ?? '').trim();
  const status = String(raw.status ?? 'scheduled') as ShipmentStatus;
  const shipTime = String(raw.shipTime ?? '').trim();
  if (!jobNumber) return { ok: false, error: 'Pick a job.' };
  if (!loadNumber) return { ok: false, error: 'Enter a load number.' };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(shipDate)) return { ok: false, error: 'Enter the ship date as YYYY-MM-DD.' };
  if (shipTime && !TIME_RE.test(shipTime)) return { ok: false, error: 'Enter the time as HH:MM.' };
  if (!SHIPMENT_STATUSES.some((item) => item.id === status)) return { ok: false, error: 'Pick a status.' };
  const weight = raw.weightLb == null || raw.weightLb === '' ? undefined : Number(raw.weightLb);
  if (weight != null && (!Number.isFinite(weight) || weight < 0)) return { ok: false, error: 'Enter the weight in pounds.' };
  return {
    ok: true,
    value: {
      jobNumber,
      jobName: String(raw.jobName ?? '').trim().slice(0, 120),
      loadNumber,
      pieces,
      truck: String(raw.truck ?? '').trim().slice(0, 80),
      driver: String(raw.driver ?? '').trim().slice(0, 80),
      shipDate,
      shipTime,
      status,
      deliveryNote: '',
      weightLb: weight == null ? undefined : Math.round(weight),
      notes: String(raw.notes ?? '').trim().slice(0, 240),
    },
  };
}
