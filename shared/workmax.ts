export type WorkMaxTimeEntry = {
  workmaxId: string;
  employeeName: string;
  jobNumber: string;
  costCode: string;
  workDate: string;
  regularHours: number;
  overtimeHours: number;
  source: 'workmax';
};

export type WorkMaxTmTicket = {
  workmaxId: string;
  jobNumber: string;
  ticketDate: string;
  description: string;
  hours: number;
  status: string;
  source: 'workmax';
};

export type WorkMaxInjury = {
  workmaxId: string;
  jobNumber: string;
  occurredOn: string;
  employeeName: string;
  summary: string;
  source: 'workmax';
};

export type WorkMaxEmployee = {
  workmaxId: string;
  name: string;
  email: string;
  onboardingStatus: 'complete' | 'incomplete';
  source: 'workmax';
};

export type WorkMaxPull = {
  timeEntries: WorkMaxTimeEntry[];
  tmTickets: WorkMaxTmTicket[];
  injuries: WorkMaxInjury[];
  employees: WorkMaxEmployee[];
};

export interface WorkMaxAdapter {
  readonly name: string;
  pull(): Promise<WorkMaxPull>;
}

/** Sample data for the browser demo and for tests. Names are not real employees. */
export function sampleWorkMaxPull(): WorkMaxPull {
  return {
    timeEntries: [
      {
        workmaxId: 'wm-time-1001',
        employeeName: 'Marcus Hale',
        jobNumber: '260149',
        costCode: '05120',
        workDate: '2026-12-10',
        regularHours: 8,
        overtimeHours: 0,
        source: 'workmax',
      },
    ],
    tmTickets: [
      {
        workmaxId: 'wm-tm-1001',
        jobNumber: '260149',
        ticketDate: '2026-12-04',
        description: 'Example extra welding on the north bay',
        hours: 6,
        status: 'Open',
        source: 'workmax',
      },
    ],
    injuries: [
      {
        workmaxId: 'wm-inj-1001',
        jobNumber: '260152',
        occurredOn: '2026-11-02',
        employeeName: 'Alex Nguyen',
        summary: 'Example: reported a strain while landing a beam. No medical treatment in this sample.',
        source: 'workmax',
      },
    ],
    employees: [
      { workmaxId: 'wm-emp-1001', name: 'Alex Nguyen', email: 'alex.nguyen@example.com', onboardingStatus: 'incomplete', source: 'workmax' },
      { workmaxId: 'wm-emp-1002', name: 'Marcus Hale', email: 'marcus.hale@example.com', onboardingStatus: 'complete', source: 'workmax' },
    ],
  };
}

export class DemoWorkMaxAdapter implements WorkMaxAdapter {
  readonly name = 'demo';
  async pull(): Promise<WorkMaxPull> {
    return sampleWorkMaxPull();
  }
}

/** Live REST client. Public docs do not publish T&M, injury, or onboarding schemas, so this does not call the network. */
export class ApiWorkMaxAdapter implements WorkMaxAdapter {
  readonly name = 'api';
  constructor(private readonly configured: boolean) {}
  async pull(): Promise<WorkMaxPull> {
    if (!this.configured) throw new Error('WorkMax API is not configured.');
    throw new Error('WorkMax credentials are set, but the public docs do not include the time, T&M, or injury response schemas. Use the CSV import until AOD sends the OpenAPI file.');
  }
}

function cells(line: string): string[] {
  return line.split(',').map((part) => part.trim());
}

export function parseWorkMaxCsv(kind: 'time' | 'tm' | 'injury' | 'employee', text: string): WorkMaxPull {
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean).slice(1);
  const empty: WorkMaxPull = { timeEntries: [], tmTickets: [], injuries: [], employees: [] };
  if (kind === 'time') {
    empty.timeEntries = lines.map((line) => {
      const [workmaxId, employeeName, jobNumber, costCode, workDate, regularHours, overtimeHours] = cells(line);
      return { workmaxId, employeeName, jobNumber, costCode, workDate, regularHours: Number(regularHours) || 0, overtimeHours: Number(overtimeHours) || 0, source: 'workmax' as const };
    }).filter((row) => row.workmaxId && row.jobNumber);
  }
  if (kind === 'tm') {
    empty.tmTickets = lines.map((line) => {
      const [workmaxId, jobNumber, ticketDate, description, hours, status] = cells(line);
      return { workmaxId, jobNumber, ticketDate, description, hours: Number(hours) || 0, status: status || 'Open', source: 'workmax' as const };
    }).filter((row) => row.workmaxId);
  }
  if (kind === 'injury') {
    empty.injuries = lines.map((line) => {
      const [workmaxId, jobNumber, occurredOn, employeeName, summary] = cells(line);
      return { workmaxId, jobNumber, occurredOn, employeeName, summary, source: 'workmax' as const };
    }).filter((row) => row.workmaxId);
  }
  if (kind === 'employee') {
    empty.employees = lines.map((line) => {
      const [workmaxId, name, email, onboardingStatus] = cells(line);
      return { workmaxId, name, email, onboardingStatus: onboardingStatus === 'incomplete' ? 'incomplete' as const : 'complete' as const, source: 'workmax' as const };
    }).filter((row) => row.workmaxId);
  }
  return empty;
}

export class CsvWorkMaxAdapter implements WorkMaxAdapter {
  readonly name = 'csv';
  constructor(
    private readonly kind: 'time' | 'tm' | 'injury' | 'employee',
    private readonly text: string,
  ) {}
  async pull(): Promise<WorkMaxPull> {
    return parseWorkMaxCsv(this.kind, this.text);
  }
}

export function mergeById<T extends { workmaxId: string }>(existing: T[], incoming: T[]): T[] {
  const map = new Map(existing.map((item) => [item.workmaxId, item]));
  for (const item of incoming) map.set(item.workmaxId, { ...map.get(item.workmaxId), ...item });
  return [...map.values()];
}

export function canSeeTm(view: string): boolean {
  return view === 'admin' || view === 'fieldSuperintendent' || view === 'projectManager';
}

export function canSeeInjury(view: string): boolean {
  return view === 'admin' || view === 'fieldSuperintendent' || view === 'safetyCoordinator';
}

export function canSeeOnboarding(view: string): boolean {
  return view === 'admin' || view === 'safetyCoordinator';
}
