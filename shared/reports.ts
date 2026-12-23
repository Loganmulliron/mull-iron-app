import type { Brand } from './company';
import { MULL_COMPANY } from './company';
import type { ViewRole } from './roles';
import { localISODate, mondayOf, round2, shiftWeek } from './timesheet';

export type ReportKind = 'job-hours' | 'all-hours' | 'daily-compliance' | 'expiring-certs' | 'weather' | 'tm' | 'injury' | 'ncr' | 'shipping';
export type ReportFormat = 'pdf' | 'xlsx';

export type ReportQuery = {
  kind: ReportKind;
  jobNumber?: string;
  from?: string;
  to?: string;
  days?: number;
  format: ReportFormat | null;
};

export type HoursJob = {
  jobNumber: string;
  jobName: string;
  allotted: number;
  used: number;
  remaining: number;
  percent: number;
  rangeUsed: number;
  pmUserId: string | null;
};

export type ReportDocument = {
  kind: ReportKind;
  title: string;
  filenameBase: string;
  rangeLabel: string;
  generatedAt: string;
  requesterName: string;
  kpis: { label: string; value: string }[];
  columns: string[];
  rows: (string | number)[][];
  numeric: boolean[];
};

export function exportAllowed(view: ViewRole, kind: ReportKind): boolean {
  if (kind === 'shipping') return view === 'admin' || view === 'fieldSuperintendent' || view === 'projectManager' || view === 'shop' || view === 'foreman';
  if (view === 'worker' || view === 'shop' || view === 'foreman') return false;
  if (kind === 'job-hours' || kind === 'all-hours') return view === 'admin' || view === 'fieldSuperintendent' || view === 'projectManager';
  if (kind === 'daily-compliance' || kind === 'weather') return view === 'admin' || view === 'fieldSuperintendent';
  if (kind === 'expiring-certs') return view === 'admin' || view === 'safetyCoordinator';
  if (kind === 'tm') return view === 'admin' || view === 'fieldSuperintendent' || view === 'projectManager';
  if (kind === 'injury') return view === 'admin' || view === 'fieldSuperintendent' || view === 'safetyCoordinator';
  if (kind === 'ncr') return view === 'admin' || view === 'fieldSuperintendent' || view === 'projectManager';
  return false;
}

/** The file is only ever sent to the signed-in person. Any other address in the question is ignored. */
export function deliveryAddress(userEmail: string): string {
  return userEmail.trim().toLowerCase();
}

function addDays(iso: string, days: number): string {
  const [year, month, day] = iso.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  date.setDate(date.getDate() + days);
  return localISODate(date);
}

export function reportQueryFromQuestion(question: string, today = localISODate(new Date())): ReportQuery | null {
  const text = question.toLowerCase();
  const wantsMail = /\b(e-?mail|send)\b/.test(text);
  const format: ReportFormat | null = /excel|xlsx|spreadsheet/.test(text) ? 'xlsx' : /\bpdf\b/.test(text) ? 'pdf' : wantsMail ? 'pdf' : null;
  const jobNumber = text.match(/26\d{4}/)?.[0];
  let from: string | undefined;
  let to: string | undefined;
  if (/last week/.test(text)) {
    from = shiftWeek(mondayOf(today), -1);
    to = addDays(from, 6);
  } else if (/this week/.test(text)) {
    from = mondayOf(today);
    to = addDays(from, 6);
  } else if (/this month/.test(text)) {
    from = `${today.slice(0, 8)}01`;
    to = today;
  }
  const explicit = text.match(/(\d{4}-\d{2}-\d{2})\D+(\d{4}-\d{2}-\d{2})/);
  if (explicit) {
    from = explicit[1];
    to = explicit[2];
  }
  const days = /90/.test(text) ? 90 : /30/.test(text) ? 30 : 60;
  let kind: ReportKind | null = null;
  if (/cert|cpr|expir/.test(text)) kind = 'expiring-certs';
  else if (/wind|weather/.test(text)) kind = 'weather';
  else if (/compliance/.test(text) || (/timesheet|foreman/.test(text) && /didn|missing|turn/.test(text))) kind = 'daily-compliance';
  else if (/t\s*&\s*m|t and m|time and material/.test(text)) kind = 'tm';
  else if (/injury statement/.test(text)) kind = 'injury';
  else if (/hour/.test(text) || (wantsMail && /report/.test(text))) kind = jobNumber ? 'job-hours' : 'all-hours';
  if (!kind) return null;
  return { kind, jobNumber, from, to, days, format };
}

export function visibleHourJobs(view: ViewRole, userId: string, jobs: HoursJob[], foremanJobs: string[]): HoursJob[] {
  if (view === 'admin' || view === 'fieldSuperintendent') return jobs;
  if (view === 'projectManager') return jobs.filter((job) => job.pmUserId === userId);
  if (view === 'foreman') return jobs.filter((job) => foremanJobs.includes(job.jobNumber));
  return [];
}

export function composeReport(query: ReportQuery, input: {
  view: ViewRole;
  userId: string;
  requesterName: string;
  generatedAt: string;
  jobs: HoursJob[];
  people: { jobNumber: string; name: string; hours: number }[];
  foremanJobs: string[];
  compliance: { name: string; timesheet: boolean; toolbox: boolean; daily: boolean; jha: boolean }[];
  certs: { person: string; label: string; expires: string; days: number }[];
  weather: { jobNumber: string; jobName: string; line: string }[];
  tm?: { jobNumber: string; ticketDate: string; description: string; hours: number; status: string }[];
  injuries?: { jobNumber: string; occurredOn: string; employeeName: string; summary: string }[];
  ncrs?: { jobNumber: string; description: string; reportedAt: string; reportedBy: string; closedAt?: string | null; occurredIn?: string; correctiveAction?: string; improvementNote?: string }[];
  shipments?: { jobNumber: string; loadNumber: string; shipDate: string; status: string; pieces: string }[];
}): { ok: true; document: ReportDocument } | { ok: false; error: string } {
  if (!exportAllowed(input.view, query.kind)) return { ok: false, error: 'You do not have access to that report.' };
  const rangeLabel = query.from || query.to ? `${query.from ?? 'start'} to ${query.to ?? 'today'}` : 'All submitted and approved hours';
  const base = {
    kind: query.kind,
    rangeLabel,
    generatedAt: input.generatedAt,
    requesterName: input.requesterName,
  };
  if (query.kind === 'job-hours' || query.kind === 'all-hours') {
    const jobs = visibleHourJobs(input.view, input.userId, input.jobs, input.foremanJobs);
    const picked = query.kind === 'job-hours' ? jobs.filter((job) => job.jobNumber === query.jobNumber) : jobs;
    if (query.kind === 'job-hours' && !picked.length) return { ok: false, error: 'That job is not on your list.' };
    if (query.kind === 'job-hours') {
      const job = picked[0];
      const people = input.people.filter((row) => row.jobNumber === job.jobNumber);
      return {
        ok: true,
        document: {
          ...base,
          title: `Hours · job ${job.jobNumber}`,
          filenameBase: `hours-${job.jobNumber}`,
          kpis: [
            { label: 'Allotted', value: String(job.allotted) },
            { label: 'Used', value: String(job.used) },
            { label: 'Remaining', value: String(job.remaining) },
            { label: 'Percent', value: `${job.percent}%` },
            { label: 'In range', value: String(job.rangeUsed) },
          ],
          columns: ['Person', 'Hours'],
          rows: people.map((row) => [row.name, row.hours]),
          numeric: [false, true],
        },
      };
    }
    const totals = picked.reduce(
      (sum, job) => ({ allotted: round2(sum.allotted + job.allotted), used: round2(sum.used + job.used), remaining: round2(sum.remaining + job.remaining) }),
      { allotted: 0, used: 0, remaining: 0 },
    );
    return {
      ok: true,
      document: {
        ...base,
        title: input.view === 'projectManager' ? 'Hours · your jobs' : 'Hours · all active jobs',
        filenameBase: 'job-hours',
        kpis: [
          { label: 'Jobs', value: String(picked.length) },
          { label: 'Allotted', value: String(totals.allotted) },
          { label: 'Used', value: String(totals.used) },
          { label: 'Remaining', value: String(totals.remaining) },
        ],
        columns: ['Job', 'Name', 'Allotted', 'Used', 'Remaining', 'Percent', 'In range'],
        rows: [
          ...picked.map((job) => [job.jobNumber, job.jobName, job.allotted, job.used, job.remaining, job.percent, job.rangeUsed]),
          ['Total', '', totals.allotted, totals.used, totals.remaining, '', ''],
        ],
        numeric: [false, false, true, true, true, true, true],
      },
    };
  }
  if (query.kind === 'daily-compliance') {
    return {
      ok: true,
      document: {
        ...base,
        title: 'Daily compliance',
        filenameBase: 'daily-compliance',
        rangeLabel: query.from ?? input.generatedAt.slice(0, 10),
        kpis: [{ label: 'Foremen', value: String(input.compliance.length) }],
        columns: ['Foreman', 'Timesheet', 'Toolbox talk', 'Daily report', 'JHA'],
        rows: input.compliance.map((row) => [row.name, row.timesheet ? 'Yes' : 'Missing', row.toolbox ? 'Yes' : 'Missing', row.daily ? 'Yes' : 'Missing', row.jha ? 'Yes' : 'Missing']),
        numeric: [false, false, false, false, false],
      },
    };
  }
  if (query.kind === 'expiring-certs') {
    return {
      ok: true,
      document: {
        ...base,
        title: `Certifications expiring within ${query.days ?? 60} days`,
        filenameBase: 'expiring-certs',
        rangeLabel: `${query.days ?? 60} days`,
        kpis: [{ label: 'Cards', value: String(input.certs.length) }],
        columns: ['Person', 'Certification', 'Expires', 'Days'],
        rows: input.certs.map((row) => [row.person, row.label, row.expires, row.days]),
        numeric: [false, false, false, true],
      },
    };
  }
  if (query.kind === 'tm') {
    const rows = (input.tm ?? []).filter((row) => !query.jobNumber || row.jobNumber === query.jobNumber);
    return {
      ok: true,
      document: {
        ...base,
        title: query.jobNumber ? `T&M · job ${query.jobNumber}` : 'T&M tickets',
        filenameBase: query.jobNumber ? `tm-${query.jobNumber}` : 'tm-tickets',
        kpis: [{ label: 'Tickets', value: String(rows.length) }, { label: 'Hours', value: String(rows.reduce((sum, row) => sum + row.hours, 0)) }],
        columns: ['Job', 'Date', 'Description', 'Hours', 'Status'],
        rows: rows.map((row) => [row.jobNumber, row.ticketDate, row.description, row.hours, row.status]),
        numeric: [false, false, false, true, false],
      },
    };
  }
  if (query.kind === 'ncr') {
    const allowed = new Set(visibleHourJobs(input.view, input.userId, input.jobs, input.foremanJobs).map((job) => job.jobNumber));
    const rows = (input.ncrs ?? []).filter((row) => allowed.has(row.jobNumber) && !row.closedAt);
    return {
      ok: true,
      document: {
        ...base,
        title: 'Open nonconformances',
        filenameBase: 'nonconformances',
        kpis: [{ label: 'Open', value: String(rows.length) }],
        columns: ['Job', 'Date', 'Reported by', 'Where it occurred', 'Description', 'How it was corrected', 'How can we improve'],
        rows: rows.map((row) => [row.jobNumber, row.reportedAt, row.reportedBy, row.occurredIn ?? '', row.description, row.correctiveAction ?? '', row.improvementNote ?? '']),
        numeric: [false, false, false, false, false, false, false],
      },
    };
  }
  if (query.kind === 'shipping') {
    const rows = input.shipments ?? [];
    return {
      ok: true,
      document: {
        ...base,
        title: 'Deliveries',
        filenameBase: 'deliveries',
        kpis: [{ label: 'Loads', value: String(rows.length) }],
        columns: ['Job', 'Load', 'Date', 'Status', 'Pieces'],
        rows: rows.map((row) => [row.jobNumber, row.loadNumber, row.shipDate, row.status, row.pieces]),
        numeric: [false, false, false, false, false],
      },
    };
  }
  if (query.kind === 'injury') {
    const rows = input.injuries ?? [];
    return {
      ok: true,
      document: {
        ...base,
        title: 'Injury statements',
        filenameBase: 'injury-statements',
        kpis: [{ label: 'Statements', value: String(rows.length) }],
        columns: ['Job', 'Date', 'Employee', 'Summary'],
        rows: rows.map((row) => [row.jobNumber, row.occurredOn, row.employeeName, row.summary]),
        numeric: [false, false, false, false],
      },
    };
  }
  return {
    ok: true,
    document: {
      ...base,
      title: 'Weather summary',
      filenameBase: 'weather-summary',
      rangeLabel: 'Open-Meteo, America/New_York',
      kpis: [
        { label: 'Jobs', value: String(input.weather.length) },
        { label: 'Caution', value: '20 mph' },
        { label: 'Stop', value: '30 mph' },
      ],
      columns: ['Job', 'Name', 'Summary'],
      rows: input.weather.map((row) => [row.jobNumber, row.jobName, row.line]),
      numeric: [false, false, false],
    },
  };
}

export function reportMessage(document: ReportDocument, filename: string, to: string, brand: Brand = { name: MULL_COMPANY.shortName, color: MULL_COMPANY.primaryColor }): { subject: string; html: string; text: string } {
  const subject = `${brand.name} report: ${document.title}`;
  const text = [`${document.title}`, `For ${document.requesterName}`, `Sent only to ${to}`, `Range: ${document.rangeLabel}`, `Attached: ${filename}`, '', ...document.kpis.map((item) => `${item.label}: ${item.value}`)].join('\n');
  const html = `<!DOCTYPE html><html><body style="margin:0;background:#F5F7FB;font-family:Georgia,serif;color:#1C2434;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${brand.color};padding:24px;"><tr><td style="color:#ffffff;font-size:20px;font-weight:700;">${brand.name.toUpperCase()}</td></tr></table>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:24px;"><tr><td>
    <h1 style="font-size:22px;margin:0 0 8px;">${document.title}</h1>
    <p style="margin:0 0 8px;">Prepared for ${document.requesterName}. The file is attached and was sent only to ${to}.</p>
    <p style="margin:0 0 12px;">${document.rangeLabel}</p>
    <p style="margin:0;">${document.kpis.map((item) => `<strong>${item.label}:</strong> ${item.value}`).join('<br/>')}</p>
  </td></tr></table></body></html>`;
  return { subject, html, text };
}
