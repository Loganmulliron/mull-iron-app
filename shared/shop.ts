import type { Shipment, ShipmentStatus } from './fieldOps';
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
