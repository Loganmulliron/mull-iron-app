import { OCCURRED_IN_OPTIONS } from './nonconformance';
import { mondayOf } from './timesheet';

export type NcrDigestSchedule = 'monday' | 'friday' | 'both' | 'off';
export type NcrDigestWindowKind = 'previous' | 'current';

export type NcrDigestItem = {
  jobNumber: string;
  description: string;
  occurredIn: string;
  correctiveAction: string;
  improvementNote: string;
  reportedAt: string;
  closedAt?: string | null;
};

export type NcrDigestSummary = {
  from: string;
  to: string;
  kind: NcrDigestWindowKind;
  total: number;
  byOccurredIn: Record<string, number>;
  items: NcrDigestItem[];
  text: string;
  html: string;
  subject: string;
};

export function readNcrDigestSchedule(value: unknown): NcrDigestSchedule {
  return value === 'friday' || value === 'both' || value === 'off' || value === 'monday' ? value : 'monday';
}

function addDays(iso: string, days: number): string {
  const [year, month, day] = iso.split('-').map(Number);
  const date = new Date(year, month - 1, day + days);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function ncrDigestWindow(today: string, kind: NcrDigestWindowKind): { from: string; to: string } {
  const monday = mondayOf(today);
  if (kind === 'previous') {
    const from = addDays(monday, -7);
    return { from, to: addDays(from, 6) };
  }
  return { from: monday, to: today < addDays(monday, 4) ? today : addDays(monday, 4) };
}

export function scheduledDigestKinds(schedule: NcrDigestSchedule, weekday: number): NcrDigestWindowKind[] {
  if (schedule === 'off') return [];
  const kinds: NcrDigestWindowKind[] = [];
  if ((schedule === 'monday' || schedule === 'both') && weekday === 1) kinds.push('previous');
  if ((schedule === 'friday' || schedule === 'both') && weekday === 5) kinds.push('current');
  return kinds;
}

export function manualDigestKind(schedule: NcrDigestSchedule, weekday: number): NcrDigestWindowKind {
  if (schedule === 'friday') return 'current';
  if (schedule === 'both' && weekday === 5) return 'current';
  return 'previous';
}

export function buildNcrDigest(items: NcrDigestItem[], from: string, to: string, kind: NcrDigestWindowKind, companyName: string): NcrDigestSummary {
  const inWindow = items.filter((item) => item.reportedAt >= from && item.reportedAt <= to);
  const byOccurredIn: Record<string, number> = Object.fromEntries(OCCURRED_IN_OPTIONS.map((option) => [option, 0]));
  byOccurredIn.Unspecified = 0;
  for (const item of inWindow) {
    const key = item.occurredIn && byOccurredIn[item.occurredIn] != null ? item.occurredIn : 'Unspecified';
    byOccurredIn[key] = (byOccurredIn[key] ?? 0) + 1;
  }
  const breakdown = Object.entries(byOccurredIn)
    .filter(([, count]) => count > 0)
    .map(([label, count]) => `${label}: ${count}`)
    .join(', ') || 'none';
  const lines = inWindow.map((item) => {
    const status = item.closedAt ? 'Closed' : 'Open';
    return `${item.jobNumber} · ${status} · ${item.occurredIn || 'Unspecified'} · ${item.description} · How it was corrected: ${item.correctiveAction || '—'} · How can we improve: ${item.improvementNote || '—'}`;
  });
  const rangeLabel = kind === 'previous' ? 'previous week' : 'this week so far';
  const subject = `${companyName} nonconformance digest ${from} to ${to}`;
  const text = [
    `${companyName} weekly nonconformance digest (${rangeLabel})`,
    `Dates: ${from} to ${to}`,
    `Total: ${inWindow.length}`,
    `Where it occurred: ${breakdown}`,
    '',
    ...(lines.length ? lines : ['No nonconformances in this window.']),
  ].join('\n');
  const htmlItems = inWindow.map((item) => {
    const status = item.closedAt ? 'Closed' : 'Open';
    return `<li><strong>${escapeHtml(item.jobNumber)}</strong> · ${status} · ${escapeHtml(item.occurredIn || 'Unspecified')}<br>${escapeHtml(item.description)}<br>How it was corrected: ${escapeHtml(item.correctiveAction || '—')}<br>How can we improve: ${escapeHtml(item.improvementNote || '—')}</li>`;
  }).join('');
  const html = `<p><strong>${escapeHtml(companyName)}</strong> weekly nonconformance digest (${rangeLabel})</p><p>Dates: ${from} to ${to}<br>Total: ${inWindow.length}<br>Where it occurred: ${escapeHtml(breakdown)}</p><ul>${htmlItems || '<li>No nonconformances in this window.</li>'}</ul>`;
  return { from, to, kind, total: inWindow.length, byOccurredIn, items: inWindow, text, html, subject };
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export function isDigestRecipient(user: { role: string; fieldSuperintendent?: boolean; active?: boolean }): boolean {
  if (user.active === false) return false;
  return user.fieldSuperintendent === true || user.role === 'super';
}
