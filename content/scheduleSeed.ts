import { recalculateSchedule, defaultHolidays, type ScheduleTask } from '../shared/schedule';

function task(partial: Omit<ScheduleTask, 'calendarDays' | 'endDate' | 'priority' | 'notes' | 'contractEnd'> & Partial<ScheduleTask>): ScheduleTask {
  return {
    calendarDays: 0,
    endDate: partial.startDate,
    priority: 'Normal',
    notes: '',
    contractEnd: partial.contractEnd ?? '',
    ...partial,
  };
}

const MULL: ScheduleTask[] = [
  task({ id: 'sch-260149', wbs: '1', level: 1, jobNumber: '260149', task: '260149 North yard steel (example)', assignedTo: 'Jordan Reyes', predecessors: '', leadLagDays: 0, startDate: '2026-11-02', workDays: 1, contractStart: '2026-11-02', contractEnd: '2027-02-26', category: 'Shop', percentDone: 0 }),
  task({ id: 'sch-260149-1', wbs: '1.1', level: 2, jobNumber: '260149', task: 'Drawings and submittals', tons: 0, assignedTo: 'Jordan Reyes', predecessors: '', leadLagDays: 0, startDate: '2026-11-02', workDays: 10, contractStart: '2026-11-02', contractEnd: '2026-11-13', category: 'Drawings / Submittals', percentDone: 100 }),
  task({ id: 'sch-260149-2', wbs: '1.2', level: 2, jobNumber: '260149', task: 'Shop fabrication sequence A', tons: 42, assignedTo: 'Jordan Reyes', predecessors: '1.1', leadLagDays: 0, startDate: '2026-11-16', workDays: 15, contractStart: '2026-11-16', contractEnd: '2026-12-04', category: 'Shop', percentDone: 80, priority: 'High' }),
  task({ id: 'sch-260149-3', wbs: '1.3', level: 2, jobNumber: '260149', task: 'Outside fab at Valley Galvanizing', tons: 18, assignedTo: 'Jordan Reyes', predecessors: '1.2', leadLagDays: 1, startDate: '2026-12-07', workDays: 8, contractStart: '2026-12-07', contractEnd: '2026-12-16', category: 'Sub Fab', percentDone: 40 }),
  task({ id: 'sch-260149-4', wbs: '1.4', level: 2, jobNumber: '260149', task: 'Deliver sequence A', tons: 42, assignedTo: 'Jordan Reyes', predecessors: '1.3', leadLagDays: 0, startDate: '2026-12-17', workDays: 3, contractStart: '2026-12-17', contractEnd: '2026-12-21', category: 'Delivery', percentDone: 10, priority: 'Critical' }),
  task({ id: 'sch-260149-5', wbs: '1.5', level: 2, jobNumber: '260149', task: 'Erect structural steel', tons: 42, assignedTo: 'Jordan Reyes', predecessors: '1.4', leadLagDays: 0, startDate: '2026-12-22', workDays: 12, contractStart: '2026-12-22', contractEnd: '2027-01-08', category: 'Field - Structural', percentDone: 0 }),
  task({ id: 'sch-260149-6', wbs: '1.6', level: 2, jobNumber: '260149', task: 'Misc metals and rails', tons: 6, assignedTo: 'Avery Chen', predecessors: '1.5', leadLagDays: -2, startDate: '2027-01-05', workDays: 6, contractStart: '2027-01-11', contractEnd: '2027-01-18', category: 'Field - Misc', percentDone: 0 }),

  task({ id: 'sch-260152', wbs: '2', level: 1, jobNumber: '260152', task: '260152 East tower (example)', assignedTo: 'Jordan Reyes', predecessors: '', leadLagDays: 0, startDate: '2026-11-09', workDays: 1, contractStart: '2026-11-09', contractEnd: '2027-03-12', category: 'Shop', percentDone: 0 }),
  task({ id: 'sch-260152-1', wbs: '2.1', level: 2, jobNumber: '260152', task: 'Tower drawings', assignedTo: 'Jordan Reyes', predecessors: '', leadLagDays: 0, startDate: '2026-11-09', workDays: 8, contractStart: '2026-11-09', contractEnd: '2026-11-18', category: 'Drawings / Submittals', percentDone: 100 }),
  task({ id: 'sch-260152-2', wbs: '2.2', level: 2, jobNumber: '260152', task: 'Shop columns', tons: 28, assignedTo: 'Jordan Reyes', predecessors: '2.1', leadLagDays: 0, startDate: '2026-11-19', workDays: 12, contractStart: '2026-11-19', contractEnd: '2026-12-04', category: 'Shop', percentDone: 55 }),
  task({ id: 'sch-260152-3', wbs: '2.3', level: 2, jobNumber: '260152', task: 'Deliver columns', tons: 28, assignedTo: 'Jordan Reyes', predecessors: '2.2', leadLagDays: 0, startDate: '2026-12-07', workDays: 2, contractStart: '2026-12-07', contractEnd: '2026-12-08', category: 'Delivery', percentDone: 0, priority: 'High', notes: 'Past the planned end and not finished.' }),
  task({ id: 'sch-260152-4', wbs: '2.4', level: 2, jobNumber: '260152', task: 'Erect tower steel', tons: 28, assignedTo: 'Jordan Reyes', predecessors: '2.3', leadLagDays: 0, startDate: '2026-12-09', workDays: 10, contractStart: '2026-12-09', contractEnd: '2026-12-22', category: 'Field - Structural', percentDone: 0 }),

  task({ id: 'sch-260155', wbs: '3', level: 1, jobNumber: '260155', task: '260155 West bridge (example)', assignedTo: 'Morgan Blake', predecessors: '', leadLagDays: 0, startDate: '2026-12-01', workDays: 1, contractStart: '2026-12-01', contractEnd: '2027-04-02', category: 'Shop', percentDone: 0 }),
  task({ id: 'sch-260155-1', wbs: '3.1', level: 2, jobNumber: '260155', task: 'Bridge submittals', assignedTo: 'Morgan Blake', predecessors: '', leadLagDays: 0, startDate: '2026-12-01', workDays: 7, contractStart: '2026-12-01', contractEnd: '2026-12-09', category: 'Drawings / Submittals', percentDone: 70 }),
  task({ id: 'sch-260155-2', wbs: '3.2', level: 2, jobNumber: '260155', task: 'Shop girders', tons: 36, assignedTo: 'Avery Chen', predecessors: '3.1', leadLagDays: 0, startDate: '2026-12-10', workDays: 14, contractStart: '2026-12-10', contractEnd: '2026-12-29', category: 'Shop', percentDone: 20 }),
  task({ id: 'sch-260155-3', wbs: '3.3', level: 2, jobNumber: '260155', task: 'Sub fab bearings', tons: 4, assignedTo: 'Morgan Blake', predecessors: '3.1', leadLagDays: 2, startDate: '2026-12-14', workDays: 6, contractStart: '2026-12-14', contractEnd: '2026-12-21', category: 'Sub Fab', percentDone: 0 }),
  task({ id: 'sch-260155-4', wbs: '3.4', level: 2, jobNumber: '260155', task: 'Field misc rails', tons: 5, assignedTo: 'Morgan Blake', predecessors: '3.2', leadLagDays: 0, startDate: '2027-01-04', workDays: 5, contractStart: '2027-01-04', contractEnd: '2027-01-08', category: 'Field - Misc', percentDone: 0 }),
];

const DEMO: ScheduleTask[] = [
  task({ id: 'sch-270101', wbs: '1', level: 1, jobNumber: '270101', task: '270101 River dock (example)', assignedTo: 'Riley Brooks', predecessors: '', leadLagDays: 0, startDate: '2026-11-16', workDays: 1, contractStart: '2026-11-16', contractEnd: '2027-02-05', category: 'Shop', percentDone: 0 }),
  task({ id: 'sch-270101-1', wbs: '1.1', level: 2, jobNumber: '270101', task: 'Dock drawings', assignedTo: 'Riley Brooks', predecessors: '', leadLagDays: 0, startDate: '2026-11-16', workDays: 6, contractStart: '2026-11-16', contractEnd: '2026-11-23', category: 'Drawings / Submittals', percentDone: 100 }),
  task({ id: 'sch-270101-2', wbs: '1.2', level: 2, jobNumber: '270101', task: 'Shop dock frames', tons: 16, assignedTo: 'Riley Brooks', predecessors: '1.1', leadLagDays: 0, startDate: '2026-11-24', workDays: 10, contractStart: '2026-11-24', contractEnd: '2026-12-07', category: 'Shop', percentDone: 60 }),
  task({ id: 'sch-270101-3', wbs: '1.3', level: 2, jobNumber: '270101', task: 'Deliver dock frames', tons: 16, assignedTo: 'Riley Brooks', predecessors: '1.2', leadLagDays: 0, startDate: '2026-12-08', workDays: 2, contractStart: '2026-12-08', contractEnd: '2026-12-09', category: 'Delivery', percentDone: 0, notes: 'Overdue sample for the filter.' }),
  task({ id: 'sch-270101-4', wbs: '1.4', level: 2, jobNumber: '270101', task: 'Set dock steel', tons: 16, assignedTo: 'Riley Brooks', predecessors: '1.3', leadLagDays: 0, startDate: '2026-12-10', workDays: 8, contractStart: '2026-12-10', contractEnd: '2026-12-21', category: 'Field - Structural', percentDone: 0 }),
  task({ id: 'sch-270104', wbs: '2', level: 1, jobNumber: '270104', task: '270104 South bay (example)', assignedTo: 'Riley Brooks', predecessors: '', leadLagDays: 0, startDate: '2026-12-07', workDays: 1, contractStart: '2026-12-07', contractEnd: '2027-01-29', category: 'Shop', percentDone: 0 }),
  task({ id: 'sch-270104-1', wbs: '2.1', level: 2, jobNumber: '270104', task: 'Bay submittals', assignedTo: 'Riley Brooks', predecessors: '', leadLagDays: 0, startDate: '2026-12-07', workDays: 5, contractStart: '2026-12-07', contractEnd: '2026-12-11', category: 'Drawings / Submittals', percentDone: 40 }),
  task({ id: 'sch-270104-2', wbs: '2.2', level: 2, jobNumber: '270104', task: 'Sub fab stairs', tons: 3, assignedTo: 'Riley Brooks', predecessors: '2.1', leadLagDays: 0, startDate: '2026-12-14', workDays: 7, contractStart: '2026-12-14', contractEnd: '2026-12-22', category: 'Sub Fab', percentDone: 0 }),
  task({ id: 'sch-270104-3', wbs: '2.3', level: 2, jobNumber: '270104', task: 'Field misc canopy', tons: 4, assignedTo: 'Riley Brooks', predecessors: '2.2', leadLagDays: 0, startDate: '2026-12-23', workDays: 4, contractStart: '2026-12-23', contractEnd: '2026-12-28', category: 'Field - Misc', percentDone: 0 }),
];

function ready(rows: ScheduleTask[]): ScheduleTask[] {
  const result = recalculateSchedule(rows, defaultHolidays());
  return result.ok ? result.tasks : rows;
}

export const SEED_SCHEDULE = ready(MULL);
export const DEMO_SCHEDULE = ready(DEMO);
export const SEED_HOLIDAYS = defaultHolidays();
