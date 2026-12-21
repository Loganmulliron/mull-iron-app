import type { User } from './types';

/** The hat the person is wearing right now. A tile never grants one of these. */
export type ViewRole =
  | 'worker'
  | 'shop'
  | 'foreman'
  | 'fieldSuperintendent'
  | 'projectManager'
  | 'safetyCoordinator'
  | 'admin';

export const VIEW_ROLES: { id: ViewRole; label: string; hint: string }[] = [
  { id: 'worker', label: 'Field', hint: 'Your hours, talks, and safety' },
  { id: 'shop', label: 'Shop', hint: 'Your hours and shop loads' },
  { id: 'foreman', label: 'Foreman', hint: 'Crew hours and your jobs' },
  { id: 'fieldSuperintendent', label: 'Field Superintendent', hint: 'Every active job' },
  { id: 'projectManager', label: 'Project Manager', hint: 'Budgets and your jobs' },
  { id: 'safetyCoordinator', label: 'Safety Coordinator', hint: 'Certs, talks, and near misses' },
  { id: 'admin', label: 'Office / Admin', hint: 'Everything, plus people' },
];

export function viewLabel(role: ViewRole): string {
  return VIEW_ROLES.find((item) => item.id === role)?.label ?? role;
}

export function heldRoles(user: Pick<User, 'role' | 'safetyCoordinator' | 'fieldSuperintendent' | 'projectManager'>): ViewRole[] {
  const roles: ViewRole[] = [];
  if (user.role === 'worker') roles.push('worker');
  if (user.role === 'shop') roles.push('shop');
  if (user.role === 'foreman') roles.push('foreman');
  if (user.role === 'admin') roles.push('admin');
  if (user.fieldSuperintendent) roles.push('fieldSuperintendent');
  if (user.projectManager || user.role === 'pm') roles.push('projectManager');
  if (user.safetyCoordinator) roles.push('safetyCoordinator');
  return roles;
}

export function holds(user: Pick<User, 'role' | 'safetyCoordinator' | 'fieldSuperintendent' | 'projectManager'>, role: ViewRole): boolean {
  return heldRoles(user).includes(role);
}

const PREFERRED: ViewRole[] = ['admin', 'safetyCoordinator', 'projectManager', 'fieldSuperintendent', 'foreman', 'shop', 'worker'];

export function defaultView(user: Pick<User, 'role' | 'safetyCoordinator' | 'fieldSuperintendent' | 'projectManager'>): ViewRole {
  const held = heldRoles(user);
  return PREFERRED.find((role) => held.includes(role)) ?? 'worker';
}

export function canUseAssistant(view: ViewRole): boolean {
  return view === 'admin' || view === 'fieldSuperintendent' || view === 'projectManager' || view === 'safetyCoordinator' || view === 'foreman' || view === 'shop' || view === 'worker';
}

export function canSeeJobHours(view: ViewRole): boolean {
  return view === 'admin' || view === 'fieldSuperintendent' || view === 'projectManager' || view === 'foreman';
}

export function seesEveryJob(view: ViewRole): boolean {
  return view === 'admin' || view === 'fieldSuperintendent';
}

export function canEditHoursBudget(view: ViewRole): boolean {
  return view === 'admin' || view === 'projectManager';
}

export function seesHourSplit(view: ViewRole): boolean {
  return view === 'admin' || view === 'fieldSuperintendent' || view === 'projectManager';
}
