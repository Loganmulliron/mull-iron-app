import { Alert, Linking } from 'react-native';

const PHONE_SOURCE = /(?:\+?1[\s.-]*)?(?:\(\s*\d{3}\s*\)|\d{3})[\s.-]*\d{3}[\s.-]*\d{4}|\b911\b/;

export function findPhones(text: string): string[] {
  return text.match(new RegExp(PHONE_SOURCE.source, 'g')) ?? [];
}

export function dialable(phone: string): string {
  if (phone.trim() === '911') return '911';
  const digits = phone.replace(/\D/g, '');
  if (digits.length === 11 && digits.startsWith('1')) return `+${digits}`;
  return digits;
}

async function open(url: string, fallback: string) {
  try {
    await Linking.openURL(url);
  } catch {
    Alert.alert(fallback);
  }
}

export function callNumber(phone: string) {
  const dial = dialable(phone);
  return open(`tel:${dial}`, `Dial ${dial}`);
}

export function textNumber(phone: string) {
  const dial = dialable(phone);
  return open(`sms:${dial}`, `Text ${dial}`);
}

export function emailTo(email: string) {
  return open(`mailto:${email}`, `Email ${email}`);
}

export function openWeb(url: string) {
  return open(url, url);
}
