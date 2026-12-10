import type { Certification, DailyReport, Inspection, NearMiss } from '../shared/compliance';

/** Dates are around December 2026 so the expiring report has something to show. */
export const SEED_CERTS: Certification[] = [
  {
    id: 'cert-marcus-cpr',
    userId: 'user-marcus',
    personName: 'Marcus Hale',
    type: 'cpr',
    otherLabel: '',
    issuedOn: '2024-12-20',
    expiresOn: '2026-12-28',
    photoDataUrl: null,
    renewalScheduled: false,
  },
  {
    id: 'cert-priya-cpr',
    userId: 'user-priya',
    personName: 'Priya Shah',
    type: 'cpr',
    otherLabel: '',
    issuedOn: '2025-01-25',
    expiresOn: '2027-01-25',
    photoDataUrl: null,
    renewalScheduled: false,
  },
  {
    id: 'cert-luis-osha',
    userId: 'user-luis',
    personName: 'Luis Romero',
    type: 'osha10',
    otherLabel: '',
    issuedOn: '2021-11-15',
    expiresOn: '2026-11-15',
    photoDataUrl: null,
    renewalScheduled: false,
  },
  {
    id: 'cert-dana-fall',
    userId: 'user-dana',
    personName: 'Dana Okonkwo',
    type: 'fall',
    otherLabel: '',
    issuedOn: '2026-02-20',
    expiresOn: '2027-02-20',
    photoDataUrl: null,
    renewalScheduled: false,
  },
];

export const SEED_DAILY: DailyReport[] = [
  {
    id: 'daily-2401-1209',
    jobNumber: '2401',
    jobName: 'Progressive Field steel (example)',
    reportDate: '2026-12-09',
    foremanId: 'user-dana',
    foremanName: 'Dana Okonkwo',
    crew: [
      { userId: 'user-marcus', name: 'Marcus Hale', hours: 8 },
      { userId: 'user-priya', name: 'Priya Shah', hours: 8 },
    ],
    workCompleted: 'EXAMPLE — Set beams on level 2, lines C to D.',
    delays: 'EXAMPLE — Crane held 40 minutes for a delivery.',
    deliveries: 'EXAMPLE — Load 2401-12 not on site yet.',
    visitors: '',
    notes: '',
    photos: [],
  },
];

export const SEED_INSPECTIONS: Inspection[] = [
  {
    id: 'insp-harness-1',
    jobNumber: '2401',
    jobName: 'Progressive Field steel (example)',
    kind: 'harness',
    equipmentLabel: 'Harness H-14',
    inspectedOn: '2026-12-10',
    inspectorId: 'user-dana',
    inspectorName: 'Dana Okonkwo',
    items: [
      { id: 'webbing', label: 'Webbing', result: 'fail', note: 'Cut near the leg strap' },
      { id: 'stitching', label: 'Stitching', result: 'pass', note: '' },
      { id: 'dring', label: 'D-ring', result: 'pass', note: '' },
      { id: 'buckles', label: 'Buckles', result: 'pass', note: '' },
      { id: 'label', label: 'Label', result: 'pass', note: '' },
    ],
    notes: 'EXAMPLE — Tag it out.',
    photoDataUrl: null,
    taggedOut: true,
    clearedAt: null,
    clearedBy: null,
  },
];

export const SEED_NEAR: NearMiss[] = [
  {
    id: 'nm-2401-1',
    jobNumber: '2401',
    jobName: 'Progressive Field steel (example)',
    whatHappened: 'EXAMPLE — A shackle pin was found almost backed out on a choker.',
    whatCouldHave: 'EXAMPLE — The load could have slipped during the pick.',
    photoDataUrl: null,
    anonymous: false,
    reportedBy: 'Dana Okonkwo',
    createdAt: '2026-12-09T14:00:00.000Z',
  },
];
