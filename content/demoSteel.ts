import type { JobBudget } from '../shared/jobHours';
import type { SitePlan } from '../shared/plans';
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
