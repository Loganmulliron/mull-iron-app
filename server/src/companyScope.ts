import { AsyncLocalStorage } from 'node:async_hooks';
import type { Database, QueryFn } from './db';

export const companyStore = new AsyncLocalStorage<string>();

const TENANT_TABLES = new Set([
  'users',
  'job_sites',
  'contacts',
  'timesheet_weeks',
  'timesheet_lines',
  'site_plans',
  'nonconformances',
  'ops_records',
  'app_settings',
  'job_budgets',
  'job_hour_alerts',
  'notifications',
  'workmax_time',
  'workmax_tm',
  'workmax_injuries',
  'workmax_employees',
  'workmax_sync',
  'assistant_log',
  'directory_people',
  'crew_assignments',
  'toolbox_talks',
  'jhas',
  'shipments',
  'shop_receipts',
  'api_tokens',
  'schedule_books',
  'user_permissions',
  'backup_settings',
  'backup_runs',
  'crane_lift_plans',
]);

const ALIAS_WORDS = new Set(['set', 'where', 'join', 'left', 'right', 'inner', 'outer', 'on', 'order', 'group', 'limit', 'returning', 'values', 'select', 'as']);

export function applyCompanyScope(sql: string, params: unknown[] = [], companyId: string): { sql: string; params: unknown[] } {
  if (/\bcompany_id\b/i.test(sql)) return { sql, params };
  const insert = sql.match(/^\s*INSERT\s+INTO\s+([a-z_]+)\s*\(([\s\S]*?)\)\s*VALUES\s*\(([\s\S]*?)\)/i);
  if (insert) {
    const table = insert[1].toLowerCase();
    if (!TENANT_TABLES.has(table)) return { sql, params };
    const cols = `${insert[2].trim()}, company_id`;
    const vals = `${insert[3].trim()}, $${params.length + 1}`;
    const head = `INSERT INTO ${insert[1]} (${cols}) VALUES (${vals})`;
    const start = insert.index ?? 0;
    return { sql: sql.slice(0, start) + head + sql.slice(start + insert[0].length), params: [...params, companyId] };
  }
  const additions: string[] = [];
  const re = /\b(?:FROM|JOIN|UPDATE|(?:DELETE\s+FROM))\s+([a-z_]+)(?:\s+(?:AS\s+)?([a-z_]+))?/gi;
  let match: RegExpExecArray | null;
  while ((match = re.exec(sql))) {
    const table = match[1].toLowerCase();
    if (!TENANT_TABLES.has(table)) continue;
    const aliasWord = match[2]?.toLowerCase();
    const alias = aliasWord && !ALIAS_WORDS.has(aliasWord) ? match[2] : table;
    const qual = `${alias}.company_id`;
    if (!additions.includes(qual)) additions.push(qual);
  }
  if (!additions.length) return { sql, params };
  const nextParams = [...params];
  const filter = additions
    .map((qual) => {
      nextParams.push(companyId);
      return `${qual} = $${nextParams.length}`;
    })
    .join(' AND ');
  if (/\bWHERE\b/i.test(sql)) return { sql: sql.replace(/\bWHERE\b/i, () => `WHERE ${filter} AND `), params: nextParams };
  const boundary = /\b(ORDER\s+BY|GROUP\s+BY|LIMIT|RETURNING)\b/i;
  if (boundary.test(sql)) return { sql: sql.replace(boundary, (clause) => `WHERE ${filter} ${clause}`), params: nextParams };
  return { sql: `${sql} WHERE ${filter}`, params: nextParams };
}

export function wrapCompany(raw: Database): Database {
  const query: QueryFn = (sql, params) => {
    const companyId = companyStore.getStore();
    if (!companyId) return raw.query(sql, params);
    const next = applyCompanyScope(sql, params ?? [], companyId);
    return raw.query(next.sql, next.params);
  };
  return {
    query,
    exec: (sql) => raw.exec(sql),
    transaction: (fn) =>
      raw.transaction((inner) =>
        fn((sql, params) => {
          const companyId = companyStore.getStore();
          if (!companyId) return inner(sql, params);
          const next = applyCompanyScope(sql, params ?? [], companyId);
          return inner(next.sql, next.params);
        }),
      ),
    close: () => raw.close(),
    label: raw.label,
  };
}
