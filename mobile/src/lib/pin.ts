import * as Crypto from 'expo-crypto';
import { deleteSecret, readSecret, writeSecret } from '@/lib/storage';

const PIN_KEY = 'mull_pin';
const BIO_KEY = 'mull_bio';

export async function hashPin(pin: string, salt: string): Promise<string> {
  return Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, `${salt}:${pin}`);
}

export async function savePin(pin: string): Promise<void> {
  const bytes = await Crypto.getRandomBytesAsync(16);
  const salt = Array.from(bytes)
    .map((value) => value.toString(16).padStart(2, '0'))
    .join('');
  const hash = await hashPin(pin, salt);
  await writeSecret(PIN_KEY, `${salt}$${hash}`);
}

export async function hasPin(): Promise<boolean> {
  return Boolean(await readSecret(PIN_KEY));
}

export async function pinMatches(pin: string): Promise<boolean> {
  const stored = await readSecret(PIN_KEY);
  if (!stored) return false;
  const [salt, hash] = stored.split('$');
  if (!salt || !hash) return false;
  const next = await hashPin(pin, salt);
  return next === hash;
}

export async function clearPin(): Promise<void> {
  await deleteSecret(PIN_KEY);
  await deleteSecret(BIO_KEY);
}

export async function biometricsEnabled(): Promise<boolean> {
  return (await readSecret(BIO_KEY)) === '1';
}

export async function setBiometricsEnabled(on: boolean): Promise<void> {
  if (on) await writeSecret(BIO_KEY, '1');
  else await deleteSecret(BIO_KEY);
}
