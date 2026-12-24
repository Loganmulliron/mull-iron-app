import type { ViewRole } from './roles';

export type SchedulePriority = 'Low' | 'Normal' | 'High' | 'Critical';

export type ScheduleCategory = {
  id: string;
  label: string;
  color: string;
  code: string;
};

export type ScheduleZoom = 'day' | 'week' | 'month' | 'quarter';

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
  hidden?: boolean;
  hiddenAt?: string;
};

export type ScheduleHoliday = { date: string; name: string };

export const SUMMARY_BAR_COLOR = '#1F2937';
export const NEUTRAL_COLOR = '#6B7280';

export const DEFAULT_CATEGORIES: ScheduleCategory[] = [
  { id: 'drawings', label: 'Drawings', color: '#92D050', code: 'G' },
  { id: 'shop', label: 'Shop', color: '#FFC000', code: 'O' },
  { id: 'subfab', label: 'Sub Fab', color: '#1F2937', code: 'K' },
  { id: 'field-structural', label: 'Field - Structural', color: '#E52521', code: 'R' },
  { id: 'field-misc', label: 'Field - Misc. Metal', color: '#0070C0', code: 'B' },
  { id: 'delivery', label: 'Delivery', color: '#7030A0', code: 'P' },
  { id: 'milestone', label: 'Milestone', color: '#1F2937', code: 'M' },
  { id: 'neutral', label: 'Neutral', color: '#6B7280', code: 'X' },
];

const CATEGORY_ALIASES: Record<string, string> = {
  g: 'Drawings',
  drawings: 'Drawings',
  'drawings / submittals': 'Drawings',
  o: 'Shop',
  y: 'Shop',
  shop: 'Shop',
  k: 'Sub Fab',
  'sub fab': 'Sub Fab',
  r: 'Field - Structural',
  'field - structural': 'Field - Structural',
  b: 'Field - Misc. Metal',
  'field - misc': 'Field - Misc. Metal',
  'field - misc. metal': 'Field - Misc. Metal',
  'field - misc metal': 'Field - Misc. Metal',
  p: 'Delivery',
  delivery: 'Delivery',
  m: 'Milestone',
  milestone: 'Milestone',
  x: 'Neutral',
  neutral: 'Neutral',
};

export function readScheduleCategories(value: unknown): ScheduleCategory[] {
  const incoming = Array.isArray(value) ? value : [];
  const defaults = DEFAULT_CATEGORIES.map((fallback) => {
    const found = incoming.find((item) => {
      const row = (item ?? {}) as { id?: unknown; code?: unknown };
      return String(row.id ?? '') === fallback.id || String(row.code ?? '').toUpperCase() === fallback.code;
    }) as { label?: unknown; color?: unknown } | undefined;
    const color = String(found?.color ?? fallback.color).trim();
    const label = String(found?.label ?? fallback.label).trim() || fallback.label;
    return { ...fallback, label, color: /^#[0-9A-Fa-f]{6}$/.test(color) ? color.toUpperCase() : fallback.color };
  });
  const used = new Set(defaults.map((item) => item.code));
  const custom: ScheduleCategory[] = [];
  for (const item of incoming) {
    const row = (item ?? {}) as { id?: unknown; code?: unknown; label?: unknown; color?: unknown };
    const code = String(row.code ?? '').trim().toUpperCase();
    const label = String(row.label ?? '').trim();
    const color = String(row.color ?? '').trim().toUpperCase();
    if (!/^[A-Z0-9]{1,3}$/.test(code) || used.has(code) || !label || !/^#[0-9A-F]{6}$/.test(color)) continue;
    used.add(code);
    custom.push({ id: String(row.id ?? '').trim() || `custom-${code.toLowerCase()}`, code, label: label.slice(0, 40), color });
  }
  return [...defaults, ...custom];
}

export function canonicalCategory(value: string, categories: ScheduleCategory[] = DEFAULT_CATEGORIES): string {
  const raw = value.trim();
  if (!raw) return 'Shop';
  const direct = categories.find((item) => item.label === raw || item.id === raw || item.code === raw.toUpperCase());
  if (direct) return direct.label;
  const alias = CATEGORY_ALIASES[raw.toLowerCase()];
  if (alias) {
    const match = categories.find((item) => item.label === alias || DEFAULT_CATEGORIES.find((base) => base.id === item.id)?.label === alias);
    return match?.label ?? alias;
  }
  const found = categories.find((item) => item.label === raw || item.id === raw || item.code === raw.toUpperCase());
  return found?.label ?? raw;
}

export function categoryCode(category: string, categories: ScheduleCategory[] = DEFAULT_CATEGORIES): string {
  const label = canonicalCategory(category, categories);
  return categories.find((item) => item.label === label)?.code ?? '';
}

export function isMilestone(category: string, categories: ScheduleCategory[] = DEFAULT_CATEGORIES): boolean {
  return categoryCode(category, categories) === 'M';
}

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

export function workDaysBetween(start: string, end: string, holidays: Iterable<string>): number {
  if (!start) return 1;
  const finish = !end || end < start ? start : end;
  const set = holidays instanceof Set ? holidays : new Set(holidays);
  let cursor = start;
  let count = 0;
  while (cursor <= finish) {
    if (isWorkday(cursor, set)) count += 1;
    if (cursor === finish) break;
    cursor = addCalendarDays(cursor, 1);
  }
  return Math.max(1, count);
}

export function scheduleSpanFromStartDays(start: string, workDays: number, holidays: Iterable<string>): { startDate: string; workDays: number; endDate: string } {
  const startDate = start ? nextWorkday(start, holidays) : start;
  const days = Math.max(1, Math.round(Number(workDays) || 1));
  return { startDate, workDays: days, endDate: startDate ? addWorkDays(startDate, days, holidays) : '' };
}

export function scheduleSpanFromEnd(start: string, end: string, holidays: Iterable<string>): { startDate: string; workDays: number; endDate: string } {
  const startDate = start ? nextWorkday(start, holidays) : start;
  const picked = !end || (startDate && end < startDate) ? startDate : end;
  const workDays = workDaysBetween(startDate, picked, holidays);
  return { startDate, workDays, endDate: startDate ? addWorkDays(startDate, workDays, holidays) : picked };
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

export function recalculateSchedule(tasks: ScheduleTask[], holidays: ScheduleHoliday[], keepStartIds: Iterable<string> = []): { ok: true; tasks: ScheduleTask[] } | { ok: false; error: string } {
  const keepStart = keepStartIds instanceof Set ? keepStartIds : new Set(keepStartIds);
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
    if (preds.length && !keepStart.has(task.id)) {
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

function predecessorList(value: string): string[] {
  return value.split(/[,;]/).map((part) => part.trim()).filter(Boolean);
}

export function activeScheduleRows(tasks: ScheduleTask[]): ScheduleTask[] {
  const hiddenJobs = new Set(tasks.filter((task) => task.level === 1 && task.hidden).map((task) => task.jobNumber));
  return tasks.filter((task) => !task.hidden && !hiddenJobs.has(task.jobNumber));
}

export function setScheduleHidden(tasks: ScheduleTask[], id: string, hidden: boolean, at = new Date().toISOString()): ScheduleTask[] {
  const target = tasks.find((task) => task.id === id);
  if (!target) return tasks;
  return tasks.map((task) => {
    const jobHidden = target.level === 1 && task.jobNumber === target.jobNumber;
    const self = task.id === id;
    const parent = !hidden && target.level === 2 && task.level === 1 && task.jobNumber === target.jobNumber;
    if (!jobHidden && !self && !parent) return task;
    return { ...task, hidden, hiddenAt: hidden ? at : undefined };
  });
}

export function deleteScheduleRows(tasks: ScheduleTask[], id: string): ScheduleTask[] {
  const target = tasks.find((task) => task.id === id);
  if (!target) return tasks;
  const removed = target.level === 1 ? tasks.filter((task) => task.jobNumber === target.jobNumber) : [target];
  const removedKeys = new Set(removed.flatMap((task) => [task.id, task.wbs]));
  const kept = tasks.filter((task) => !removedKeys.has(task.id)).map((task) => ({
    ...task,
    predecessors: predecessorList(task.predecessors).filter((key) => !removedKeys.has(key)).join(', '),
  }));
  return renumberWbs(kept);
}

export function moveScheduleRow(tasks: ScheduleTask[], movingId: string, targetId: string): ScheduleTask[] {
  if (movingId === targetId) return tasks;
  const moving = tasks.find((task) => task.id === movingId);
  const target = tasks.find((task) => task.id === targetId);
  if (!moving || !target) return tasks;
  if (moving.level === 1) {
    const jobs = [...new Set(tasks.map((task) => task.jobNumber))].filter((job) => job !== moving.jobNumber);
    const targetJob = target.jobNumber;
    const at = Math.max(0, jobs.indexOf(targetJob));
    jobs.splice(at, 0, moving.jobNumber);
    const next: ScheduleTask[] = [];
    for (const job of jobs) next.push(...tasks.filter((task) => task.jobNumber === job));
    return renumberWbs(next);
  }
  const without = tasks.filter((task) => task.id !== moving.id);
  const moved = { ...moving, jobNumber: target.jobNumber, level: 2 as const };
  const index = without.findIndex((task) => task.id === target.id);
  if (target.level === 1) {
    let insertAt = index + 1;
    while (insertAt < without.length && without[insertAt].jobNumber === target.jobNumber) insertAt += 1;
    without.splice(insertAt, 0, moved);
  } else {
    without.splice(index, 0, moved);
  }
  return renumberWbs(without);
}

export function insertScheduleTask(tasks: ScheduleTask[], task: ScheduleTask, afterId?: string): ScheduleTask[] {
  const next = [...tasks];
  const after = afterId ? next.findIndex((item) => item.id === afterId) : -1;
  if (after >= 0) next.splice(after + 1, 0, task);
  else {
    let insertAt = next.length;
    for (let index = next.length - 1; index >= 0; index -= 1) {
      if (next[index].jobNumber === task.jobNumber) {
        insertAt = index + 1;
        break;
      }
    }
    next.splice(insertAt, 0, task);
  }
  return renumberWbs(next);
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
  const renamed = new Map(tasks.map((task) => [task.wbs, next.find((item) => item.id === task.id)?.wbs ?? task.wbs]));
  return next.map((task) => ({
    ...task,
    predecessors: predecessorList(task.predecessors).map((key) => renamed.get(key) ?? key).join(', '),
  }));
}

export function isOverdue(task: ScheduleTask, today: string): boolean {
  return task.level === 2 && task.endDate < today && task.percentDone < 100;
}

export function categoryColor(category: string, categories: ScheduleCategory[] = DEFAULT_CATEGORIES): string {
  const label = canonicalCategory(category, categories);
  return categories.find((item) => item.label === label || item.id === category || item.code === category.trim().toUpperCase())?.color ?? NEUTRAL_COLOR;
}

export function barColor(task: { level: 1 | 2; category: string }, categories: ScheduleCategory[] = DEFAULT_CATEGORIES): string {
  if (task.level === 1) return categories.find((item) => item.code === 'K')?.color ?? SUMMARY_BAR_COLOR;
  return categoryColor(task.category, categories);
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function formatShortDate(iso: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  const [year, month, day] = iso.split('-');
  return `${Number(month)}/${Number(day)}/${year.slice(2)}`;
}

export function formatMonthDay(iso: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  const date = parseDate(iso);
  return `${MONTHS[date.getMonth()]} ${date.getDate()}`;
}

export function formatDateRange(start: string, end: string): string {
  return `${formatMonthDay(start)} – ${formatMonthDay(end)}`;
}

export function weekdayLetter(iso: string): string {
  return ['S', 'M', 'T', 'W', 'T', 'F', 'S'][parseDate(iso).getDay()] ?? '';
}

export function mondayOnOrBefore(iso: string): string {
  const day = parseDate(iso).getDay();
  return addCalendarDays(iso, day === 0 ? -6 : 1 - day);
}

export function eachDate(start: string, end: string): string[] {
  if (!start || !end || end < start) return start ? [start] : [];
  const days: string[] = [];
  for (let cursor = start; cursor <= end; cursor = addCalendarDays(cursor, 1)) days.push(cursor);
  return days;
}

export type HeaderBand = { label: string; span: number };

export function ganttHeader(start: string, end: string, zoom: ScheduleZoom): { days: string[]; top: HeaderBand[]; mid: HeaderBand[]; bottom: HeaderBand[]; columnDays: number[] } {
  const days = eachDate(start, end);
  if (zoom === 'day') {
    const top: HeaderBand[] = [];
    let week = 0;
    for (let index = 0; index < days.length; ) {
      const monday = mondayOnOrBefore(days[index]);
      let span = 0;
      while (index + span < days.length && mondayOnOrBefore(days[index + span]) === monday) span += 1;
      week += 1;
      top.push({ label: `Week ${week} · ${formatMonthDay(monday)}`, span });
      index += span;
    }
    return {
      days,
      top,
      mid: days.map((day) => ({ label: String(parseDate(day).getDate()), span: 1 })),
      bottom: days.map((day) => ({ label: weekdayLetter(day), span: 1 })),
      columnDays: days.map(() => 1),
    };
  }
  const groups: { key: string; days: string[] }[] = [];
  for (const day of days) {
    const date = parseDate(day);
    const key = zoom === 'week'
      ? mondayOnOrBefore(day)
      : zoom === 'month'
        ? `${date.getFullYear()}-${date.getMonth()}`
        : `${date.getFullYear()}-Q${Math.floor(date.getMonth() / 3) + 1}`;
    const last = groups.at(-1);
    if (last?.key === key) last.days.push(day);
    else groups.push({ key, days: [day] });
  }
  const top: HeaderBand[] = [];
  for (const group of groups) {
    const date = parseDate(group.days[0]);
    const label = zoom === 'week' ? `${MONTHS[date.getMonth()]} ${date.getFullYear()}` : String(date.getFullYear());
    const last = top.at(-1);
    if (last?.label === label) last.span += group.days.length;
    else top.push({ label, span: group.days.length });
  }
  const bottom = groups.map((group) => {
    const date = parseDate(group.days[0]);
    if (zoom === 'week') return { label: formatMonthDay(mondayOnOrBefore(group.days[0])), span: group.days.length };
    if (zoom === 'month') return { label: MONTHS[date.getMonth()], span: group.days.length };
    return { label: `Q${Math.floor(date.getMonth() / 3) + 1}`, span: group.days.length };
  });
  return { days, top, mid: [], bottom, columnDays: groups.map((group) => group.days.length) };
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
      categoryCode(task.category) || task.category,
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
      category: canonicalCategory(cell(row, 'color') || cell(row, 'category') || 'Shop'),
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
