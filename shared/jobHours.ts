import { mondayOf, round2 } from './timesheet';

export type HourLine = {
  jobNumber: string;
  workerName: string;
  workerId?: string | null;
  workDate: string;
  regularHours: number;
  overtimeHours: number;
};

export type CountableWeek = {
  status: string;
  foremanId: string;
  lines: HourLine[];
};

export type JobBudget = {
  jobNumber: string;
  jobName: string;
  fieldHours: number;
  shopHours: number;
  pmUserId: string | null;
};

export function allottedHours(budget: Pick<JobBudget, 'fieldHours' | 'shopHours'>): number {
  return round2(budget.fieldHours + budget.shopHours);
}

export function lineHours(line: Pick<HourLine, 'regularHours' | 'overtimeHours'>): number {
  return round2(line.regularHours + line.overtimeHours);
}

export function countableLines(weeks: CountableWeek[]): (HourLine & { foremanId: string })[] {
  return weeks
    .filter((week) => week.status === 'submitted' || week.status === 'approved')
    .flatMap((week) => week.lines.map((line) => ({ ...line, foremanId: week.foremanId })));
}

export function inRange(date: string, from?: string, to?: string): boolean {
  if (from && date < from) return false;
  if (to && date > to) return false;
  return true;
}

export function usedHours(lines: HourLine[], jobNumber: string, from?: string, to?: string): number {
  return round2(
    lines
      .filter((line) => line.jobNumber === jobNumber && inRange(line.workDate, from, to))
      .reduce((sum, line) => sum + lineHours(line), 0),
  );
}

export function hoursLevel(percent: number): 'ok' | 'amber' | 'red' {
  if (percent >= 100) return 'red';
  if (percent >= 80) return 'amber';
  return 'ok';
}

export function jobSnapshot(budget: JobBudget, lines: HourLine[], from?: string, to?: string) {
  const allotted = allottedHours(budget);
  const used = usedHours(lines, budget.jobNumber);
  const rangeUsed = usedHours(lines, budget.jobNumber, from, to);
  const remaining = round2(allotted - used);
  const percent = allotted > 0 ? round2((used / allotted) * 100) : 0;
  return { ...budget, allotted, used, remaining, percent, rangeUsed, level: hoursLevel(percent) };
}

export function byPerson(lines: HourLine[], jobNumber: string, from?: string, to?: string) {
  const totals = new Map<string, number>();
  for (const line of lines) {
    if (line.jobNumber !== jobNumber || !inRange(line.workDate, from, to)) continue;
    totals.set(line.workerName, round2((totals.get(line.workerName) ?? 0) + lineHours(line)));
  }
  return [...totals.entries()]
    .map(([name, hours]) => ({ name, hours }))
    .sort((a, b) => b.hours - a.hours || a.name.localeCompare(b.name));
}

export function byWeek(lines: HourLine[], jobNumber: string, from?: string, to?: string) {
  const totals = new Map<string, number>();
  for (const line of lines) {
    if (line.jobNumber !== jobNumber || !inRange(line.workDate, from, to)) continue;
    const week = mondayOf(line.workDate);
    totals.set(week, round2((totals.get(week) ?? 0) + lineHours(line)));
  }
  return [...totals.entries()]
    .map(([weekStart, hours]) => ({ weekStart, hours }))
    .sort((a, b) => a.weekStart.localeCompare(b.weekStart));
}

/** Even weekly pace from the first counted hour through the end of the range. */
export function pacePerWeek(allotted: number, lines: HourLine[], jobNumber: string, to: string): number {
  const dated = lines.filter((line) => line.jobNumber === jobNumber).map((line) => line.workDate).sort();
  if (!dated.length || allotted <= 0) return 0;
  const start = mondayOf(dated[0]);
  const end = mondayOf(to);
  const weeks = Math.max(1, Math.round((Date.parse(end) - Date.parse(start)) / (7 * 86_400_000)) + 1);
  return round2(allotted / weeks);
}
