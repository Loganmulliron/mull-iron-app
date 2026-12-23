import type { PermissionSet } from './permissions';
import { allows } from './permissions';
import { isOverdue, setScheduleHidden, type ScheduleTask } from './schedule';
import type { ViewRole } from './roles';

export type AssistantLink = { label: string; href: string };

export type AssistantAction = {
  id: string;
  kind: 'delivery-status' | 'schedule-percent' | 'schedule-hide';
  summary: string;
  payload: Record<string, string>;
};

export type AssistantReply = {
  answer: string;
  links: AssistantLink[];
  action: AssistantAction | null;
  refused: boolean;
};

export type AssistantDelivery = {
  id: string;
  jobNumber: string;
  loadNumber: string;
  shipDate: string;
  status: string;
  pieces?: string;
};

export type AssistantSnapshot = {
  companyId: string;
  companyName: string;
  assistantName: string;
  view: ViewRole;
  userId: string;
  permissions: PermissionSet;
  jobs: string[];
  deliveries: AssistantDelivery[];
  schedule: ScheduleTask[];
  jhas: { jobNumber: string; jhaDate: string; title: string }[];
  talks: { jobNumber: string; talkDate: string; topic: string }[];
  dailies: { jobNumber: string; reportDate: string; foremanName?: string }[];
  nonconformances: { jobNumber: string; description: string; occurredIn?: string; correctiveAction?: string; improvementNote?: string }[];
  certs: { personName: string; name: string; expiresOn: string }[];
  weatherOn: boolean;
  today: string;
  instructions?: string;
};

const RESTRICTED = 'Your role does not have access to that. I can only answer from the jobs and screens your permissions allow.';

function jobInText(text: string): string {
  return text.match(/\b(26\d{4}|27\d{4})\b/)?.[0] ?? '';
}

function inJobs(snapshot: AssistantSnapshot, jobNumber: string): boolean {
  return snapshot.jobs.includes(jobNumber);
}

function weekEnd(today: string): string {
  const [year, month, day] = today.split('-').map(Number);
  const date = new Date(year, month - 1, day + 6);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function refuse(answer = RESTRICTED): AssistantReply {
  return { answer, links: [], action: null, refused: true };
}

function ok(answer: string, links: AssistantLink[] = [], action: AssistantAction | null = null): AssistantReply {
  return { answer, links, action, refused: false };
}

function canSeeCertAlerts(snapshot: AssistantSnapshot): boolean {
  return snapshot.view === 'admin' || snapshot.view === 'safetyCoordinator';
}

function canSeeWeather(snapshot: AssistantSnapshot): boolean {
  if (!snapshot.weatherOn) return false;
  if (allows(snapshot.permissions.weather, 'view')) return true;
  return (snapshot.view === 'worker' || snapshot.view === 'foreman') && allows(snapshot.permissions.safety, 'view');
}

export function quickPrompts(snapshot: Pick<AssistantSnapshot, 'view' | 'permissions'>): string[] {
  if (snapshot.view === 'worker') {
    return ["Today's JHA & safety checklist", 'Jobsite weather & rain/wind', 'Which jobs am I on?'];
  }
  if (snapshot.view === 'shop') {
    return ['What deliveries are due this week?', 'Mark 260149 Load 1 Ready to Ship', 'What is still in fabrication?'];
  }
  if (snapshot.view === 'foreman') {
    return ["Today's JHA & safety checklist", 'Jobsite weather & rain/wind', 'What is on my job schedule?'];
  }
  const prompts = ["What's overdue on the Gantt?", 'What deliveries are due this week?', 'Total tons in Shop?'];
  if (allows(snapshot.permissions.deliveries, 'edit')) prompts.push('Mark 260149 Load 1 Ready to Ship');
  return prompts;
}

function findLoad(snapshot: AssistantSnapshot, text: string): AssistantDelivery | null {
  const job = jobInText(text);
  const loads = snapshot.deliveries.filter((row) => (!job || row.jobNumber === job) && inJobs(snapshot, row.jobNumber));
  const named = text.match(/load\s+([a-z0-9][a-z0-9.\- ]*)/i)?.[1]?.trim().toLowerCase();
  if (named && named !== '1') {
    const hit = loads.find((row) => row.loadNumber.toLowerCase() === named || row.loadNumber.toLowerCase().includes(named));
    if (hit) return hit;
  }
  if (/load\s*1\b/.test(text) || named === '1') return loads[0] ?? null;
  return loads.find((row) => text.includes(row.loadNumber.toLowerCase())) ?? null;
}

export function proposeAction(question: string, snapshot: AssistantSnapshot, id = `act-${Date.now()}`): AssistantAction | null {
  const text = question.toLowerCase();
  if (/ready to ship|mark .* load/.test(text) && allows(snapshot.permissions.deliveries, 'edit')) {
    const load = findLoad(snapshot, text);
    if (!load) return null;
    return {
      id,
      kind: 'delivery-status',
      summary: `Mark Job ${load.jobNumber} Load ${load.loadNumber} as Ready to Ship`,
      payload: { shipmentId: load.id, jobNumber: load.jobNumber, loadNumber: load.loadNumber, status: 'Ready to Ship' },
    };
  }
  if (/100\s*%|percent done|set .* drawings/.test(text) && allows(snapshot.permissions.schedule, 'edit')) {
    const job = jobInText(text);
    const task = snapshot.schedule.find((row) => row.level === 2 && inJobs(snapshot, row.jobNumber) && (!job || row.jobNumber === job) && (/tower drawings/.test(text) ? /tower drawings/i.test(row.task) : text.includes(row.task.toLowerCase())));
    if (!task) return null;
    return {
      id,
      kind: 'schedule-percent',
      summary: `Set ${task.task} on job ${task.jobNumber} to 100% done`,
      payload: { taskId: task.id, jobNumber: task.jobNumber, percentDone: '100' },
    };
  }
  if (/\bhide\b/.test(text) && allows(snapshot.permissions.schedule, 'edit')) {
    const job = jobInText(text);
    const row = snapshot.schedule.find((task) => task.level === 1 && task.jobNumber === job && inJobs(snapshot, task.jobNumber) && !task.hidden);
    if (!row) return null;
    return {
      id,
      kind: 'schedule-hide',
      summary: `Hide Job ${row.jobNumber} on the Gantt`,
      payload: { taskId: row.id, jobNumber: row.jobNumber },
    };
  }
  return null;
}

export function validateAction(action: AssistantAction, snapshot: AssistantSnapshot): AssistantAction | null {
  if (action.kind === 'delivery-status') {
    if (!allows(snapshot.permissions.deliveries, 'edit')) return null;
    const load = snapshot.deliveries.find((row) => row.id === action.payload.shipmentId && inJobs(snapshot, row.jobNumber));
    if (!load) return null;
    return { ...action, payload: { ...action.payload, jobNumber: load.jobNumber, loadNumber: load.loadNumber, status: 'Ready to Ship' } };
  }
  if (action.kind === 'schedule-percent' || action.kind === 'schedule-hide') {
    if (!allows(snapshot.permissions.schedule, 'edit')) return null;
    const task = snapshot.schedule.find((row) => row.id === action.payload.taskId && inJobs(snapshot, row.jobNumber));
    if (!task) return null;
    return action;
  }
  return null;
}

export function applyAssistantAction(
  action: AssistantAction,
  state: { deliveries: AssistantDelivery[]; schedule: ScheduleTask[] },
): { deliveries: AssistantDelivery[]; schedule: ScheduleTask[] } {
  if (action.kind === 'delivery-status') {
    return {
      schedule: state.schedule,
      deliveries: state.deliveries.map((row) => (row.id === action.payload.shipmentId ? { ...row, status: action.payload.status || 'Ready to Ship' } : row)),
    };
  }
  if (action.kind === 'schedule-percent') {
    return {
      deliveries: state.deliveries,
      schedule: state.schedule.map((row) => (row.id === action.payload.taskId ? { ...row, percentDone: Number(action.payload.percentDone) || 0 } : row)),
    };
  }
  return { deliveries: state.deliveries, schedule: setScheduleHidden(state.schedule, action.payload.taskId, true) };
}

export function answerFromSnapshot(question: string, snapshot: AssistantSnapshot): AssistantReply {
  const text = question.toLowerCase();
  const job = jobInText(text);
  if (job && !inJobs(snapshot, job) && snapshot.permissions.job_scope === 'assigned_only') {
    return refuse(`Job ${job} is not one of your assigned jobs.`);
  }

  if (/\b(import|upload)\b/.test(text) && /(schedule|gantt|deliver|excel|csv|xlsx|spreadsheet|sheet)/.test(text) || /how do i import/.test(text)) {
    if (snapshot.view !== 'admin') return refuse('Spreadsheet import is for a company admin.');
    return ok('Upload an .xlsx or .csv file in Import. The app inspects the sheet, maps jobs, the Gantt, and shop deliveries, and shows a preview before anything is saved.', [{ label: 'Open Smart Import', href: '/import' }]);
  }

  if (/deliver|shipping|ready to ship|live board|load\s/.test(text)) {
    if (!allows(snapshot.permissions.deliveries, 'view')) return refuse('Your role does not have access to the Delivery Schedule.');
    const rows = snapshot.deliveries.filter((row) => inJobs(snapshot, row.jobNumber) && (!job || row.jobNumber === job));
    const action = proposeAction(question, snapshot);
    if (action) {
      return ok(`${action.summary}. Nothing changes until you confirm.`, [{ label: 'Open Deliveries', href: '/shop/deliveries' }], action);
    }
    const due = /this week|due/.test(text) ? rows.filter((row) => row.shipDate >= snapshot.today && row.shipDate <= weekEnd(snapshot.today)) : rows;
    const list = due.map((row) => `${row.shipDate} job ${row.jobNumber} load ${row.loadNumber} (${row.status})`).join('; ') || 'none';
    return ok(`Deliveries for ${snapshot.companyName}: ${list}.`, [{ label: 'Open Deliveries', href: '/shop/deliveries' }]);
  }

  if (/gantt|schedule|overdue|tons|shop tons|hide job|drawings/.test(text)) {
    if (!allows(snapshot.permissions.schedule, 'view')) return refuse('Your role does not have access to the Master Gantt Schedule.');
    const rows = snapshot.schedule.filter((row) => inJobs(snapshot, row.jobNumber) && !row.hidden);
    const action = proposeAction(question, snapshot);
    if (action) {
      return ok(`${action.summary}. Nothing changes until you confirm.`, [{ label: 'Open Schedule', href: '/schedule' }], action);
    }
    if (/tons/.test(text)) {
      const tons = rows.filter((row) => row.level === 2 && /shop/i.test(row.category)).reduce((sum, row) => sum + (row.tons ?? 0), 0);
      return ok(`Total tons in Shop for ${snapshot.companyName}: ${tons}.`, [{ label: 'Open Schedule', href: '/schedule' }]);
    }
    if (/overdue|gantt/.test(text)) {
      const late = rows.filter((row) => isOverdue(row, snapshot.today));
      const list = late.map((row) => `${row.jobNumber} ${row.task} ended ${row.endDate} at ${row.percentDone}%`).join('; ') || 'none';
      return ok(`Overdue on the ${snapshot.companyName} Gantt: ${list}.`, [{ label: 'Open Schedule', href: '/schedule' }]);
    }
    const scoped = job ? rows.filter((row) => row.jobNumber === job) : rows.filter((row) => row.level === 2).slice(0, 8);
    const list = scoped.map((row) => `${row.jobNumber} ${row.wbs} ${row.task} ${row.startDate} to ${row.endDate} (${row.percentDone}%)`).join('; ') || 'no tasks';
    return ok(`Schedule: ${list}.`, [{ label: 'Open Schedule', href: '/schedule' }]);
  }

  if (/cpr|cert|expir/.test(text)) {
    if (!canSeeCertAlerts(snapshot)) return refuse('CPR and certification alerts are limited to the safety coordinator and admin.');
    const soon = snapshot.certs.filter((row) => row.expiresOn <= weekEnd(snapshot.today) || /cpr/i.test(row.name));
    const list = snapshot.certs.filter((row) => /cpr|first aid|aed/i.test(row.name)).map((row) => `${row.personName} ${row.name} expires ${row.expiresOn}`).join('; ') || 'none on file';
    void soon;
    return ok(`CPR / First Aid / AED on file for ${snapshot.companyName}: ${list}.`, [{ label: 'Open certifications', href: '/certifications' }]);
  }

  if (/weather|wind|rain/.test(text)) {
    if (!canSeeWeather(snapshot)) return refuse('Your role does not have access to jobsite weather.');
    const jobs = snapshot.jobs.join(', ') || 'no assigned jobs';
    return ok(`Jobsite weather covers your jobs (${jobs}). Open All jobs weather for today’s wind and rain chance. Caution is 20 mph and stop is 30 mph. This answer does not invent a wind speed.`, [{ label: 'Open weather', href: '/weather' }]);
  }

  if (/jha|toolbox|safety|checklist/.test(text)) {
    if (!allows(snapshot.permissions.safety, 'view')) return refuse();
    const jhas = snapshot.jhas.filter((row) => inJobs(snapshot, row.jobNumber) && (!job || row.jobNumber === job));
    const talks = snapshot.talks.filter((row) => inJobs(snapshot, row.jobNumber) && (!job || row.jobNumber === job));
    const jhaList = jhas.map((row) => `${row.jhaDate} job ${row.jobNumber}: ${row.title}`).join('; ') || 'no JHA on your jobs';
    const talkList = talks.map((row) => `${row.talkDate} job ${row.jobNumber}: ${row.topic}`).join('; ') || 'no toolbox talk on your jobs';
    return ok(`Safety for your jobs. JHAs: ${jhaList}. Toolbox talks: ${talkList}.`, [{ label: 'Open safety', href: '/jha' }]);
  }

  if (/daily report/.test(text)) {
    if (snapshot.view === 'worker' || snapshot.view === 'shop') return refuse('Daily reports are not on your role.');
    const rows = snapshot.dailies.filter((row) => inJobs(snapshot, row.jobNumber));
    const list = rows.map((row) => `${row.reportDate} job ${row.jobNumber}`).join('; ') || 'none';
    return ok(`Daily reports: ${list}.`, [{ label: 'Open daily reports', href: '/daily-reports' }]);
  }

  if (/nonconformance/.test(text)) {
    if (snapshot.view === 'worker' || snapshot.view === 'shop' || snapshot.view === 'foreman') return refuse();
    const rows = snapshot.nonconformances.filter((row) => inJobs(snapshot, row.jobNumber));
    const list = rows.map((row) => {
      const where = row.occurredIn ? ` (${row.occurredIn})` : '';
      const corrected = row.correctiveAction ? `; corrected: ${row.correctiveAction}` : '';
      const improve = row.improvementNote ? `; how can we improve: ${row.improvementNote}` : '';
      return `job ${row.jobNumber}: ${row.description}${where}${corrected}${improve}`;
    }).join('; ') || 'none open';
    return ok(`Open nonconformances: ${list}.`, [{ label: 'Open nonconformances', href: '/nonconformances' }]);
  }

  if (/which jobs|my jobs|assigned/.test(text)) {
    return ok(`Jobs you can see: ${snapshot.jobs.join(', ') || 'none'}.`);
  }

  if (snapshot.view === 'worker') {
    return ok(`I can help with safety, JHAs, toolbox talks, jobsite weather, and your assigned jobs. Ask about today’s JHA or jobsite weather.`);
  }
  return ok(`Ask about the Gantt, deliveries, shop tons, safety, or a job number. I only use ${snapshot.companyName} data your role can see.`);
}

export function snapshotForPrompt(snapshot: AssistantSnapshot): string {
  const safe = {
    companyId: snapshot.companyId,
    companyName: snapshot.companyName,
    view: snapshot.view,
    jobs: snapshot.jobs,
    deliveries: allows(snapshot.permissions.deliveries, 'view') ? snapshot.deliveries.filter((row) => inJobs(snapshot, row.jobNumber)) : [],
    schedule: allows(snapshot.permissions.schedule, 'view') ? snapshot.schedule.filter((row) => inJobs(snapshot, row.jobNumber) && !row.hidden) : [],
    jhas: allows(snapshot.permissions.safety, 'view') ? snapshot.jhas.filter((row) => inJobs(snapshot, row.jobNumber)) : [],
    talks: allows(snapshot.permissions.safety, 'view') ? snapshot.talks.filter((row) => inJobs(snapshot, row.jobNumber)) : [],
    certs: canSeeCertAlerts(snapshot) ? snapshot.certs : [],
    instructions: snapshot.instructions ?? '',
  };
  return JSON.stringify(safe);
}
