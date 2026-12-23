import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { handleDemo, isDemoMode } from '@/lib/demoApi';
import { clearAuth, clearOfflineCache } from '@/lib/storage';
import { requestStepUpPin } from '@/lib/stepUp';
import { PRODUCT_NAME } from '../../../shared/product';
import { getActiveView } from '@/lib/viewRole';

export class ApiError extends Error {
  status: number;
  details?: string[];

  constructor(status: number, message: string, details?: string[]) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

export function getApiUrl(): string {
  if (isDemoMode()) return 'this browser';
  const env = process.env.EXPO_PUBLIC_API_URL?.trim();
  if (env) return env.replace(/\/$/, '');
  const hostUri =
    Constants.expoConfig?.hostUri ??
    Constants.expoGoConfig?.debuggerHost;
  const host = hostUri?.split(':')[0];
  if (host && Platform.OS !== 'web') return `http://${host}:4000`;
  return 'http://localhost:4000';
}

type Options = {
  method?: string;
  body?: unknown;
  token?: string | null;
  stepUpPin?: string;
  timeoutMs?: number;
};

async function request(path: string, options: Options = {}): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 8000);
  try {
    return await fetch(`${getApiUrl()}${path}`, {
      method: options.method ?? 'GET',
      headers: {
        Accept: 'application/json',
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
        ...(options.stepUpPin ? { 'x-step-up-pin': options.stepUpPin } : {}),
        ...(getActiveView() ? { 'x-view-as': getActiveView() as string } : {}),
      },
      body: options.body ? JSON.stringify(options.body) : undefined,
      signal: controller.signal,
    });
  } catch {
    throw new ApiError(0, `Can't reach the ${PRODUCT_NAME} server at ${getApiUrl()}.`);
  } finally {
    clearTimeout(timer);
  }
}

function needsPinConfirm(status: number, message: string): boolean {
  return status === 401 && message.includes('Confirm with your PIN');
}

export async function api<T>(path: string, options: Options = {}): Promise<T> {
  if (isDemoMode()) {
    const result = await Promise.resolve(handleDemo(path, options));
    const data = (result.json ?? {}) as { error?: string; errors?: string[] };
    if (result.status === 401 && String(data.error ?? '').includes('session has ended')) {
      await clearAuth();
      await clearOfflineCache();
    }
    if (needsPinConfirm(result.status, String(data.error ?? '')) && !options.stepUpPin) {
      const pin = await requestStepUpPin();
      if (!pin) throw new ApiError(401, data.error || 'Confirm with your PIN.');
      return api<T>(path, { ...options, stepUpPin: pin });
    }
    if (result.status >= 400 || result.json == null) {
      throw new ApiError(result.status, data.error || `Request failed (${result.status}).`, data.errors);
    }
    return result.json as T;
  }
  const response = await request(path, options);
  const text = await response.text();
  let data: { error?: string; errors?: string[] } = {};
  if (text) {
    try {
      data = JSON.parse(text) as { error?: string; errors?: string[] };
    } catch {
      throw new ApiError(response.status, 'The server sent a response the app could not read.');
    }
  }
  if (needsPinConfirm(response.status, data.error || '') && !options.stepUpPin) {
    const pin = await requestStepUpPin();
    if (!pin) throw new ApiError(401, data.error || 'Confirm with your PIN.');
    return api<T>(path, { ...options, stepUpPin: pin });
  }
  if (!response.ok) {
    throw new ApiError(response.status, data.error || `Request failed (${response.status}).`, data.errors);
  }
  return data as T;
}

export async function apiText(path: string, token: string): Promise<string> {
  if (isDemoMode()) {
    const result = await Promise.resolve(handleDemo(path, { token }));
    if (result.status >= 400 || result.text == null) {
      const data = (result.json ?? {}) as { error?: string };
      throw new ApiError(result.status, data.error || 'Export failed.');
    }
    return result.text;
  }
  const response = await request(path, { token });
  const text = await response.text();
  if (!response.ok) {
    let message = 'Export failed.';
    try {
      message = (JSON.parse(text) as { error?: string }).error || message;
    } catch {
      /* the body is not JSON */
    }
    throw new ApiError(response.status, message);
  }
  return text;
}

export function errorText(error: unknown): string {
  if (error instanceof ApiError) {
    return error.details?.length ? `${error.message}\n${error.details.join('\n')}` : error.message;
  }
  return 'Something went wrong.';
}
