import assert from 'node:assert/strict';
import test from 'node:test';
import { SEED_SCHEDULE } from '../content/scheduleSeed';
import { addWorkDays, canEditSchedule, canSeeSchedule, canonicalCategory, categoryCode, categoryColor, DEFAULT_CATEGORIES, defaultHolidays, ganttHeader, isOverdue, readScheduleCategories, recalculateSchedule, scheduleSheetRows, tasksFromSheet, visibleScheduleJobs } from './schedule';
import { readXlsxTable, writeXlsxTable } from './xlsxTable';

test('schedule math, rollups, overdue filter, roles, and workbook round trip', () => {
  const holidays = defaultHolidays([2026]);
  assert.equal(addWorkDays('2026-12-24', 2, holidays.map((item) => item.date)), '2026-12-28');
  const tasks = [
    { id: 'a', wbs: '1.1', level: 2 as const, jobNumber: '260149', task: 'Shop', tons: 10, assignedTo: 'Jordan Reyes', predecessors: '', leadLagDays: 0, startDate: '2026-12-21', workDays: 2, calendarDays: 0, endDate: '', contractStart: '', contractEnd: '', category: 'Shop', percentDone: 50, priority: 'Normal' as const, notes: '' },
    { id: 'b', wbs: '1.2', level: 2 as const, jobNumber: '260149', task: 'Deliver', tons: 10, assignedTo: 'Jordan Reyes', predecessors: '1.1', leadLagDays: 1, startDate: '2026-12-21', workDays: 1, calendarDays: 0, endDate: '', contractStart: '', contractEnd: '', category: 'Delivery', percentDone: 0, priority: 'High' as const, notes: '' },
    { id: 'j', wbs: '1', level: 1 as const, jobNumber: '260149', task: 'Job', assignedTo: 'Jordan Reyes', predecessors: '', leadLagDays: 0, startDate: '2026-12-21', workDays: 1, calendarDays: 0, endDate: '', contractStart: '', contractEnd: '', category: 'Shop', percentDone: 0, priority: 'Normal' as const, notes: '' },
  ];
  const rolled = recalculateSchedule(tasks, holidays);
  assert.equal(rolled.ok, true);
  if (rolled.ok) {
    const shop = rolled.tasks.find((task) => task.id === 'a');
    const deliver = rolled.tasks.find((task) => task.id === 'b');
    const job = rolled.tasks.find((task) => task.id === 'j');
    assert.equal(shop?.endDate, '2026-12-22');
    assert.equal(deliver?.startDate, '2026-12-24');
    assert.equal(job?.tons, 20);
    assert.equal(job?.percentDone, 25);
    assert.equal(job?.startDate, shop?.startDate);
  }
  const cycled = recalculateSchedule([
    { ...tasks[0], predecessors: '1.2' },
    { ...tasks[1], predecessors: '1.1' },
  ], holidays);
  assert.equal(cycled.ok, false);
  assert.equal(isOverdue({ ...tasks[1], endDate: '2026-12-08', percentDone: 0 }, '2026-12-21'), true);
  assert.equal(isOverdue({ ...tasks[1], endDate: '2026-12-08', percentDone: 100 }, '2026-12-21'), false);
  assert.equal(canSeeSchedule('worker'), false);
  assert.equal(canSeeSchedule('shop'), false);
  assert.equal(canSeeSchedule('foreman'), true);
  assert.equal(canEditSchedule('foreman'), false);
  assert.equal(canEditSchedule('projectManager'), true);
  assert.deepEqual(visibleScheduleJobs('projectManager', 'user-jordan', ['260149', '260155'], [], ['260149']), ['260149']);
  assert.deepEqual(visibleScheduleJobs('foreman', 'user-dana', ['260149', '260155'], ['260149'], []), ['260149']);
  assert.equal(visibleScheduleJobs('admin', 'user-avery', ['270101'], [], []).includes('260149'), false);

  const book = writeXlsxTable(scheduleSheetRows(SEED_SCHEDULE));
  const parsed = tasksFromSheet(readXlsxTable(book));
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.equal(parsed.tasks.some((task) => task.jobNumber === '260149' && task.level === 2), true);
    assert.equal(parsed.tasks.some((task) => task.category === 'Field - Misc. Metal'), true);
  }
  assert.equal(categoryColor('G'), '#92D050');
  assert.equal(categoryColor('O'), '#FFC000');
  assert.equal(categoryColor('K'), '#1F2937');
  assert.equal(categoryColor('R'), '#E52521');
  assert.equal(categoryColor('B'), '#0070C0');
  assert.equal(categoryColor('P'), '#7030A0');
  assert.equal(categoryColor('Y'), '#FFC000');
  assert.equal(categoryColor('X'), '#6B7280');
  assert.equal(canonicalCategory('M'), 'Milestone');
  assert.equal(categoryCode('Drawings / Submittals'), 'G');
  assert.equal(categoryCode('Field - Misc'), 'B');
  assert.equal(readScheduleCategories([{ id: 'shop', color: '#112233', label: 'Yard' }]).find((item) => item.code === 'O')?.color, '#112233');
  const imported = tasksFromSheet([
    ['WBS', 'Task', 'Color'],
    ['1', '260149 North yard steel (example)', 'K'],
    ['1.1', 'Drawings and submittals', 'G'],
    ['1.2', 'Shop fabrication', 'Y'],
    ['1.3', 'Kickoff', 'M'],
    ['1.4', 'Hold', 'X'],
  ]);
  assert.equal(imported.ok, true);
  if (imported.ok) {
    assert.deepEqual(imported.tasks.map((task) => task.category), ['Sub Fab', 'Drawings', 'Shop', 'Milestone', 'Neutral']);
  }
  const daily = ganttHeader('2026-12-14', '2026-12-16', 'day');
  assert.equal(daily.top[0]?.label, 'Week 1 · Dec 14');
  assert.deepEqual(daily.mid.map((item) => item.label), ['14', '15', '16']);
  assert.deepEqual(daily.bottom.map((item) => item.label), ['M', 'T', 'W']);
  assert.equal(ganttHeader('2026-12-14', '2026-12-28', 'week').bottom[0]?.label, 'Dec 14');
  assert.equal(ganttHeader('2026-12-14', '2026-12-28', 'week').top[0]?.label, 'Dec 2026');
  assert.equal(ganttHeader('2026-12-14', '2027-01-10', 'month').bottom.map((item) => item.label).includes('Jan'), true);
  assert.equal(ganttHeader('2026-12-14', '2027-04-02', 'quarter').bottom.map((item) => item.label).includes('Q1'), true);
  assert.equal(DEFAULT_CATEGORIES.find((item) => item.code === 'P')?.label, 'Delivery');
  assert.equal(SEED_SCHEDULE.some((task) => isOverdue(task, '2026-12-21')), true);
});
