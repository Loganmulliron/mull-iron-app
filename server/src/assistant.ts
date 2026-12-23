import { randomUUID } from 'node:crypto';
import type { Express, Request } from 'express';
import { SITE_PLANS } from '../../content/sitePlans';
import { DEMO_SCHEDULE, SEED_SCHEDULE } from '../../content/scheduleSeed';
import { DEFAULT_WIND, certLabel, expiringCerts, groupByPerson, isSafetyCoordinator, type Certification } from '../../shared/compliance';
import { canUseAssistant, holds, type ViewRole } from '../../shared/roles';
import { allows } from '../../shared/permissions';
import { accessFor } from './access';
import { canSeeInjury, canSeeTm } from '../../shared/workmax';
import { companyById, MULL_COMPANY } from '../../shared/company';
import { canSeeDeliveries, inThisWeek } from '../../shared/shop';
import { meteoUrl, parseForecast, rainLabel } from '../../shared/weather';
import type { User } from '../../shared/types';
import type { Database } from './db';
import { HttpError } from './http';
import { exportReport } from './exportReport';
import { clientIp, deviceName, noteExport, writeAudit } from './security';
import { loadHoursContext, viewFrom, visibleBudgets } from './hoursRoutes';
import { jobSnapshot } from '../../shared/jobHours';
import { answerFromSnapshot, snapshotForPrompt, validateAction, type AssistantAction, type AssistantSnapshot } from '../../shared/assistantEngine';
import { recalculateSchedule, setScheduleHidden, type ScheduleTask } from '../../shared/schedule';
import { SEED_HOLIDAYS } from '../../content/scheduleSeed';

type Auth = { requireUser(req: Request): Promise<User> };

type Tool = {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
  allow: (user: User, view: ViewRole) => boolean;
  run: (user: User, view: ViewRole, args: Record<string, unknown>) => Promise<unknown>;
};

function today(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

async function readJson(db: Database, kind: string): Promise<unknown[]> {
  const rows = await db.query('SELECT payload FROM ops_records WHERE kind = $1', [kind]);
  return rows.map((row) => JSON.parse(String(row.payload)));
}

export function assistantTools(db: Database): Tool[] {
  return [
    {
      name: 'job_hours',
      description: 'Hours allotted, used, and remaining for jobs this person can see. Optional from/to dates (YYYY-MM-DD) limit the used-in-range figure. Read only.',
      parameters: { type: 'object', properties: { jobNumber: { type: 'string' }, from: { type: 'string' }, to: { type: 'string' } } },
      allow: (_user, view) => view === 'admin' || view === 'fieldSuperintendent' || view === 'projectManager' || view === 'foreman',
      async run(user, view, args) {
        const ctx = await loadHoursContext(db);
        let jobs = visibleBudgets(user, view, ctx);
        const jobNumber = String(args.jobNumber ?? '');
        if (jobNumber) jobs = jobs.filter((job) => job.jobNumber === jobNumber);
        const from = args.from ? String(args.from) : undefined;
        const to = args.to ? String(args.to) : undefined;
        return jobs.map((budget) => jobSnapshot(budget, ctx.lines, from, to));
      },
    },
    {
      name: 'daily_compliance',
      description: 'Which foremen are missing a submitted timesheet, toolbox talk, or daily report on a date.',
      parameters: { type: 'object', properties: { date: { type: 'string' } } },
      allow: (_user, view) => view === 'admin' || view === 'fieldSuperintendent',
      async run(_user, _view, args) {
        const date = String(args.date ?? today());
        const foremen = await db.query(`SELECT id, name FROM users WHERE role = 'foreman' AND active = TRUE`);
        const lines = await db.query(
          `SELECT w.foreman_id, w.status, l.work_date FROM timesheet_weeks w JOIN timesheet_lines l ON l.week_id = w.id WHERE l.work_date = $1`,
          [date],
        );
        const talks = await db.query(`SELECT created_by_id FROM toolbox_talks WHERE talk_date = $1`, [date]);
        const dailies = (await readJson(db, 'daily')) as { foremanId: string; reportDate: string }[];
        const crew = await db.query(`SELECT job_number, user_id FROM crew_assignments`);
        const workmax = await db.query(`SELECT job_number FROM workmax_time WHERE work_date = $1`, [date]);
        return foremen.map((foreman) => ({
          name: String(foreman.name),
          timesheet:
            lines.some((row) => String(row.foreman_id) === String(foreman.id) && (row.status === 'submitted' || row.status === 'approved')) ||
            workmax.some((row) => crew.some((assignment) => String(assignment.user_id) === String(foreman.id) && String(assignment.job_number) === String(row.job_number))),
          toolboxTalk: talks.some((row) => String(row.created_by_id) === String(foreman.id)),
          dailyReport: dailies.some((row) => row.foremanId === String(foreman.id) && row.reportDate === date),
        }));
      },
    },
    {
      name: 'expiring_certs',
      description: 'Certifications expiring within N days, grouped by person.',
      parameters: { type: 'object', properties: { days: { type: 'number' } } },
      allow: (user, view) => view === 'admin' || view === 'safetyCoordinator' || isSafetyCoordinator(user),
      async run(_user, view, args) {
        if (view !== 'admin' && view !== 'safetyCoordinator') return { error: 'Not permitted for this view.' };
        const days = Number(args.days ?? 60);
        const certs = expiringCerts((await readJson(db, 'cert')) as Certification[], today(), days);
        return { days, groups: groupByPerson(certs) };
      },
    },
    {
      name: 'weather',
      description: 'Today and tomorrow wind and rain chance from Open-Meteo for every active job. Caution 20 mph, stop 30 mph. Rain is the daily precipitation probability, not a separate alert.',
      parameters: { type: 'object', properties: {} },
      allow: (_user, view) => view === 'admin' || view === 'fieldSuperintendent',
      async run() {
        const jobs = SITE_PLANS.filter((plan) => plan.kind === 'job' && plan.latitude != null);
        const forecasts = [];
        for (const plan of jobs) {
          const response = await fetch(meteoUrl(plan.latitude as number, plan.longitude as number).replace('forecast_days=1', 'forecast_days=2'));
          if (!response.ok) continue;
          const body = await response.json();
          const point = { jobNumber: plan.jobNumber, jobName: plan.name, latitude: plan.latitude as number, longitude: plan.longitude as number };
          const todayCast = parseForecast(point, body);
          const tomorrowDate = body.daily?.time?.[1];
          const tomorrowCast = tomorrowDate ? parseForecast(point, body, DEFAULT_WIND, tomorrowDate) : null;
          forecasts.push({
            jobNumber: plan.jobNumber,
            jobName: plan.name,
            level: todayCast.level,
            sustainedMph: todayCast.sustainedMph,
            gustMph: todayCast.gustMph,
            headsUp: todayCast.headsUp,
            precipChance: todayCast.precipChance,
            rain: rainLabel(todayCast.precipChance),
            tomorrow: tomorrowCast
              ? { level: tomorrowCast.level, sustainedMph: tomorrowCast.sustainedMph, gustMph: tomorrowCast.gustMph, precipChance: tomorrowCast.precipChance, rain: rainLabel(tomorrowCast.precipChance) }
              : null,
          });
        }
        return { forecasts };
      },
    },
    {
      name: 'shop_deliveries',
      description: 'Outbound shop loads the person can see. Use for questions like what is shipping this week.',
      parameters: { type: 'object', properties: { thisWeek: { type: 'boolean' } } },
      allow: (_user, view) => canSeeDeliveries(view),
      async run(user, view) {
        const rows = await db.query(`SELECT job_number, load_number, ship_date, status, pieces FROM shipments ORDER BY ship_date`);
        const budgets = await db.query(`SELECT job_number, pm_user_id FROM job_budgets`);
        const crew = await db.query(`SELECT job_number FROM crew_assignments WHERE user_id = $1`, [user.id]);
        const { visibleJobNumbers } = await import('../../shared/shop');
        const allowed = new Set(visibleJobNumbers(view, user.id, budgets.map((row) => String(row.job_number)), crew.map((row) => String(row.job_number)), budgets.filter((row) => String(row.pm_user_id ?? '') === user.id).map((row) => String(row.job_number))) ?? []);
        const today = new Date().toISOString().slice(0, 10);
        return rows
          .map((row) => ({ jobNumber: String(row.job_number), loadNumber: String(row.load_number), shipDate: String(row.ship_date), status: String(row.status), pieces: String(row.pieces) }))
          .filter((row) => allowed.has(row.jobNumber) && inThisWeek(row.shipDate, today));
      },
    },
    {
      name: 'schedule',
      description: 'Read the company schedule. Use for overdue tasks, shop tons this month, or one job schedule.',
      parameters: { type: 'object', properties: { jobNumber: { type: 'string' } } },
      allow: (_user, view) => view === 'admin' || view === 'projectManager' || view === 'fieldSuperintendent',
      async run(user, view, args) {
        const rows = await db.query('SELECT tasks_json FROM schedule_books');
        const tasks = rows[0] ? JSON.parse(String(rows[0].tasks_json)) as { jobNumber: string; level: number; task: string; endDate: string; percentDone: number; category: string; tons?: number; startDate: string; wbs: string }[] : [];
        const budgets = await db.query('SELECT job_number, pm_user_id FROM job_budgets');
        const allowed = new Set(view === 'projectManager' ? budgets.filter((row) => String(row.pm_user_id ?? '') === user.id).map((row) => String(row.job_number)) : budgets.map((row) => String(row.job_number)));
        const job = String(args.jobNumber ?? '');
        return tasks.filter((task) => allowed.has(task.jobNumber) && (!job || task.jobNumber === job));
      },
    },
    {
      name: 'workmax_tm',
      description: 'Time and material tickets synced from WorkMax. Optional jobNumber.',
      parameters: { type: 'object', properties: { jobNumber: { type: 'string' } } },
      allow: (_user, view) => canSeeTm(view),
      async run(_user, _view, args) {
        const job = String(args.jobNumber ?? '');
        const rows = await db.query(`SELECT job_number, ticket_date, description, hours, status FROM workmax_tm WHERE ($1 = '' OR job_number = $1)`, [job]);
        return rows.map((row) => ({ jobNumber: row.job_number, ticketDate: row.ticket_date, description: row.description, hours: Number(row.hours), status: row.status, source: 'workmax' }));
      },
    },
    {
      name: 'workmax_injuries',
      description: 'Injury statements synced from WorkMax. Safety coordinator, field superintendent, and admin only.',
      parameters: { type: 'object', properties: {} },
      allow: (_user, view) => canSeeInjury(view),
      async run() {
        const rows = await db.query(`SELECT job_number, occurred_on, employee_name, summary FROM workmax_injuries`);
        return rows.map((row) => ({ jobNumber: row.job_number, occurredOn: row.occurred_on, employeeName: row.employee_name, summary: row.summary, source: 'workmax' }));
      },
    },
    {
      name: 'nonconformances',
      description: 'Open nonconformances. Project managers only receive their jobs.',
      parameters: { type: 'object', properties: {} },
      allow: (_user, view) => view === 'admin' || view === 'projectManager' || view === 'fieldSuperintendent',
      async run(user, view) {
        const rows = await db.query('SELECT job_number, job_name, description, reported_by, reported_at, occurred_in, corrective_action, improvement_note FROM nonconformances');
        const ctx = await loadHoursContext(db);
        const allowed = new Set(visibleBudgets(user, view === 'fieldSuperintendent' ? 'fieldSuperintendent' : view, ctx).map((job) => job.jobNumber));
        return rows
          .filter((row) => view === 'admin' || view === 'fieldSuperintendent' || allowed.has(String(row.job_number)))
          .map((row) => ({ jobNumber: row.job_number, description: row.description, reportedBy: row.reported_by, occurredIn: row.occurred_in, correctiveAction: row.corrective_action, improvementNote: row.improvement_note }));
      },
    },
    {
      name: 'near_misses',
      description: 'Near-miss reports.',
      parameters: { type: 'object', properties: {} },
      allow: (_user, view) => view === 'admin' || view === 'safetyCoordinator' || view === 'fieldSuperintendent',
      async run() {
        return await readJson(db, 'near');
      },
    },
    {
      name: 'shipping',
      description: 'Loads and deliveries.',
      parameters: { type: 'object', properties: {} },
      allow: (_user, view) => view === 'admin' || view === 'projectManager',
      async run(user, view) {
        const rows = await db.query('SELECT job_number, load_number, pieces, status FROM shipments');
        if (view === 'admin') return rows;
        const ctx = await loadHoursContext(db);
        const allowed = new Set(visibleBudgets(user, view, ctx).map((job) => job.jobNumber));
        return rows.filter((row) => allowed.has(String(row.job_number)));
      },
    },
    {
      name: 'inspections',
      description: 'Equipment inspections, including pieces tagged out.',
      parameters: { type: 'object', properties: { taggedOnly: { type: 'boolean' } } },
      allow: (_user, view) => view === 'admin' || view === 'safetyCoordinator' || view === 'fieldSuperintendent',
      async run(_user, _view, args) {
        const rows = (await readJson(db, 'inspection')) as { taggedOut: boolean; clearedAt: string | null }[];
        return args.taggedOnly ? rows.filter((row) => row.taggedOut && !row.clearedAt) : rows;
      },
    },
    {
      name: 'email_report',
      description: 'Build a PDF or Excel report and email it only to the signed-in user. Do not pass an email address. kind is job-hours, all-hours, daily-compliance, expiring-certs, or weather. format is pdf or xlsx.',
      parameters: {
        type: 'object',
        properties: {
          kind: { type: 'string' },
          format: { type: 'string' },
          jobNumber: { type: 'string' },
          from: { type: 'string' },
          to: { type: 'string' },
          days: { type: 'number' },
        },
      },
      allow: (_user, view) => canUseAssistant(view),
      async run(user, view, args) {
        const { base64: _base64, ...rest } = await exportReport(db, user, view, args);
        return rest;
      },
    },
  ];
}

type ChatMessage = { role: string; content: string | null; tool_calls?: { id: string; function: { name: string; arguments: string } }[]; tool_call_id?: string };

async function complete(baseUrl: string, apiKey: string, model: string, messages: ChatMessage[], tools: Tool[]) {
  const response = await fetch(`${baseUrl.replace(/\/$/, '')}/chat/completions`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      messages,
      tools: tools.map((tool) => ({ type: 'function', function: { name: tool.name, description: tool.description, parameters: tool.parameters } })),
    }),
  });
  if (!response.ok) throw new HttpError(502, 'The assistant provider did not answer.');
  return (await response.json()) as { choices?: { message?: ChatMessage }[] };
}

type PendingAction = { userId: string; companyId: string; action: AssistantAction };

const pendingActions = new Map<string, PendingAction>();

function aiConfig() {
  const apiKey = String(process.env.AI_API_KEY ?? process.env.ASSISTANT_API_KEY ?? '').trim();
  const baseUrl = String(process.env.AI_BASE_URL ?? process.env.ASSISTANT_BASE_URL ?? 'https://api.openai.com/v1').trim();
  const model = String(process.env.AI_MODEL ?? process.env.ASSISTANT_MODEL ?? 'gpt-4o-mini').trim();
  return { apiKey, baseUrl, model, live: Boolean(apiKey) };
}

async function companyAssistant(db: Database, companyId: string) {
  const rows = await db.query('SELECT assistant_name, short_name, features_json FROM companies WHERE id = $1', [companyId]);
  const features = JSON.parse(String(rows[0]?.features_json || '{}')) as { assistantEnabled?: boolean; assistantInstructions?: string; weather?: boolean };
  return {
    assistantName: String(rows[0]?.assistant_name || companyById(companyId)?.assistantName || 'Ask'),
    companyName: String(rows[0]?.short_name || companyById(companyId)?.shortName || 'Company'),
    enabled: features.assistantEnabled !== false,
    instructions: String(features.assistantInstructions ?? ''),
    weatherOn: features.weather !== false,
  };
}

async function loadSnapshot(db: Database, user: User, view: ViewRole): Promise<AssistantSnapshot> {
  const companyId = user.companyId ?? MULL_COMPANY.id;
  const access = await accessFor(db, user, view);
  const meta = await companyAssistant(db, companyId);
  const sites = await db.query('SELECT job_number FROM job_sites');
  const budgets = await db.query('SELECT job_number, pm_user_id FROM job_budgets');
  const crew = await db.query('SELECT job_number, user_id FROM crew_assignments');
  const companyJobs = [...new Set([...sites.map((row) => String(row.job_number)), ...budgets.map((row) => String(row.job_number))])];
  let jobs = companyJobs;
  if (access.job_scope === 'assigned_only') {
    const mine = new Set(crew.filter((row) => String(row.user_id) === user.id).map((row) => String(row.job_number)));
    if (view === 'projectManager') {
      for (const row of budgets) if (String(row.pm_user_id ?? '') === user.id) mine.add(String(row.job_number));
    }
    jobs = companyJobs.filter((job) => mine.has(job));
  }
  const jobSet = new Set(jobs);
  const shipments = await db.query('SELECT id, job_number, load_number, ship_date, status, pieces FROM shipments ORDER BY ship_date, load_number');
  const books = await db.query('SELECT tasks_json FROM schedule_books WHERE company_id = $1', [companyId]);
  const schedule = books[0] ? JSON.parse(String(books[0].tasks_json)) as ScheduleTask[] : (companyId === 'co-demo' ? DEMO_SCHEDULE : SEED_SCHEDULE);
  const jhas = await db.query('SELECT job_number, jha_date, title FROM jhas');
  const talks = await db.query('SELECT job_number, talk_date, topic FROM toolbox_talks');
  const ncrs = await db.query('SELECT job_number, description, occurred_in, corrective_action, improvement_note FROM nonconformances');
  const certRows = (await readJson(db, 'cert')) as Certification[];
  const dailyRows = (await readJson(db, 'daily')) as { jobNumber?: string; reportDate?: string; foremanName?: string }[];
  return {
    companyId,
    companyName: meta.companyName,
    assistantName: meta.assistantName,
    view,
    userId: user.id,
    permissions: access,
    jobs,
    deliveries: shipments.filter((row) => jobSet.has(String(row.job_number))).map((row) => ({
      id: String(row.id),
      jobNumber: String(row.job_number),
      loadNumber: String(row.load_number),
      shipDate: String(row.ship_date),
      status: String(row.status),
      pieces: String(row.pieces ?? ''),
    })),
    schedule: schedule.filter((task) => jobSet.has(task.jobNumber)),
    jhas: jhas.filter((row) => jobSet.has(String(row.job_number))).map((row) => ({ jobNumber: String(row.job_number), jhaDate: String(row.jha_date), title: String(row.title) })),
    talks: talks.filter((row) => jobSet.has(String(row.job_number))).map((row) => ({ jobNumber: String(row.job_number), talkDate: String(row.talk_date), topic: String(row.topic) })),
    dailies: dailyRows.filter((row) => row.jobNumber && jobSet.has(row.jobNumber)).map((row) => ({ jobNumber: String(row.jobNumber), reportDate: String(row.reportDate ?? ''), foremanName: row.foremanName })),
    nonconformances: ncrs.filter((row) => jobSet.has(String(row.job_number))).map((row) => ({ jobNumber: String(row.job_number), description: String(row.description), occurredIn: String(row.occurred_in ?? ''), correctiveAction: String(row.corrective_action ?? ''), improvementNote: String(row.improvement_note ?? '') })),
    certs: certRows.map((row) => ({ personName: row.personName, name: certLabel(row.type, row.otherLabel), expiresOn: row.expiresOn })),
    weatherOn: meta.weatherOn,
    today: today(),
    instructions: meta.instructions,
  };
}

async function askModel(snapshot: AssistantSnapshot, question: string): Promise<{ answer: string; links: { label: string; href: string }[]; action: AssistantAction | null }> {
  const { apiKey, baseUrl, model } = aiConfig();
  const response = await fetch(`${baseUrl.replace(/\/$/, '')}/chat/completions`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      messages: [
        {
          role: 'system',
          content: `You are ${snapshot.assistantName}. Answer only from this JSON snapshot. Never mention another company. If the snapshot omits a topic, say this role cannot see it. Return JSON only: {"answer":"...","links":[{"label":"Open Schedule","href":"/schedule"}],"action":null}. A write action may be {"kind":"delivery-status"|"schedule-percent"|"schedule-hide","summary":"...","payload":{...}} and must match a record in the snapshot. Never claim a write already happened. ${snapshot.instructions ?? ''}`,
        },
        { role: 'user', content: `Snapshot: ${snapshotForPrompt(snapshot)}\nQuestion: ${question}` },
      ],
    }),
  });
  if (!response.ok) throw new HttpError(502, 'The assistant provider did not answer.');
  const payload = await response.json() as { choices?: { message?: { content?: string } }[] };
  const raw = payload.choices?.[0]?.message?.content ?? '';
  const jsonText = raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1);
  try {
    const parsed = JSON.parse(jsonText) as { answer?: string; links?: { label: string; href: string }[]; action?: AssistantAction | null };
    const action = parsed.action ? validateAction({ ...parsed.action, id: randomUUID() }, snapshot) : null;
    return { answer: String(parsed.answer ?? ''), links: Array.isArray(parsed.links) ? parsed.links.slice(0, 4) : [], action };
  } catch {
    const local = answerFromSnapshot(question, snapshot);
    return { answer: local.answer, links: local.links, action: local.action };
  }
}

async function answerQuestion(db: Database, user: User, view: ViewRole, question: string) {
  const snapshot = await loadSnapshot(db, user, view);
  const local = answerFromSnapshot(question, snapshot);
  const importHelp = local.links.some((link) => link.href === '/import');
  const live = aiConfig().live && !local.refused && !importHelp;
  const result = live ? await askModel(snapshot, question) : { answer: local.answer, links: local.links, action: local.action };
  const action = result.action ? validateAction(result.action, snapshot) : local.action;
  if (action) pendingActions.set(action.id, { userId: user.id, companyId: snapshot.companyId, action });
  return { answer: result.answer || local.answer, links: result.links.length ? result.links : local.links, action, demo: !aiConfig().live, engine: aiConfig().live ? 'live' : 'demo' };
}

export function mountAssistant(app: Express, db: Database, auth: Auth) {
  app.get('/api/assistant/status', async (req, res) => {
    const user = await auth.requireUser(req);
    const meta = await companyAssistant(db, user.companyId ?? MULL_COMPANY.id);
    res.json({ engine: aiConfig().live ? 'live' : 'demo', enabled: meta.enabled, label: meta.assistantName });
  });

  app.post('/api/assistant/ask', async (req, res) => {
    const user = await auth.requireUser(req);
    const view = viewFrom(req, user);
    const meta = await companyAssistant(db, user.companyId ?? MULL_COMPANY.id);
    if (!meta.enabled) throw new HttpError(403, `${meta.assistantName} is turned off for this company.`);
    if (!allows((await accessFor(db, user, view)).assistant, 'use') || !holds(user, view)) throw new HttpError(403, `You do not have access to ${meta.assistantName}.`);
    const question = String(req.body?.question ?? '').trim();
    if (question.length < 2) throw new HttpError(400, 'Ask a question.');
    const result = await answerQuestion(db, user, view, question);
    await db.query('INSERT INTO assistant_log (id, user_id, question, created_at) VALUES ($1,$2,$3,$4)', [randomUUID(), user.id, question.slice(0, 500), new Date().toISOString()]);
    await writeAudit({ companyId: user.companyId ?? 'co-mull', actorId: user.id, actorName: user.name, role: view, action: 'assistant.ask', target: 'assistant', ip: clientIp(req), device: deviceName(String(req.headers['user-agent'] ?? '')), userAgent: String(req.headers['user-agent'] ?? ''), outcome: 'ok', jobNumber: '', detail: question.slice(0, 180) });
    res.json(result);
  });

  app.post('/api/assistant/confirm-action', async (req, res) => {
    const user = await auth.requireUser(req);
    const view = viewFrom(req, user);
    const id = String(req.body?.actionId ?? '');
    const pending = pendingActions.get(id);
    if (!pending || pending.userId !== user.id || pending.companyId !== (user.companyId ?? MULL_COMPANY.id)) throw new HttpError(404, 'That action is no longer waiting.');
    const snapshot = await loadSnapshot(db, user, view);
    const action = validateAction(pending.action, snapshot);
    if (!action) throw new HttpError(403, 'You do not have permission to confirm that change.');
    if (action.kind === 'delivery-status') {
      await db.query('UPDATE shipments SET status = $1 WHERE id = $2', [action.payload.status, action.payload.shipmentId]);
    } else {
      const books = await db.query('SELECT tasks_json, holidays_json FROM schedule_books WHERE company_id = $1', [snapshot.companyId]);
      const tasks = books[0] ? JSON.parse(String(books[0].tasks_json)) as ScheduleTask[] : snapshot.schedule;
      const holidays = books[0] ? JSON.parse(String(books[0].holidays_json || '[]')) : SEED_HOLIDAYS;
      const nextTasks = action.kind === 'schedule-hide'
        ? setScheduleHidden(tasks, action.payload.taskId, true)
        : tasks.map((task) => task.id === action.payload.taskId ? { ...task, percentDone: Number(action.payload.percentDone) || 0 } : task);
      const recalculated = recalculateSchedule(nextTasks, holidays);
      const saved = recalculated.ok ? recalculated.tasks : nextTasks;
      if (books[0]) await db.query('UPDATE schedule_books SET tasks_json = $1 WHERE company_id = $2', [JSON.stringify(saved), snapshot.companyId]);
      else await db.query('INSERT INTO schedule_books (company_id, tasks_json, holidays_json, categories_json) VALUES ($1,$2,$3,$4)', [snapshot.companyId, JSON.stringify(saved), JSON.stringify(holidays), '[]']);
    }
    pendingActions.delete(id);
    await writeAudit({ companyId: snapshot.companyId, actorId: user.id, actorName: user.name, role: view, action: 'assistant.action', target: action.kind, ip: clientIp(req), device: deviceName(String(req.headers['user-agent'] ?? '')), userAgent: String(req.headers['user-agent'] ?? ''), outcome: 'ok', jobNumber: action.payload.jobNumber ?? '', detail: action.summary });
    res.json({ ok: true, summary: action.summary });
  });

  app.post('/api/assistant', async (req, res) => {
    const user = await auth.requireUser(req);
    const view = viewFrom(req, user);
    const meta = await companyAssistant(db, user.companyId ?? MULL_COMPANY.id);
    if (!meta.enabled) throw new HttpError(403, `${meta.assistantName} is turned off for this company.`);
    if (!allows((await accessFor(db, user, view)).assistant, 'use') || !holds(user, view)) throw new HttpError(403, `You do not have access to ${meta.assistantName}.`);
    const question = String(req.body?.question ?? '').trim();
    if (question.length < 2) throw new HttpError(400, 'Ask a question.');
    const result = await answerQuestion(db, user, view, question);
    await db.query('INSERT INTO assistant_log (id, user_id, question, created_at) VALUES ($1,$2,$3,$4)', [randomUUID(), user.id, question.slice(0, 500), new Date().toISOString()]);
    await writeAudit({ companyId: user.companyId ?? 'co-mull', actorId: user.id, actorName: user.name, role: view, action: 'assistant.ask', target: 'assistant', ip: clientIp(req), device: deviceName(String(req.headers['user-agent'] ?? '')), userAgent: String(req.headers['user-agent'] ?? ''), outcome: 'ok', jobNumber: '', detail: question.slice(0, 180) });
    res.json({ ...result, emailed: null, note: result.demo ? 'Demo local engine' : undefined });
  });

  app.post('/api/assistant/export', async (req, res) => {
    const user = await auth.requireUser(req);
    const view = viewFrom(req, user);
    const assistantName = (companyById(user.companyId) ?? MULL_COMPANY).assistantName;
    if (!allows((await accessFor(db, user, view)).exports, 'use') || !holds(user, view)) throw new HttpError(403, 'You do not have access to that.');
    const file = await exportReport(db, user, view, (req.body ?? {}) as Record<string, unknown>);
    await writeAudit({ companyId: user.companyId ?? 'co-mull', actorId: user.id, actorName: user.name, role: view, action: 'export', target: String(req.body?.kind ?? 'report'), ip: clientIp(req), device: deviceName(String(req.headers['user-agent'] ?? '')), userAgent: String(req.headers['user-agent'] ?? ''), outcome: 'ok', jobNumber: String(req.body?.jobNumber ?? ''), detail: 'Emailed report' });
    await noteExport(user.companyId ?? 'co-mull', user.id, 0);
    res.json(file);
  });

  app.get('/api/assistant/log', async (req, res) => {
    const user = await auth.requireUser(req);
    if (user.role !== 'admin') throw new HttpError(403, 'You do not have access to that.');
    const rows = await db.query('SELECT id, user_id, question, created_at FROM assistant_log ORDER BY created_at DESC LIMIT 100');
    res.json({ questions: rows });
  });
}
