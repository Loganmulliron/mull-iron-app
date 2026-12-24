import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import pg from 'pg';

export type Row = Record<string, unknown>;
export type QueryFn = <T extends Row = Row>(sql: string, params?: unknown[]) => Promise<T[]>;

export interface Database {
  query: QueryFn;
  exec(sql: string): Promise<void>;
  transaction<T>(fn: (query: QueryFn) => Promise<T>): Promise<T>;
  close(): Promise<void>;
  label: string;
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS companies (
  id TEXT PRIMARY KEY,
  display_name TEXT NOT NULL,
  short_name TEXT NOT NULL,
  code TEXT NOT NULL UNIQUE,
  logo_full TEXT NOT NULL DEFAULT '',
  logo_mark TEXT NOT NULL DEFAULT '',
  primary_color TEXT NOT NULL,
  accent_color TEXT NOT NULL,
  timezone TEXT NOT NULL,
  address TEXT NOT NULL DEFAULT '',
  assistant_name TEXT NOT NULL,
  email_from_name TEXT NOT NULL,
  email_reply_to TEXT NOT NULL,
  tagline TEXT NOT NULL DEFAULT '',
  features_json TEXT NOT NULL DEFAULT '{}',
  security_json TEXT NOT NULL DEFAULT '{}',
  microsoft_json TEXT NOT NULL DEFAULT '{}'
);

CREATE TABLE IF NOT EXISTS device_pairings (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  token_hash TEXT NOT NULL,
  device TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  revoked_at TEXT
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('worker', 'foreman', 'admin', 'shop', 'pm')),
  pin_salt TEXT NOT NULL DEFAULT '',
  pin_hash TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL DEFAULT '',
  department TEXT NOT NULL DEFAULT '',
  active BOOLEAN NOT NULL DEFAULT TRUE,
  safety_coordinator BOOLEAN NOT NULL DEFAULT FALSE,
  field_superintendent BOOLEAN NOT NULL DEFAULT FALSE,
  project_manager BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE TABLE IF NOT EXISTS job_sites (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  job_number TEXT NOT NULL UNIQUE,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  site_address TEXT NOT NULL DEFAULT '',
  gate_gps TEXT NOT NULL DEFAULT '',
  hospital TEXT NOT NULL DEFAULT '',
  trauma TEXT NOT NULL DEFAULT '',
  aed TEXT NOT NULL DEFAULT '',
  kit TEXT NOT NULL DEFAULT '',
  eyewash TEXT NOT NULL DEFAULT '',
  cooling_shelter TEXT NOT NULL DEFAULT '',
  first_aiders TEXT NOT NULL DEFAULT '',
  foreman TEXT NOT NULL DEFAULT '',
  safety_mgr TEXT NOT NULL DEFAULT '',
  gc_contact TEXT NOT NULL DEFAULT '',
  steward TEXT NOT NULL DEFAULT '',
  company_office TEXT NOT NULL DEFAULT '',
  rescue TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS contacts (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  department TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS timesheet_weeks (
  id TEXT PRIMARY KEY,
  foreman_id TEXT NOT NULL REFERENCES users(id),
  week_start TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'submitted', 'approved', 'rejected')),
  review_note TEXT NOT NULL DEFAULT '',
  submitted_at TEXT,
  reviewed_at TEXT,
  reviewed_by TEXT,
  updated_at TEXT NOT NULL,
  UNIQUE (foreman_id, week_start)
);

CREATE TABLE IF NOT EXISTS timesheet_lines (
  id TEXT PRIMARY KEY,
  week_id TEXT NOT NULL REFERENCES timesheet_weeks(id) ON DELETE CASCADE,
  worker_id TEXT,
  worker_name TEXT NOT NULL,
  job_number TEXT NOT NULL,
  job_name TEXT NOT NULL DEFAULT '',
  cost_code TEXT NOT NULL DEFAULT '',
  work_date TEXT NOT NULL,
  regular_hours DOUBLE PRECISION NOT NULL,
  overtime_hours DOUBLE PRECISION NOT NULL,
  notes TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS auth_lockouts (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL,
  account_key TEXT NOT NULL,
  failures INTEGER NOT NULL DEFAULT 0,
  window_start TEXT NOT NULL,
  locked_until TEXT,
  lock_count INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  refresh_hash TEXT NOT NULL,
  created_at TEXT NOT NULL,
  last_seen TEXT NOT NULL,
  last_auth TEXT NOT NULL,
  device TEXT NOT NULL DEFAULT '',
  platform TEXT NOT NULL DEFAULT '',
  ip TEXT NOT NULL DEFAULT '',
  user_agent TEXT NOT NULL DEFAULT '',
  revoked_at TEXT
);

CREATE TABLE IF NOT EXISTS audit_events (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL,
  actor_id TEXT NOT NULL DEFAULT '',
  actor_name TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL DEFAULT '',
  action TEXT NOT NULL,
  target TEXT NOT NULL DEFAULT '',
  ip TEXT NOT NULL DEFAULT '',
  device TEXT NOT NULL DEFAULT '',
  user_agent TEXT NOT NULL DEFAULT '',
  at TEXT NOT NULL,
  outcome TEXT NOT NULL,
  job_number TEXT NOT NULL DEFAULT '',
  detail TEXT NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_lines_week ON timesheet_lines(week_id);
CREATE INDEX IF NOT EXISTS idx_lines_worker ON timesheet_lines(worker_id);
CREATE INDEX IF NOT EXISTS idx_contacts_name ON contacts(name);

CREATE TABLE IF NOT EXISTS site_plans (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('job', 'shop', 'standard')),
  job_number TEXT NOT NULL DEFAULT '',
  example BOOLEAN NOT NULL DEFAULT FALSE,
  example_label TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  hospital TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  steps_json TEXT NOT NULL,
  latitude DOUBLE PRECISION,
  longitude DOUBLE PRECISION,
  sort_order INTEGER NOT NULL DEFAULT 0,
  active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS nonconformances (
  id TEXT PRIMARY KEY,
  job_number TEXT NOT NULL,
  job_name TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL,
  photo_data TEXT,
  reported_by TEXT NOT NULL,
  reported_by_id TEXT,
  reported_at TEXT NOT NULL,
  notify_pm TEXT NOT NULL DEFAULT 'later'
);

CREATE TABLE IF NOT EXISTS ops_records (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  payload TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS app_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS job_budgets (
  job_number TEXT PRIMARY KEY,
  job_name TEXT NOT NULL,
  field_hours DOUBLE PRECISION NOT NULL,
  shop_hours DOUBLE PRECISION NOT NULL,
  pm_user_id TEXT
);

CREATE TABLE IF NOT EXISTS job_hour_alerts (
  job_number TEXT NOT NULL,
  threshold DOUBLE PRECISION NOT NULL,
  sent_at TEXT NOT NULL,
  recipients TEXT NOT NULL,
  PRIMARY KEY (job_number, threshold)
);

CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  job_number TEXT NOT NULL,
  threshold DOUBLE PRECISION NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at TEXT NOT NULL,
  read_at TEXT,
  subject TEXT NOT NULL DEFAULT '',
  html TEXT NOT NULL DEFAULT '',
  text_body TEXT NOT NULL DEFAULT '',
  sent_to TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS workmax_time (
  workmax_id TEXT PRIMARY KEY,
  employee_name TEXT NOT NULL,
  job_number TEXT NOT NULL,
  cost_code TEXT NOT NULL DEFAULT '',
  work_date TEXT NOT NULL,
  regular_hours DOUBLE PRECISION NOT NULL,
  overtime_hours DOUBLE PRECISION NOT NULL,
  source TEXT NOT NULL DEFAULT 'workmax'
);

CREATE TABLE IF NOT EXISTS workmax_tm (
  workmax_id TEXT PRIMARY KEY,
  job_number TEXT NOT NULL,
  ticket_date TEXT NOT NULL,
  description TEXT NOT NULL,
  hours DOUBLE PRECISION NOT NULL,
  status TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'workmax'
);

CREATE TABLE IF NOT EXISTS workmax_injuries (
  workmax_id TEXT PRIMARY KEY,
  job_number TEXT NOT NULL,
  occurred_on TEXT NOT NULL,
  employee_name TEXT NOT NULL,
  summary TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'workmax'
);

CREATE TABLE IF NOT EXISTS workmax_employees (
  workmax_id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL DEFAULT '',
  onboarding_status TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'workmax'
);

CREATE TABLE IF NOT EXISTS workmax_sync (
  id TEXT PRIMARY KEY,
  synced_at TEXT NOT NULL,
  counts_json TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS assistant_log (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  question TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS directory_people (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  trade TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS crew_assignments (
  job_number TEXT NOT NULL,
  user_id TEXT NOT NULL,
  PRIMARY KEY (job_number, user_id)
);

CREATE TABLE IF NOT EXISTS toolbox_talks (
  id TEXT PRIMARY KEY,
  job_number TEXT NOT NULL,
  job_name TEXT NOT NULL DEFAULT '',
  topic TEXT NOT NULL,
  talk_date TEXT NOT NULL,
  created_by_id TEXT NOT NULL,
  created_by_name TEXT NOT NULL,
  attendee_ids TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS jhas (
  id TEXT PRIMARY KEY,
  job_number TEXT NOT NULL,
  job_name TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL,
  jha_date TEXT NOT NULL,
  tasks_json TEXT NOT NULL,
  ppe TEXT NOT NULL DEFAULT '',
  tie_off_plan TEXT NOT NULL DEFAULT '',
  competent_person TEXT NOT NULL DEFAULT '',
  signed_off_by TEXT NOT NULL DEFAULT '',
  signed_off_at TEXT,
  source TEXT NOT NULL DEFAULT 'app',
  source_note TEXT NOT NULL DEFAULT '',
  acknowledgements_json TEXT NOT NULL DEFAULT '[]',
  photos_json TEXT NOT NULL DEFAULT '[]',
  submitted_by_id TEXT,
  pending_foreman_ids_json TEXT NOT NULL DEFAULT '[]'
);

CREATE TABLE IF NOT EXISTS shipments (
  id TEXT PRIMARY KEY,
  job_number TEXT NOT NULL,
  job_name TEXT NOT NULL DEFAULT '',
  load_number TEXT NOT NULL,
  pieces TEXT NOT NULL,
  truck TEXT NOT NULL DEFAULT '',
  driver TEXT NOT NULL DEFAULT '',
  ship_date TEXT NOT NULL,
  status TEXT NOT NULL,
  delivery_note TEXT NOT NULL DEFAULT '',
  delivery_photo TEXT,
  delivered_at TEXT,
  delivered_by TEXT,
  source TEXT NOT NULL DEFAULT 'demo'
);

CREATE TABLE IF NOT EXISTS shop_receipts (
  id TEXT PRIMARY KEY,
  supplier TEXT NOT NULL,
  po_number TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL,
  expected_on TEXT NOT NULL,
  received_on TEXT,
  status TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT ''
);
`;

let singleton: Promise<Database> | null = null;

function serverRoot(): string {
  return path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
}

export function dataDirectory(): string {
  return process.env.PGDATA || path.join(serverRoot(), 'data', 'pglite');
}

async function openPg(connectionString: string): Promise<Database> {
  const pool = new pg.Pool({ connectionString });
  const query: QueryFn = async <T extends Row>(sql: string, params: unknown[] = []) => {
    const result = await pool.query(sql, params);
    return result.rows as T[];
  };
  return {
    label: 'hosted Postgres',
    query,
    async exec(sql) {
      await pool.query(sql);
    },
    async transaction(fn) {
      const client = await pool.connect();
      const txQuery: QueryFn = async <T extends Row>(sql: string, params: unknown[] = []) => {
        const result = await client.query(sql, params);
        return result.rows as T[];
      };
      try {
        await client.query('BEGIN');
        const value = await fn(txQuery);
        await client.query('COMMIT');
        return value;
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      } finally {
        client.release();
      }
    },
    async close() {
      await pool.end();
    },
  };
}

async function openPglite(dir: string): Promise<Database> {
  mkdirSync(dir, { recursive: true });
  const db = new PGlite(dir);
  await db.waitReady;
  const query: QueryFn = async <T extends Row>(sql: string, params: unknown[] = []) => {
    const result = await db.query(sql, params);
    return result.rows as T[];
  };
  return {
    label: 'local Postgres (PGlite)',
    query,
    async exec(sql) {
      await db.exec(sql);
    },
    async transaction(fn) {
      return db.transaction(async (tx) => {
        const txQuery: QueryFn = async <T extends Row>(sql: string, params: unknown[] = []) => {
          const result = await tx.query(sql, params);
          return result.rows as T[];
        };
        return fn(txQuery);
      });
    },
    async close() {
      await db.close();
    },
  };
}

export function getDb(): Promise<Database> {
  if (!singleton) {
    const url = process.env.DATABASE_URL?.trim();
    singleton = url ? openPg(url) : openPglite(dataDirectory());
  }
  return singleton;
}

export async function migrate(db: Database): Promise<void> {
  await db.exec(SCHEMA);
  await db.exec(`
    ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
    ALTER TABLE users ADD CONSTRAINT users_role_check CHECK (role IN ('worker', 'foreman', 'admin', 'shop', 'pm'));
    ALTER TABLE users ADD COLUMN IF NOT EXISTS safety_coordinator BOOLEAN NOT NULL DEFAULT FALSE;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS field_superintendent BOOLEAN NOT NULL DEFAULT FALSE;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS project_manager BOOLEAN NOT NULL DEFAULT FALSE;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS pin_salt TEXT NOT NULL DEFAULT '';
    ALTER TABLE users ADD COLUMN IF NOT EXISTS pin_hash TEXT NOT NULL DEFAULT '';
    ALTER TABLE site_plans ADD COLUMN IF NOT EXISTS latitude DOUBLE PRECISION;
    ALTER TABLE site_plans ADD COLUMN IF NOT EXISTS longitude DOUBLE PRECISION;
    ALTER TABLE jhas ADD COLUMN IF NOT EXISTS photos_json TEXT NOT NULL DEFAULT '[]';
    ALTER TABLE jhas ADD COLUMN IF NOT EXISTS submitted_by_id TEXT;
    ALTER TABLE jhas ADD COLUMN IF NOT EXISTS pending_foreman_ids_json TEXT NOT NULL DEFAULT '[]';
    ALTER TABLE nonconformances ADD COLUMN IF NOT EXISTS closed_at TEXT;
    ALTER TABLE nonconformances ADD COLUMN IF NOT EXISTS occurred_in TEXT NOT NULL DEFAULT '';
    ALTER TABLE nonconformances ADD COLUMN IF NOT EXISTS corrective_action TEXT NOT NULL DEFAULT '';
    ALTER TABLE nonconformances ADD COLUMN IF NOT EXISTS improvement_note TEXT NOT NULL DEFAULT '';
    ALTER TABLE shipments ADD COLUMN IF NOT EXISTS weight_lb DOUBLE PRECISION;
    ALTER TABLE shipments ADD COLUMN IF NOT EXISTS notes TEXT NOT NULL DEFAULT '';
    ALTER TABLE shipments ADD COLUMN IF NOT EXISTS pieces_json TEXT NOT NULL DEFAULT '[]';
    ALTER TABLE shipments ADD COLUMN IF NOT EXISTS history_json TEXT NOT NULL DEFAULT '[]';
    ALTER TABLE shipments ADD COLUMN IF NOT EXISTS ship_time TEXT NOT NULL DEFAULT '';
    ALTER TABLE companies ADD COLUMN IF NOT EXISTS security_json TEXT NOT NULL DEFAULT '{}';
    ALTER TABLE companies ADD COLUMN IF NOT EXISTS microsoft_json TEXT NOT NULL DEFAULT '{}';
    ALTER TABLE companies ADD COLUMN IF NOT EXISTS delivery_json TEXT NOT NULL DEFAULT '{}';
    ALTER TABLE companies ADD COLUMN IF NOT EXISTS permissions_json TEXT NOT NULL DEFAULT '{}';
    CREATE TABLE IF NOT EXISTS user_permissions (
      company_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      overrides_json TEXT NOT NULL DEFAULT '{}',
      PRIMARY KEY (company_id, user_id)
    );
    ALTER TABLE shipments ADD COLUMN IF NOT EXISTS trailer TEXT NOT NULL DEFAULT '';
    ALTER TABLE shipments ADD COLUMN IF NOT EXISTS shipper TEXT NOT NULL DEFAULT '';
    ALTER TABLE shipments ADD COLUMN IF NOT EXISTS truck_type TEXT NOT NULL DEFAULT '';
    ALTER TABLE shipments ADD COLUMN IF NOT EXISTS delivery_time TEXT NOT NULL DEFAULT '';
    ALTER TABLE shipments ADD COLUMN IF NOT EXISTS delivery_address TEXT NOT NULL DEFAULT '';
    ALTER TABLE shipments ADD COLUMN IF NOT EXISTS site_contacts TEXT NOT NULL DEFAULT '';
    ALTER TABLE shipments ADD COLUMN IF NOT EXISTS site_contact_phones TEXT NOT NULL DEFAULT '';
    ALTER TABLE shipments ADD COLUMN IF NOT EXISTS pm_name TEXT NOT NULL DEFAULT '';
    UPDATE shipments SET status = 'Ready to Ship' WHERE status IN ('scheduled', 'in_transit');
    UPDATE shipments SET status = 'Not started' WHERE status = 'Scheduled';
    UPDATE shipments SET status = 'Loading' WHERE status = 'loaded';
    UPDATE shipments SET status = 'Delivered' WHERE status = 'delivered';
    UPDATE shipments SET trailer = truck WHERE trailer = '' AND truck <> '';
    CREATE TABLE IF NOT EXISTS schedule_books (
      company_id TEXT PRIMARY KEY,
      tasks_json TEXT NOT NULL DEFAULT '[]',
      holidays_json TEXT NOT NULL DEFAULT '[]'
    );
    ALTER TABLE schedule_books ADD COLUMN IF NOT EXISTS categories_json TEXT NOT NULL DEFAULT '[]';
    CREATE TABLE IF NOT EXISTS backup_settings (
      company_id TEXT PRIMARY KEY,
      enabled BOOLEAN NOT NULL DEFAULT FALSE,
      nightly_time TEXT NOT NULL DEFAULT '02:00',
      retention_days INTEGER NOT NULL DEFAULT 30,
      destination TEXT NOT NULL DEFAULT 'Server Storage'
    );
    CREATE TABLE IF NOT EXISTS backup_runs (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL,
      created_at TEXT NOT NULL,
      trigger TEXT NOT NULL,
      row_counts_json TEXT NOT NULL DEFAULT '{}',
      size_bytes INTEGER NOT NULL DEFAULT 0,
      sha256 TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'ok',
      filename TEXT NOT NULL DEFAULT ''
    );
    CREATE TABLE IF NOT EXISTS api_tokens (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      name TEXT NOT NULL DEFAULT 'Bot',
      token_hash TEXT NOT NULL,
      prefix TEXT NOT NULL,
      created_at TEXT NOT NULL,
      revoked BOOLEAN NOT NULL DEFAULT FALSE
    );
    CREATE TABLE IF NOT EXISTS crane_lift_plans (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL,
      job_number TEXT NOT NULL,
      title TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'draft',
      config_json TEXT NOT NULL DEFAULT '{}',
      calcs_json TEXT NOT NULL DEFAULT '{}',
      snapshots_json TEXT NOT NULL DEFAULT '{}',
      created_by TEXT NOT NULL,
      created_by_name TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      reviewed_by TEXT,
      reviewed_by_name TEXT,
      reviewed_at TEXT,
      review_notes TEXT NOT NULL DEFAULT ''
    );
    CREATE TABLE IF NOT EXISTS import_history (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL,
      actor_id TEXT NOT NULL,
      actor_name TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      action TEXT NOT NULL,
      kind TEXT NOT NULL,
      filename TEXT NOT NULL DEFAULT '',
      summary TEXT NOT NULL DEFAULT '',
      snapshot_json TEXT NOT NULL DEFAULT '{}',
      undone_at TEXT
    );
  `);
  const tenantTables = [
    'users', 'job_sites', 'contacts', 'timesheet_weeks', 'timesheet_lines', 'site_plans', 'nonconformances',
    'ops_records', 'app_settings', 'job_budgets', 'job_hour_alerts', 'notifications', 'workmax_time', 'workmax_tm',
    'workmax_injuries', 'workmax_employees', 'workmax_sync', 'assistant_log', 'directory_people', 'crew_assignments',
    'toolbox_talks', 'jhas', 'shipments', 'shop_receipts',
  ];
  for (const table of tenantTables) {
    await db.exec(`ALTER TABLE ${table} ADD COLUMN IF NOT EXISTS company_id TEXT NOT NULL DEFAULT 'co-mull'`);
  }
}

export async function closeDb(): Promise<void> {
  if (!singleton) return;
  const db = await singleton;
  singleton = null;
  await db.close();
}
