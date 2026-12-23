import { JOB_BUDGETS } from '../content/jobBudgetSeed';
import { SEED_CERTS } from '../content/complianceSeed';
import { SEED_CREW, SEED_JHAS, SEED_SHIPMENTS } from '../content/fieldOpsSeed';
import { SEED_USERS } from '../content/publicSeed';
import { SEED_WEEKS } from '../content/timesheetSeed';
import { certLabel, daysUntil } from './compliance';
import { byPerson, countableLines, jobSnapshot, usedHours } from './jobHours';
import { composeReport, type HoursJob, type ReportQuery } from './reports';
import { SEED_NONCONFORMANCES } from '../content/nonconformanceSeed';
import type { WorkMaxInjury, WorkMaxTimeEntry, WorkMaxTmTicket } from './workmax';
import type { ViewRole } from './roles';
import { localISODate } from './timesheet';

export function demoReport(
  query: ReportQuery,
  userId: string,
  view: ViewRole,
  weather: { jobNumber: string; jobName: string; line: string }[] = [],
  workmax: { time?: WorkMaxTimeEntry[]; tm?: WorkMaxTmTicket[]; injuries?: WorkMaxInjury[]; ncrs?: { jobNumber: string; description: string; reportedAt: string; reportedBy: string; closedAt?: string | null; occurredIn?: string; correctiveAction?: string; improvementNote?: string }[] } = {},
  shipments: { jobNumber: string; loadNumber: string; shipDate: string; status: string; pieces: string }[] = SEED_SHIPMENTS,
) {
  const user = SEED_USERS.find((item) => item.id === userId);
  const today = localISODate(new Date());
  const lines = [
    ...countableLines(SEED_WEEKS),
    ...(workmax.time ?? []).map((row) => ({
      jobNumber: row.jobNumber,
      workerName: row.employeeName,
      workDate: row.workDate,
      regularHours: row.regularHours,
      overtimeHours: row.overtimeHours,
      foremanId: '',
    })),
  ];
  const jobs: HoursJob[] = JOB_BUDGETS.map((budget) => {
    const snap = jobSnapshot(budget, lines, query.from, query.to);
    return { ...snap, pmUserId: budget.pmUserId };
  });
  const people = JOB_BUDGETS.flatMap((budget) =>
    byPerson(lines, budget.jobNumber, query.from, query.to).map((row) => ({ jobNumber: budget.jobNumber, name: row.name, hours: row.hours })),
  );
  const date = query.from ?? today;
  const foremen = SEED_USERS.filter((person) => person.role === 'foreman');
  const compliance = foremen.map((foreman) => ({
    name: foreman.name,
    timesheet: lines.some((line) => line.foremanId === foreman.id && line.workDate === date),
    toolbox: false,
    daily: false,
    jha: SEED_JHAS.some((jha) => jha.jhaDate === date && SEED_CREW.some((row) => row.userId === foreman.id && row.jobNumber === jha.jobNumber)),
  }));
  const windowDays = query.days ?? 60;
  const certs = SEED_CERTS.filter((cert) => daysUntil(cert.expiresOn, today) <= windowDays).map((cert) => ({
    person: cert.personName,
    label: certLabel(cert.type, cert.otherLabel),
    expires: cert.expiresOn,
    days: daysUntil(cert.expiresOn, today),
  }));
  return composeReport(query, {
    view,
    userId,
    requesterName: user?.name ?? 'Mull Iron',
    generatedAt: new Date().toISOString(),
    jobs,
    people,
    foremanJobs: SEED_CREW.filter((row) => row.userId === userId).map((row) => row.jobNumber),
    compliance,
    certs,
    weather: weather.length ? weather : jobs.map((job) => ({ jobNumber: job.jobNumber, jobName: job.jobName, line: 'Live speeds are on All jobs weather. Caution 20 mph, stop 30 mph. Rain —' })),
    tm: workmax.tm ?? [],
    injuries: workmax.injuries ?? [],
    ncrs: workmax.ncrs ?? SEED_NONCONFORMANCES,
    shipments,
  });
}

export function demoRangeUsed(jobNumber: string, from?: string, to?: string): number {
  return usedHours(countableLines(SEED_WEEKS), jobNumber, from, to);
}
