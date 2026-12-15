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

export const DEMO_SHIPMENTS: Shipment[] = [
  {
    id: 'load-270101-1',
    jobNumber: '270101',
    jobName: 'River dock (example)',
    loadNumber: '270101-1',
    pieces: 'DK-2',
    truck: 'Example truck 7',
    driver: 'Jordan Hale (example)',
    shipDate: '2026-12-15',
    shipTime: '08:00',
    status: 'scheduled',
    deliveryNote: '',
    deliveryPhoto: null,
    deliveredAt: null,
    deliveredBy: null,
    source: 'demo',
    weightLb: 5600,
    notes: 'Dock frames for this afternoon.',
    pieceList: [{ mark: 'DK-2', qty: 4, weightLb: 5600 }],
    history: [{ status: 'scheduled', at: '2026-12-14T09:00:00.000Z', by: 'Riley Brooks' }],
  },
  {
    id: 'load-270104-1',
    jobNumber: '270104',
    jobName: 'South bay (example)',
    loadNumber: '270104-1',
    pieces: 'SB-1',
    truck: '',
    driver: '',
    shipDate: '2026-12-18',
    status: 'scheduled',
    deliveryNote: '',
    deliveryPhoto: null,
    deliveredAt: null,
    deliveredBy: null,
    source: 'demo',
    weightLb: 3000,
    notes: 'Bay beams.',
    pieceList: [{ mark: 'SB-1', qty: 3, weightLb: 3000 }],
    history: [],
  },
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
