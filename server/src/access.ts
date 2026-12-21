import { resolvePermissions, type PermissionOverride, type PermissionSet } from '../../shared/permissions';
import type { ViewRole } from '../../shared/roles';
import type { User } from '../../shared/types';
import type { Database } from './db';

export async function accessFor(db: Database, user: User, view: ViewRole): Promise<PermissionSet> {
  const company = await db.query('SELECT features_json, permissions_json FROM companies WHERE id = $1', [user.companyId]);
  const features = JSON.parse(String(company[0]?.features_json || '{}')) as { shop?: boolean; schedule?: boolean; weather?: boolean };
  const roles = JSON.parse(String(company[0]?.permissions_json || '{}')) as Record<string, PermissionOverride>;
  const rows = await db.query('SELECT overrides_json FROM user_permissions WHERE user_id = $1', [user.id]);
  const userOverride = rows[0] ? JSON.parse(String(rows[0].overrides_json)) as PermissionOverride : null;
  return resolvePermissions({ view, features, roleDefaults: roles[view] ?? null, userOverride });
}
