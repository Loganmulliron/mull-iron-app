import type { Jha } from './fieldOps';

export type NotifiedForeman = {
  id: string;
  name: string;
  email: string;
  emailed: boolean;
  inApp: true;
};

export type ForemanCandidate = {
  id: string;
  name: string;
  email: string;
  role: string;
  fieldSuperintendent?: boolean;
  active?: boolean;
};

/** Hour alerts use 90/100. JHA sign-off alerts use 0 so the inbox can tell them apart. */
export const JHA_NOTIFY_THRESHOLD = 0;

export function isAssignedForemanRole(person: Pick<ForemanCandidate, 'role' | 'fieldSuperintendent'>): boolean {
  return person.role === 'foreman' || person.fieldSuperintendent === true;
}

export function siteForemanMatches(personName: string, siteForeman: string): boolean {
  const name = personName.trim().toLowerCase();
  const field = siteForeman.trim().toLowerCase();
  return Boolean(name) && Boolean(field) && field.includes(name);
}

export function pendingForemanIds(jha: Pick<Jha, 'pendingForemanIds' | 'acknowledgements'>): string[] {
  const acked = new Set((jha.acknowledgements ?? []).map((ack) => ack.userId));
  return (jha.pendingForemanIds ?? []).filter((id) => !acked.has(id));
}

export function jhaNeedsSignOff(jha: Pick<Jha, 'pendingForemanIds' | 'acknowledgements' | 'needsForemanSignOff'>, userId: string): boolean {
  return pendingForemanIds(jha).includes(userId);
}

export function withJhaSignOff<T extends Jha>(jha: T): T {
  const pending = pendingForemanIds(jha);
  return { ...jha, pendingForemanIds: pending, needsForemanSignOff: pending.length > 0 };
}

export function jhaAlertTitle(jobNumber: string): string {
  return `JHA needs sign-off · Job ${jobNumber}`;
}

export function jhaAlertBody(jhaId: string, title: string, jobNumber: string, creatorName: string): string {
  return `JHA ${jhaId}: ${title} was added for job ${jobNumber} by ${creatorName}. Review and sign off.`;
}

export function jhaAlertMatches(body: string, jhaId: string): boolean {
  return body.startsWith(`JHA ${jhaId}:`);
}

export function formatJhaSavedBanner(jobNumber: string, notified: NotifiedForeman[]): string {
  if (!notified.length) return `Saved to Job ${jobNumber} · No assigned foreman to notify`;
  const people = notified.map((person) => {
    const how = person.emailed ? 'in-app + email' : 'in-app';
    return `${person.name} (${how})`;
  });
  const label = notified.length === 1 ? 'foreman' : 'foremen';
  return `Saved to Job ${jobNumber} · Notified ${label} ${people.join(', ')}`;
}

export function sortJhasForSignOff<T extends Jha>(jhas: T[], userId: string): T[] {
  return [...jhas].sort((a, b) => {
    const aNeed = jhaNeedsSignOff(a, userId) ? 0 : 1;
    const bNeed = jhaNeedsSignOff(b, userId) ? 0 : 1;
    if (aNeed !== bNeed) return aNeed - bNeed;
    return b.jhaDate.localeCompare(a.jhaDate);
  });
}
