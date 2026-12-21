import type { ViewRole } from './roles';

export type AccessLevel = 'none' | 'view' | 'edit' | 'use';
export type JobScope = 'assigned_only' | 'all_company_jobs';

export type PermissionSet = {
  deliveries: 'none' | 'view' | 'edit';
  schedule: 'none' | 'view' | 'edit';
  job_hours: 'none' | 'view' | 'edit';
  weather: 'none' | 'view';
  safety: 'none' | 'view' | 'edit';
  certs: 'none' | 'view' | 'edit';
  assistant: 'none' | 'use';
  exports: 'none' | 'use';
  bot_api: 'none' | 'use';
  job_scope: JobScope;
};

export type PermissionOverride = Partial<PermissionSet>;

export const PERMISSION_MODULES: { key: keyof PermissionSet; label: string; levels: string[] }[] = [
  { key: 'deliveries', label: 'Deliveries', levels: ['none', 'view', 'edit'] },
  { key: 'schedule', label: 'Schedule', levels: ['none', 'view', 'edit'] },
  { key: 'job_hours', label: 'Job hours', levels: ['none', 'view', 'edit'] },
  { key: 'weather', label: 'Weather', levels: ['none', 'view'] },
  { key: 'safety', label: 'Safety', levels: ['none', 'view', 'edit'] },
  { key: 'certs', label: 'Certs', levels: ['none', 'view', 'edit'] },
  { key: 'assistant', label: 'Assistant', levels: ['none', 'use'] },
  { key: 'exports', label: 'Exports', levels: ['none', 'use'] },
  { key: 'bot_api', label: 'Bot API', levels: ['none', 'use'] },
  { key: 'job_scope', label: 'Jobs', levels: ['assigned_only', 'all_company_jobs'] },
];

const FIELD: PermissionSet = {
  deliveries: 'none', schedule: 'none', job_hours: 'none', weather: 'none', safety: 'edit', certs: 'view',
  assistant: 'none', exports: 'none', bot_api: 'use', job_scope: 'assigned_only',
};

export function builtinPermissions(view: ViewRole): PermissionSet {
  if (view === 'admin') {
    return { deliveries: 'edit', schedule: 'edit', job_hours: 'edit', weather: 'view', safety: 'edit', certs: 'edit', assistant: 'use', exports: 'use', bot_api: 'use', job_scope: 'all_company_jobs' };
  }
  if (view === 'projectManager') {
    return { deliveries: 'edit', schedule: 'edit', job_hours: 'edit', weather: 'view', safety: 'view', certs: 'view', assistant: 'use', exports: 'use', bot_api: 'use', job_scope: 'assigned_only' };
  }
  if (view === 'fieldSuperintendent') {
    return { deliveries: 'edit', schedule: 'edit', job_hours: 'view', weather: 'view', safety: 'edit', certs: 'view', assistant: 'use', exports: 'use', bot_api: 'use', job_scope: 'all_company_jobs' };
  }
  if (view === 'safetyCoordinator') {
    return { ...FIELD, certs: 'edit', assistant: 'use', exports: 'use', safety: 'edit' };
  }
  if (view === 'foreman') {
    return { ...FIELD, deliveries: 'view', schedule: 'view', job_hours: 'view', safety: 'edit' };
  }
  if (view === 'shop') {
    return { ...FIELD, deliveries: 'edit', safety: 'view', job_scope: 'all_company_jobs' };
  }
  return { ...FIELD };
}

function pickLevel<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return allowed.includes(value as T) ? (value as T) : fallback;
}

export function readPermissionSet(value: unknown, fallback: PermissionSet): PermissionSet {
  const raw = (value ?? {}) as Partial<PermissionSet>;
  return {
    deliveries: pickLevel(raw.deliveries, ['none', 'view', 'edit'], fallback.deliveries),
    schedule: pickLevel(raw.schedule, ['none', 'view', 'edit'], fallback.schedule),
    job_hours: pickLevel(raw.job_hours, ['none', 'view', 'edit'], fallback.job_hours),
    weather: pickLevel(raw.weather, ['none', 'view'], fallback.weather),
    safety: pickLevel(raw.safety, ['none', 'view', 'edit'], fallback.safety),
    certs: pickLevel(raw.certs, ['none', 'view', 'edit'], fallback.certs),
    assistant: pickLevel(raw.assistant, ['none', 'use'], fallback.assistant),
    exports: pickLevel(raw.exports, ['none', 'use'], fallback.exports),
    bot_api: pickLevel(raw.bot_api, ['none', 'use'], fallback.bot_api),
    job_scope: pickLevel(raw.job_scope, ['assigned_only', 'all_company_jobs'], fallback.job_scope),
  };
}

export function resolvePermissions(input: {
  view: ViewRole;
  features?: { shop?: boolean; schedule?: boolean; weather?: boolean };
  roleDefaults?: PermissionOverride | null;
  userOverride?: PermissionOverride | null;
}): PermissionSet {
  const builtin = builtinPermissions(input.view);
  const role = readPermissionSet({ ...builtin, ...(input.roleDefaults ?? {}) }, builtin);
  const resolved = readPermissionSet({ ...role, ...(input.userOverride ?? {}) }, role);
  if (input.features?.shop === false) resolved.deliveries = 'none';
  if (input.features?.schedule === false) resolved.schedule = 'none';
  if (input.features?.weather === false) resolved.weather = 'none';
  return resolved;
}

export function allows(level: string, need: 'view' | 'edit' | 'use'): boolean {
  if (need === 'use') return level === 'use';
  if (need === 'edit') return level === 'edit';
  return level === 'view' || level === 'edit';
}

export function overrideCount(override: PermissionOverride | null | undefined): number {
  return override ? Object.keys(override).length : 0;
}
