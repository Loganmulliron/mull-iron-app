import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import type { User } from '../../../shared/types';

export async function getItem(key: string): Promise<string | null> {
  return AsyncStorage.getItem(key);
}

export async function setItem(key: string, value: string): Promise<void> {
  await AsyncStorage.setItem(key, value);
}

async function secretGet(key: string): Promise<string | null> {
  if (Platform.OS === 'web') return AsyncStorage.getItem(key);
  return SecureStore.getItemAsync(key);
}

async function secretSet(key: string, value: string): Promise<void> {
  if (Platform.OS === 'web') {
    await AsyncStorage.setItem(key, value);
    return;
  }
  await SecureStore.setItemAsync(key, value);
}

async function secretDelete(key: string): Promise<void> {
  if (Platform.OS === 'web') {
    await AsyncStorage.removeItem(key);
    return;
  }
  await SecureStore.deleteItemAsync(key);
}

export async function loadAuth(): Promise<{ token: string; user: User } | null> {
  const token = await secretGet('mull_token');
  const raw = await AsyncStorage.getItem('mull_user');
  if (!token || !raw) return null;
  try {
    return { token, user: JSON.parse(raw) as User };
  } catch {
    return null;
  }
}

export async function saveAuth(token: string, user: User): Promise<void> {
  await secretSet('mull_token', token);
  await AsyncStorage.setItem('mull_user', JSON.stringify(user));
}

export async function clearAuth(): Promise<void> {
  await secretDelete('mull_token');
  await AsyncStorage.removeItem('mull_user');
}

export async function readSecret(key: string): Promise<string | null> {
  return secretGet(key);
}

export async function writeSecret(key: string, value: string): Promise<void> {
  await secretSet(key, value);
}

export async function deleteSecret(key: string): Promise<void> {
  await secretDelete(key);
}

const CACHE_KEYS = ['mull_sites', 'mull_plans', 'mull_contacts', 'mull_plan_id', 'mull_site_id', 'mull-iron-demo-v3', 'mull_user', 'fieldops-demo-v1', 'fieldops-demo-v1-co-mull', 'fieldops-demo-v1-co-demo'];

export async function clearOfflineCache(options?: { keepDemo?: boolean }): Promise<void> {
  const keys = options?.keepDemo
    ? CACHE_KEYS.filter((key) => !key.startsWith('fieldops-demo') && !key.startsWith('mull-iron-demo'))
    : CACHE_KEYS;
  await AsyncStorage.multiRemove(keys);
}
