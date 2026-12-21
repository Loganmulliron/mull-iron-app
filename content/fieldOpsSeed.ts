import { JHA_SHEET_PHOTO } from './jhaSheetPhoto';
import type { CrewAssignment, Jha, Shipment, ToolboxTalk } from '../shared/fieldOps';

export const SEED_CREW: CrewAssignment[] = [
  { jobNumber: '260149', userId: 'user-dana' },
  { jobNumber: '260149', userId: 'user-marcus' },
  { jobNumber: '260149', userId: 'user-priya' },
  { jobNumber: '260149', userId: 'user-luis' },
  { jobNumber: '260152', userId: 'user-dana' },
  { jobNumber: '260152', userId: 'user-priya' },
  { jobNumber: '260152', userId: 'user-marcus' },
  { jobNumber: '260155', userId: 'user-luis' },
];

export const SEED_TALKS: ToolboxTalk[] = [
  {
    id: 'talk-260149-example',
    jobNumber: '260149',
    jobName: 'North yard steel (example)',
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
    id: 'jha-260149-example',
    jobNumber: '260149',
    jobName: 'North yard steel (example)',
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
    photos: [],
  },
  {
    id: 'jha-260149-photo',
    jobNumber: '260149',
    jobName: 'North yard steel (example)',
    title: 'Steel erection - north bay',
    jhaDate: '2026-12-09',
    tasks: [],
    ppe: '',
    tieOffPlan: '',
    competentPerson: '',
    signedOffBy: 'Dana Okonkwo',
    signedOffAt: '2026-12-09T14:10:00.000Z',
    source: 'photo',
    sourceNote: 'Steel erection - north bay',
    acknowledgements: [],
    photos: [JHA_SHEET_PHOTO],
    submittedById: 'user-dana',
  },
];

function load(partial: Partial<Shipment> & Pick<Shipment, 'id' | 'jobNumber' | 'jobName' | 'loadNumber' | 'shipDate' | 'status'>): Shipment {
  const trailer = partial.trailer ?? partial.truck ?? '';
  return {
    pieces: '',
    driver: '',
    deliveryNote: '',
    deliveryPhoto: null,
    deliveredAt: partial.status === 'Delivered' ? `${partial.shipDate}T16:00:00.000Z` : null,
    deliveredBy: partial.status === 'Delivered' ? 'Dana Okonkwo' : null,
    source: 'demo',
    shipper: 'Mull Iron',
    truckType: 'Trailer',
    deliveryTime: partial.deliveryTime ?? 'TBD',
    shipTime: partial.deliveryTime ?? 'TBD',
    deliveryAddress: partial.deliveryAddress ?? '',
    siteContacts: partial.siteContacts ?? '',
    siteContactPhones: partial.siteContactPhones ?? '',
    pmName: partial.pmName ?? 'Jordan Reyes',
    history: [{ status: partial.status, at: `${partial.shipDate}T12:00:00.000Z`, by: 'Parker Singh' }],
    ...partial,
    truck: trailer,
    trailer,
  };
}

export const SEED_SHIPMENTS: Shipment[] = [
  load({ id: 'load-260149-101a', jobNumber: '260149', jobName: 'North yard steel (example)', loadNumber: '101-A', shipDate: '2026-12-21', status: 'Fabrication', trailer: 'READY', truckType: 'Stake Bed', deliveryTime: 'TBD', deliveryAddress: 'EXAMPLE — 100 North Yard Road', siteContacts: 'Alex Quinn', siteContactPhones: '(216) 555-0144', notes: 'Anchor bolts still in the yard.' }),
  load({ id: 'load-260149-6d', jobNumber: '260149', jobName: 'North yard steel (example)', loadNumber: '6-D-P1', shipDate: '2026-12-21', status: 'At Galvanizer', trailer: 'SB01', shipper: 'Regional Freight', truckType: 'Trailer', deliveryTime: '7:30 AM', deliveryAddress: 'EXAMPLE — Valley Galvanizing, 40 Industrial Way', siteContacts: 'Valley Galvanizing desk', siteContactPhones: '(216) 555-0180', notes: 'Pickup window at the galvanizer.' }),
  load({ id: 'load-260152-25g', jobNumber: '260152', jobName: 'East tower (example)', loadNumber: '25-Galv 2', shipDate: '2026-12-21', status: 'To Pick Up - Galvanizer', trailer: 'TR-120', shipper: 'Regional Freight', deliveryTime: '6:00 AM', deliveryAddress: 'EXAMPLE — Valley Galvanizing, 40 Industrial Way', siteContacts: 'Valley Galvanizing desk', siteContactPhones: '(216) 555-0180' }),
  load({ id: 'load-260152-2', jobNumber: '260152', jobName: 'East tower (example)', loadNumber: '260152-2', shipDate: '2026-12-21', status: 'Loading', trailer: 'T-04', truckType: 'Boom Truck', deliveryTime: '7:30 AM', deliveryAddress: 'EXAMPLE — 200 East Tower Way', siteContacts: 'Remy Cole', siteContactPhones: '(216) 555-0166', pieces: 'COL-A, COL-B', weightLb: 9800 }),
  load({ id: 'load-260149-15', jobNumber: '260149', jobName: 'North yard steel (example)', loadNumber: '260149-15', shipDate: '2026-12-21', status: 'Ready to Ship', trailer: 'SB01', deliveryTime: '4:30 PM', deliveryAddress: 'EXAMPLE — 100 North Yard Road', siteContacts: 'Alex Quinn', siteContactPhones: '(216) 555-0144', pieces: 'B20, B21', weightLb: 5400 }),
  load({ id: 'load-260155-ph3', jobNumber: '260155', jobName: 'West bridge (example)', loadNumber: 'PH. 3', shipDate: '2026-12-22', status: 'Not started', trailer: '', truckType: 'Pickup', deliveryTime: 'TBD', deliveryAddress: 'EXAMPLE — 300 West Bridge Road', siteContacts: 'West bridge superintendent', siteContactPhones: '(216) 555-0168', pmName: '' }),
  load({ id: 'load-260149-coat', jobNumber: '260149', jobName: 'North yard steel (example)', loadNumber: '101-C', shipDate: '2026-12-23', status: 'To Pick Up - Coater', trailer: 'TR-120', shipper: 'Other', deliveryTime: '8:00 AM', deliveryAddress: 'EXAMPLE — Northline Coating, 18 Shop Lane', siteContacts: 'Northline receiving', siteContactPhones: '(216) 555-0188' }),
  load({ id: 'load-260149-13', jobNumber: '260149', jobName: 'North yard steel (example)', loadNumber: '260149-13', shipDate: '2026-12-11', status: 'Delivered', trailer: 'T-04', deliveryTime: '7:00 AM', deliveryAddress: 'EXAMPLE — 100 North Yard Road', siteContacts: 'Alex Quinn', siteContactPhones: '(216) 555-0144', pieces: 'G1, G2', weightLb: 6200 }),
  load({ id: 'load-260152-3', jobNumber: '260152', jobName: 'East tower (example)', loadNumber: '260152-3', shipDate: '2026-12-15', status: 'Delivered', trailer: 'SB01', deliveryTime: '9:00 AM', deliveryAddress: 'EXAMPLE — 200 East Tower Way', siteContacts: 'Remy Cole', siteContactPhones: '(216) 555-0166', pieces: 'COL-C', weightLb: 2400 }),
  load({ id: 'load-260149-12', jobNumber: '260149', jobName: 'North yard steel (example)', loadNumber: '260149-12', shipDate: '2026-12-18', status: 'Delivered', trailer: 'TR-120', shipper: 'Regional Freight', deliveryTime: '6:30 AM', deliveryAddress: 'EXAMPLE — 100 North Yard Road', siteContacts: 'Alex Quinn', siteContactPhones: '(216) 555-0144', pieces: 'B12, B14, C3', weightLb: 18400 }),
];

export const SEED_RECEIPTS = [
  {
    id: 'recv-mull-1',
    supplier: 'Example Metals',
    poNumber: 'PO-4410',
    description: 'W14 beams for the north yard',
    expectedOn: '2026-12-15',
    receivedOn: null,
    status: 'expected' as const,
    notes: 'Call the yard when the truck is at the gate.',
  },
  {
    id: 'recv-mull-2',
    supplier: 'Example Bolt Co.',
    poNumber: 'PO-4418',
    description: 'A325 bolts, 3/4 inch',
    expectedOn: '2026-12-10',
    receivedOn: '2026-12-10',
    status: 'received' as const,
    notes: 'Count matched the packing list.',
  },
  {
    id: 'recv-mull-3',
    supplier: 'Example Plate',
    poNumber: 'PO-4422',
    description: 'Base plates',
    expectedOn: '2026-12-12',
    receivedOn: '2026-12-12',
    status: 'issue' as const,
    notes: 'Two plates are short. Supplier is sending replacements.',
  },
];
