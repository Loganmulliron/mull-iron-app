import { randomUUID } from 'node:crypto';
import type { Express, Request } from 'express';
import { SITE_PLANS } from '../../content/sitePlans';
import { DEFAULT_WIND, expiringCerts, groupByPerson, isSafetyCoordinator, type Certification } from '../../shared/compliance';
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
        const rows = await db.query('SELECT job_number, job_name, description, reported_by, reported_at FROM nonconformances');
        const ctx = await loadHoursContext(db);
        const allowed = new Set(visibleBudgets(user, view === 'fieldSuperintendent' ? 'fieldSuperintendent' : view, ctx).map((job) => job.jobNumber));
        return rows
          .filter((row) => view === 'admin' || view === 'fieldSuperintendent' || allowed.has(String(row.job_number)))
          .map((row) => ({ jobNumber: row.job_number, description: row.description, reportedBy: row.reported_by }));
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

export function mountAssistant(app: Express, db: Database, auth: Auth) {
  app.post('/api/assistant', async (req, res) => {
    const user = await auth.requireUser(req);
    const view = viewFrom(req, user);
    const assistantName = (companyById(user.companyId) ?? MULL_COMPANY).assistantName;
    if (!allows((await accessFor(db, user, view)).assistant, 'use') || !holds(user, view)) throw new HttpError(403, `You do not have access to ${assistantName}.`);
    const question = String(req.body?.question ?? '').trim();
    if (question.length < 2) throw new HttpError(400, 'Ask a question.');
    await db.query('INSERT INTO assistant_log (id, user_id, question, created_at) VALUES ($1,$2,$3,$4)', [
      randomUUID(),
      user.id,
      question.slice(0, 500),
      new Date().toISOString(),
    ]);
    const apiKey = String(process.env.ASSISTANT_API_KEY ?? '').trim();
    if (!apiKey) throw new HttpError(503, `${assistantName} is not configured. Set ASSISTANT_API_KEY on the server.`);
    const model = String(process.env.ASSISTANT_MODEL ?? 'gpt-4o-mini');
    const baseUrl = String(process.env.ASSISTANT_BASE_URL ?? 'https://api.openai.com/v1');
    const tools = assistantTools(db).filter((tool) => tool.allow(user, view));
    const messages: ChatMessage[] = [
      {
        role: 'system',
        content:
          `You are ${assistantName}, a read-only field assistant. Call tools for every number. Cite the figures you receive. Do not invent hours, names, or wind speeds. Mention the screen that holds the detail. If a tool is missing, say this role cannot see that. If they ask for a PDF or Excel by email, call email_report. It always sends to the signed-in user and ignores any other address.`,
      },
      { role: 'user', content: question },
    ];
    const links: { label: string; href: string }[] = [];
    let emailed: { sentTo: string; filename: string; subject: string; text: string } | null = null;
    for (let step = 0; step < 4; step += 1) {
      const payload = await complete(baseUrl, apiKey, model, messages, tools);
      const message = payload.choices?.[0]?.message;
      if (!message) throw new HttpError(502, 'The assistant provider did not answer.');
      messages.push(message);
      const calls = message.tool_calls ?? [];
      if (!calls.length) {
        res.json({ answer: message.content ?? '', links, demo: false, emailed });
        return;
      }
      for (const call of calls) {
        const tool = tools.find((item) => item.name === call.function.name);
        let body: unknown = { error: 'That tool is not available for this role.' };
        if (tool) {
          let args: Record<string, unknown> = {};
          try {
            args = JSON.parse(call.function.arguments || '{}') as Record<string, unknown>;
          } catch {
            args = {};
          }
          body = await tool.run(user, view, args);
          if (tool.name === 'job_hours' && args.jobNumber) links.push({ label: `Job ${args.jobNumber}`, href: `/hours/${args.jobNumber}` });
          if (tool.name === 'email_report' && body && typeof body === 'object' && 'sentTo' in body) {
            const sent = body as { sentTo: string; filename: string; subject: string; text: string };
            emailed = sent;
          }
        }
        messages.push({ role: 'tool', content: JSON.stringify(body), tool_call_id: call.id });
      }
    }
    throw new HttpError(502, 'The assistant stopped before an answer.');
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
