import { useRouter } from 'expo-router';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { Button, ErrorText, TopBar } from '@/components/ui';
import { api, errorText } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { theme } from '@/lib/theme';

type Kind = 'auto' | 'deliveries' | 'schedule';
type Mode = 'merge' | 'replace';

type Preview = {
  previewId: string;
  detectedType: 'deliveries' | 'schedule';
  sheetName: string;
  totalRows: number;
  jobCount: number;
  deliveryCount: number;
  scheduleRowCount: number;
  sampleRows: Record<string, string>[];
  warnings: string[];
  detectedColumns: Record<string, string>;
  skippedHiddenRows?: number;
};

type Applied = {
  importedJobs: number;
  importedDeliveries: number;
  importedScheduleRows: number;
  mode: Mode;
};

type HistoryItem = {
  id: string;
  createdAt: string;
  action: string;
  kind: string;
  filename: string;
  summary: string;
  undoneAt: string | null;
};

type ClearTarget = 'schedule' | 'deliveries' | 'jobs' | 'all';

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let index = 0; index < bytes.length; index += chunk) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunk));
  }
  return btoa(binary);
}

export default function ImportScreen() {
  const router = useRouter();
  const { token, user, view } = useAuth();
  const dropRef = useRef<ComponentRef<typeof View>>(null);
  const [kind, setKind] = useState<Kind>('auto');
  const [mode, setMode] = useState<Mode>('merge');
  const [skipHiddenRows, setSkipHiddenRows] = useState(true);
  const [filename, setFilename] = useState('');
  const [fileBytes, setFileBytes] = useState<Uint8Array | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [applied, setApplied] = useState<Applied | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState(false);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [undoId, setUndoId] = useState('');
  const [clearTarget, setClearTarget] = useState<ClearTarget | ''>('');
  const [notice, setNotice] = useState('');

  async function loadHistory() {
    if (!token) return;
    try {
      const data = await api<{ history: HistoryItem[] }>('/api/import/history', { token });
      setHistory(data.history ?? []);
    } catch (err) {
      setError(errorText(err));
    }
  }

  useEffect(() => {
    if (token && user?.role === 'admin' && view === 'admin') void loadHistory();
  }, [token, user?.role, view]);

  async function previewBytes(name: string, bytes: Uint8Array, skipHidden = skipHiddenRows) {
    if (!token) return;
    setBusy(true);
    setError('');
    setApplied(null);
    try {
      const data = await api<Preview>('/api/import/preview', {
        method: 'POST',
        token,
        timeoutMs: 30000,
        body: { filename: name, contentBase64: bytesToBase64(bytes), kind, skipHiddenRows: skipHidden },
      });
      setFilename(name);
      setFileBytes(bytes);
      setPreview(data);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  async function sendFile(file: File) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    await previewBytes(file.name, bytes);
  }

  async function toggleSkipHiddenRows() {
    const next = !skipHiddenRows;
    setSkipHiddenRows(next);
    if (filename && fileBytes) await previewBytes(filename, fileBytes, next);
  }

  function pickFile() {
    if (typeof document === 'undefined') return;
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv';
    input.onchange = () => {
      const file = input.files?.[0];
      if (file) void sendFile(file);
    };
    input.click();
  }

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const node = dropRef.current as unknown as HTMLElement | null;
    if (!node) return;
    const over = (event: DragEvent) => {
      event.preventDefault();
      setDrag(true);
    };
    const leave = () => setDrag(false);
    const drop = (event: DragEvent) => {
      event.preventDefault();
      setDrag(false);
      const file = event.dataTransfer?.files?.[0];
      if (file) void sendFile(file);
    };
    node.addEventListener('dragover', over);
    node.addEventListener('dragleave', leave);
    node.addEventListener('drop', drop);
    return () => {
      node.removeEventListener('dragover', over);
      node.removeEventListener('dragleave', leave);
      node.removeEventListener('drop', drop);
    };
  }, [kind, skipHiddenRows, token]);

  async function confirm() {
    if (!token || !preview) return;
    setBusy(true);
    setError('');
    try {
      const data = await api<Applied>('/api/import/apply', {
        method: 'POST',
        token,
        timeoutMs: 30000,
        body: { previewId: preview.previewId, mode },
      });
      setApplied(data);
      setPreview(null);
      setFilename('');
      setFileBytes(null);
      setNotice('Import saved. You can undo it from Recent imports.');
      await loadHistory();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  async function undoImport(id: string) {
    if (!token) return;
    const item = history.find((row) => row.id === id);
    setBusy(true);
    setError('');
    try {
      await api('/api/import/undo/' + id, { method: 'POST', token });
      setUndoId('');
      setApplied(null);
      setNotice(item?.action === 'clear' ? 'Clear undone. Previous schedule, jobs, and deliveries are restored.' : 'Import undone. Previous schedule, jobs, and deliveries are restored.');
      await loadHistory();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  async function clearImported(target: ClearTarget) {
    if (!token) return;
    setBusy(true);
    setError('');
    try {
      await api('/api/import/clear', { method: 'POST', token, body: target === 'jobs' ? { target, alsoSchedule: true } : { target } });
      setClearTarget('');
      setApplied(null);
      setNotice(target === 'jobs' ? 'Cleared jobs and schedule. You can undo this from Recent imports.' : `Cleared ${target}. You can undo this from Recent imports.`);
      await loadHistory();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  if (!user || view !== 'admin') {
    return (
      <View style={{ flex: 1, backgroundColor: theme.bg }}>
        <TopBar title="Import" />
        <Text style={{ padding: 16 }}>Spreadsheet import is for a company admin.</Text>
      </View>
    );
  }

  const columns = preview ? Object.entries(preview.detectedColumns) : [];
  const sampleKeys = preview?.sampleRows[0] ? Object.keys(preview.sampleRows[0]).filter((key) => key !== 'color' && key !== 'level') : [];

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <TopBar title="Import" subtitle="Excel or CSV" />
      <ScrollView testID="import-page" contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 40 }}>
        <ErrorText text={error} />
        {notice ? <Text testID="import-notice" style={{ color: theme.green, fontWeight: '700' }}>{notice}</Text> : null}
        {applied ? (
          <View testID="import-success" style={{ backgroundColor: theme.white, borderWidth: 1, borderColor: theme.line, borderRadius: 12, padding: 14, gap: 8 }}>
            <Text style={{ fontWeight: '800' }}>Import saved</Text>
            <Text>{applied.importedJobs} jobs, {applied.importedDeliveries} deliveries, {applied.importedScheduleRows} schedule rows ({applied.mode}).</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              <Button testID="import-open-schedule" label="Open Schedule" tone="outline" onPress={() => router.push('/schedule')} />
              <Button testID="import-open-shop" label="Open Shop" tone="outline" onPress={() => router.push('/shop/deliveries')} />
            </View>
          </View>
        ) : null}
        <Text style={{ color: theme.muted }}>Upload a Master Gantt Schedule or a Delivery Schedule. The app maps the columns, shows a preview, and writes jobs, Gantt rows, and shop deliveries for this company.</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {([['auto', 'Auto-detect'], ['deliveries', 'Delivery Schedule'], ['schedule', 'Master Schedule / Gantt']] as const).map(([id, label]) => (
            <Pressable key={id} testID={`import-kind-${id}`} onPress={() => setKind(id)} style={{ paddingHorizontal: 10, paddingVertical: 8, borderRadius: 8, backgroundColor: kind === id ? theme.blue : theme.white, borderWidth: 1, borderColor: theme.line }}>
              <Text style={{ color: kind === id ? theme.white : theme.ink, fontWeight: '700' }}>{label}</Text>
            </Pressable>
          ))}
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {([['merge', 'Add & update existing'], ['replace', 'Replace existing']] as const).map(([id, label]) => (
            <Pressable key={id} testID={`import-mode-${id}`} onPress={() => setMode(id)} style={{ paddingHorizontal: 10, paddingVertical: 8, borderRadius: 8, backgroundColor: mode === id ? theme.blue : theme.white, borderWidth: 1, borderColor: theme.line }}>
              <Text style={{ color: mode === id ? theme.white : theme.ink, fontWeight: '700' }}>{label}</Text>
            </Pressable>
          ))}
        </View>
        <Pressable testID="import-skip-hidden" onPress={() => void toggleSkipHiddenRows()} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 8, borderRadius: 8, backgroundColor: skipHiddenRows ? theme.blue : theme.white, borderWidth: 1, borderColor: theme.line }}>
          <Text style={{ color: skipHiddenRows ? theme.white : theme.ink, fontWeight: '700' }}>{skipHiddenRows ? 'Skip hidden Excel rows: On' : 'Skip hidden Excel rows: Off'}</Text>
        </Pressable>
        <View
          ref={dropRef}
          testID="import-drop"
          style={{ backgroundColor: drag ? theme.brandLight : theme.white, borderWidth: 1, borderColor: theme.line, borderRadius: 12, padding: 16, gap: 8 }}
        >
          <Text style={{ fontWeight: '800' }}>Drop an .xlsx or .csv file here</Text>
          <Text style={{ color: theme.muted }}>{filename || 'Or choose a file from this device.'}</Text>
          <Button testID="import-pick" label={busy ? 'Reading…' : 'Choose file'} onPress={pickFile} disabled={busy} />
        </View>
        {preview ? (
          <View testID="import-preview" style={{ backgroundColor: theme.white, borderWidth: 1, borderColor: theme.line, borderRadius: 12, padding: 14, gap: 8 }}>
            <Text style={{ fontWeight: '800' }}>{preview.detectedType === 'schedule' ? 'Master Gantt Schedule' : 'Delivery Schedule'}</Text>
            <Text>Sheet {preview.sheetName || '—'} · {preview.totalRows} rows · {preview.jobCount} jobs · {preview.deliveryCount} deliveries · {preview.scheduleRowCount} schedule rows</Text>
            {(preview.skippedHiddenRows ?? 0) > 0 ? <Text testID="import-skipped-hidden">Skipped {preview.skippedHiddenRows} hidden rows from Excel</Text> : null}
            {columns.length ? <Text style={{ color: theme.muted }}>Mapped: {columns.map(([field, header]) => `${field} → ${header}`).join(', ')}</Text> : null}
            {preview.warnings.filter((warning) => !/^Skipped \d+ hidden Excel rows$/.test(warning)).map((warning) => <Text key={warning} style={{ color: theme.red }}>{warning}</Text>)}
            <View style={{ gap: 6 }}>
              {preview.sampleRows.map((row, index) => (
                <View key={`${row.jobNumber}-${index}`} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center', borderTopWidth: 1, borderTopColor: theme.line, paddingTop: 6 }}>
                  {row.color ? <View testID={`import-swatch-${index}`} style={{ width: 14, height: 14, borderRadius: 3, backgroundColor: row.color }} /> : null}
                  {sampleKeys.map((key) => <Text key={key} style={{ fontSize: 12 }}>{row[key]}</Text>)}
                </View>
              ))}
            </View>
            <Button testID="import-confirm" label={busy ? 'Importing…' : 'Confirm & Import'} onPress={() => void confirm()} disabled={busy} />
          </View>
        ) : null}
        <View testID="import-history" style={{ backgroundColor: theme.white, borderWidth: 1, borderColor: theme.line, borderRadius: 12, padding: 14, gap: 8 }}>
          <Text style={{ fontWeight: '800' }}>Recent imports & Undo</Text>
          {notice ? <Text testID="import-history-notice" style={{ color: theme.green, fontWeight: '700' }}>{notice}</Text> : null}
          {history.length ? history.map((item) => (
            <View key={item.id} style={{ borderTopWidth: 1, borderTopColor: theme.line, paddingTop: 8, gap: 6 }}>
              <Text style={{ fontWeight: '700' }}>{item.action === 'clear' ? 'Clear' : 'Import'} · {item.filename || item.kind}</Text>
              <Text style={{ color: theme.muted }}>{new Date(item.createdAt).toLocaleString()} · {item.summary}{item.undoneAt ? ' · Undone' : ''}</Text>
              {item.undoneAt ? null : undoId === item.id ? (
                <View style={{ gap: 6 }}>
                  <Text>{item.action === 'clear' ? 'Undo this clear and restore previous data?' : 'Undo this import and restore previous data?'}</Text>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                    <Button testID={`import-undo-confirm-${item.id}`} label="Confirm" onPress={() => void undoImport(item.id)} disabled={busy} />
                    <Button testID={`import-undo-cancel-${item.id}`} label="Cancel" tone="outline" onPress={() => setUndoId('')} disabled={busy} />
                  </View>
                </View>
              ) : (
                <Button testID={`import-undo-${item.id}`} label="Undo" tone="outline" onPress={() => { setUndoId(item.id); setClearTarget(''); }} disabled={busy} />
              )}
            </View>
          )) : <Text style={{ color: theme.muted }}>No imports or clears yet.</Text>}
        </View>
        <View testID="import-clear" style={{ backgroundColor: theme.white, borderWidth: 1, borderColor: theme.line, borderRadius: 12, padding: 14, gap: 8 }}>
          <Text style={{ fontWeight: '800' }}>Clear imported data</Text>
          <Text style={{ color: theme.muted }}>Wipe a bad import for this company, then import again. Each clear can be undone.</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            <Button testID="import-clear-schedule" label="Clear schedule" tone="outline" onPress={() => { setClearTarget('schedule'); setUndoId(''); }} disabled={busy} />
            <Button testID="import-clear-deliveries" label="Clear deliveries" tone="outline" onPress={() => { setClearTarget('deliveries'); setUndoId(''); }} disabled={busy} />
            <Button testID="import-clear-jobs" label="Clear jobs & schedule" tone="red" onPress={() => { setClearTarget('jobs'); setUndoId(''); }} disabled={busy} />
          </View>
          {clearTarget ? (
            <View style={{ gap: 6 }}>
              <Text>{clearTarget === 'jobs' ? 'Clear jobs and schedule for this company?' : `Clear ${clearTarget} for this company?`}</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                <Button testID="import-clear-confirm" label="Confirm" tone="red" onPress={() => void clearImported(clearTarget)} disabled={busy} />
                <Button testID="import-clear-cancel" label="Cancel" tone="outline" onPress={() => setClearTarget('')} disabled={busy} />
              </View>
            </View>
          ) : null}
        </View>
      </ScrollView>
    </View>
  );
}
