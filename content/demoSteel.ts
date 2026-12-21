import type { Shipment } from '../shared/fieldOps';
import type { JobBudget } from '../shared/jobHours';
import type { SitePlan } from '../shared/plans';
import type { ShopReceipt } from '../shared/shop';
import type { SeedUser } from './publicSeed';

export const DEMO_USERS: SeedUser[] = [
  {
    id: 'user-riley',
    email: 'riley.brooks@demo-steel.example',
    name: 'Riley Brooks',
    role: 'admin',
    phone: '(412) 555-0190',
    title: 'Office manager',
    department: 'Office',
    safetyCoordinator: true,
  },
  {
    id: 'user-casey',
    email: 'casey.nguyen@demo-steel.example',
    name: 'Casey Nguyen',
    role: 'foreman',
    phone: '(412) 555-0191',
    title: 'Foreman',
    department: 'Field',
    fieldSuperintendent: true,
  },
];

export const DEMO_BUDGETS: JobBudget[] = [
  { jobNumber: '270101', jobName: 'River dock (example)', fieldHours: 200, shopHours: 40, pmUserId: null },
  { jobNumber: '270104', jobName: 'South bay (example)', fieldHours: 90, shopHours: 20, pmUserId: null },
];

export const DEMO_PLANS: SitePlan[] = [
  {
    id: 'plan-270101',
    name: 'River dock (example)',
    kind: 'job',
    jobNumber: '270101',
    latitude: 40.4406,
    longitude: -79.9959,
    example: true,
    exampleLabel: 'Example site',
    address: 'EXAMPLE — 100 Market Street',
    hospital: 'EXAMPLE — River Hospital, (412) 555-0100',
    notes: 'EXAMPLE — Muster at the job trailer.',
    sortOrder: 10,
    steps: [
      { id: 'plan-270101-scene', type: 'action', text: 'Make the scene safe. Stop work near the person.' },
      { id: 'plan-270101-911', type: '911' },
      { id: 'plan-270101-injury', type: 'injury' },
    ],
  },
  {
    id: 'plan-270104',
    name: 'South bay (example)',
    kind: 'job',
    jobNumber: '270104',
    latitude: 40.4312,
    longitude: -80.0014,
    example: true,
    exampleLabel: 'Example site',
    address: 'EXAMPLE — 40 South Bay Road',
    hospital: 'EXAMPLE — River Hospital, (412) 555-0100',
    notes: 'EXAMPLE — Gate on the south side.',
    sortOrder: 20,
    steps: [
      { id: 'plan-270104-scene', type: 'action', text: 'Make the scene safe. Stop work near the person.' },
      { id: 'plan-270104-911', type: '911' },
      { id: 'plan-270104-injury', type: 'injury' },
    ],
  },
];

function demoLoad(partial: Partial<Shipment> & Pick<Shipment, 'id' | 'jobNumber' | 'jobName' | 'loadNumber' | 'shipDate' | 'status'>): Shipment {
  const trailer = partial.trailer ?? '';
  return {
    pieces: '',
    driver: '',
    deliveryNote: '',
    deliveryPhoto: null,
    deliveredAt: partial.status === 'Delivered' ? `${partial.shipDate}T16:00:00.000Z` : null,
    deliveredBy: partial.status === 'Delivered' ? 'Casey Nguyen' : null,
    source: 'demo',
    shipper: 'Demo Steel Co.',
    truckType: 'Trailer',
    deliveryTime: 'TBD',
    shipTime: 'TBD',
    pmName: 'Riley Brooks',
    history: [],
    ...partial,
    truck: trailer,
    trailer,
  };
}

export const DEMO_SHIPMENTS: Shipment[] = [
  demoLoad({ id: 'load-270101-1', jobNumber: '270101', jobName: 'River dock (example)', loadNumber: '270101-1', shipDate: '2026-12-21', status: 'Ready to Ship', trailer: 'DS-2', deliveryTime: '8:00 AM', deliveryAddress: 'EXAMPLE — 100 Market Street', siteContacts: 'River dock superintendent', siteContactPhones: '(412) 555-0140', pieces: 'DK-2', weightLb: 5600 }),
  demoLoad({ id: 'load-270101-galv', jobNumber: '270101', jobName: 'River dock (example)', loadNumber: '12-Galv', shipDate: '2026-12-21', status: 'At Galvanizer', trailer: 'DS-4', shipper: 'Regional Freight', deliveryTime: '7:00 AM', deliveryAddress: 'EXAMPLE — Valley Galvanizing, 40 Industrial Way', siteContacts: 'Valley Galvanizing desk', siteContactPhones: '(412) 555-0180' }),
  demoLoad({ id: 'load-270104-1', jobNumber: '270104', jobName: 'South bay (example)', loadNumber: '270104-1', shipDate: '2026-12-22', status: 'Not started', trailer: 'READY', truckType: 'Stake Bed', deliveryAddress: 'EXAMPLE — 40 South Bay Road', siteContacts: 'South bay superintendent', siteContactPhones: '(412) 555-0148', pieces: 'SB-1', weightLb: 3000 }),
  demoLoad({ id: 'load-270104-load', jobNumber: '270104', jobName: 'South bay (example)', loadNumber: 'SB-LOAD', shipDate: '2026-12-21', status: 'Loading', trailer: 'DS-2', truckType: 'Pickup', deliveryTime: '1:00 PM', deliveryAddress: 'EXAMPLE — 40 South Bay Road', siteContacts: 'South bay superintendent', siteContactPhones: '(412) 555-0148' }),
  demoLoad({ id: 'load-270101-done', jobNumber: '270101', jobName: 'River dock (example)', loadNumber: '270101-0', shipDate: '2026-12-12', status: 'Delivered', trailer: 'DS-4', deliveryTime: '6:30 AM', deliveryAddress: 'EXAMPLE — 100 Market Street', siteContacts: 'River dock superintendent', siteContactPhones: '(412) 555-0140' }),
];

export const DEMO_RECEIPTS: ShopReceipt[] = [
  {
    id: 'recv-demo-1',
    supplier: 'Example Supply',
    poNumber: 'PO-90',
    description: 'Channel for the river dock',
    expectedOn: '2026-12-16',
    receivedOn: null,
    status: 'expected',
    notes: 'Unload at the south door.',
  },
];
