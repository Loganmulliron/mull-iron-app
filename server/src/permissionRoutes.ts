import type { Express, Request } from 'express';
import { builtinPermissions, overrideCount, readPermissionSet, resolvePermissions, type PermissionOverride } from '../../shared/permissions';
import { VIEW_ROLES, type ViewRole } from '../../shared/roles';
import type { User } from '../../shared/types';
import { clientIp, deviceName, writeAudit } from './security';
import type { Database } from './db';
import { HttpError } from './http';
import { viewFrom } from './hoursRoutes';
import { accessFor } from './access';

type Auth = { requireUser(req: Request): Promise<User> };

export function mountPermissionRoutes(app: Express, db: Database, auth: Auth) {
  app.get('/api/me/permissions', async (req, res) => {
    const user = await auth.requireUser(req);
    const view = viewFrom(req, user);
    res.json({ permissions: await accessFor(db, user, view) });
  });

  app.get('/api/admin/permissions', async (req, res) => {
    const user = await auth.requireUser(req);
    if (user.role !== 'admin') throw new HttpError(403, 'You do not have access to that.');
    const company = await db.query('SELECT permissions_json, features_json FROM companies WHERE id = $1', [user.companyId]);
    const roles = JSON.parse(String(company[0]?.permissions_json || '{}')) as Record<string, PermissionOverride>;
    const people = await db.query('SELECT id, name, role FROM users WHERE active = TRUE ORDER BY name');
    const overrides = await db.query('SELECT user_id, overrides_json FROM user_permissions');
    const byUser = new Map(overrides.map((row) => [String(row.user_id), JSON.parse(String(row.overrides_json)) as PermissionOverride]));
    res.json({
      roles: VIEW_ROLES.map((role) => ({
        id: role.id,
        label: role.label,
        permissions: readPermissionSet({ ...builtinPermissions(role.id), ...(roles[role.id] ?? {}) }, builtinPermissions(role.id)),
        customized: Boolean(roles[role.id]),
      })),
      users: people.map((row) => ({
        id: String(row.id),
        name: String(row.name),
        role: String(row.role),
        overrides: byUser.get(String(row.id)) ?? {},
        overrideCount: overrideCount(byUser.get(String(row.id))),
      })),
    });
  });

  app.put('/api/admin/permissions/roles/:role', async (req, res) => {
    const user = await auth.requireUser(req);
    if (user.role !== 'admin') throw new HttpError(403, 'You do not have access to that.');
    const role = String(req.params.role) as ViewRole;
    if (!VIEW_ROLES.some((item) => item.id === role)) throw new HttpError(400, 'Pick a role.');
    const company = await db.query('SELECT permissions_json FROM companies WHERE id = $1', [user.companyId]);
    const roles = JSON.parse(String(company[0]?.permissions_json || '{}')) as Record<string, PermissionOverride>;
    if (req.body?.reset) delete roles[role];
    else roles[role] = readPermissionSet({ ...builtinPermissions(role), ...(req.body ?? {}) }, builtinPermissions(role));
    await db.query('UPDATE companies SET permissions_json = $1 WHERE id = $2', [JSON.stringify(roles), user.companyId]);
    await writeAudit({ companyId: user.companyId ?? '', actorId: user.id, actorName: user.name, role: user.role, action: 'permission.role', target: role, ip: clientIp(req), device: deviceName(String(req.headers['user-agent'] ?? '')), userAgent: String(req.headers['user-agent'] ?? ''), outcome: 'ok', jobNumber: '', detail: req.body?.reset ? 'Role permissions reset' : 'Role permissions saved' });
    res.json({ ok: true });
  });

  app.put('/api/admin/permissions/users/:id', async (req, res) => {
    const user = await auth.requireUser(req);
    if (user.role !== 'admin') throw new HttpError(403, 'You do not have access to that.');
    const id = String(req.params.id);
    const found = await db.query('SELECT id, role FROM users WHERE id = $1', [id]);
    if (!found[0]) throw new HttpError(404, 'Person not found.');
    if (req.body?.reset) {
      await db.query('DELETE FROM user_permissions WHERE user_id = $1', [id]);
    } else {
      const overrides = (req.body ?? {}) as PermissionOverride;
      await db.query(
        `INSERT INTO user_permissions (company_id, user_id, overrides_json) VALUES ($1,$2,$3)
         ON CONFLICT (company_id, user_id) DO UPDATE SET overrides_json = $3`,
        [user.companyId, id, JSON.stringify(overrides)],
      );
    }
    await writeAudit({ companyId: user.companyId ?? '', actorId: user.id, actorName: user.name, role: user.role, action: 'permission.user', target: id, ip: clientIp(req), device: deviceName(String(req.headers['user-agent'] ?? '')), userAgent: String(req.headers['user-agent'] ?? ''), outcome: 'ok', jobNumber: '', detail: req.body?.reset ? 'User permissions reset' : 'User permissions saved' });
    res.json({ ok: true });
  });

  app.put('/api/people/:id/role', async (req, res) => {
    const user = await auth.requireUser(req);
    if (user.role !== 'admin') throw new HttpError(403, 'You do not have access to that.');
    const id = String(req.params.id);
    const nextRole = String(req.body?.role ?? '');
    const found = await db.query('SELECT id, role FROM users WHERE id = $1', [id]);
    if (!found[0]) throw new HttpError(404, 'Person not found.');
    if (String(found[0].role) === 'admin' && nextRole !== 'admin') {
      const admins = await db.query(`SELECT id FROM users WHERE role = 'admin' AND active = TRUE`);
      if (admins.length <= 1) throw new HttpError(400, 'The last admin cannot be removed.');
    }
    await db.query('UPDATE users SET role = $1 WHERE id = $2', [nextRole, id]);
    res.json({ ok: true });
  });
}

void resolvePermissions;
