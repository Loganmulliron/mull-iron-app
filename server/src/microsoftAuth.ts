export type MicrosoftExchange = {
  token: string;
  refreshToken: string;
  user: unknown;
  pairingToken: string;
  company: unknown;
  exp: number;
};

export const microsoftExchanges = new Map<string, MicrosoftExchange>();

export function apiCallbackUri(): string {
  const origin = String(process.env.API_ORIGIN || process.env.APP_ORIGIN || 'http://localhost:4000').replace(/\/+$/, '');
  return `${origin}/api/auth/microsoft/callback`;
}

export function frontendOrigin(): string {
  return String(process.env.APP_ORIGIN || '').replace(/\/+$/, '');
}

export function takeMicrosoftExchange(code: string, now = Date.now()): MicrosoftExchange | null {
  const row = microsoftExchanges.get(code);
  microsoftExchanges.delete(code);
  if (!row || row.exp < now) return null;
  return row;
}
