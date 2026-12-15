export type Role = 'worker' | 'foreman' | 'admin' | 'shop' | 'pm';

export type WeekStatus = 'draft' | 'submitted' | 'approved' | 'rejected';

export type User = {
  id: string;
  email: string;
  name: string;
  role: Role;
  phone: string;
  title: string;
  department: string;
  /** Assigned by an admin. Avery holds this in the demo. */
  safetyCoordinator?: boolean;
  /** Assigned by an admin. Morgan Blake holds this in the demo. */
  fieldSuperintendent?: boolean;
  /** Assigned by an admin. Jordan Reyes holds this in the demo. */
  projectManager?: boolean;
  companyId?: string;
};

export type HoursLine = {
  workerName: string;
  workerId?: string | null;
  jobNumber: string;
  jobName?: string;
  costCode?: string;
  workDate: string;
  regularHours: number;
  overtimeHours: number;
  notes?: string;
};

export type TimesheetLine = {
  id: string;
  workerId: string | null;
  workerName: string;
  jobNumber: string;
  jobName: string;
  costCode: string;
  workDate: string;
  regularHours: number;
  overtimeHours: number;
  notes: string;
};

export type TimesheetWeek = {
  id: string;
  foremanId: string;
  foremanName: string;
  weekStart: string;
  status: WeekStatus;
  reviewNote: string;
  submittedAt: string | null;
  reviewedAt: string | null;
  lines: TimesheetLine[];
  totals: { regular: number; overtime: number };
};

export type ExportRow = {
  week_start: string;
  work_date: string;
  foreman: string;
  worker: string;
  job_number: string;
  job_name: string;
  cost_code: string;
  regular_hours: number;
  overtime_hours: number;
  notes: string;
  status: string;
};
