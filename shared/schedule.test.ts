import assert from 'node:assert/strict';
import test from 'node:test';
import { SEED_SCHEDULE } from '../content/scheduleSeed';
import { addWorkDays, canEditSchedule, canSeeSchedule, defaultHolidays, isOverdue, recalculateSchedule, scheduleSheetRows, tasksFromSheet, visibleScheduleJobs } from './schedule';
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
    assert.equal(parsed.tasks.some((task) => task.category === 'Field - Misc'), true);
  }
  assert.equal(SEED_SCHEDULE.some((task) => isOverdue(task, '2026-12-21')), true);
});
