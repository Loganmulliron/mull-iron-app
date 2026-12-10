import type { SeedWeek } from './timesheetSeed';

const NORTH = 'North yard steel (example)';
const EAST = 'East tower (example)';
const WEST = 'West bridge (example)';

function weekdays(monday: string, count: number): string[] {
  const [year, month, day] = monday.split('-').map(Number);
  const start = new Date(year, month - 1, day);
  return Array.from({ length: count }, (_, index) => {
    const date = new Date(start);
    date.setDate(start.getDate() + index);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  });
}

function crewWeek(
  id: string,
  foremanId: string,
  weekStart: string,
  jobNumber: string,
  jobName: string,
  people: { id: string; name: string }[],
  days: number,
): SeedWeek {
  const dates = weekdays(weekStart, days);
  return {
    id,
    foremanId,
    weekStart,
    status: 'submitted',
    reviewNote: '',
    submittedAt: `${dates[dates.length - 1]}T22:00:00.000Z`,
    reviewedAt: null,
    reviewedBy: null,
    lines: people.flatMap((person) =>
      dates.map((workDate) => ({
        workerId: person.id,
        workerName: person.name,
        jobNumber,
        jobName,
        costCode: '05120',
        workDate,
        regularHours: 8,
        overtimeHours: 0,
        notes: '',
      })),
    ),
  };
}

const field = [
  { id: 'user-dana', name: 'Dana Okonkwo' },
  { id: 'user-marcus', name: 'Marcus Hale' },
  { id: 'user-priya', name: 'Priya Shah' },
  { id: 'user-luis', name: 'Luis Romero' },
];

/** Submitted history so 260149 sits near 85% and 260152 is over the hours budget. */
export const HOURS_HISTORY: SeedWeek[] = [
  crewWeek('week-hours-260149-1005', 'user-dana', '2026-10-05', '260149', NORTH, field, 5),
  crewWeek('week-hours-260149-1012', 'user-dana', '2026-10-12', '260149', NORTH, field, 5),
  crewWeek('week-hours-260149-1019', 'user-dana', '2026-10-19', '260149', NORTH, field, 5),
  crewWeek('week-hours-260149-1026', 'user-dana', '2026-10-26', '260149', NORTH, field, 5),
  crewWeek(
    'week-hours-260152-0914',
    'user-dana',
    '2026-09-14',
    '260152',
    EAST,
    [
      { id: 'user-marcus', name: 'Marcus Hale' },
      { id: 'user-luis', name: 'Luis Romero' },
    ],
    5,
  ),
  crewWeek('week-hours-260155-0921', 'user-morgan', '2026-09-21', '260155', WEST, [{ id: 'user-luis', name: 'Luis Romero' }], 3),
];
