import { computeLiftPlan, readLiftPlanConfig, type LiftPlanConfig } from '../../../shared/liftPlan';
import type { User } from './domain';

type Plan = {
  id: string;
  companyId: string;
  jobNumber: string;
  title: string;
  status: string;
  config: LiftPlanConfig;
  calcs: ReturnType<typeof computeLiftPlan>;
  snapshots: Record<string, string>;
  createdBy: string;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
  reviewedBy: string | null;
  reviewedByName: string | null;
  reviewedAt: string | null;
  reviewNotes: string;
};

const PLANS = new Map<string, Plan[]>();

export class DemoLiftHttp extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function summary(plan: Plan) {
  const { config: _config, calcs: _calcs, snapshots: _snapshots, companyId: _companyId, ...rest } = plan;
  return rest;
}

export function routeDemoLiftPlans(
  method: string,
  path: string,
  query: URLSearchParams,
  body: Record<string, unknown>,
  token: string | null | undefined,
  requireUser: (token: string | null | undefined) => User,
): { status: number; json?: unknown } | null {
  if (!path.startsWith('/api/lift-plans')) return null;
  const user = requireUser(token);
  const viewOk = user.role === 'admin' || user.role === 'pm' || user.projectManager || user.fieldSuperintendent || user.safetyCoordinator;
  if (!viewOk) throw new DemoLiftHttp(403, 'You do not have access to that.');
  const companyId = user.companyId ?? 'co-mull';
  const rows = PLANS.get(companyId) ?? [];

  if (method === 'GET' && path === '/api/lift-plans') {
    const jobNumber = query.get('jobNumber') ?? '';
    return { status: 200, json: { plans: rows.filter((plan) => !jobNumber || plan.jobNumber === jobNumber).map(summary) } };
  }

  const review = path.match(/^\/api\/lift-plans\/([^/]+)\/review$/);
  const one = path.match(/^\/api\/lift-plans\/([^/]+)$/);

  if (method === 'GET' && one) {
    const plan = rows.find((item) => item.id === one[1]);
    if (!plan) throw new DemoLiftHttp(404, 'That lift plan was not found.');
    return { status: 200, json: { plan } };
  }

  if (method === 'POST' && path === '/api/lift-plans') {
    const config = readLiftPlanConfig(body.config);
    const now = new Date().toISOString();
    const plan: Plan = {
      id: `lift-${Date.now()}`,
      companyId,
      jobNumber: String(body.jobNumber ?? ''),
      title: String(body.title ?? 'Lift plan'),
      status: String(body.status ?? 'draft'),
      config,
      calcs: computeLiftPlan(config),
      snapshots: (body.snapshots && typeof body.snapshots === 'object' ? body.snapshots : {}) as Record<string, string>,
      createdBy: user.id,
      createdByName: user.name,
      createdAt: now,
      updatedAt: now,
      reviewedBy: null,
      reviewedByName: null,
      reviewedAt: null,
      reviewNotes: '',
    };
    if (!plan.jobNumber) throw new DemoLiftHttp(400, 'Choose a job number.');
    PLANS.set(companyId, [plan, ...rows]);
    return { status: 200, json: { plan } };
  }

  if (method === 'PUT' && one) {
    const plan = rows.find((item) => item.id === one[1]);
    if (!plan) throw new DemoLiftHttp(404, 'That lift plan was not found.');
    if (body.config) {
      plan.config = readLiftPlanConfig(body.config);
      plan.calcs = computeLiftPlan(plan.config);
    }
    if (body.title) plan.title = String(body.title);
    if (body.jobNumber) plan.jobNumber = String(body.jobNumber);
    if (body.status) plan.status = String(body.status);
    if (body.snapshots && typeof body.snapshots === 'object') plan.snapshots = body.snapshots as Record<string, string>;
    plan.updatedAt = new Date().toISOString();
    return { status: 200, json: { plan } };
  }

  if (method === 'POST' && review) {
    if (user.role !== 'admin' && user.safetyCoordinator !== true) throw new DemoLiftHttp(403, 'You do not have access to that.');
    const plan = rows.find((item) => item.id === review[1]);
    if (!plan) throw new DemoLiftHttp(404, 'That lift plan was not found.');
    plan.status = body.decision === 'revision_requested' ? 'revision_requested' : 'approved';
    plan.reviewNotes = String(body.notes ?? '');
    plan.reviewedBy = user.id;
    plan.reviewedByName = user.name;
    plan.reviewedAt = new Date().toISOString();
    plan.updatedAt = plan.reviewedAt;
    return { status: 200, json: { plan } };
  }

  if (method === 'DELETE' && one) {
    const plan = rows.find((item) => item.id === one[1]);
    if (!plan) throw new DemoLiftHttp(404, 'That lift plan was not found.');
    if (user.role !== 'admin' && plan.createdBy !== user.id) throw new DemoLiftHttp(403, 'You do not have access to that.');
    PLANS.set(companyId, rows.filter((item) => item.id !== plan.id));
    return { status: 200, json: { ok: true } };
  }

  throw new DemoLiftHttp(404, 'Not found.');
}
