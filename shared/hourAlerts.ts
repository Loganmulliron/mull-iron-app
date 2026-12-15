import type { Role } from './types';
import { localISODate, round2 } from './timesheet';

export type AlertSettings = {
  enabled: boolean;
  thresholds: number[];
  cc: string[];
};

export const DEFAULT_ALERTS: AlertSettings = { enabled: true, thresholds: [90, 100], cc: [] };

export type AlertPerson = {
  id: string;
  name: string;
  email: string;
  role: Role;
  fieldSuperintendent?: boolean;
  projectManager?: boolean;
};

export type StoredAlert = {
  jobNumber: string;
  threshold: number;
  sentAt: string;
  recipients: string[];
};

export type JobCheck = {
  jobNumber: string;
  jobName: string;
  allotted: number;
  used: number;
  last7: number;
  pmUserId: string | null;
};

export type AppNotification = {
  id: string;
  userId: string;
  jobNumber: string;
  threshold: number;
  title: string;
  body: string;
  createdAt: string;
  readAt: string | null;
  subject: string;
  html: string;
  text: string;
  sentTo: string;
};

export type HourEmail = {
  to: string[];
  cc: string[];
  subject: string;
  html: string;
  text: string;
  sentTo: string;
  jobNumber: string;
  threshold: number;
  userIds: string[];
};

export function parseThresholds(value: unknown): number[] {
  const raw = Array.isArray(value) ? value.join(',') : String(value ?? '');
  const numbers = raw
    .split(/[^0-9.]+/)
    .map((part) => Number(part))
    .filter((part) => Number.isFinite(part) && part > 0 && part <= 500);
  const unique = [...new Set(numbers.map((part) => round2(part)))];
  return unique.length ? unique.sort((a, b) => a - b) : [...DEFAULT_ALERTS.thresholds];
}

export function parseCc(value: unknown): string[] {
  const raw = Array.isArray(value) ? value.join(',') : String(value ?? '');
  return [...new Set(raw.split(/[,;\s]+/).map((item) => item.trim().toLowerCase()).filter((item) => item.includes('@')))];
}

/** Assigned project managers and field superintendents. A foreman, field hand, or shop person is not added for that role alone. */
export function alertRecipients(people: AlertPerson[], pmUserId: string | null): AlertPerson[] {
  return people
    .filter((person) => {
      const superintendent = person.fieldSuperintendent === true;
      const manager = person.id === pmUserId && (person.role === 'pm' || person.projectManager === true);
      return superintendent || manager;
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function addDays(iso: string, days: number): string {
  const [year, month, day] = iso.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  date.setDate(date.getDate() + days);
  return localISODate(date);
}

export function projectFullDate(remaining: number, last7: number, today: string): string | null {
  if (remaining <= 0 || last7 <= 0) return null;
  return addDays(today, Math.ceil(remaining / (last7 / 7)));
}

export type PendingAlert = {
  job: JobCheck;
  threshold: number;
  percent: number;
  remaining: number;
  projected: string | null;
};

export type AlertChange = {
  send: PendingAlert[];
  reset: { jobNumber: string; threshold: number }[];
};

export function decideAlerts(jobs: JobCheck[], existing: StoredAlert[], settings: AlertSettings, today: string): AlertChange {
  const send: PendingAlert[] = [];
  const reset: AlertChange['reset'] = [];
  for (const job of jobs) {
    const percent = job.allotted > 0 ? round2((job.used / job.allotted) * 100) : 0;
    const remaining = round2(job.allotted - job.used);
    for (const threshold of settings.thresholds) {
      const prior = existing.find((alert) => alert.jobNumber === job.jobNumber && alert.threshold === threshold);
      if (percent >= threshold) {
        if (!prior && settings.enabled) {
          send.push({ job, threshold, percent, remaining, projected: projectFullDate(remaining, job.last7, today) });
        }
      } else if (prior) {
        reset.push({ jobNumber: job.jobNumber, threshold });
      }
    }
  }
  return { send, reset };
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"]/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[char] ?? char));
}

export function hourAlertEmail(input: PendingAlert & { link: string; logoUrl: string; brandName?: string; brandColor?: string }): { subject: string; html: string; text: string } {
  const name = input.job.jobName.replace(/ \(example\)$/, '');
  const projected = input.remaining <= 0 ? 'Already at or over the allotted hours.' : input.projected ?? 'Not enough recent hours to project a date.';
  const subject = `Job ${input.job.jobNumber} ${name} has used ${input.threshold}% of allotted hours`;
  const text = [
    subject,
    '',
    `Allotted: ${input.job.allotted} hours`,
    `Used: ${input.job.used} hours`,
    `Remaining: ${input.remaining} hours`,
    `Percent used: ${input.percent}%`,
    `Last 7 days: ${input.job.last7} hours`,
    `Projected to hit 100%: ${projected}`,
    '',
    `Open the job hours: ${input.link}`,
  ].join('\n');
  const brandName = input.brandName ?? 'Mull Iron';
  const brandColor = input.brandColor ?? '#2A3E8E';
  const html = `<!DOCTYPE html><html><body style="margin:0;background:#F5F7FB;font-family:Georgia,serif;color:#1C2434;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${brandColor};padding:24px;">
    <tr><td>
      <img src="${escapeHtml(input.logoUrl)}" alt="${escapeHtml(brandName)}" width="48" height="48" style="background:#ffffff;border-radius:10px;vertical-align:middle;" />
      <span style="color:#ffffff;font-size:20px;font-weight:700;margin-left:12px;vertical-align:middle;">${escapeHtml(brandName.toUpperCase())}</span>
    </td></tr>
  </table>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:24px;">
    <tr><td>
      <h1 style="font-size:22px;margin:0 0 12px;">${escapeHtml(subject)}</h1>
      <p style="margin:0 0 16px;">This job crossed ${input.threshold}% of its allotted field and shop hours. Each threshold is sent once.</p>
      <table role="presentation" cellpadding="8" style="border-collapse:collapse;">
        <tr><td>Allotted</td><td><strong>${input.job.allotted}</strong></td></tr>
        <tr><td>Used</td><td><strong>${input.job.used}</strong></td></tr>
        <tr><td>Remaining</td><td><strong>${input.remaining}</strong></td></tr>
        <tr><td>Percent used</td><td><strong>${input.percent}%</strong></td></tr>
        <tr><td>Last 7 days</td><td><strong>${input.job.last7} hours</strong></td></tr>
        <tr><td>Projected to hit 100%</td><td><strong>${escapeHtml(projected)}</strong></td></tr>
      </table>
      <p style="margin:20px 0;"><a href="${escapeHtml(input.link)}" style="background:${brandColor};color:#ffffff;text-decoration:none;padding:10px 16px;border-radius:8px;">Open job hours</a></p>
    </td></tr>
  </table>
</body></html>`;
  return { subject, html, text };
}

export function emailsFor(change: AlertChange, people: AlertPerson[], settings: AlertSettings, linkBase: string, logoUrl: string, brand?: { name: string; color: string }): HourEmail[] {
  return change.send.map((item) => {
    const recipients = alertRecipients(people, item.job.pmUserId);
    const mail = hourAlertEmail({ ...item, link: `${linkBase}/hours/${item.job.jobNumber}`, logoUrl, brandName: brand?.name, brandColor: brand?.color });
    const sentTo = recipients.map((person) => person.name).join(', ');
    return {
      ...mail,
      to: recipients.map((person) => person.email),
      cc: settings.cc,
      sentTo,
      jobNumber: item.job.jobNumber,
      threshold: item.threshold,
      userIds: recipients.map((person) => person.id),
    };
  });
}
