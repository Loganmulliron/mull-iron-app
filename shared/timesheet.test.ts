import assert from 'node:assert/strict';
import test from 'node:test';
import type { ExportRow, HoursLine } from './types';
import {
  canTransition,
  currentWeekStart,
  filterExportRows,
  formatHours,
  mondayOf,
  summarize,
  toCsv,
  validateWeek,
} from './timesheet';

function line(overrides: Partial<HoursLine> = {}): HoursLine {
  return {
    workerName: 'Marcus Hale',
    jobNumber: '260149',
    workDate: '2026-12-07',
    regularHours: 8,
    overtimeHours: 0,
    ...overrides,
  };
}

test('weeks start on Monday', () => {
  assert.equal(mondayOf('2026-12-09'), '2026-12-07');
  assert.equal(mondayOf('2026-12-07'), '2026-12-07');
  assert.equal(mondayOf('2026-12-13'), '2026-12-07');
  assert.equal(mondayOf('2026-12-06'), '2026-11-30');
  assert.equal(currentWeekStart(new Date(2026, 11, 9, 15, 0, 0)), '2026-12-07');
});

test('validateWeek accepts a normal crew day and rejects bad hours', () => {
  assert.deepEqual(validateWeek([line(), line({ workerName: 'Dana Okonkwo', overtimeHours: 2 })], '2026-12-09'), []);
  assert.ok(validateWeek([line({ regularHours: 24 })], '2026-12-07').length === 0);
  assert.match(validateWeek([line({ regularHours: 24.01 })], '2026-12-07').join(' '), /between 0 and 24/);
  assert.match(validateWeek([line({ regularHours: -1 })], '2026-12-07').join(' '), /between 0 and 24/);
  assert.match(validateWeek([line({ regularHours: 16, overtimeHours: 10 })], '2026-12-07').join(' '), /cannot pass 24/);
  assert.match(validateWeek([line({ regularHours: 8.256 })], '2026-12-07').join(' '), /hundredths/);
  assert.match(validateWeek([line({ regularHours: 0, overtimeHours: 0 })], '2026-12-07').join(' '), /enter regular or overtime/);
  assert.match(validateWeek([line({ jobNumber: '  ' })], '2026-12-07').join(' '), /job number/);
  assert.match(validateWeek([line({ workerName: 'A' })], '2026-12-07').join(' '), /name/);
  assert.match(validateWeek([line({ workDate: '2026-12-14' })], '2026-12-07').join(' '), /week of 2026-12-07/);
  assert.match(validateWeek([line(), line()], '2026-12-07').join(' '), /already has hours/);
  assert.deepEqual(
    validateWeek(
      [
        line({ jobNumber: '260149', regularHours: 10 }),
        line({ jobNumber: '260152', regularHours: 10, workDate: '2026-12-07' }),
      ],
      '2026-12-07',
    ),
    [],
  );
  assert.match(
    validateWeek(
      [
        line({ jobNumber: '260149', regularHours: 16 }),
        line({ jobNumber: '260152', regularHours: 10 }),
      ],
      '2026-12-07',
    ).join(' '),
    /over 24 hours/,
  );
});

test('status changes follow role', () => {
  assert.equal(canTransition('draft', 'submitted', 'foreman'), true);
  assert.equal(canTransition('draft', 'submitted', 'worker'), false);
  assert.equal(canTransition('draft', 'submitted', 'shop'), false);
  assert.equal(canTransition('draft', 'approved', 'admin'), false);
  assert.equal(canTransition('submitted', 'approved', 'admin'), true);
  assert.equal(canTransition('submitted', 'rejected', 'admin'), true);
  assert.equal(canTransition('submitted', 'approved', 'foreman'), false);
  assert.equal(canTransition('rejected', 'draft', 'foreman'), true);
  assert.equal(canTransition('rejected', 'submitted', 'foreman'), true);
  assert.equal(canTransition('approved', 'draft', 'admin'), true);
  assert.equal(canTransition('approved', 'draft', 'foreman'), false);
});

test('summarize rounds hours and groups them', () => {
  const summary = summarize([
    line({ regularHours: 0.1, overtimeHours: 0.2 }),
    line({ workerName: 'Priya Shah', jobNumber: '260152', regularHours: 0.2, overtimeHours: 0 }),
  ]);
  assert.equal(summary.regular, 0.3);
  assert.equal(summary.overtime, 0.2);
  assert.equal(summary.byJob.length, 2);
  assert.equal(formatHours(1.5), '1.50');
});

test('csv export filters and escapes', () => {
  const rows: ExportRow[] = [
    {
      week_start: '2026-11-23',
      work_date: '2026-11-23',
      foreman: 'Dana Okonkwo',
      worker: 'Marcus Hale',
      job_number: '260149',
      job_name: 'North yard steel (example)',
      cost_code: '05120',
      regular_hours: 8,
      overtime_hours: 0,
      notes: 'Bolt-up, level 2',
      status: 'approved',
    },
    {
      week_start: '2026-11-30',
      work_date: '2026-11-30',
      foreman: 'Dana Okonkwo',
      worker: 'Luis Romero',
      job_number: '260149',
      job_name: 'North yard steel (example)',
      cost_code: '',
      regular_hours: 8,
      overtime_hours: 2,
      notes: '=cmd|calc',
      status: 'submitted',
    },
    {
      week_start: '2026-11-23',
      work_date: '2026-11-24',
      foreman: 'Dana Okonkwo',
      worker: 'Priya Shah',
      job_number: '260152',
      job_name: 'East tower (example)',
      cost_code: '',
      regular_hours: 8,
      overtime_hours: 0,
      notes: 'Said "done", then left',
      status: 'approved',
    },
  ];

  const approved = filterExportRows(rows, { approvedOnly: true });
  assert.equal(approved.length, 2);
  const oneJob = filterExportRows(rows, { jobNumber: '260152', approvedOnly: false });
  assert.equal(oneJob.length, 1);
  const week = filterExportRows(rows, { weekStart: '2026-11-25', approvedOnly: true });
  assert.equal(week.length, 2);
  assert.equal(week[0].week_start, '2026-11-23');

  const csv = toCsv(rows);
  assert.ok(csv.startsWith('\uFEFF'));
  assert.match(csv, /week_start,work_date,foreman/);
  assert.match(csv, /8\.00,2\.00/);
  assert.match(csv, /'=cmd\|calc/);
  assert.match(csv, /"Said ""done"", then left"/);
});
