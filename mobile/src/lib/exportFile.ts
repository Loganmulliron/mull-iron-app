import { Platform } from 'react-native';
import { api } from '@/lib/api';

type File = { base64?: string; filename: string; contentType?: string; sentTo?: string; message?: string };

export async function emailExport(token: string, kind: string, format: 'pdf' | 'xlsx'): Promise<File> {
  return api<File>('/api/assistant/export', { method: 'POST', token, body: { kind, format, days: 30 } });
}

export function downloadExport(file: File) {
  if (Platform.OS !== 'web' || !file.base64 || !('document' in globalThis)) return;
  const binary = globalThis.atob(file.base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  const blob = new Blob([bytes], { type: file.contentType || 'application/octet-stream' });
  const url = URL.createObjectURL(blob);
  const anchor = globalThis.document.createElement('a');
  anchor.href = url;
  anchor.download = file.filename;
  anchor.click();
  URL.revokeObjectURL(url);
}
