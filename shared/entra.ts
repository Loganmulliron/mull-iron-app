export type MicrosoftConfig = {
  enabled: boolean;
  tenantId: string;
  clientId: string;
  domains: string[];
  requireOffice: boolean;
};

export const EMPTY_MICROSOFT: MicrosoftConfig = {
  enabled: false,
  tenantId: '',
  clientId: '',
  domains: [],
  requireOffice: false,
};

export function readMicrosoftConfig(value: unknown): MicrosoftConfig {
  const raw = (value ?? {}) as Partial<MicrosoftConfig> & { domains?: unknown };
  const domains = Array.isArray(raw.domains)
    ? raw.domains.map((item) => String(item).trim().toLowerCase()).filter(Boolean)
    : String(raw.domains ?? '')
        .split(',')
        .map((item) => item.trim().toLowerCase())
        .filter(Boolean);
  return {
    enabled: raw.enabled === true,
    tenantId: String(raw.tenantId ?? '').trim(),
    clientId: String(raw.clientId ?? '').trim(),
    domains,
    requireOffice: raw.requireOffice === true,
  };
}

export function microsoftConfigReady(config: MicrosoftConfig): boolean {
  return config.enabled && config.tenantId.length >= 8 && config.clientId.length >= 8;
}

export function emailDomainAllowed(email: string, domains: string[]): boolean {
  if (!domains.length) return true;
  const domain = email.trim().toLowerCase().split('@')[1] ?? '';
  return domains.includes(domain);
}

export function isOfficeAccount(user: {
  role: string;
  projectManager?: boolean;
  fieldSuperintendent?: boolean;
  safetyCoordinator?: boolean;
}): boolean {
  return user.role === 'admin' || user.role === 'pm' || user.projectManager === true || user.fieldSuperintendent === true || user.safetyCoordinator === true;
}

export type MicrosoftClaims = {
  aud?: string;
  iss?: string;
  tid?: string;
  nonce?: string;
  email?: string;
  preferred_username?: string;
  exp?: number;
};

export function assertMicrosoftClaims(
  claims: MicrosoftClaims,
  expected: { tenantId: string; clientId: string; nonce: string; domains: string[]; now?: number },
): string {
  const now = expected.now ?? Math.floor(Date.now() / 1000);
  if (claims.aud !== expected.clientId) throw new Error('Microsoft sign-in was for a different app.');
  if (claims.tid !== expected.tenantId) throw new Error('Microsoft sign-in was for a different tenant.');
  const issuer = `https://login.microsoftonline.com/${expected.tenantId}/v2.0`;
  if (claims.iss !== issuer) throw new Error('Microsoft sign-in issuer is not right.');
  if (claims.nonce !== expected.nonce) throw new Error('Microsoft sign-in nonce is not right.');
  if (!claims.exp || claims.exp < now) throw new Error('Microsoft sign-in expired.');
  const email = String(claims.email || claims.preferred_username || '').trim().toLowerCase();
  if (!email.includes('@')) throw new Error('Microsoft sign-in did not include an email.');
  if (!emailDomainAllowed(email, expected.domains)) throw new Error('That email domain is not allowed for this company.');
  return email;
}

export function demoModeEnabled(env: Record<string, string | undefined> = process.env): boolean {
  if (env.DEMO_MODE === 'true' || env.DEMO_MODE === '1') return true;
  if (env.DEMO_MODE === 'false') return false;
  return env.NODE_ENV !== 'production';
}

export function productionProblems(env: Record<string, string | undefined> = process.env): string[] {
  if (demoModeEnabled(env)) return [];
  const problems: string[] = [];
  if (!env.DATABASE_URL?.trim()) problems.push('DATABASE_URL is required.');
  const secret = env.JWT_SECRET?.trim() ?? '';
  if (secret.length < 32 || secret === 'mull-iron-dev-only-change-me') problems.push('JWT_SECRET must be a strong secret, not the development default.');
  if (!env.APP_ORIGIN?.trim()) problems.push('APP_ORIGIN is required.');
  return problems;
}
