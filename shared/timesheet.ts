import type { ExportRow, HoursLine, Role, WeekStatus } from './types';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function localISODate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function parseISODate(iso: string): Date | null {
  if (!DATE_RE.test(iso)) return null;
  const [year, month, day] = iso.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return null;
  }
  return date;
}

export function mondayOf(iso: string): string {
  const date = parseISODate(iso);
  if (!date) throw new Error('Invalid date');
  const weekday = date.getDay();
  const diff = weekday === 0 ? -6 : 1 - weekday;
  date.setDate(date.getDate() + diff);
  return localISODate(date);
}

export function datesInWeek(weekStart: string): string[] {
  const start = parseISODate(mondayOf(weekStart));
  if (!start) throw new Error('Invalid date');
  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(start);
    date.setDate(start.getDate() + index);
    return localISODate(date);
  });
}

export function shiftWeek(weekStart: string, deltaWeeks: number): string {
  const date = parseISODate(mondayOf(weekStart));
  if (!date) throw new Error('Invalid date');
  date.setDate(date.getDate() + deltaWeeks * 7);
  return localISODate(date);
}

export function currentWeekStart(now = new Date()): string {
  return mondayOf(localISODate(now));
}

export const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;

export function formatDay(iso: string): string {
  const date = parseISODate(iso);
  if (!date) return iso;
  return date.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
}

export function formatWeekRange(weekStart: string): string {
  const days = datesInWeek(weekStart);
  const start = parseISODate(days[0]);
  const end = parseISODate(days[6]);
  if (!start || !end) return weekStart;
  const left = start.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  const right = end.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  return `${left} – ${right}, ${end.getFullYear()}`;
}

export function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export function formatHours(value: number): string {
  return round2(value).toFixed(2);
}

function hundredths(value: number): boolean {
  return Math.abs(value * 100 - Math.round(value * 100)) < 1e-6;
}

export function validateWeek(lines: HoursLine[], weekStartInput: string): string[] {
  let weekStart: string;
  try {
    weekStart = mondayOf(weekStartInput);
  } catch {
    return ['Week date is not a real calendar date.'];
  }
  const allowed = new Set(datesInWeek(weekStart));
  const errors: string[] = [];
  const seen = new Set<string>();
  const dayTotals = new Map<string, { name: string; total: number }>();

  lines.forEach((line, index) => {
    const label = `Line ${index + 1}`;
    const name = (line.workerName ?? '').trim();
    const job = (line.jobNumber ?? '').trim();
    const regular = Number(line.regularHours);
    const overtime = Number(line.overtimeHours);
    const notes = line.notes ?? '';
    const costCode = line.costCode ?? '';

    if (name.length < 2) errors.push(`${label}: enter the worker's name.`);
    if (!job) errors.push(`${label}: enter a job number.`);
    if (job.length > 40) errors.push(`${label}: job number is too long.`);
    if (!parseISODate(line.workDate) || !allowed.has(line.workDate)) {
      errors.push(`${label}: date must be in the week of ${weekStart}.`);
    }
    if (!Number.isFinite(regular) || !Number.isFinite(overtime)) {
      errors.push(`${label}: hours must be numbers.`);
    } else {
      if (regular < 0 || overtime < 0 || regular > 24 || overtime > 24) {
        errors.push(`${label}: hours must be between 0 and 24.`);
      }
      if (round2(regular + overtime) > 24) {
        errors.push(`${label}: regular plus overtime cannot pass 24 hours.`);
      }
      if (!hundredths(regular) || !hundredths(overtime)) {
        errors.push(`${label}: use hours in hundredths, like 8.50.`);
      }
      if (round2(regular + overtime) <= 0) {
        errors.push(`${label}: enter regular or overtime hours.`);
      }
    }
    if (costCode.length > 32) errors.push(`${label}: cost code is too long.`);
    if (notes.length > 500) errors.push(`${label}: notes are too long.`);

    const key = `${name.toLowerCase()}|${job.toLowerCase()}|${line.workDate}`;
    if (name && job && seen.has(key)) {
      errors.push(`${label}: ${name} already has hours on job ${job} for that day.`);
    }
    seen.add(key);

    if (Number.isFinite(regular) && Number.isFinite(overtime) && name && line.workDate) {
      const dayKey = `${name.toLowerCase()}|${line.workDate}`;
      const current = dayTotals.get(dayKey) ?? { name, total: 0 };
      current.total = round2(current.total + regular + overtime);
      dayTotals.set(dayKey, current);
    }
  });

  for (const [key, bucket] of dayTotals) {
    if (bucket.total > 24) {
      const date = key.split('|')[1];
      errors.push(`${bucket.name} is over 24 hours on ${date} across jobs.`);
    }
  }
  return errors;
}

export function canTransition(from: WeekStatus, to: WeekStatus, role: Role): boolean {
  if (role === 'worker' || role === 'shop' || role === 'pm') return false;
  if (from === 'draft' && to === 'submitted') return role === 'foreman' || role === 'admin';
  if (from === 'rejected' && (to === 'draft' || to === 'submitted')) {
    return role === 'foreman' || role === 'admin';
  }
  if (from === 'submitted' && (to === 'approved' || to === 'rejected')) return role === 'admin';
  if (from === 'approved' && to === 'draft') return role === 'admin';
  return false;
}

export type HoursSummary = {
  regular: number;
  overtime: number;
  byWorker: { workerName: string; regular: number; overtime: number }[];
  byJob: { jobNumber: string; regular: number; overtime: number }[];
};

export function summarize(lines: HoursLine[]): HoursSummary {
  let regular = 0;
  let overtime = 0;
  const workers = new Map<string, { workerName: string; regular: number; overtime: number }>();
  const jobs = new Map<string, { jobNumber: string; regular: number; overtime: number }>();

  for (const line of lines) {
    const reg = round2(Number(line.regularHours) || 0);
    const ot = round2(Number(line.overtimeHours) || 0);
    regular = round2(regular + reg);
    overtime = round2(overtime + ot);
    const workerKey = line.workerName.trim().toLowerCase();
    const worker = workers.get(workerKey) ?? {
      workerName: line.workerName.trim(),
      regular: 0,
      overtime: 0,
    };
    worker.regular = round2(worker.regular + reg);
    worker.overtime = round2(worker.overtime + ot);
    workers.set(workerKey, worker);
    const jobKey = line.jobNumber.trim();
    const job = jobs.get(jobKey) ?? { jobNumber: jobKey, regular: 0, overtime: 0 };
    job.regular = round2(job.regular + reg);
    job.overtime = round2(job.overtime + ot);
    jobs.set(jobKey, job);
  }

  return {
    regular,
    overtime,
    byWorker: [...workers.values()].sort((a, b) => a.workerName.localeCompare(b.workerName)),
    byJob: [...jobs.values()].sort((a, b) => a.jobNumber.localeCompare(b.jobNumber)),
  };
}

export const CSV_COLUMNS = [
  'week_start',
  'work_date',
  'foreman',
  'worker',
  'job_number',
  'job_name',
  'cost_code',
  'regular_hours',
  'overtime_hours',
  'notes',
  'status',
] as const;

export function filterExportRows(
  rows: ExportRow[],
  query: { weekStart?: string; jobNumber?: string; approvedOnly?: boolean },
): ExportRow[] {
  const week = query.weekStart ? mondayOf(query.weekStart) : '';
  const job = (query.jobNumber ?? '').trim().toLowerCase();
  const approvedOnly = query.approvedOnly !== false;
  return rows.filter((row) => {
    if (week && row.week_start !== week) return false;
    if (job && row.job_number.trim().toLowerCase() !== job) return false;
    if (approvedOnly && row.status !== 'approved') return false;
    return true;
  });
}

function csvEscape(value: unknown): string {
  let text = value == null ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  if (/[",\n\r]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

export function toCsv(rows: ExportRow[]): string {
  const header = CSV_COLUMNS.join(',');
  const body = rows.map((row) =>
    CSV_COLUMNS.map((column) => {
      const value = row[column];
      if (column === 'regular_hours' || column === 'overtime_hours') {
        return formatHours(Number(value));
      }
      return csvEscape(value);
    }).join(','),
  );
  return `\uFEFF${[header, ...body].join('\r\n')}\r\n`;
}

export function exportFilename(query: { weekStart?: string; jobNumber?: string }): string {
  if (query.jobNumber && !query.weekStart) return `mull-iron-timesheets-job-${query.jobNumber}.csv`;
  if (query.weekStart) return `mull-iron-timesheets-${mondayOf(query.weekStart)}.csv`;
  return 'mull-iron-timesheets.csv';
}
