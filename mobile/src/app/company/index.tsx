import { useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { Button, ErrorText, TextField } from '@/components/ui';
import { api, errorText } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { setActiveCompany, useCompany } from '@/lib/company';
import { theme } from '@/lib/theme';
import type { Company } from '../../../../shared/company';
import { DEFAULT_CATEGORIES, type ScheduleCategory } from '../../../../shared/schedule';
import { DEFAULT_SECURITY } from '../../../../shared/security';
import { downloadExport } from '@/lib/exportFile';
import { DEFAULT_BACKUP_SETTINGS, type BackupSettings } from '../../../../shared/backupBundle';
import { ChangePasswordCard } from '@/components/ChangePasswordCard';

export default function CompanyScreen() {
  const { token, user, view } = useAuth();
  const current = useCompany();
  const [draft, setDraft] = useState<Company | null>(current);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [colors, setColors] = useState<ScheduleCategory[]>(DEFAULT_CATEGORIES);
  const [newCode, setNewCode] = useState('');
  const [newLabel, setNewLabel] = useState('');
  const [newColor, setNewColor] = useState('#0EA5E9');
  const [colorError, setColorError] = useState('');
  const [aiStatus, setAiStatus] = useState('Demo Local Engine');
  const [backupSettings, setBackupSettings] = useState<BackupSettings>(DEFAULT_BACKUP_SETTINGS);
  const [backupRuns, setBackupRuns] = useState<{ id: string; createdAt: string; trigger: string; counts: Record<string, number>; sizeBytes: number; sha256: string; status: string; filename: string }[]>([]);
  const [backupBusy, setBackupBusy] = useState(false);

  useEffect(() => {
    if (!token) return;
    void api<{ company: Company }>('/api/company', { token }).then((data) => setDraft(data.company)).catch((err) => setError(errorText(err)));
    void api<{ categories: ScheduleCategory[] }>('/api/schedule', { token }).then((data) => setColors(data.categories)).catch(() => undefined);
    void api<{ engine: string }>('/api/assistant/status', { token }).then((data) => setAiStatus(data.engine === 'live' ? 'Live AI Connected' : 'Demo Local Engine')).catch(() => undefined);
    void api<{ settings: BackupSettings }>('/api/backups/settings', { token }).then((data) => setBackupSettings(data.settings)).catch(() => undefined);
    void api<{ runs: typeof backupRuns }>('/api/backups/history', { token }).then((data) => setBackupRuns(data.runs)).catch(() => undefined);
  }, [token]);

  if (!user || view !== 'admin') {
    return (
      <View style={{ flex: 1, backgroundColor: theme.bg }}>
        <Text style={{ padding: 16 }}>Company settings are for this company's admin.</Text>
      </View>
    );
  }

  function patch(partial: Partial<Company>) {
    setDraft((value) => (value ? { ...value, ...partial } : value));
  }

  async function save() {
    if (!token || !draft) return;
    setError('');
    try {
      const data = await api<{ company: Company }>('/api/company', { method: 'PUT', token, body: draft });
      setDraft(data.company);
      setActiveCompany(data.company);
      setNote('Saved for this company only.');
    } catch (err) {
      setError(errorText(err));
    }
  }

  if (!draft) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.bg }}>
        <Text style={{ padding: 16 }}>Loading company…</Text>
      </View>
    );
  }

  const preview = draft;
  return (
    <ScrollView testID="company-settings" contentContainerStyle={{ padding: 20, gap: 14, paddingBottom: 48 }}>
      <Text style={{ fontSize: 22, fontWeight: '800' }}>Company</Text>
      <Text style={{ color: theme.muted }}>Edits apply only to {preview.displayName}. New companies, billing, and self sign-up are not built yet.</Text>
      <ErrorText text={error} />
      <View testID="company-preview" style={{ backgroundColor: preview.primaryColor, borderRadius: 16, padding: 16, gap: 6 }}>
        <Text style={{ color: '#fff', fontSize: 20, fontWeight: '800' }}>{preview.shortName.toUpperCase()}</Text>
        <Text style={{ color: '#fff' }}>{preview.tagline}</Text>
        <Text style={{ color: '#fff', fontWeight: '700' }}>{preview.assistantName}</Text>
      </View>
      <TextField label="Display name" value={draft.displayName} onChangeText={(displayName) => patch({ displayName })} />
      <TextField label="Short name" value={draft.shortName} onChangeText={(shortName) => patch({ shortName })} />
      <TextField label="Primary color" value={draft.primaryColor} onChangeText={(primaryColor) => patch({ primaryColor })} />
      <TextField label="Accent color" value={draft.accentColor} onChangeText={(accentColor) => patch({ accentColor })} />
      <TextField label="Timezone" value={draft.timezone} onChangeText={(timezone) => patch({ timezone })} />
      <TextField label="Address" value={draft.address} onChangeText={(address) => patch({ address })} />
      <TextField label="Assistant name" value={draft.assistantName} onChangeText={(assistantName) => patch({ assistantName })} />
      <View testID="company-ai-settings" style={{ gap: 8, borderWidth: 1, borderColor: theme.line, borderRadius: 12, padding: 12 }}>
        <Text style={{ fontWeight: '800' }}>AI Assistant</Text>
        <Text testID="company-ai-status" style={{ fontWeight: '700' }}>{aiStatus}</Text>
        <Pressable testID="company-ai-enabled" onPress={() => patch({ assistantEnabled: draft.assistantEnabled === false })}>
          <Text style={{ fontWeight: '700' }}>{draft.assistantEnabled === false ? 'Off' : 'On'} · Assistant</Text>
        </Pressable>
        <TextField label="Assistant label" value={draft.assistantName} onChangeText={(assistantName) => patch({ assistantName })} />
        <TextField label="Company instructions" value={draft.assistantInstructions ?? ''} onChangeText={(assistantInstructions) => patch({ assistantInstructions })} />
      </View>
      <TextField label="Email from name" value={draft.emailFromName} onChangeText={(emailFromName) => patch({ emailFromName })} />
      <TextField label="Reply-to" value={draft.emailReplyTo} onChangeText={(emailReplyTo) => patch({ emailReplyTo })} />
      <TextField label="Tagline" value={draft.tagline} onChangeText={(tagline) => patch({ tagline })} />
      <View testID="company-session-settings" style={{ gap: 8 }}>
        <Text style={{ fontWeight: '800' }}>Sessions</Text>
        <Text style={{ color: theme.muted }}>Idle time before a person must sign in again. Office roles are PM, superintendent, admin, and safety.</Text>
        <TextField label="Field, shop, and foreman idle hours" value={String(draft.security?.fieldIdleHours ?? DEFAULT_SECURITY.fieldIdleHours)} onChangeText={(value) => patch({ security: { ...(draft.security ?? DEFAULT_SECURITY), fieldIdleHours: Number(value) || DEFAULT_SECURITY.fieldIdleHours } })} />
        <TextField label="Office idle hours" value={String(draft.security?.officeIdleHours ?? DEFAULT_SECURITY.officeIdleHours)} onChangeText={(value) => patch({ security: { ...(draft.security ?? DEFAULT_SECURITY), officeIdleHours: Number(value) || DEFAULT_SECURITY.officeIdleHours } })} />
        <TextField label="Remembered device, max days" value={String(draft.security?.absoluteDays ?? DEFAULT_SECURITY.absoluteDays)} onChangeText={(value) => patch({ security: { ...(draft.security ?? DEFAULT_SECURITY), absoluteDays: Number(value) || DEFAULT_SECURITY.absoluteDays } })} />
        <TextField label="PIN again after minutes" value={String(draft.security?.stepUpMinutes ?? DEFAULT_SECURITY.stepUpMinutes)} onChangeText={(value) => patch({ security: { ...(draft.security ?? DEFAULT_SECURITY), stepUpMinutes: Number(value) || DEFAULT_SECURITY.stepUpMinutes } })} />
      </View>
      <View testID="company-microsoft" style={{ gap: 8 }}>
        <Text style={{ fontWeight: '800' }}>Microsoft 365 / Entra ID</Text>
        <Pressable testID="microsoft-enabled" onPress={() => patch({ microsoft: { ...(draft.microsoft ?? { enabled: false, tenantId: '', clientId: '', domains: [], requireOffice: false }), enabled: !(draft.microsoft?.enabled) } })}>
          <Text style={{ fontWeight: '700' }}>{draft.microsoft?.enabled ? 'On' : 'Off'} · Microsoft sign-in</Text>
        </Pressable>
        <TextField label="Tenant ID" value={draft.microsoft?.tenantId ?? ''} onChangeText={(tenantId) => patch({ microsoft: { enabled: draft.microsoft?.enabled === true, tenantId, clientId: draft.microsoft?.clientId ?? '', domains: draft.microsoft?.domains ?? [], requireOffice: draft.microsoft?.requireOffice === true } })} />
        <TextField label="Client ID" value={draft.microsoft?.clientId ?? ''} onChangeText={(clientId) => patch({ microsoft: { enabled: draft.microsoft?.enabled === true, tenantId: draft.microsoft?.tenantId ?? '', clientId, domains: draft.microsoft?.domains ?? [], requireOffice: draft.microsoft?.requireOffice === true } })} />
        <TextField label="Allowed email domains" value={(draft.microsoft?.domains ?? []).join(', ')} onChangeText={(domains) => patch({ microsoft: { enabled: draft.microsoft?.enabled === true, tenantId: draft.microsoft?.tenantId ?? '', clientId: draft.microsoft?.clientId ?? '', domains: domains.split(',').map((item) => item.trim()).filter(Boolean), requireOffice: draft.microsoft?.requireOffice === true } })} />
        <Pressable testID="microsoft-require-office" onPress={() => patch({ microsoft: { enabled: draft.microsoft?.enabled === true, tenantId: draft.microsoft?.tenantId ?? '', clientId: draft.microsoft?.clientId ?? '', domains: draft.microsoft?.domains ?? [], requireOffice: !(draft.microsoft?.requireOffice) } })}>
          <Text style={{ fontWeight: '700' }}>{draft.microsoft?.requireOffice ? 'On' : 'Off'} · Require Microsoft 365 for office roles</Text>
        </Pressable>
        <Text style={{ color: theme.muted }}>Field, shop, and foreman keep the easy PIN. Office roles are admin, PM, superintendent, and safety.</Text>
      </View>
      <View testID="company-delivery" style={{ gap: 8 }}>
        <Text style={{ fontWeight: '800' }}>Delivery schedule</Text>
        <Text style={{ color: theme.muted }}>Shippers and outside-vendor pickup statuses. These are for truck routing.</Text>
        <TextField label="Shippers, comma separated" value={(draft.delivery?.shippers ?? [draft.shortName, 'Regional Freight', 'Other']).join(', ')} onChangeText={(shippers) => patch({ delivery: { vendorStatuses: draft.delivery?.vendorStatuses ?? ['At Galvanizer', 'To Pick Up - Galvanizer', 'To Pick Up - Coater'], shippers: shippers.split(',').map((item) => item.trim()).filter(Boolean) } })} />
        <TextField label="Vendor pickup statuses, comma separated" value={(draft.delivery?.vendorStatuses ?? ['At Galvanizer', 'To Pick Up - Galvanizer', 'To Pick Up - Coater']).join(', ')} onChangeText={(vendorStatuses) => patch({ delivery: { shippers: draft.delivery?.shippers ?? [draft.shortName, 'Regional Freight', 'Other'], vendorStatuses: vendorStatuses.split(',').map((item) => item.trim()).filter(Boolean) } })} />
      </View>
      <View testID="company-schedule-colors" style={{ gap: 8 }}>
        <Text style={{ fontWeight: '800' }}>Schedule colors</Text>
        <Text style={{ color: theme.muted }}>Change a label or hex color, or add a custom code for this company.</Text>
        {colors.filter((item) => item.code !== 'M' && item.code !== 'X').map((item) => (
          <View key={item.id} style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
            <View style={{ width: 18, height: 18, borderRadius: 4, backgroundColor: /^#[0-9A-Fa-f]{6}$/.test(item.color) ? item.color : theme.line }} />
            <Text style={{ width: 28, fontWeight: '800' }}>{item.code}</Text>
            <View style={{ flex: 1 }}>
              <TextField label={item.label} value={item.color} onChangeText={(color) => setColors((rows) => rows.map((row) => row.id === item.id ? { ...row, color } : row))} />
            </View>
            {DEFAULT_CATEGORIES.some((base) => base.id === item.id) ? null : (
              <Pressable testID={`schedule-color-remove-${item.code}`} onPress={() => setColors((rows) => rows.filter((row) => row.id !== item.id))}>
                <Text style={{ color: theme.blue, fontWeight: '700' }}>Remove</Text>
              </Pressable>
            )}
          </View>
        ))}
        <View testID="schedule-color-add" style={{ gap: 8 }}>
          <Text style={{ fontWeight: '800' }}>Add schedule color</Text>
          <TextField label="Code" value={newCode} onChangeText={setNewCode} testID="schedule-color-code" />
          <TextField label="Label" value={newLabel} onChangeText={setNewLabel} testID="schedule-color-label" />
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
            <View testID="schedule-color-swatch" style={{ width: 28, height: 28, borderRadius: 6, backgroundColor: /^#[0-9A-Fa-f]{6}$/.test(newColor) ? newColor : theme.line, borderWidth: 1, borderColor: theme.line }} />
            <View style={{ flex: 1 }}>
              <TextField label="Hex color" value={newColor} onChangeText={setNewColor} testID="schedule-color-hex" />
            </View>
          </View>
          {colorError ? <Text style={{ color: theme.red, fontWeight: '700' }}>{colorError}</Text> : null}
          <Button testID="schedule-color-add-save" label="Add schedule color" tone="outline" onPress={() => {
            const code = newCode.trim().toUpperCase();
            const label = newLabel.trim();
            const color = newColor.trim().toUpperCase();
            if (!/^[A-Z0-9]{1,3}$/.test(code)) { setColorError('Use a code of 1 to 3 letters or digits.'); return; }
            if (!label) { setColorError('Enter a label.'); return; }
            if (!/^#[0-9A-F]{6}$/.test(color)) { setColorError('Use a hex color like #0EA5E9.'); return; }
            if (colors.some((item) => item.code === code)) { setColorError('That code is already used.'); return; }
            setColors((rows) => [...rows, { id: `custom-${code.toLowerCase()}`, code, label, color }]);
            setNewCode('');
            setNewLabel('');
            setColorError('');
          }} />
        </View>
        <Button label="Save schedule colors" tone="outline" onPress={() => {
          if (!token) return;
          void api<{ categories: ScheduleCategory[] }>('/api/schedule/categories', { method: 'PUT', token, body: { categories: colors } }).then((data) => {
            setColors(data.categories);
            setNote('Schedule colors saved for this company.');
          }).catch((err) => setError(errorText(err)));
        }} />
      </View>
      <View testID="company-backups" style={{ gap: 8, borderWidth: 1, borderColor: theme.line, borderRadius: 12, padding: 12 }}>
        <Text style={{ fontWeight: '800' }}>Backups</Text>
        <Text style={{ color: theme.muted }}>Fail-safe copies stay inside this company. Password, PIN, and API token hashes are never included.</Text>
        <Text testID="backup-health">Database snapshots: {backupRuns.length ? 'Ready' : 'None yet'} · Versioned file storage: browser download · Nightly CSV/JSON: {backupSettings.enabled ? 'On' : 'Off'}</Text>
        <Text>Last backup: {backupRuns[0] ? `${backupRuns[0].createdAt} · ${backupRuns[0].sizeBytes} bytes` : 'No backup yet'}</Text>
        <Button testID="backup-download" label={backupBusy ? 'Preparing…' : 'Download Full Backup (.zip)'} disabled={backupBusy} onPress={() => {
          if (!token) return;
          setBackupBusy(true);
          void api<{ filename: string; contentType: string; base64: string }>('/api/backups/export', { token }).then((file) => {
            downloadExport(file);
            setNote(`Downloaded ${file.filename}`);
          }).catch((err) => setError(errorText(err))).finally(() => setBackupBusy(false));
        }} />
        <Button testID="backup-run" label="Run Backup Now" tone="outline" disabled={backupBusy} onPress={() => {
          if (!token) return;
          setBackupBusy(true);
          void api<{ run: (typeof backupRuns)[number] }>('/api/backups/run', { method: 'POST', token, body: {} }).then((data) => {
            setBackupRuns((rows) => [data.run, ...rows]);
            setNote('Backup snapshot saved.');
          }).catch((err) => setError(errorText(err))).finally(() => setBackupBusy(false));
        }} />
        <Pressable testID="backup-enabled" onPress={() => setBackupSettings((value) => ({ ...value, enabled: !value.enabled }))}>
          <Text style={{ fontWeight: '700' }}>{backupSettings.enabled ? 'On' : 'Off'} · Nightly Auto-Backup</Text>
        </Pressable>
        <TextField label="Nightly time" value={backupSettings.nightlyTime} onChangeText={(nightlyTime) => setBackupSettings((value) => ({ ...value, nightlyTime }))} />
        <TextField label="Retention days" value={String(backupSettings.retentionDays)} onChangeText={(retentionDays) => setBackupSettings((value) => ({ ...value, retentionDays: Number(retentionDays) || 30 }))} />
        <Text style={{ fontWeight: '700' }}>Cloud sync destination</Text>
        {(['Server Storage', 'OneDrive', 'Google Drive', 'S3-R2'] as const).map((destination) => (
          <Pressable key={destination} testID={`backup-dest-${destination}`} onPress={() => setBackupSettings((value) => ({ ...value, destination }))}>
            <Text style={{ fontWeight: backupSettings.destination === destination ? '800' : '600' }}>{backupSettings.destination === destination ? 'Selected' : 'Choose'} · {destination === 'S3-R2' ? 'Cloud Bucket' : destination}</Text>
          </Pressable>
        ))}
        <Button label="Save backup settings" tone="outline" onPress={() => {
          if (!token) return;
          void api<{ settings: BackupSettings }>('/api/backups/settings', { method: 'PUT', token, body: backupSettings }).then((data) => {
            setBackupSettings(data.settings);
            setNote('Backup settings saved for this company.');
          }).catch((err) => setError(errorText(err)));
        }} />
        <Text style={{ fontWeight: '800' }}>Backup History</Text>
        {backupRuns.length === 0 ? <Text style={{ color: theme.muted }}>No snapshots yet.</Text> : null}
        {backupRuns.map((run) => (
          <View key={run.id} testID="backup-history-row" style={{ borderTopWidth: 1, borderTopColor: theme.line, paddingTop: 6, gap: 2 }}>
            <Text style={{ fontWeight: '700' }}>{run.createdAt} · {run.trigger} · {run.status}</Text>
            <Text>{Object.entries(run.counts).map(([key, count]) => `${key} ${count}`).join(' · ')}</Text>
            <Text testID="backup-checksum">SHA-256 {run.sha256.slice(0, 16)}</Text>
          </View>
        ))}
      </View>
      <Text style={{ fontWeight: '800' }}>Features</Text>
      {(['weather', 'workmax', 'shop', 'schedule'] as const).map((key) => (
        <Pressable key={key} testID={`company-feature-${key}`} onPress={() => patch({ features: { ...draft.features, [key]: !(key === 'schedule' ? draft.features.schedule !== false : draft.features[key]) } })}>
          <Text style={{ fontWeight: '700' }}>{(key === 'schedule' ? draft.features.schedule !== false : draft.features[key]) ? 'On' : 'Off'} · {key === 'workmax' ? 'WorkMax' : key === 'shop' ? 'Shop' : key === 'schedule' ? 'Schedule' : 'Weather'}</Text>
        </Pressable>
      ))}
      <Text style={{ color: theme.muted }}>Company code {draft.code} is assigned with the company.</Text>
      <ChangePasswordCard token={token} />
      <Button label="Save company" onPress={() => void save()} />
      {note ? <Text style={{ fontWeight: '700' }}>{note}</Text> : null}
    </ScrollView>
  );
}
