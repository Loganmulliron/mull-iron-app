import { JOB_BUDGETS } from '../content/jobBudgetSeed';
import { SEED_CERTS } from '../content/complianceSeed';
import { SEED_JHAS } from '../content/fieldOpsSeed';
import { SEED_NONCONFORMANCES } from '../content/nonconformanceSeed';
import { SEED_USERS } from '../content/publicSeed';
import { SEED_WEEKS } from '../content/timesheetSeed';
import { certLabel, daysUntil } from './compliance';
import { byPerson, countableLines, jobSnapshot, usedHours } from './jobHours';
import { holds, type ViewRole } from './roles';
import { reportQueryFromQuestion, type ReportQuery } from './reports';
import { canSeeDeliveries, inThisWeek } from './shop';
import { canSeeInjury, canSeeTm, type WorkMaxInjury, type WorkMaxTimeEntry, type WorkMaxTmTicket } from './workmax';
import { SEED_SHIPMENTS } from '../content/fieldOpsSeed';
import { statusLabel } from './fieldOps';
import { localISODate, mondayOf, shiftWeek } from './timesheet';

export type AssistantLink = { label: string; href: string };

export type AssistantAnswer = { answer: string; links: AssistantLink[]; report: ReportQuery | null };

function addDays(iso: string, days: number): string {
  const [year, month, day] = iso.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  date.setDate(date.getDate() + days);
  return localISODate(date);
}

/** Demo intent matcher. The hosted assistant uses the model instead. */
export function answerDemoQuestion(
  question: string,
  userId: string,
  today = localISODate(new Date()),
  view?: ViewRole,
  workmax: { time?: WorkMaxTimeEntry[]; tm?: WorkMaxTmTicket[]; injuries?: WorkMaxInjury[] } = {},
  assistantName = 'Ask Mull Iron',
  shipments: { jobNumber: string; loadNumber: string; shipDate: string; status: string; pieces: string }[] = SEED_SHIPMENTS,
): AssistantAnswer {
  const user = SEED_USERS.find((item) => item.id === userId);
  const report = reportQueryFromQuestion(question, today);
  const text = question.toLowerCase();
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
  const job = text.match(/26\d{4}/)?.[0];
  const mine = JOB_BUDGETS.filter((budget) => !user || user.role === 'admin' || user.fieldSuperintendent || budget.pmUserId === userId);

  if (report?.kind === 'tm') {
    if (view && !canSeeTm(view)) return { answer: 'T&M tickets are for the project manager, field superintendent, and admin.', links: [], report: null };
    const tickets = (workmax.tm ?? []).filter((row) => !job || row.jobNumber === job);
    const list = tickets.map((row) => `${row.ticketDate} job ${row.jobNumber}: ${row.description} (${row.hours} hours, ${row.status})`).join('; ') || 'none synced';
    return { answer: `T&M tickets from WorkMax: ${list}.`, links: [{ label: 'Job hours', href: job ? `/hours/${job}` : '/hours' }], report };
  }

  if (report?.kind === 'injury') {
    if (view && !canSeeInjury(view)) return { answer: 'Injury statements are for the safety coordinator, field superintendent, and admin.', links: [], report: null };
    const list = (workmax.injuries ?? []).map((row) => `${row.occurredOn} job ${row.jobNumber}: ${row.summary}`).join('; ') || 'none synced';
    return { answer: `Injury statements from WorkMax: ${list}.`, links: [{ label: 'Near misses', href: '/near-miss' }], report };
  }

  if (job && /last week/.test(text)) {
    const start = shiftWeek(mondayOf(today), -1);
    const end = addDays(start, 6);
    const hours = usedHours(lines, job, start, end);
    const people = byPerson(lines, job, start, end);
    const who = people.map((person) => `${person.name} ${person.hours}`).join(', ') || 'no one';
    return {
      answer: `${hours} hours were turned in on job ${job} last week (${start} to ${end}): ${who}. Draft weeks are not included.`,
      links: [{ label: `Job ${job} hours`, href: `/hours/${job}` }],
      report,
    };
  }

  if (job && /hour/.test(text)) {
    const budget = JOB_BUDGETS.find((item) => item.jobNumber === job);
    if (!budget) return { answer: `Job ${job} is not an active job in this demo.`, links: [], report: null };
    if (view === 'projectManager' && budget.pmUserId !== userId) {
      return { answer: `Job ${job} is not assigned to you.`, links: [], report: null };
    }
    if (view === 'safetyCoordinator') {
      return { answer: 'Job hours are not on the safety coordinator view.', links: [], report: null };
    }
    const snap = jobSnapshot(budget, lines);
    return {
      answer: `Job ${job} ${budget.jobName} has ${snap.used} hours used to date. ${snap.allotted} are allotted (${budget.fieldHours} field, ${budget.shopHours} shop), ${snap.remaining} remaining, ${snap.percent}% used. Counted from submitted and approved timesheets.`,
      links: [{ label: `Job ${job} hours`, href: `/hours/${job}` }],
      report,
    };
  }

  if (/timesheet|foreman/.test(text) && /didn|missing|turn/.test(text)) {
    const yesterday = addDays(today, -1);
    const foremen = SEED_USERS.filter((person) => person.role === 'foreman');
    const missing = foremen.filter(
      (foreman) => !lines.some((line) => line.foremanId === foreman.id && line.workDate === yesterday),
    );
    const names = missing.map((person) => person.name).join(' and ') || 'no one';
    const photo = SEED_JHAS.find((jha) => jha.source === 'photo');
    return {
      answer: `For ${yesterday}, ${names} did not have a submitted or approved timesheet. Drafts do not count as turned in. A photo of a completed JHA counts for that job and date${photo ? `. Job ${photo.jobNumber} has a photo proof dated ${photo.jhaDate}` : ''}.`,
      links: [{ label: 'JHAs', href: '/jha' }],
      report,
    };
  }

  if (report?.kind === 'daily-compliance') {
    const photo = SEED_JHAS.find((jha) => jha.source === 'photo');
    return {
      answer: `Daily compliance looks at timesheets, toolbox talks, daily reports, and JHAs. A submitted JHA photo counts as a completed JHA for that job and date${photo ? `. Job ${photo.jobNumber} already has photo proof for ${photo.jhaDate}` : ''}.`,
      links: [{ label: 'JHAs', href: '/jha' }],
      report,
    };
  }

  if (/cpr|expir/.test(text)) {
    const windowDays = /90/.test(text) ? 90 : /30/.test(text) ? 30 : 60;
    const hits = SEED_CERTS.filter((cert) => cert.type === 'cpr' && daysUntil(cert.expiresOn, today) <= windowDays);
    const list = hits.map((cert) => `${cert.personName} expires ${cert.expiresOn}`).join('; ') || 'no one';
    return {
      answer: `CPR / First Aid / AED within ${windowDays} days: ${list}.`,
      links: [{ label: 'Expiring certifications', href: '/certifications' }],
      report,
    };
  }

  if (/shipping this week|what'?s shipping/.test(text)) {
    if (view && !canSeeDeliveries(view)) return { answer: 'Shop deliveries are not on your role.', links: [], report: null };
    const rows = shipments.filter((load) => inThisWeek(load.shipDate, today));
    const list = rows.map((load) => `${load.shipDate} job ${load.jobNumber} ${load.loadNumber} ${'trailer' in load ? String((load as { trailer?: string }).trailer ?? '') : ''} ${'truckType' in load ? String((load as { truckType?: string }).truckType ?? '') : ''} ${'shipper' in load ? String((load as { shipper?: string }).shipper ?? '') : ''} ${'pmName' in load ? String((load as { pmName?: string }).pmName ?? '') : ''} (${statusLabel(load.status)})`).join('; ') || 'nothing this week';
    return { answer: `Shipping this week: ${list}.`, links: [{ label: 'Deliveries', href: '/shop/deliveries' }], report };
  }

  if (/wind|weather/.test(text)) {
    return {
      answer: 'Wind flags use the same 20 mph caution and 30 mph stop limits as All jobs weather. The rain chance beside the wind is that day’s precipitation probability from the same Open-Meteo forecast. Open All jobs weather for tomorrow’s gusts and rain. This demo answer does not invent a wind speed or a rain percentage.',
      links: [{ label: 'All jobs weather', href: '/weather' }],
      report,
    };
  }

  if (/nonconformance/.test(text)) {
    const rows = SEED_NONCONFORMANCES.filter((item) => mine.some((job) => job.jobNumber === item.jobNumber));
    const list = rows.map((item) => `job ${item.jobNumber}: ${item.description}`).join(' ') || 'none open on your jobs';
    return {
      answer: `Open nonconformances on your jobs: ${list}. Notifying the project manager is still marked coming later.`,
      links: [{ label: 'Nonconformances', href: '/nonconformances' }],
      report: null,
    };
  }

  if (user && !holds(user, 'admin') && !holds(user, 'fieldSuperintendent') && !holds(user, 'projectManager') && !holds(user, 'safetyCoordinator')) {
    return { answer: `${assistantName} is for the field superintendent, project manager, safety coordinator, and admin.`, links: [], report: null };
  }

  return {
    answer: 'Try a job number, last week, missing timesheets, CPR expirations, wind, or open nonconformances. Demo answers read the sample data only.',
    links: [{ label: 'Job hours', href: '/hours' }],
    report,
  };
}
