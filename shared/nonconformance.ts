export const OCCURRED_IN_OPTIONS = [
  'Fabrication',
  'Field',
  'Coordination error',
  'Detailing',
  'Shipping / Delivery',
  'Vendor / Supplier',
  'Other',
] as const;

export type OccurredIn = (typeof OCCURRED_IN_OPTIONS)[number];

export type Nonconformance = {
  id: string;
  jobNumber: string;
  jobName: string;
  description: string;
  photoDataUrl: string | null;
  reportedBy: string;
  reportedById: string | null;
  reportedAt: string;
  /** Stub. Nothing is emailed. A project-manager view comes later. */
  notifyPm: 'later';
  closedAt?: string | null;
  occurredIn: string;
  correctiveAction: string;
  improvementNote: string;
};

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isOccurredIn(value: string): value is OccurredIn {
  return (OCCURRED_IN_OPTIONS as readonly string[]).includes(value);
}

function readNote(value: unknown, label: string): { ok: true; value: string } | { ok: false; error: string } {
  const text = String(value ?? '').trim();
  if (text.length > 2000) return { ok: false, error: `${label} is too long.` };
  return { ok: true, value: text };
}

export function readNonconformanceInput(
  body: unknown,
  reporter: { id: string; name: string },
): { ok: true; value: Omit<Nonconformance, 'id'> } | { ok: false; error: string } {
  const raw = (body ?? {}) as Record<string, unknown>;
  const jobNumber = String(raw.jobNumber ?? '').trim();
  const jobName = String(raw.jobName ?? '').trim();
  const description = String(raw.description ?? '').trim();
  const reportedBy = String(raw.reportedBy ?? '').trim() || reporter.name;
  const reportedAt = String(raw.reportedAt ?? '').trim();
  const photo = raw.photoDataUrl == null || raw.photoDataUrl === '' ? null : String(raw.photoDataUrl);
  const occurredIn = String(raw.occurredIn ?? '').trim();
  const corrective = readNote(raw.correctiveAction, 'How it was corrected');
  const improvement = readNote(raw.improvementNote, 'How can we improve');
  if (jobNumber.length < 1 || jobNumber.length > 40) return { ok: false, error: 'Pick a job.' };
  if (jobName.length > 120) return { ok: false, error: 'Job name is too long.' };
  if (description.length < 4) return { ok: false, error: 'Describe the nonconformance.' };
  if (description.length > 2000) return { ok: false, error: 'Description is too long.' };
  if (reportedBy.length < 2 || reportedBy.length > 80) return { ok: false, error: 'Enter who reported it.' };
  if (!DATE_RE.test(reportedAt)) return { ok: false, error: 'Enter the date as YYYY-MM-DD.' };
  if (!isOccurredIn(occurredIn)) return { ok: false, error: 'Pick where it occurred.' };
  if (!corrective.ok) return corrective;
  if (!improvement.ok) return improvement;
  if (photo) {
    if (!photo.startsWith('data:image/')) return { ok: false, error: 'Photo must be an image.' };
    if (photo.length > 500_000) return { ok: false, error: 'Photo is too large. Use a smaller picture.' };
  }
  return {
    ok: true,
    value: {
      jobNumber,
      jobName,
      description,
      photoDataUrl: photo,
      reportedBy,
      reportedById: reporter.id,
      reportedAt,
      notifyPm: 'later',
      occurredIn,
      correctiveAction: corrective.value,
      improvementNote: improvement.value,
    },
  };
}

export function readNonconformanceUpdate(
  body: unknown,
): { ok: true; value: { occurredIn?: string; correctiveAction?: string; improvementNote?: string; closed?: boolean } } | { ok: false; error: string } {
  const raw = (body ?? {}) as Record<string, unknown>;
  const value: { occurredIn?: string; correctiveAction?: string; improvementNote?: string; closed?: boolean } = {};
  if (raw.occurredIn != null) {
    const occurredIn = String(raw.occurredIn).trim();
    if (occurredIn && !isOccurredIn(occurredIn)) return { ok: false, error: 'Pick where it occurred.' };
    value.occurredIn = occurredIn;
  }
  if (raw.correctiveAction != null) {
    const corrective = readNote(raw.correctiveAction, 'How it was corrected');
    if (!corrective.ok) return corrective;
    value.correctiveAction = corrective.value;
  }
  if (raw.improvementNote != null) {
    const improvement = readNote(raw.improvementNote, 'How can we improve');
    if (!improvement.ok) return improvement;
    value.improvementNote = improvement.value;
  }
  if (raw.closed === true || raw.close === true) value.closed = true;
  if (raw.closedAt) value.closed = true;
  return { ok: true, value };
}
