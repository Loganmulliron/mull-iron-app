import { strToU8, zipSync } from 'fflate';

export type BackupSettings = {
  enabled: boolean;
  nightlyTime: string;
  retentionDays: number;
  destination: 'Server Storage' | 'OneDrive' | 'Google Drive' | 'S3-R2';
};

export type BackupCounts = Record<string, number>;

export type BackupSource = {
  companyId: string;
  companySlug: string;
  companyName: string;
  generatedAt: string;
  deliveries: Record<string, unknown>[];
  schedule: Record<string, unknown>[];
  jobs: Record<string, unknown>[];
  dailyReports: Record<string, unknown>[];
  jhas: Record<string, unknown>[];
  certifications: Record<string, unknown>[];
  nonconformances: Record<string, unknown>[];
  employees: Record<string, unknown>[];
};

export const DEFAULT_BACKUP_SETTINGS: BackupSettings = {
  enabled: false,
  nightlyTime: '02:00',
  retentionDays: 30,
  destination: 'Server Storage',
};

const SECRET_KEYS = ['password', 'passwordHash', 'password_hash', 'pin', 'pinHash', 'pin_hash', 'pinSalt', 'pin_salt', 'token', 'tokenHash', 'token_hash', 'apiToken'];

export function readBackupSettings(value: unknown): BackupSettings {
  const raw = (value ?? {}) as Partial<BackupSettings>;
  const destination = raw.destination;
  const allowed = ['Server Storage', 'OneDrive', 'Google Drive', 'S3-R2'] as const;
  const time = String(raw.nightlyTime ?? DEFAULT_BACKUP_SETTINGS.nightlyTime);
  return {
    enabled: raw.enabled === true,
    nightlyTime: /^\d{2}:\d{2}$/.test(time) ? time : DEFAULT_BACKUP_SETTINGS.nightlyTime,
    retentionDays: Math.min(365, Math.max(1, Number(raw.retentionDays) || DEFAULT_BACKUP_SETTINGS.retentionDays)),
    destination: allowed.includes(destination as BackupSettings['destination']) ? (destination as BackupSettings['destination']) : 'Server Storage',
  };
}

export function companySlug(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'company';
}

export function publicEmployee(row: Record<string, unknown>): Record<string, unknown> {
  const clean: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(row)) {
    if (SECRET_KEYS.some((secret) => key.toLowerCase().includes(secret.toLowerCase()))) continue;
    clean[key] = value;
  }
  return clean;
}

function csvCell(value: unknown): string {
  const text = value == null ? '' : typeof value === 'object' ? JSON.stringify(value) : String(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function toCsv(rows: Record<string, unknown>[]): string {
  if (!rows.length) return '';
  const keys = [...new Set(rows.flatMap((row) => Object.keys(row)))];
  return [keys.join(','), ...rows.map((row) => keys.map((key) => csvCell(row[key])).join(','))].join('\n');
}

export function backupFilename(slug: string, day: string): string {
  return `${slug}-backup-${day}.zip`;
}

export async function sha256Hex(bytes: Uint8Array | string): Promise<string> {
  const source = typeof bytes === 'string' ? new TextEncoder().encode(bytes) : bytes;
  const data = new Uint8Array(source.byteLength);
  data.set(source);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function snapshotPayload(source: BackupSource) {
  return {
    companyId: source.companyId,
    companyName: source.companyName,
    generatedAt: source.generatedAt,
    deliveries: source.deliveries,
    schedule: source.schedule,
    jobs: source.jobs,
    dailyReports: source.dailyReports,
    jhas: source.jhas,
    certifications: source.certifications,
    nonconformances: source.nonconformances,
    employees: source.employees.map(publicEmployee),
  };
}

export function verifySnapshot(snapshot: unknown): { ok: boolean; counts: BackupCounts; errors: string[] } {
  const errors: string[] = [];
  const row = (snapshot ?? {}) as Record<string, unknown>;
  const keys = ['deliveries', 'schedule', 'jobs', 'dailyReports', 'jhas', 'certifications', 'nonconformances', 'employees'] as const;
  const counts: BackupCounts = {};
  if (!row.companyId || !row.generatedAt) errors.push('Snapshot is missing company or timestamp.');
  for (const key of keys) {
    if (!Array.isArray(row[key])) errors.push(`${key} must be a list.`);
    else counts[key] = (row[key] as unknown[]).length;
  }
  const employees = Array.isArray(row.employees) ? (row.employees as Record<string, unknown>[]) : [];
  for (const person of employees) {
    for (const key of Object.keys(person)) {
      if (SECRET_KEYS.some((secret) => key.toLowerCase().includes(secret.toLowerCase()))) errors.push('Employee rows must not include secrets.');
    }
  }
  const blob = JSON.stringify(snapshot ?? {});
  if (/password_hash|pin_hash|token_hash/.test(blob)) errors.push('Snapshot contains a secret hash.');
  return { ok: errors.length === 0, counts, errors };
}

export async function buildBackupZip(source: BackupSource): Promise<{
  filename: string;
  bytes: Uint8Array;
  sha256: string;
  counts: BackupCounts;
  manifest: Record<string, unknown>;
}> {
  const snapshot = snapshotPayload(source);
  const files: Record<string, string> = {
    'deliveries.csv': toCsv(snapshot.deliveries as Record<string, unknown>[]),
    'schedule-gantt.csv': toCsv(snapshot.schedule as Record<string, unknown>[]),
    'jobs.csv': toCsv(snapshot.jobs as Record<string, unknown>[]),
    'daily-reports.csv': toCsv(snapshot.dailyReports as Record<string, unknown>[]),
    'jhas.csv': toCsv(snapshot.jhas as Record<string, unknown>[]),
    'certifications.csv': toCsv(snapshot.certifications as Record<string, unknown>[]),
    'nonconformances.csv': toCsv(snapshot.nonconformances as Record<string, unknown>[]),
    'employees.csv': toCsv(snapshot.employees as Record<string, unknown>[]),
    'full-snapshot.json': JSON.stringify(snapshot, null, 2),
  };
  const counts: BackupCounts = {
    deliveries: snapshot.deliveries.length,
    schedule: snapshot.schedule.length,
    jobs: snapshot.jobs.length,
    dailyReports: snapshot.dailyReports.length,
    jhas: snapshot.jhas.length,
    certifications: snapshot.certifications.length,
    nonconformances: snapshot.nonconformances.length,
    employees: snapshot.employees.length,
  };
  const checksums: Record<string, string> = {};
  for (const [name, text] of Object.entries(files)) checksums[name] = await sha256Hex(text);
  const manifest = {
    companyId: source.companyId,
    companyName: source.companyName,
    generatedAt: source.generatedAt,
    counts,
    checksums,
  };
  files['manifest.json'] = JSON.stringify(manifest, null, 2);
  const zipped = zipSync(Object.fromEntries(Object.entries(files).map(([name, text]) => [name, strToU8(text)])));
  const day = source.generatedAt.slice(0, 10);
  return {
    filename: backupFilename(source.companySlug, day),
    bytes: zipped,
    sha256: await sha256Hex(zipped),
    counts,
    manifest,
  };
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  bytes.forEach((byte) => {
    binary += String.fromCharCode(byte);
  });
  return btoa(binary);
}
