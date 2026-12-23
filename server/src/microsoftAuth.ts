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

export function microsoftTokenBody(input: { clientId: string; code: string; redirectUri: string; verifier: string }): URLSearchParams {
  const body = new URLSearchParams({
    client_id: input.clientId,
    grant_type: 'authorization_code',
    code: input.code,
    redirect_uri: input.redirectUri,
    code_verifier: input.verifier,
  });
  const secret = String(process.env.MICROSOFT_CLIENT_SECRET ?? '').trim();
  if (secret) body.set('client_secret', secret);
  return body;
}

export function takeMicrosoftExchange(code: string, now = Date.now()): MicrosoftExchange | null {
  const row = microsoftExchanges.get(code);
  microsoftExchanges.delete(code);
  if (!row || row.exp < now) return null;
  return row;
}
