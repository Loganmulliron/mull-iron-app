import { builtinPermissions, overrideCount, readPermissionSet, resolvePermissions, type PermissionOverride } from '../../../shared/permissions';
import { VIEW_ROLES, defaultView, type ViewRole } from '../../../shared/roles';
import { getActiveView } from './viewRole';
import type { User } from './domain';

type Db = {
  companyId?: string;
  permissionRoles?: Record<string, PermissionOverride>;
  permissionUsers?: Record<string, PermissionOverride>;
};

export function demoAccess(db: Db, user: User) {
  const view = ((getActiveView() as ViewRole | null) ?? defaultView(user));
  return resolvePermissions({
    view,
    roleDefaults: db.permissionRoles?.[view] ?? null,
    userOverride: db.permissionUsers?.[user.id] ?? null,
  });
}

export function routeDemoPermissions(db: Db, method: string, path: string, body: Record<string, unknown>, user: User) {
  if (method === 'GET' && path === '/api/me/permissions') return { status: 200, json: { permissions: demoAccess(db, user) } };
  if (!path.startsWith('/api/admin/permissions')) return null;
  if (user.role !== 'admin') return { status: 403, json: { error: 'You do not have access to that.' } };
  db.permissionRoles ??= {};
  db.permissionUsers ??= {};
  if (method === 'GET' && path === '/api/admin/permissions') {
    return {
      status: 200,
      json: {
        roles: VIEW_ROLES.map((role) => ({
          id: role.id,
          label: role.label,
          permissions: readPermissionSet({ ...builtinPermissions(role.id), ...(db.permissionRoles?.[role.id] ?? {}) }, builtinPermissions(role.id)),
          customized: Boolean(db.permissionRoles?.[role.id]),
        })),
        users: [],
      },
    };
  }
  const roleMatch = path.match(/^\/api\/admin\/permissions\/roles\/([^/]+)$/);
  if (roleMatch && method === 'PUT') {
    const role = decodeURIComponent(roleMatch[1]);
    if (body.reset) delete db.permissionRoles[role];
    else db.permissionRoles[role] = body as PermissionOverride;
    return { status: 200, json: { ok: true } };
  }
  const userMatch = path.match(/^\/api\/admin\/permissions\/users\/([^/]+)$/);
  if (userMatch && method === 'PUT') {
    const id = decodeURIComponent(userMatch[1]);
    if (body.reset) delete db.permissionUsers[id];
    else db.permissionUsers[id] = body as PermissionOverride;
    return { status: 200, json: { ok: true } };
  }
  void overrideCount;
  return null;
}
