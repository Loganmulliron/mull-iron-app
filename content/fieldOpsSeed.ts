import type { CrewAssignment, Jha, Shipment, ToolboxTalk } from '../shared/fieldOps';

export const SEED_CREW: CrewAssignment[] = [
  { jobNumber: '2401', userId: 'user-dana' },
  { jobNumber: '2401', userId: 'user-marcus' },
  { jobNumber: '2401', userId: 'user-priya' },
  { jobNumber: '2401', userId: 'user-luis' },
  { jobNumber: '2512', userId: 'user-dana' },
  { jobNumber: '2512', userId: 'user-priya' },
  { jobNumber: '2512', userId: 'user-marcus' },
  { jobNumber: '2604', userId: 'user-dana' },
  { jobNumber: '2604', userId: 'user-luis' },
];

export const SEED_TALKS: ToolboxTalk[] = [
  {
    id: 'talk-2401-example',
    jobNumber: '2401',
    jobName: 'Progressive Field steel (example)',
    topic: 'Fall protection at the leading edge',
    talkDate: '2026-12-08',
    createdById: 'user-dana',
    createdByName: 'Dana Okonkwo',
    attendeeIds: ['user-dana', 'user-marcus', 'user-priya'],
    createdAt: '2026-12-08T12:00:00.000Z',
  },
];

export const SEED_JHAS: Jha[] = [
  {
    id: 'jha-2401-example',
    jobNumber: '2401',
    jobName: 'Progressive Field steel (example)',
    title: 'Set beams, level 2',
    jhaDate: '2026-12-07',
    tasks: [
      {
        id: 'task-1',
        step: 'Set the beam and land it in the connection',
        hazard: 'Fall from the leading edge',
        control: '100% tie-off before leaving the deck',
      },
    ],
    ppe: 'Hard hat, glasses, gloves, harness and lanyard',
    tieOffPlan: 'EXAMPLE — Anchor to the beam flange. Retractable at column line C.',
    competentPerson: 'Dana Okonkwo',
    signedOffBy: 'Avery Chen',
    signedOffAt: '2026-12-07T15:00:00.000Z',
    source: 'app',
    sourceNote: '',
    acknowledgements: [],
  },
];

export const SEED_SHIPMENTS: Shipment[] = [
  {
    id: 'load-2401-12',
    jobNumber: '2401',
    jobName: 'Progressive Field steel (example)',
    loadNumber: '2401-12',
    pieces: 'B12, B14, C3',
    truck: 'Example truck 4',
    driver: 'Sam Ellis (example)',
    shipDate: '2026-12-09',
    status: 'in_transit',
    deliveryNote: '',
    deliveryPhoto: null,
    deliveredAt: null,
    deliveredBy: null,
    source: 'demo',
  },
  {
    id: 'load-2401-13',
    jobNumber: '2401',
    jobName: 'Progressive Field steel (example)',
    loadNumber: '2401-13',
    pieces: 'G1, G2',
    truck: '',
    driver: '',
    shipDate: '2026-12-11',
    status: 'scheduled',
    deliveryNote: '',
    deliveryPhoto: null,
    deliveredAt: null,
    deliveredBy: null,
    source: 'demo',
  },
];
