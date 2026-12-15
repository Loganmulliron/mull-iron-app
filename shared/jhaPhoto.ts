import type { ViewRole } from './roles';
import type { JhaSource } from './fieldOps';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const IMAGE_RE = /^data:image\/(jpeg|jpg|png|webp);base64,/i;

export const PHOTO_JHA_MAX_IMAGES = 4;
export const PHOTO_JHA_MAX_BYTES = 700_000;

export type PhotoJhaInput = {
  jobNumber: string;
  jobName: string;
  jhaDate: string;
  note: string;
  photos: string[];
};

export function readPhotoJha(body: unknown): { ok: true; value: PhotoJhaInput } | { ok: false; error: string } {
  const raw = (body ?? {}) as Record<string, unknown>;
  const jobNumber = String(raw.jobNumber ?? '').trim().slice(0, 40);
  const jhaDate = String(raw.jhaDate ?? '').trim();
  const note = String(raw.note ?? '').trim().slice(0, 160);
  const photos = Array.isArray(raw.photos) ? raw.photos.map((item) => String(item)) : [];
  if (!jobNumber) return { ok: false, error: 'Pick a job.' };
  if (!DATE_RE.test(jhaDate)) return { ok: false, error: 'Enter the date as YYYY-MM-DD.' };
  if (!photos.length) return { ok: false, error: 'Add a photo or screenshot.' };
  if (photos.length > PHOTO_JHA_MAX_IMAGES) return { ok: false, error: `Attach up to ${PHOTO_JHA_MAX_IMAGES} photos.` };
  for (const photo of photos) {
    if (!IMAGE_RE.test(photo)) return { ok: false, error: 'Use a JPEG, PNG, or WebP image.' };
    if (photo.length > PHOTO_JHA_MAX_BYTES) return { ok: false, error: 'That photo is too large. Try a smaller image.' };
  }
  return { ok: true, value: { jobNumber, jobName: String(raw.jobName ?? '').trim().slice(0, 120), jhaDate, note, photos } };
}

export function canSeeJha(input: {
  view: ViewRole;
  userId: string;
  jobNumber: string;
  submittedById?: string | null;
  crewJobNumbers: string[];
  pmJobNumbers: string[];
}): boolean {
  if (input.submittedById && input.submittedById === input.userId) return true;
  if (input.view === 'admin' || input.view === 'fieldSuperintendent' || input.view === 'safetyCoordinator') return true;
  if (input.view === 'projectManager') return input.pmJobNumbers.includes(input.jobNumber);
  if (input.view === 'shop') return true;
  return input.crewJobNumbers.includes(input.jobNumber);
}

export function canSubmitJhaPhoto(input: { view: ViewRole; jobNumber: string; crewJobNumbers: string[]; pmJobNumbers: string[] }): boolean {
  if (input.view === 'admin' || input.view === 'fieldSuperintendent' || input.view === 'safetyCoordinator' || input.view === 'shop') return true;
  if (input.view === 'projectManager') return input.pmJobNumbers.includes(input.jobNumber);
  return input.crewJobNumbers.includes(input.jobNumber);
}

/** A written JHA or a photo proof on this date counts as completed for the foreman's jobs. */
export function jhaCompletedOnDate(
  jhas: { jobNumber: string; jhaDate: string; source?: JhaSource }[],
  date: string,
  jobNumbers: string[],
): boolean {
  return jhas.some((jha) => jha.jhaDate === date && jobNumbers.includes(jha.jobNumber));
}
