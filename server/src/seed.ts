import { createHash, randomUUID } from 'node:crypto';
import { JOB_BUDGETS } from '../../content/jobBudgetSeed';
import { hourAlertEmail } from '../../shared/hourAlerts';
import { CONTACTS, DEMO_PASSWORD, DEMO_PIN, SEED_USERS, SITES } from '../../content/publicSeed';
import { SEED_CERTS, SEED_DAILY, SEED_INSPECTIONS, SEED_NEAR } from '../../content/complianceSeed';
import { SEED_CREW, SEED_JHAS, SEED_RECEIPTS, SEED_SHIPMENTS, SEED_TALKS } from '../../content/fieldOpsSeed';
import { DEMO_RECEIPTS, DEMO_SHIPMENTS } from '../../content/demoSteel';
import { SEED_NONCONFORMANCES } from '../../content/nonconformanceSeed';
import { SITE_PLANS } from '../../content/sitePlans';
import { SEED_WEEKS } from '../../content/timesheetSeed';
import { EMERGENCY_FIELDS } from '../../content/injuryGuide';
import { hashPassword } from './auth';
import type { Database } from './db';
import { CO_DEMO, DEMO_COMPANY, MULL_COMPANY, type Company } from '../../shared/company';
import { DEMO_BUDGETS, DEMO_PLANS, DEMO_USERS } from '../../content/demoSteel';

function snake(key: string): string {
  return key.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);
}

async function ensurePlans(db: Database): Promise<void> {
  const existing = await db.query<{ n: number }>('SELECT COUNT(*)::int AS n FROM site_plans');
  if (Number(existing[0]?.n ?? 0) > 0) return;
  for (const plan of SITE_PLANS) {
    await db.query(
      `INSERT INTO site_plans
        (id, name, kind, job_number, example, example_label, address, hospital, notes, steps_json, latitude, longitude, sort_order, active)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,TRUE)`,
      [
        plan.id,
        plan.name,
        plan.kind,
        plan.jobNumber,
        plan.example,
        plan.exampleLabel,
        plan.address,
        plan.hospital,
        plan.notes,
        JSON.stringify(plan.steps),
        plan.latitude ?? null,
        plan.longitude ?? null,
        plan.sortOrder,
      ],
    );
  }
}

async function ensureField(db: Database): Promise<void> {
  const crew = await db.query<{ n: number }>('SELECT COUNT(*)::int AS n FROM crew_assignments');
  if (Number(crew[0]?.n ?? 0) === 0) {
    for (const row of SEED_CREW) {
      await db.query('INSERT INTO crew_assignments (job_number, user_id) VALUES ($1,$2)', [row.jobNumber, row.userId]);
    }
  }
  const talks = await db.query<{ n: number }>('SELECT COUNT(*)::int AS n FROM toolbox_talks');
  if (Number(talks[0]?.n ?? 0) === 0) {
    for (const talk of SEED_TALKS) {
      await db.query(
        `INSERT INTO toolbox_talks
          (id, job_number, job_name, topic, talk_date, created_by_id, created_by_name, attendee_ids, created_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [talk.id, talk.jobNumber, talk.jobName, talk.topic, talk.talkDate, talk.createdById, talk.createdByName, JSON.stringify(talk.attendeeIds), talk.createdAt],
      );
    }
  }
  const jhas = await db.query<{ n: number }>('SELECT COUNT(*)::int AS n FROM jhas');
  if (Number(jhas[0]?.n ?? 0) === 0) {
    for (const jha of SEED_JHAS) {
      await db.query(
        `INSERT INTO jhas
          (id, job_number, job_name, title, jha_date, tasks_json, ppe, tie_off_plan, competent_person, signed_off_by, signed_off_at, source, source_note, acknowledgements_json, photos_json, submitted_by_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)`,
        [jha.id, jha.jobNumber, jha.jobName, jha.title, jha.jhaDate, JSON.stringify(jha.tasks), jha.ppe, jha.tieOffPlan, jha.competentPerson, jha.signedOffBy, jha.signedOffAt, jha.source, jha.sourceNote, JSON.stringify(jha.acknowledgements), JSON.stringify(jha.photos ?? []), jha.submittedById ?? null],
      );
    }
  }
  const loads = await db.query<{ n: number }>('SELECT COUNT(*)::int AS n FROM shipments');
  if (Number(loads[0]?.n ?? 0) === 0) {
    for (const load of SEED_SHIPMENTS) {
      await db.query(
        `INSERT INTO shipments
          (id, job_number, job_name, load_number, pieces, truck, driver, ship_date, ship_time, status, delivery_note, delivery_photo, delivered_at, delivered_by, source, weight_lb, notes, pieces_json, history_json, trailer, shipper, truck_type, delivery_time, delivery_address, site_contacts, site_contact_phones, pm_name)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27)`,
        [load.id, load.jobNumber, load.jobName, load.loadNumber, load.pieces, load.trailer || load.truck, load.driver, load.shipDate, load.deliveryTime || load.shipTime || '', load.status, load.deliveryNote, load.deliveryPhoto, load.deliveredAt, load.deliveredBy, load.source, load.weightLb ?? null, load.notes ?? '', JSON.stringify(load.pieceList ?? []), JSON.stringify(load.history ?? []), load.trailer || load.truck, load.shipper ?? '', load.truckType ?? '', load.deliveryTime || load.shipTime || '', load.deliveryAddress ?? '', load.siteContacts ?? '', load.siteContactPhones ?? '', load.pmName ?? ''],
      );
    }
  }
  const ops = await db.query<{ n: number }>(`SELECT COUNT(*)::int AS n FROM ops_records`);
  if (Number(ops[0]?.n ?? 0) === 0) {
    const rows = [
      ...SEED_CERTS.map((item) => ({ id: item.id, kind: 'cert', payload: item })),
      ...SEED_DAILY.map((item) => ({ id: item.id, kind: 'daily', payload: item })),
      ...SEED_INSPECTIONS.map((item) => ({ id: item.id, kind: 'inspection', payload: item })),
      ...SEED_NEAR.map((item) => ({ id: item.id, kind: 'near', payload: item })),
    ];
    for (const row of rows) {
      await db.query('INSERT INTO ops_records (id, kind, payload) VALUES ($1,$2,$3)', [row.id, row.kind, JSON.stringify(row.payload)]);
    }
  }
  const notes = await db.query<{ n: number }>('SELECT COUNT(*)::int AS n FROM nonconformances');
  if (Number(notes[0]?.n ?? 0) === 0) {
    for (const item of SEED_NONCONFORMANCES) {
      await db.query(
        `INSERT INTO nonconformances
          (id, job_number, job_name, description, photo_data, reported_by, reported_by_id, reported_at, notify_pm, occurred_in, corrective_action, improvement_note)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'later',$9,$10,$11)`,
        [item.id, item.jobNumber, item.jobName, item.description, item.photoDataUrl, item.reportedBy, item.reportedById, item.reportedAt, item.occurredIn ?? '', item.correctiveAction ?? '', item.improvementNote ?? ''],
      );
    }
  }
}

async function ensureBudgets(db: Database): Promise<void> {
  const existing = await db.query<{ n: number }>('SELECT COUNT(*)::int AS n FROM job_budgets');
  if (Number(existing[0]?.n ?? 0) > 0) return;
  for (const budget of JOB_BUDGETS) {
    await db.query(
      `INSERT INTO job_budgets (job_number, job_name, field_hours, shop_hours, pm_user_id) VALUES ($1,$2,$3,$4,$5)`,
      [budget.jobNumber, budget.jobName, budget.fieldHours, budget.shopHours, budget.pmUserId],
    );
  }
}

async function ensureHourAlerts(db: Database): Promise<void> {
  const existing = await db.query<{ n: number }>('SELECT COUNT(*)::int AS n FROM job_hour_alerts');
  if (Number(existing[0]?.n ?? 0) > 0) return;
  const sentTo = 'Jordan Reyes, Morgan Blake';
  const when = '2026-11-28T15:00:00.000Z';
  for (const threshold of [90, 100]) {
    await db.query(`INSERT INTO job_hour_alerts (job_number, threshold, sent_at, recipients) VALUES ($1,$2,$3,$4)`, ['260152', threshold, when, sentTo]);
  }
  const mail = hourAlertEmail({
    job: { jobNumber: '260152', jobName: 'East tower (example)', allotted: 70, used: 90, last7: 10, pmUserId: 'user-jordan' },
    threshold: 100,
    percent: 128.57,
    remaining: -20,
    projected: null,
    link: 'https://loganmulliron.github.io/mull-iron-app/hours/260152',
    logoUrl: 'https://loganmulliron.github.io/mull-iron-app/favicon.ico',
  });
  for (const userId of ['user-jordan', 'user-morgan']) {
    await db.query(
      `INSERT INTO notifications (id, user_id, job_number, threshold, title, body, created_at, subject, html, text_body, sent_to)
       VALUES ($1,$2,'260152',100,$3,$4,$5,$3,$6,$4,$7)`,
      [`note-260152-100-${userId}`, userId, mail.subject, mail.text, when, mail.html, sentTo],
    );
  }
}

function companyValues(company: Company, code = company.code): unknown[] {
  return [
    company.id,
    company.displayName,
    company.shortName,
    code,
    company.logoFull,
    company.logoMark,
    company.primaryColor,
    company.accentColor,
    company.timezone,
    company.address,
    company.assistantName,
    company.emailFromName,
    company.emailReplyTo,
    company.tagline,
    JSON.stringify(company.features),
  ];
}

async function ensureCompanies(db: Database): Promise<void> {
  const mullCode = String(process.env.COMPANY_ACCESS_CODE ?? '').trim() || MULL_COMPANY.code;
  await db.query(
    `INSERT INTO companies
      (id, display_name, short_name, code, logo_full, logo_mark, primary_color, accent_color, timezone, address, assistant_name, email_from_name, email_reply_to, tagline, features_json)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
     ON CONFLICT (id) DO NOTHING`,
    companyValues(MULL_COMPANY, mullCode),
  );
  await db.query(
    `INSERT INTO companies
      (id, display_name, short_name, code, logo_full, logo_mark, primary_color, accent_color, timezone, address, assistant_name, email_from_name, email_reply_to, tagline, features_json)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
     ON CONFLICT (id) DO NOTHING`,
    companyValues(DEMO_COMPANY),
  );
}

async function ensureDemoTenant(db: Database): Promise<void> {
  const existing = await db.query(`SELECT id FROM users WHERE id = 'user-riley'`);
  if (existing[0]) return;
  const passwordHash = await hashPassword(DEMO_PASSWORD);
  const pinHash = createHash('sha256').update(`demo-pin:${DEMO_PIN}`).digest('hex');
  for (const user of DEMO_USERS) {
    await db.query(
      `INSERT INTO users (id, email, password_hash, name, role, phone, title, department, active, safety_coordinator, field_superintendent, project_manager, pin_salt, pin_hash, company_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,TRUE,$9,$10,$11,'demo-pin',$12,$13)`,
      [user.id, user.email, passwordHash, user.name, user.role, user.phone, user.title, user.department, user.safetyCoordinator === true, user.fieldSuperintendent === true, false, pinHash, CO_DEMO],
    );
  }
  for (const budget of DEMO_BUDGETS) {
    await db.query(
      `INSERT INTO job_budgets (job_number, job_name, field_hours, shop_hours, pm_user_id, company_id) VALUES ($1,$2,$3,$4,$5,$6)`,
      [budget.jobNumber, budget.jobName, budget.fieldHours, budget.shopHours, budget.pmUserId, CO_DEMO],
    );
  }
  for (const plan of DEMO_PLANS) {
    await db.query(
      `INSERT INTO site_plans
        (id, name, kind, job_number, example, example_label, address, hospital, notes, steps_json, latitude, longitude, sort_order, active, company_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,TRUE,$14)`,
      [plan.id, plan.name, plan.kind, plan.jobNumber, plan.example, plan.exampleLabel, plan.address, plan.hospital, plan.notes, JSON.stringify(plan.steps), plan.latitude ?? null, plan.longitude ?? null, plan.sortOrder, CO_DEMO],
    );
  }
  await db.query(`INSERT INTO crew_assignments (job_number, user_id, company_id) VALUES ('270101','user-casey',$1)`, [CO_DEMO]);
  for (const load of DEMO_SHIPMENTS) {
    await db.query(
      `INSERT INTO shipments
        (id, job_number, job_name, load_number, pieces, truck, driver, ship_date, ship_time, status, delivery_note, source, weight_lb, notes, pieces_json, history_json, trailer, shipper, truck_type, delivery_time, delivery_address, site_contacts, site_contact_phones, pm_name, company_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'',$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24)`,
      [load.id, load.jobNumber, load.jobName, load.loadNumber, load.pieces, load.trailer || load.truck, load.driver, load.shipDate, load.deliveryTime || load.shipTime || '', load.status, load.source, load.weightLb ?? null, load.notes ?? '', JSON.stringify(load.pieceList ?? []), JSON.stringify(load.history ?? []), load.trailer || load.truck, load.shipper ?? '', load.truckType ?? '', load.deliveryTime || '', load.deliveryAddress ?? '', load.siteContacts ?? '', load.siteContactPhones ?? '', load.pmName ?? '', CO_DEMO],
    );
  }
  for (const row of SEED_RECEIPTS) {
    await db.query(
      `INSERT INTO shop_receipts (id, supplier, po_number, description, expected_on, received_on, status, notes, company_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'co-mull')`,
      [row.id, row.supplier, row.poNumber, row.description, row.expectedOn, row.receivedOn, row.status, row.notes],
    );
  }
  for (const row of DEMO_RECEIPTS) {
    await db.query(
      `INSERT INTO shop_receipts (id, supplier, po_number, description, expected_on, received_on, status, notes, company_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [row.id, row.supplier, row.poNumber, row.description, row.expectedOn, row.receivedOn, row.status, row.notes, CO_DEMO],
    );
  }
}

export async function seed(db: Database): Promise<boolean> {
  const { demoModeEnabled } = await import('../../shared/entra');
  if (!demoModeEnabled()) return false;
  await ensureCompanies(db);
  await ensurePlans(db);
  await ensureField(db);
  await ensureBudgets(db);
  await ensureHourAlerts(db);
  const existing = await db.query<{ id: string }>(`SELECT id FROM users WHERE id = 'user-avery'`);
  if (existing[0]) {
    await ensureDemoTenant(db);
    return false;
  }

  const passwordHash = await hashPassword(DEMO_PASSWORD);
  await db.transaction(async (query) => {
    for (const user of SEED_USERS) {
      await query(
        `INSERT INTO users (id, email, password_hash, name, role, phone, title, department, active, safety_coordinator, field_superintendent, project_manager, pin_salt, pin_hash)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,TRUE,$9,$10,$11,$12,$13)`,
        [
          user.id,
          user.email,
          passwordHash,
          user.name,
          user.role,
          user.phone,
          user.title,
          user.department,
          user.safetyCoordinator === true,
          user.fieldSuperintendent === true,
          user.projectManager === true || user.role === 'pm',
          'demo-pin',
          createHash('sha256').update(`demo-pin:${DEMO_PIN}`).digest('hex'),
        ],
      );
    }

    for (const site of SITES) {
      const columns = ['id', 'name', 'job_number', 'active', ...EMERGENCY_FIELDS.map((field) => snake(field.key))];
      const values = [
        site.id,
        site.name,
        site.jobNumber,
        site.active,
        ...EMERGENCY_FIELDS.map((field) => site[field.key]),
      ];
      const placeholders = values.map((_, index) => `$${index + 1}`).join(',');
      await query(
        `INSERT INTO job_sites (${columns.join(', ')}) VALUES (${placeholders})`,
        values,
      );
    }

    for (const contact of CONTACTS) {
      await query(
        `INSERT INTO contacts (id, name, title, department, phone, email, active)
         VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [
          contact.id,
          contact.name,
          contact.title,
          contact.department,
          contact.phone,
          contact.email,
          contact.active,
        ],
      );
    }

    for (const week of SEED_WEEKS) {
      await query(
        `INSERT INTO timesheet_weeks
          (id, foreman_id, week_start, status, review_note, submitted_at, reviewed_at, reviewed_by, updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [
          week.id,
          week.foremanId,
          week.weekStart,
          week.status,
          week.reviewNote,
          week.submittedAt,
          week.reviewedAt,
          week.reviewedBy,
          week.reviewedAt ?? week.submittedAt ?? new Date().toISOString(),
        ],
      );
      for (const entry of week.lines) {
        await query(
          `INSERT INTO timesheet_lines
            (id, week_id, worker_id, worker_name, job_number, job_name, cost_code, work_date, regular_hours, overtime_hours, notes)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
          [
            randomUUID(),
            week.id,
            entry.workerId,
            entry.workerName,
            entry.jobNumber,
            entry.jobName ?? '',
            entry.costCode ?? '',
            entry.workDate,
            entry.regularHours,
            entry.overtimeHours,
            entry.notes ?? '',
          ],
        );
      }
    }
  });
  await ensureDemoTenant(db);
  return true;
}
