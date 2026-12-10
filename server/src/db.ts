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
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('worker', 'foreman', 'admin', 'shop')),
  phone TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL DEFAULT '',
  department TEXT NOT NULL DEFAULT '',
  active BOOLEAN NOT NULL DEFAULT TRUE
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
  sort_order INTEGER NOT NULL DEFAULT 0,
  active BOOLEAN NOT NULL DEFAULT TRUE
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
    ALTER TABLE users ADD CONSTRAINT users_role_check CHECK (role IN ('worker', 'foreman', 'admin', 'shop'));
  `);
}

export async function closeDb(): Promise<void> {
  if (!singleton) return;
  const db = await singleton;
  singleton = null;
  await db.close();
}
