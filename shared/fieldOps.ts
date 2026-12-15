import type { Nonconformance } from './nonconformance';

export type { Nonconformance };

export type CrewAssignment = {
  jobNumber: string;
  userId: string;
};

export type ToolboxTalk = {
  id: string;
  jobNumber: string;
  jobName: string;
  topic: string;
  talkDate: string;
  createdById: string;
  createdByName: string;
  attendeeIds: string[];
  createdAt: string;
};

export type JhaTask = {
  id: string;
  step: string;
  hazard: string;
  control: string;
};

/** `app` is written here. `import` is a file from another system. `photo` is a camera shot or screenshot of a completed sheet. */
export type JhaSource = 'app' | 'import' | 'photo';

export type JhaAck = {
  userId: string;
  name: string;
  at: string;
};

export type Jha = {
  id: string;
  jobNumber: string;
  jobName: string;
  title: string;
  jhaDate: string;
  tasks: JhaTask[];
  ppe: string;
  tieOffPlan: string;
  competentPerson: string;
  signedOffBy: string;
  signedOffAt: string | null;
  source: JhaSource;
  sourceNote: string;
  acknowledgements: JhaAck[];
  /** Compressed images for a photo proof. Empty for a written JHA. */
  photos?: string[];
  submittedById?: string | null;
};

export type ShipmentStatus = 'scheduled' | 'loaded' | 'in_transit' | 'delivered';

/** `demo` is typed in the app. `import` is reserved for fabrication software. */
export type ShipmentSource = 'demo' | 'import';

export type Shipment = {
  id: string;
  jobNumber: string;
  jobName: string;
  loadNumber: string;
  pieces: string;
  truck: string;
  driver: string;
  shipDate: string;
  /** Planned time at the shop, `HH:MM` in the company timezone. */
  shipTime?: string;
  status: ShipmentStatus;
  deliveryNote: string;
  deliveryPhoto: string | null;
  deliveredAt: string | null;
  deliveredBy: string | null;
  source: ShipmentSource;
  weightLb?: number;
  notes?: string;
  pieceList?: LoadPiece[];
  history?: LoadEvent[];
};

export type LoadPiece = { mark: string; qty: number; weightLb: number };
export type LoadEvent = { status: ShipmentStatus; at: string; by: string; note?: string };

export const SHIPMENT_STATUSES: { id: ShipmentStatus; label: string }[] = [
  { id: 'scheduled', label: 'Ready' },
  { id: 'loaded', label: 'Loaded' },
  { id: 'in_transit', label: 'Shipped' },
  { id: 'delivered', label: 'Delivered' },
];

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Future pull from Tekla PowerFab, FabSuite, or StruMIS.
 * The app stores whatever this returns; it does not call those systems yet.
 */
export interface ShipmentAdapter {
  pull(jobNumber: string): Promise<Omit<Shipment, 'id'>[]>;
}

/**
 * Future import of a JHA from an emailed PDF or another safety app.
 * Map the file into this shape and set source to `import`.
 */
export interface JhaImporter {
  fromExternal(input: { filename?: string; text?: string }): Promise<Omit<Jha, 'id' | 'acknowledgements'> | null>;
}

function text(value: unknown, max: number): string {
  return String(value ?? '').trim().slice(0, max);
}

export function statusLabel(status: ShipmentStatus): string {
  return SHIPMENT_STATUSES.find((item) => item.id === status)?.label ?? status;
}

export function readTalkInput(body: unknown): { ok: true; value: Pick<ToolboxTalk, 'jobNumber' | 'jobName' | 'topic' | 'talkDate' | 'attendeeIds'> } | { ok: false; error: string } {
  const raw = (body ?? {}) as Record<string, unknown>;
  const jobNumber = text(raw.jobNumber, 40);
  const topic = text(raw.topic, 160);
  const talkDate = text(raw.talkDate, 10);
  const attendeeIds = Array.isArray(raw.attendeeIds) ? raw.attendeeIds.map((id) => String(id)).filter(Boolean) : [];
  if (!jobNumber) return { ok: false, error: 'Pick a job.' };
  if (topic.length < 2) return { ok: false, error: 'Enter the toolbox talk topic.' };
  if (!DATE_RE.test(talkDate)) return { ok: false, error: 'Enter the date as YYYY-MM-DD.' };
  if (!attendeeIds.length) return { ok: false, error: 'Mark who attended.' };
  return { ok: true, value: { jobNumber, jobName: text(raw.jobName, 120), topic, talkDate, attendeeIds } };
}

export function readJhaInput(body: unknown): { ok: true; value: Omit<Jha, 'id' | 'acknowledgements'> } | { ok: false; error: string } {
  const raw = (body ?? {}) as Record<string, unknown>;
  const jobNumber = text(raw.jobNumber, 40);
  const title = text(raw.title, 120);
  const jhaDate = text(raw.jhaDate, 10);
  const tasksIn = Array.isArray(raw.tasks) ? raw.tasks : [];
  const tasks: JhaTask[] = [];
  tasksIn.forEach((item, index) => {
    const row = (item ?? {}) as Record<string, unknown>;
    const step = text(row.step, 240);
    const hazard = text(row.hazard, 240);
    const control = text(row.control, 240);
    if (!step && !hazard && !control) return;
    tasks.push({ id: text(row.id, 40) || `task-${index + 1}`, step, hazard, control });
  });
  const source = raw.source === 'import' ? 'import' : 'app';
  if (!jobNumber) return { ok: false, error: 'Pick a job.' };
  if (title.length < 2) return { ok: false, error: 'Name this JHA.' };
  if (!DATE_RE.test(jhaDate)) return { ok: false, error: 'Enter the date as YYYY-MM-DD.' };
  if (!tasks.length) return { ok: false, error: 'Add at least one task.' };
  if (tasks.some((task) => task.step.length < 2 || task.hazard.length < 2 || task.control.length < 2)) {
    return { ok: false, error: 'Each task needs a step, a hazard, and a control.' };
  }
  return {
    ok: true,
    value: {
      jobNumber,
      jobName: text(raw.jobName, 120),
      title,
      jhaDate,
      tasks,
      ppe: text(raw.ppe, 400),
      tieOffPlan: text(raw.tieOffPlan, 600),
      competentPerson: text(raw.competentPerson, 80),
      signedOffBy: text(raw.signedOffBy, 80),
      signedOffAt: raw.signedOffBy ? new Date().toISOString() : null,
      source,
      sourceNote: text(raw.sourceNote, 240),
    },
  };
}

export function readShipmentInput(body: unknown): { ok: true; value: Omit<Shipment, 'id' | 'deliveryNote' | 'deliveryPhoto' | 'deliveredAt' | 'deliveredBy' | 'status' | 'source'> & { status: ShipmentStatus } } | { ok: false; error: string } {
  const raw = (body ?? {}) as Record<string, unknown>;
  const jobNumber = text(raw.jobNumber, 40);
  const loadNumber = text(raw.loadNumber, 40);
  const pieces = text(raw.pieces, 400);
  const shipDate = text(raw.shipDate, 10);
  const status = String(raw.status ?? 'scheduled') as ShipmentStatus;
  if (!jobNumber) return { ok: false, error: 'Pick a job.' };
  if (loadNumber.length < 1) return { ok: false, error: 'Enter a load number.' };
  if (pieces.length < 1) return { ok: false, error: 'List the pieces or marks on this load.' };
  if (!DATE_RE.test(shipDate)) return { ok: false, error: 'Enter the ship date as YYYY-MM-DD.' };
  if (!SHIPMENT_STATUSES.some((item) => item.id === status)) return { ok: false, error: 'Pick a status.' };
  if (status === 'delivered') return { ok: false, error: 'The site confirms delivery.' };
  return {
    ok: true,
    value: {
      jobNumber,
      jobName: text(raw.jobName, 120),
      loadNumber,
      pieces,
      truck: text(raw.truck, 80),
      driver: text(raw.driver, 80),
      shipDate,
      status,
    },
  };
}
