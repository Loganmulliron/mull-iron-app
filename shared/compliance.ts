import type { User } from './types';

export const CERT_TYPES = [
  { id: 'cpr', label: 'CPR / First Aid / AED' },
  { id: 'osha10', label: 'OSHA 10' },
  { id: 'osha30', label: 'OSHA 30' },
  { id: 'rigger', label: 'Rigger' },
  { id: 'signal', label: 'Signal person' },
  { id: 'fall', label: 'Qualified / competent person, fall protection' },
  { id: 'welder', label: 'Welder cert' },
  { id: 'aerial', label: 'Aerial lift' },
  { id: 'forklift', label: 'Forklift' },
  { id: 'other', label: 'Other' },
] as const;

export type CertType = (typeof CERT_TYPES)[number]['id'];

export type Certification = {
  id: string;
  userId: string;
  personName: string;
  type: CertType;
  otherLabel: string;
  issuedOn: string;
  expiresOn: string;
  photoDataUrl: string | null;
  renewalScheduled: boolean;
};

export type DailyCrewLine = { userId: string; name: string; hours: number };

export type DailyReport = {
  id: string;
  jobNumber: string;
  jobName: string;
  reportDate: string;
  foremanId: string;
  foremanName: string;
  crew: DailyCrewLine[];
  workCompleted: string;
  delays: string;
  deliveries: string;
  visitors: string;
  notes: string;
  photos: string[];
};

export type InspectionKind = 'harness' | 'lanyard' | 'lift' | 'rigging' | 'welder';

export type CheckResult = 'pass' | 'fail';

export type CheckItem = { id: string; label: string; result: CheckResult; note: string };

export type Inspection = {
  id: string;
  jobNumber: string;
  jobName: string;
  kind: InspectionKind;
  equipmentLabel: string;
  inspectedOn: string;
  inspectorId: string;
  inspectorName: string;
  items: CheckItem[];
  notes: string;
  photoDataUrl: string | null;
  taggedOut: boolean;
  clearedAt: string | null;
  clearedBy: string | null;
};

export type NearMiss = {
  id: string;
  jobNumber: string;
  jobName: string;
  whatHappened: string;
  whatCouldHave: string;
  photoDataUrl: string | null;
  anonymous: boolean;
  reportedBy: string | null;
  createdAt: string;
};

export type WindLimits = { cautionMph: number; stopMph: number };

export const DEFAULT_WIND: WindLimits = { cautionMph: 20, stopMph: 30 };

export type DigestSettings = {
  time: string;
  timezone: string;
};

export const DEFAULT_DIGEST: DigestSettings = { time: '05:30', timezone: 'America/New_York' };

export function certLabel(type: CertType, otherLabel = ''): string {
  if (type === 'other') return otherLabel || 'Other';
  return CERT_TYPES.find((item) => item.id === type)?.label ?? type;
}

export function daysUntil(expiresOn: string, today: string): number {
  const start = Date.parse(`${today}T00:00:00Z`);
  const end = Date.parse(`${expiresOn}T00:00:00Z`);
  return Math.round((end - start) / 86_400_000);
}

export function isSafetyCoordinator(user: Pick<User, 'role' | 'safetyCoordinator'>): boolean {
  return user.role === 'admin' || user.safetyCoordinator === true;
}

export function isFieldSuperintendent(user: Pick<User, 'role' | 'fieldSuperintendent'>): boolean {
  return user.role === 'admin' || user.fieldSuperintendent === true;
}

export function expiringCerts(certs: Certification[], today: string, windowDays: number): Certification[] {
  return certs
    .filter((cert) => daysUntil(cert.expiresOn, today) <= windowDays)
    .sort((a, b) => a.expiresOn.localeCompare(b.expiresOn) || a.personName.localeCompare(b.personName));
}

export function groupByPerson(certs: Certification[]): { personName: string; certs: Certification[] }[] {
  const groups = new Map<string, Certification[]>();
  for (const cert of certs) {
    const list = groups.get(cert.personName) ?? [];
    list.push(cert);
    groups.set(cert.personName, list);
  }
  return [...groups.entries()].map(([personName, items]) => ({ personName, certs: items }));
}

export type WindLevel = 'ok' | 'caution' | 'stop';

export function windLevel(sustainedMph: number, gustMph: number, limits: WindLimits = DEFAULT_WIND): WindLevel {
  const peak = Math.max(sustainedMph, gustMph);
  if (peak >= limits.stopMph) return 'stop';
  if (peak >= limits.cautionMph) return 'caution';
  return 'ok';
}

export function erectionHeadsUp(level: WindLevel): string {
  if (level === 'stop') return 'Likely to stop erection. Follow the site wind policy and the competent person.';
  if (level === 'caution') return 'Wind is in the caution range. Check with the competent person before a pick.';
  return '';
}

/** Payload a later job would email. Nothing is sent. */
export function notifySafetyCoordinator(report: { windowDays: number; certs: Certification[] }) {
  return { channel: 'email' as const, to: 'safety-coordinator' as const, sent: false, report };
}

/** Push via Expo and optional email. Default 5:30 AM America/New_York. Nothing is sent. */
export function notifyFieldSuperintendent(digest: unknown, settings: DigestSettings = DEFAULT_DIGEST) {
  return {
    channel: 'expo-push+email' as const,
    to: 'field-superintendent' as const,
    sent: false,
    schedule: settings,
    digest,
  };
}

export const INSPECTION_LISTS: Record<InspectionKind, { label: string; items: string[] }> = {
  harness: { label: 'Harness', items: ['Webbing', 'Stitching', 'D-ring', 'Buckles', 'Label'] },
  lanyard: { label: 'Lanyard / SRL', items: ['Housing', 'Line', 'Hooks', 'Shock pack', 'Label'] },
  lift: { label: 'Aerial / scissor lift', items: ['Controls', 'Rails', 'Tires', 'Leaks', 'Manual on the machine'] },
  rigging: { label: 'Rigging', items: ['Slings', 'Tags', 'Shackles', 'Pins'] },
  welder: { label: 'Welder / leads', items: ['Leads', 'Lugs', 'Ground', 'Holder', 'Damage'] },
};
