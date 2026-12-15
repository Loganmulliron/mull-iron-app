import { DEMO_USERS } from '../content/demoSteel';
import { SEED_USERS, type SeedUser } from '../content/publicSeed';
import { CO_DEMO, CO_MULL } from './company';

export type TenantUser = SeedUser & { companyId: string };

export function usersForCompany(companyId: string): TenantUser[] {
  const source = companyId === CO_DEMO ? DEMO_USERS : SEED_USERS;
  const id = companyId === CO_DEMO ? CO_DEMO : CO_MULL;
  return source.map((user) => ({ ...user, companyId: id }));
}

export function findTenantUser(id: string): TenantUser | null {
  return usersForCompany(CO_MULL).find((user) => user.id === id) ?? usersForCompany(CO_DEMO).find((user) => user.id === id) ?? null;
}

export function findTenantUserByEmail(email: string): TenantUser | null {
  const needle = email.trim().toLowerCase();
  return [...usersForCompany(CO_MULL), ...usersForCompany(CO_DEMO)].find((user) => user.email.toLowerCase() === needle) ?? null;
}
