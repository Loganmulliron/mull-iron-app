import type { ViewRole } from './roles';

export type SchedulePriority = 'Low' | 'Normal' | 'High' | 'Critical';

export type ScheduleCategory = {
  id: string;
  label: string;
  color: string;
};

export type ScheduleTask = {
  id: string;
  wbs: string;
  level: 1 | 2;
  jobNumber: string;
  task: string;
  tons?: number;
  assignedTo: string;
  predecessors: string;
  leadLagDays: number;
  startDate: string;
  workDays: number;
  calendarDays: number;
  endDate: string;
  contractStart: string;
  contractEnd: string;
  category: string;
  percentDone: number;
  priority: SchedulePriority;
  notes: string;
};

export type ScheduleHoliday = { date: string; name: string };

export const DEFAULT_CATEGORIES: ScheduleCategory[] = [
  { id: 'drawings', label: 'Drawings / Submittals', color: '#2E7D32' },
  { id: 'shop', label: 'Shop', color: '#1565C0' },
  { id: 'subfab', label: 'Sub Fab', color: '#6A1B9A' },
  { id: 'delivery', label: 'Delivery', color: '#EF6C00' },
  { id: 'field-structural', label: 'Field - Structural', color: '#1A237E' },
  { id: 'field-misc', label: 'Field - Misc', color: '#00838F' },
];

export function canSeeSchedule(view: ViewRole): boolean {
  return view === 'admin' || view === 'projectManager' || view === 'fieldSuperintendent' || view === 'foreman';
}

export function canEditSchedule(view: ViewRole): boolean {
  return view === 'admin' || view === 'projectManager' || view === 'fieldSuperintendent';
}

export function visibleScheduleJobs(view: ViewRole, userId: string, allJobs: string[], crewJobs: string[], pmJobs: string[]): string[] {
  if (!canSeeSchedule(view)) return [];
  if (view === 'foreman') return crewJobs;
  if (view === 'projectManager') return pmJobs;
  return allJobs;
}

function parseDate(iso: string): Date {
  const [year, month, day] = iso.split('-').map(Number);
  return new Date(year, month - 1, day);
}

export function isoDate(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function addCalendarDays(iso: string, days: number): string {
  const date = parseDate(iso);
  date.setDate(date.getDate() + days);
  return isoDate(date);
}

export function isWeekend(iso: string): boolean {
  const day = parseDate(iso).getDay();
  return day === 0 || day === 6;
}

export function isWorkday(iso: string, holidays: Iterable<string>): boolean {
  const set = holidays instanceof Set ? holidays : new Set(holidays);
  return !isWeekend(iso) && !set.has(iso);
}

export function nextWorkday(iso: string, holidays: Iterable<string>): string {
  let cursor = iso;
  while (!isWorkday(cursor, holidays)) cursor = addCalendarDays(cursor, 1);
  return cursor;
}

export function addWorkDays(start: string, workDays: number, holidays: Iterable<string>): string {
  const span = Math.max(0, Math.round(workDays));
  let cursor = nextWorkday(start, holidays);
  if (span <= 1) return cursor;
  let left = span - 1;
  while (left > 0) {
    cursor = addCalendarDays(cursor, 1);
    if (isWorkday(cursor, holidays)) left -= 1;
  }
  return cursor;
}

export function shiftWorkDays(iso: string, days: number, holidays: Iterable<string>): string {
  if (!days) return iso;
  const step = days > 0 ? 1 : -1;
  let left = Math.abs(days);
  let cursor = iso;
  while (left > 0) {
    cursor = addCalendarDays(cursor, step);
    if (isWorkday(cursor, holidays)) left -= 1;
  }
  return cursor;
}

export function calendarDaysBetween(start: string, end: string): number {
  const ms = parseDate(end).getTime() - parseDate(start).getTime();
  return Math.max(0, Math.round(ms / 86400000) + 1);
}

function nthWeekday(year: number, month: number, weekday: number, nth: number): string {
  const date = new Date(year, month, 1);
  const delta = (weekday - date.getDay() + 7) % 7;
  date.setDate(1 + delta + (nth - 1) * 7);
  return isoDate(date);
}

function lastWeekday(year: number, month: number, weekday: number): string {
  const date = new Date(year, month + 1, 0);
  const delta = (date.getDay() - weekday + 7) % 7;
  date.setDate(date.getDate() - delta);
  return isoDate(date);
}

export function usHolidays(year: number): ScheduleHoliday[] {
  return [
    { date: `${year}-01-01`, name: "New Year's Day" },
    { date: nthWeekday(year, 0, 1, 3), name: 'Martin Luther King Jr. Day' },
    { date: nthWeekday(year, 1, 1, 3), name: "Presidents' Day" },
    { date: lastWeekday(year, 4, 1), name: 'Memorial Day' },
    { date: `${year}-06-19`, name: 'Juneteenth' },
    { date: `${year}-07-04`, name: 'Independence Day' },
    { date: nthWeekday(year, 8, 1, 1), name: 'Labor Day' },
    { date: nthWeekday(year, 10, 4, 4), name: 'Thanksgiving' },
    { date: `${year}-12-25`, name: 'Christmas Day' },
  ];
}

export function defaultHolidays(years = [2026, 2027]): ScheduleHoliday[] {
  return years.flatMap((year) => usHolidays(year));
}

function predecessorKeys(value: string): string[] {
  return value.split(/[,;]/).map((part) => part.trim()).filter(Boolean);
}

export function scheduleCycle(tasks: ScheduleTask[]): string | null {
  const byKey = new Map<string, ScheduleTask>();
  for (const task of tasks) {
    byKey.set(task.id, task);
    byKey.set(task.wbs, task);
  }
  const visiting = new Set<string>();
  const seen = new Set<string>();
  const walk = (task: ScheduleTask): string | null => {
    if (visiting.has(task.id)) return task.wbs;
    if (seen.has(task.id)) return null;
    visiting.add(task.id);
    for (const key of predecessorKeys(task.predecessors)) {
      const pred = byKey.get(key);
      if (!pred) continue;
      const cycle = walk(pred);
      if (cycle) return cycle;
    }
    visiting.delete(task.id);
    seen.add(task.id);
    return null;
  };
  for (const task of tasks) {
    const cycle = walk(task);
    if (cycle) return cycle;
  }
  return null;
}

export function recalculateSchedule(tasks: ScheduleTask[], holidays: ScheduleHoliday[]): { ok: true; tasks: ScheduleTask[] } | { ok: false; error: string } {
  const cycle = scheduleCycle(tasks);
  if (cycle) return { ok: false, error: `Predecessor cycle at ${cycle}.` };
  const holidaySet = new Set(holidays.map((item) => item.date));
  const next = tasks.map((task) => ({ ...task }));
  const byKey = new Map<string, ScheduleTask>();
  const remember = () => {
    byKey.clear();
    for (const task of next) {
      byKey.set(task.id, task);
      byKey.set(task.wbs, task);
    }
  };
  remember();
  const children = next.filter((task) => task.level === 2);
  const ordered: ScheduleTask[] = [];
  const placed = new Set<string>();
  const visit = (task: ScheduleTask) => {
    if (placed.has(task.id)) return;
    for (const key of predecessorKeys(task.predecessors)) {
      const pred = byKey.get(key);
      if (pred && pred.level === 2) visit(pred);
    }
    placed.add(task.id);
    ordered.push(task);
  };
  children.forEach(visit);
  for (const task of ordered) {
    const preds = predecessorKeys(task.predecessors).map((key) => byKey.get(key)).filter((item): item is ScheduleTask => Boolean(item));
    if (preds.length) {
      const latest = preds.map((item) => item.endDate).sort().at(-1) as string;
      const start = shiftWorkDays(nextWorkday(addCalendarDays(latest, 1), holidaySet), task.leadLagDays, holidaySet);
      task.startDate = nextWorkday(start, holidaySet);
    } else if (task.startDate) {
      task.startDate = nextWorkday(task.startDate, holidaySet);
    }
    task.endDate = addWorkDays(task.startDate, task.workDays || 1, holidaySet);
    task.calendarDays = calendarDaysBetween(task.startDate, task.endDate);
    task.percentDone = Math.max(0, Math.min(100, Math.round(task.percentDone || 0)));
  }
  for (const job of next.filter((task) => task.level === 1)) {
    const kids = next.filter((task) => task.level === 2 && task.jobNumber === job.jobNumber);
    if (!kids.length) continue;
    job.startDate = kids.map((task) => task.startDate).sort()[0];
    job.endDate = kids.map((task) => task.endDate).sort().at(-1) as string;
    job.calendarDays = calendarDaysBetween(job.startDate, job.endDate);
    job.tons = kids.reduce((sum, task) => sum + (Number(task.tons) || 0), 0);
    const weight = kids.reduce((sum, task) => sum + (Number(task.tons) || 1), 0);
    job.percentDone = Math.round(kids.reduce((sum, task) => sum + task.percentDone * (Number(task.tons) || 1), 0) / weight);
    job.workDays = kids.reduce((sum, task) => sum + (task.workDays || 0), 0);
  }
  return { ok: true, tasks: next };
}

export function renumberWbs(tasks: ScheduleTask[]): ScheduleTask[] {
  const jobs = [...new Set(tasks.map((task) => task.jobNumber))];
  const next: ScheduleTask[] = [];
  jobs.forEach((jobNumber, jobIndex) => {
    const rows = tasks.filter((task) => task.jobNumber === jobNumber);
    const summary = rows.find((task) => task.level === 1);
    const kids = rows.filter((task) => task.level === 2);
    if (summary) next.push({ ...summary, wbs: String(jobIndex + 1), level: 1 });
    kids.forEach((task, index) => next.push({ ...task, wbs: `${jobIndex + 1}.${index + 1}`, level: 2 }));
  });
  return next;
}

export function isOverdue(task: ScheduleTask, today: string): boolean {
  return task.level === 2 && task.endDate < today && task.percentDone < 100;
}

export function categoryColor(category: string, categories: ScheduleCategory[] = DEFAULT_CATEGORIES): string {
  return categories.find((item) => item.label === category || item.id === category)?.color ?? '#546E7A';
}

export const SCHEDULE_COLUMNS = ['WBS Lvl', 'WBS', 'Task', 'Tons', 'Assign To', 'Predecessors', 'Lead / Lag', 'Start Date', 'Work Days', 'End Date', 'Color', '% Done', 'Priority', 'Contract Start', 'Contract End', 'Job #', 'Notes'];

export function scheduleSheetRows(tasks: ScheduleTask[]): string[][] {
  return [
    [...SCHEDULE_COLUMNS],
    ...tasks.map((task) => [
      String(task.level),
      task.wbs,
      task.task,
      task.tons == null ? '' : String(task.tons),
      task.assignedTo,
      task.predecessors,
      String(task.leadLagDays || 0),
      task.startDate,
      String(task.workDays),
      task.endDate,
      task.category,
      String(task.percentDone),
      task.priority,
      task.contractStart,
      task.contractEnd,
      task.jobNumber,
      task.notes,
    ]),
  ];
}

export function excelSerialToIso(value: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const serial = Number(value);
  if (!Number.isFinite(serial) || serial < 20000) return value;
  const date = new Date(Date.UTC(1899, 11, 30) + serial * 86400000);
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`;
}

export function tasksFromSheet(table: string[][]): { ok: true; tasks: ScheduleTask[] } | { ok: false; error: string } {
  if (table.length < 2) return { ok: false, error: 'The schedule sheet is empty.' };
  const header = table[0].map((cell) => cell.trim().toLowerCase());
  const col = (name: string) => header.indexOf(name.toLowerCase());
  const wbs = col('wbs');
  const taskName = col('task');
  if (wbs < 0 || taskName < 0) return { ok: false, error: 'The sheet needs WBS and Task columns.' };
  const cell = (row: string[], name: string) => {
    const index = col(name);
    return index < 0 ? '' : String(row[index] ?? '').trim();
  };
  const tasks: ScheduleTask[] = [];
  let jobNumber = '';
  for (const row of table.slice(1)) {
    const name = cell(row, 'task');
    if (!name) continue;
    const level = Number(cell(row, 'wbs lvl') || (String(row[wbs] ?? '').includes('.') ? 2 : 1)) === 2 ? 2 : 1;
    const explicitJob = cell(row, 'job #') || cell(row, 'job');
    if (level === 1) jobNumber = explicitJob || name.match(/\b\d{5,}\b/)?.[0] || jobNumber;
    const tonsRaw = cell(row, 'tons');
    tasks.push({
      id: `imp-${tasks.length + 1}`,
      wbs: String(row[wbs] ?? ''),
      level,
      jobNumber: explicitJob || jobNumber,
      task: name,
      tons: tonsRaw ? Number(tonsRaw) : undefined,
      assignedTo: cell(row, 'assign to'),
      predecessors: cell(row, 'predecessors'),
      leadLagDays: Number(cell(row, 'lead / lag') || 0) || 0,
      startDate: excelSerialToIso(cell(row, 'start date')),
      workDays: Number(cell(row, 'work days') || 1) || 1,
      calendarDays: 0,
      endDate: excelSerialToIso(cell(row, 'end date')),
      contractStart: excelSerialToIso(cell(row, 'contract start')),
      contractEnd: excelSerialToIso(cell(row, 'contract end')),
      category: cell(row, 'color') || cell(row, 'category') || 'Shop',
      percentDone: Number(String(cell(row, '% done')).replace('%', '') || 0) || 0,
      priority: (['Low', 'Normal', 'High', 'Critical'].includes(cell(row, 'priority')) ? cell(row, 'priority') : 'Normal') as SchedulePriority,
      notes: cell(row, 'notes'),
    });
  }
  if (!tasks.length) return { ok: false, error: 'No schedule rows were found.' };
  return { ok: true, tasks };
}

export function holidaysFromSheet(table: string[][]): ScheduleHoliday[] {
  if (!table.length) return [];
  const header = table[0].map((cell) => cell.trim().toLowerCase());
  const dateIndex = Math.max(0, header.findIndex((cell) => cell.includes('date')));
  const nameIndex = header.findIndex((cell) => cell.includes('name') || cell.includes('holiday'));
  return table.slice(header.some((cell) => cell.includes('date')) ? 1 : 0).map((row) => ({
    date: excelSerialToIso(String(row[dateIndex] ?? '').trim()),
    name: String(row[nameIndex >= 0 ? nameIndex : 1] ?? 'Holiday').trim() || 'Holiday',
  })).filter((row) => /^\d{4}-\d{2}-\d{2}$/.test(row.date));
}
