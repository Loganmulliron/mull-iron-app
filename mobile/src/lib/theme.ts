import { CO_MULL, mixHex, type Company } from '../../../shared/company';

/** Royal blue sampled from the Mull Iron letterhead. Kept exact for that tenant. */
export const BRAND_BLUE = '#2A3E8E';

const NEUTRAL = {
  bg: '#F5F7FB',
  card: '#FFFFFF',
  ink: '#1C2434',
  text: '#1C2434',
  muted: '#5C6B86',
  red: '#B00020',
  amber: '#FFE082',
  amberBg: '#FFF6D8',
  white: '#FFFFFF',
  green: '#1B5E20',
  blue: '#3E4C59',
  brandDark: '#2C3844',
  brandLight: '#F4F6F8',
  line: '#E2E7F2',
};

const MULL = {
  ...NEUTRAL,
  blue: BRAND_BLUE,
  brandDark: '#1A2658',
  brandLight: '#EEF1FA',
};

export const theme = { ...NEUTRAL };

export function applyBrand(company: Company | null) {
  const next = !company ? NEUTRAL : company.id === CO_MULL ? MULL : {
    ...NEUTRAL,
    blue: company.primaryColor,
    brandDark: mixHex(company.primaryColor, '#000000', 0.35),
    brandLight: mixHex(company.primaryColor, '#FFFFFF', 0.88),
  };
  Object.assign(theme, next);
}

export const type = {
  hero: 28,
  title: 22,
  button: 16,
  body: 16,
  label: 13,
};
