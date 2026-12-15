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
};

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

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
  if (jobNumber.length < 1 || jobNumber.length > 40) return { ok: false, error: 'Pick a job.' };
  if (jobName.length > 120) return { ok: false, error: 'Job name is too long.' };
  if (description.length < 4) return { ok: false, error: 'Describe the nonconformance.' };
  if (description.length > 2000) return { ok: false, error: 'Description is too long.' };
  if (reportedBy.length < 2 || reportedBy.length > 80) return { ok: false, error: 'Enter who reported it.' };
  if (!DATE_RE.test(reportedAt)) return { ok: false, error: 'Enter the date as YYYY-MM-DD.' };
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
    },
  };
}
