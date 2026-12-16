import { useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { Button, ErrorText, TextField } from '@/components/ui';
import { api, errorText } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { setActiveCompany, useCompany } from '@/lib/company';
import { theme } from '@/lib/theme';
import type { Company } from '../../../../shared/company';
import { DEFAULT_SECURITY } from '../../../../shared/security';

export default function CompanyScreen() {
  const { token, user, view } = useAuth();
  const current = useCompany();
  const [draft, setDraft] = useState<Company | null>(current);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');

  useEffect(() => {
    if (!token) return;
    void api<{ company: Company }>('/api/company', { token }).then((data) => setDraft(data.company)).catch((err) => setError(errorText(err)));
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
      <Text style={{ fontWeight: '800' }}>Features</Text>
      {(['weather', 'workmax', 'shop'] as const).map((key) => (
        <Pressable key={key} onPress={() => patch({ features: { ...draft.features, [key]: !draft.features[key] } })}>
          <Text style={{ fontWeight: '700' }}>{draft.features[key] ? 'On' : 'Off'} · {key === 'workmax' ? 'WorkMax' : key === 'shop' ? 'Shop' : 'Weather'}</Text>
        </Pressable>
      ))}
      <Text style={{ color: theme.muted }}>Company code {draft.code} is assigned with the company.</Text>
      <Button label="Save company" onPress={() => void save()} />
      {note ? <Text style={{ fontWeight: '700' }}>{note}</Text> : null}
    </ScrollView>
  );
}
