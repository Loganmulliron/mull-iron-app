import { PRODUCT_NAME } from './product';
import { DEFAULT_SECURITY, type SecuritySettings } from './security';
import type { MicrosoftConfig } from './entra';
import type { DeliverySettings } from './delivery';

export const CO_MULL = 'co-mull';
export const CO_DEMO = 'co-demo';

export type CompanyFeatures = {
  weather: boolean;
  workmax: boolean;
  shop: boolean;
  schedule?: boolean;
};

export type Company = {
  id: string;
  displayName: string;
  shortName: string;
  code: string;
  logoFull: string;
  logoMark: string;
  primaryColor: string;
  accentColor: string;
  timezone: string;
  address: string;
  assistantName: string;
  /** When false, Ask is hidden and the assistant endpoints refuse questions. */
  assistantEnabled?: boolean;
  assistantInstructions?: string;
  emailFromName: string;
  emailReplyTo: string;
  tagline: string;
  features: CompanyFeatures;
  /** Shop yard, used by the live board weather line. */
  latitude?: number;
  longitude?: number;
  security?: SecuritySettings;
  microsoft?: MicrosoftConfig;
  delivery?: DeliverySettings;
};

export type Brand = { name: string; color: string };

export const MULL_MARK = 'bundled:mull-mark';
export const MULL_LOCKUP = 'bundled:mull-lockup';

export function demoMark(color: string, letters: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128"><rect width="128" height="128" rx="28" fill="${color}"/><text x="64" y="78" text-anchor="middle" font-family="Arial,sans-serif" font-size="42" font-weight="700" fill="#ffffff">${letters}</text></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

export const MULL_COMPANY: Company = {
  id: CO_MULL,
  displayName: 'Mull Iron',
  shortName: 'Mull Iron',
  code: '1717',
  logoFull: MULL_LOCKUP,
  logoMark: MULL_MARK,
  primaryColor: '#2A3E8E',
  accentColor: '#B00020',
  timezone: 'America/New_York',
  address: 'EXAMPLE — Cleveland, OH',
  assistantName: 'Ask Mull Iron',
  emailFromName: 'Mull Iron',
  emailReplyTo: 'office@example.com',
  tagline: 'Structural steel · Local 17 · Cleveland',
  features: { weather: true, workmax: true, shop: true, schedule: true },
  latitude: 41.4993,
  longitude: -81.6944,
  security: DEFAULT_SECURITY,
};

const DEMO_GREEN = '#0F6E56';

export const DEMO_COMPANY: Company = {
  id: CO_DEMO,
  displayName: 'Demo Steel Co.',
  shortName: 'Demo Steel',
  code: '2020',
  logoFull: demoMark(DEMO_GREEN, 'DS'),
  logoMark: demoMark(DEMO_GREEN, 'DS'),
  primaryColor: DEMO_GREEN,
  accentColor: '#C4A35A',
  timezone: 'America/Chicago',
  address: 'EXAMPLE — 100 Market Street, Pittsburgh, PA',
  assistantName: 'Ask Demo Steel',
  emailFromName: 'Demo Steel',
  emailReplyTo: 'office@demo-steel.example',
  tagline: 'Field operations · Pittsburgh',
  features: { weather: true, workmax: false, shop: true, schedule: true },
  latitude: 40.4406,
  longitude: -79.9959,
  security: DEFAULT_SECURITY,
};

export function companyByCode(code: string, companies: Company[] = [MULL_COMPANY, DEMO_COMPANY]): Company | null {
  const trimmed = code.trim();
  return companies.find((company) => company.code === trimmed) ?? null;
}

export function companyById(id: string, companies: Company[] = [MULL_COMPANY, DEMO_COMPANY]): Company | null {
  return companies.find((company) => company.id === id) ?? null;
}

export function brandOf(company: Pick<Company, 'shortName' | 'primaryColor'> | null | undefined): Brand {
  if (!company) return { name: PRODUCT_NAME, color: '#3E4C59' };
  return { name: company.shortName, color: company.primaryColor };
}

export function hexToPdfRgb(hex: string): string {
  const raw = hex.replace('#', '');
  const value = Number.parseInt(raw, 16);
  const red = ((value >> 16) & 255) / 255;
  const green = ((value >> 8) & 255) / 255;
  const blue = (value & 255) / 255;
  return `${red.toFixed(3)} ${green.toFixed(3)} ${blue.toFixed(3)}`;
}

export function mixHex(hex: string, target: string, amount: number): string {
  const parse = (value: string) => {
    const raw = value.replace('#', '');
    const number = Number.parseInt(raw, 16);
    return [(number >> 16) & 255, (number >> 8) & 255, number & 255];
  };
  const [r1, g1, b1] = parse(hex);
  const [r2, g2, b2] = parse(target);
  const channel = (from: number, to: number) => Math.round(from + (to - from) * amount);
  const part = (n: number) => n.toString(16).padStart(2, '0');
  return `#${part(channel(r1, r2))}${part(channel(g1, g2))}${part(channel(b1, b2))}`.toUpperCase();
}
