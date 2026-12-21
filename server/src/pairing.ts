import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { Database } from './db';

let raw: Database | null = null;

export function bindPairing(db: Database): void {
  raw = db;
}

function db(): Database {
  if (!raw) throw new Error('Pairing store is not ready.');
  return raw;
}

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export async function issuePairing(companyId: string, userId: string, device: string): Promise<string> {
  const token = randomBytes(24).toString('hex');
  await db().query(
    `INSERT INTO device_pairings (id, company_id, user_id, token_hash, device, created_at, revoked_at)
     VALUES ($1,$2,$3,$4,$5,$6,NULL)`,
    [randomUUID(), companyId, userId, hashToken(token), device.slice(0, 80), new Date().toISOString()],
  );
  return token;
}

export async function readPairing(token: string): Promise<{ companyId: string; userId: string } | null> {
  if (!token) return null;
  const rows = await db().query(
    'SELECT company_id, user_id FROM device_pairings WHERE token_hash = $1 AND revoked_at IS NULL',
    [hashToken(token)],
  );
  if (!rows[0]) return null;
  return { companyId: String(rows[0].company_id), userId: String(rows[0].user_id) };
}

export async function revokePairing(token: string): Promise<void> {
  if (!token) return;
  await db().query('UPDATE device_pairings SET revoked_at = $1 WHERE token_hash = $2 AND revoked_at IS NULL', [new Date().toISOString(), hashToken(token)]);
}

export async function revokeUserPairings(companyId: string, userId: string): Promise<void> {
  await db().query(
    'UPDATE device_pairings SET revoked_at = $1 WHERE company_id = $2 AND user_id = $3 AND revoked_at IS NULL',
    [new Date().toISOString(), companyId, userId],
  );
}
