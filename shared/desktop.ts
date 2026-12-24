import { daysUntil } from './compliance';
import { byPerson, byWeek, jobSnapshot, type HourLine, type JobBudget } from './jobHours';
import { canSeeDeliveries } from './shop';
import type { ViewRole } from './roles';
import { canSeeInjury, canSeeTm } from './workmax';

export const DESKTOP_BREAKPOINT = 1024;

export function isOfficeView(view: ViewRole): boolean {
  return view === 'admin' || view === 'fieldSuperintendent' || view === 'projectManager' || view === 'safetyCoordinator';
}

export function canSeeCertKpi(view: ViewRole): boolean {
  return view === 'admin' || view === 'safetyCoordinator';
}

export function canAssignPeople(view: ViewRole): boolean {
  return view === 'admin';
}

export function canResetPin(view: ViewRole): boolean {
  return view === 'admin';
}

export function canCloseNcrs(view: ViewRole): boolean {
  return view === 'admin' || view === 'fieldSuperintendent' || view === 'projectManager';
}

export type DesktopNavItem = { id: string; label: string; href: string };

export function desktopNav(view: ViewRole): DesktopNavItem[] {
  if (view === 'worker' || view === 'shop') {
    const items: DesktopNavItem[] = [
      { id: 'home', label: 'Home', href: '/' },
      { id: 'safety', label: 'Safety', href: '/safety' },
      { id: 'timesheets', label: 'Timesheets', href: '/timesheets' },
      { id: 'toolbox', label: 'Toolbox talks', href: '/toolbox' },
      { id: 'jha', label: 'JHAs', href: '/jha' },
      { id: 'near', label: 'Near miss', href: '/near-miss' },
      { id: 'ncr', label: 'Nonconformance', href: '/nonconformances' },
      { id: 'certs', label: 'Certifications', href: '/certifications' },
      { id: 'contacts', label: 'Contacts', href: '/contacts' },
    ];
    if (view === 'shop') {
      items.unshift({ id: 'shop', label: 'Shop', href: '/shop' });
      items.push({ id: 'shipping', label: 'Shipping', href: '/shipping' });
    }
    return items;
  }
  if (view === 'foreman') {
    return [
      { id: 'home', label: 'Home', href: '/' },
      { id: 'schedule', label: 'Schedule', href: '/schedule' },
      { id: 'hours', label: 'Job hours', href: '/hours' },
      { id: 'timesheets', label: 'Timesheets', href: '/timesheets' },
      { id: 'toolbox', label: 'Toolbox talks', href: '/toolbox' },
      { id: 'daily', label: 'Daily report', href: '/daily' },
      { id: 'inspections', label: 'Inspections', href: '/inspections' },
      { id: 'jha', label: 'JHAs', href: '/jha' },
      { id: 'near', label: 'Near miss', href: '/near-miss' },
      { id: 'ncr', label: 'Nonconformance', href: '/nonconformances' },
      { id: 'safety', label: 'Safety', href: '/safety' },
      { id: 'shop', label: 'Shop', href: '/shop' },
    ];
  }
  const items: DesktopNavItem[] = [{ id: 'home', label: 'Dashboard', href: '/' }];
  if (view === 'admin' || view === 'projectManager' || view === 'fieldSuperintendent') items.push({ id: 'schedule', label: 'Schedule', href: '/schedule' });
  if (canSeeDeliveries(view) && view !== 'safetyCoordinator') items.push({ id: 'shop', label: 'Shop', href: '/shop' });
  if (view !== 'safetyCoordinator') items.push({ id: 'hours', label: 'Job hours', href: '/hours' });
  if (view === 'admin' || view === 'projectManager' || view === 'fieldSuperintendent') {
    items.push({ id: 'ncr', label: 'Nonconformances', href: '/nonconformances' });
  }
  if (view === 'admin' || view === 'safetyCoordinator' || view === 'fieldSuperintendent') {
    items.push({ id: 'jha', label: 'JHAs', href: '/jha' });
    items.push({ id: 'toolbox', label: 'Toolbox talks', href: '/toolbox' });
  }
  if (view === 'projectManager') items.push({ id: 'jha', label: 'JHAs', href: '/jha' });
  if (view === 'admin' || view === 'safetyCoordinator') items.push({ id: 'certs', label: 'Certifications', href: '/certifications' });
  if (view === 'admin' || view === 'fieldSuperintendent') items.push({ id: 'weather', label: 'Weather', href: '/weather' });
  if (view === 'admin' || view === 'projectManager') items.push({ id: 'shipping', label: 'Shipping', href: '/shipping' });
  if (view === 'admin' || view === 'projectManager' || view === 'fieldSuperintendent') {
    items.push({ id: 'daily', label: 'Daily reports', href: '/daily' });
  }
  if (view === 'admin' || view === 'safetyCoordinator' || view === 'fieldSuperintendent') {
    items.push({ id: 'near', label: 'Near misses', href: '/near-miss' });
  }
  if (view === 'admin' || view === 'projectManager' || view === 'fieldSuperintendent' || view === 'safetyCoordinator') {
    items.push({ id: 'lift', label: 'Lift plans', href: '/lift-plans' });
  }
  if (view === 'admin') items.push({ id: 'import', label: 'Import', href: '/import' });
  if (view === 'admin') items.push({ id: 'admin', label: 'Admin', href: '/admin' });
  return items;
}

export function jobsForOffice(view: ViewRole, userId: string, budgets: JobBudget[]): JobBudget[] {
  if (view === 'projectManager') return budgets.filter((job) => job.pmUserId === userId);
  if (view === 'admin' || view === 'fieldSuperintendent' || view === 'safetyCoordinator') return budgets;
  return [];
}

export type OfficeJob = {
  jobNumber: string;
  jobName: string;
  pmUserId: string | null;
  pmName: string;
  allotted: number;
  used: number;
  remaining: number;
  percent: number;
  level: 'ok' | 'amber' | 'red';
  wind: string;
  windLevel: '' | 'ok' | 'caution' | 'stop';
  rainChance?: number | null;
  openNcrs: number;
  lastDaily: string | null;
  tmCount: number;
};

export type OfficeActivity = { id: string; at: string; jobNumber: string; label: string };

export type OfficeKpis = {
  activeJobs: number;
  atOrAbove90: number;
  openNcrs: number;
  jhaMissingToday: number;
  toolboxMissingToday: number;
  certsExpiring30: number | null;
  windAlerts: number;
};

export type OfficeNcr = { id: string; jobNumber: string; description: string; reportedAt: string; reportedBy: string; closedAt?: string | null; occurredIn?: string; correctiveAction?: string; improvementNote?: string };
export type OfficeDaily = { id: string; jobNumber: string; reportDate: string; foremanName: string; workCompleted: string; photoCount: number };
export type OfficeJha = { id: string; jobNumber: string; jhaDate: string; title: string; source: string };
export type OfficeTalk = { id: string; jobNumber: string; talkDate: string; topic: string };
export type OfficeCert = { personName: string; expiresOn: string };
export type OfficeTm = { jobNumber: string; ticketDate?: string; description?: string; hours?: number; status?: string };
export type OfficeWind = { jobNumber: string; level: '' | 'ok' | 'caution' | 'stop'; line: string };

export type OfficeBoardInput = {
  today: string;
  view: ViewRole;
  userId: string;
  people: { id: string; name: string }[];
  budgets: JobBudget[];
  lines: HourLine[];
  ncrs: OfficeNcr[];
  dailies: OfficeDaily[];
  jhas: OfficeJha[];
  talks: OfficeTalk[];
  certs: OfficeCert[];
  tm: OfficeTm[];
  wind?: OfficeWind[];
  injuries?: { jobNumber: string; occurredOn: string; employeeName: string; summary: string }[];
  nearMisses?: { id: string; jobNumber: string; whatHappened: string }[];
  shipments?: { id: string; jobNumber: string; loadNumber: string; pieces: string; status: string }[];
  showNear?: boolean;
};

export type OfficeBoard = {
  kpis: OfficeKpis;
  jobs: OfficeJob[];
  activity: OfficeActivity[];
  alerts: { id: string; text: string }[];
};

function nameOf(people: { id: string; name: string }[], id: string | null): string {
  if (!id) return '—';
  return people.find((person) => person.id === id)?.name ?? '—';
}

export function composeOfficeBoard(input: OfficeBoardInput): OfficeBoard {
  const budgets = jobsForOffice(input.view, input.userId, input.budgets);
  const allowed = new Set(budgets.map((job) => job.jobNumber));
  const showTm = canSeeTm(input.view);
  const jobs: OfficeJob[] = budgets.map((budget) => {
    const snap = jobSnapshot(budget, input.lines);
    const wind = (input.wind ?? []).find((item) => item.jobNumber === budget.jobNumber);
    const dailies = input.dailies.filter((row) => row.jobNumber === budget.jobNumber).sort((a, b) => b.reportDate.localeCompare(a.reportDate));
    return {
      jobNumber: snap.jobNumber,
      jobName: snap.jobName,
      pmUserId: budget.pmUserId,
      pmName: nameOf(input.people, budget.pmUserId),
      allotted: snap.allotted,
      used: snap.used,
      remaining: snap.remaining,
      percent: snap.percent,
      level: snap.level,
      wind: wind?.line || '—',
      windLevel: wind?.level || '',
      openNcrs: input.ncrs.filter((row) => row.jobNumber === budget.jobNumber && !row.closedAt).length,
      lastDaily: dailies[0]?.reportDate ?? null,
      tmCount: showTm ? input.tm.filter((row) => row.jobNumber === budget.jobNumber).length : 0,
    };
  });
  const kpis: OfficeKpis = {
    activeJobs: jobs.length,
    atOrAbove90: jobs.filter((job) => job.percent >= 90).length,
    openNcrs: jobs.reduce((sum, job) => sum + job.openNcrs, 0),
    jhaMissingToday: jobs.filter((job) => !input.jhas.some((row) => row.jobNumber === job.jobNumber && row.jhaDate === input.today)).length,
    toolboxMissingToday: jobs.filter((job) => !input.talks.some((row) => row.jobNumber === job.jobNumber && row.talkDate === input.today)).length,
    certsExpiring30: canSeeCertKpi(input.view) ? input.certs.filter((cert) => daysUntil(cert.expiresOn, input.today) <= 30).length : null,
    windAlerts: jobs.filter((job) => job.windLevel === 'caution' || job.windLevel === 'stop').length,
  };
  const activity: OfficeActivity[] = [
    ...input.ncrs.filter((row) => allowed.has(row.jobNumber)).map((row) => ({ id: `ncr-${row.id}`, at: row.reportedAt, jobNumber: row.jobNumber, label: `Nonconformance: ${row.description}` })),
    ...input.dailies.filter((row) => allowed.has(row.jobNumber)).map((row) => ({ id: `daily-${row.id}`, at: row.reportDate, jobNumber: row.jobNumber, label: `Daily report by ${row.foremanName}` })),
    ...input.jhas.filter((row) => allowed.has(row.jobNumber)).map((row) => ({ id: `jha-${row.id}`, at: row.jhaDate, jobNumber: row.jobNumber, label: `JHA: ${row.title}` })),
    ...input.talks.filter((row) => allowed.has(row.jobNumber)).map((row) => ({ id: `talk-${row.id}`, at: row.talkDate, jobNumber: row.jobNumber, label: `Toolbox: ${row.topic}` })),
  ]
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 8);
  const alerts = jobs
    .filter((job) => job.percent >= 90)
    .map((job) => ({ id: `hours-${job.jobNumber}`, text: `Job ${job.jobNumber} is at ${job.percent}% of allotted hours.` }));
  return { kpis, jobs, activity, alerts };
}

export type SortKey = 'jobNumber' | 'jobName' | 'pmName' | 'allotted' | 'used' | 'remaining' | 'percent' | 'openNcrs' | 'tmCount' | 'lastDaily' | 'wind';

export function sortOfficeJobs(rows: OfficeJob[], key: SortKey, dir: 'asc' | 'desc'): OfficeJob[] {
  const sign = dir === 'asc' ? 1 : -1;
  return [...rows].sort((a, b) => {
    const left = a[key] ?? '';
    const right = b[key] ?? '';
    if (typeof left === 'number' && typeof right === 'number') return (left - right) * sign;
    return String(left).localeCompare(String(right)) * sign;
  });
}

export function filterOfficeJobs(rows: OfficeJob[], text: string): OfficeJob[] {
  const query = text.trim().toLowerCase();
  if (!query) return rows;
  return rows.filter((row) => `${row.jobNumber} ${row.jobName} ${row.pmName}`.toLowerCase().includes(query));
}

export function officeJobDetail(input: OfficeBoardInput, jobNumber: string) {
  const board = composeOfficeBoard(input);
  const job = board.jobs.find((row) => row.jobNumber === jobNumber);
  if (!job) return null;
  const showInjury = canSeeInjury(input.view);
  const showTm = canSeeTm(input.view);
  return {
    job,
    weeks: byWeek(input.lines, jobNumber),
    people: byPerson(input.lines, jobNumber),
    jhas: input.jhas.filter((row) => row.jobNumber === jobNumber),
    talks: input.talks.filter((row) => row.jobNumber === jobNumber),
    ncrs: input.ncrs.filter((row) => row.jobNumber === jobNumber),
    dailies: input.dailies.filter((row) => row.jobNumber === jobNumber),
    tickets: showTm ? input.tm.filter((row) => row.jobNumber === jobNumber) : [],
    injuries: showInjury ? (input.injuries ?? []).filter((row) => row.jobNumber === jobNumber) : [],
    nearMisses: input.showNear ? (input.nearMisses ?? []).filter((row) => row.jobNumber === jobNumber) : [],
    shipments: (input.shipments ?? []).filter((row) => row.jobNumber === jobNumber),
    showInjury,
    showNear: input.showNear === true,
    showTm,
  };
}
