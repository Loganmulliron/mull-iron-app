import { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { InfoRow } from '@/components/PhoneText';
import { Button, DraftBanner, ErrorText, TextField, TopBar } from '@/components/ui';
import { errorText } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { EMERGENCY_FIELDS, GUIDE_META, HOTLINES, type JobSite } from '@/lib/guide';
import { callNumber } from '@/lib/links';
import { useSites } from '@/lib/sites';
import { theme, type as font } from '@/lib/theme';

export default function EmergencyScreen() {
  const { user } = useAuth();
  const { sites, selected, setSelectedId, saveSite, offline } = useSites();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<JobSite>(selected);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  function startEdit() {
    setDraft(selected);
    setError('');
    setEditing(true);
  }

  async function save() {
    setBusy(true);
    setError('');
    try {
      await saveSite(draft);
      setEditing(false);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <TopBar title="EMERGENCY INFO" subtitle={GUIDE_META.audience} />
      <DraftBanner />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        <Text style={{ fontSize: font.body, fontWeight: '800', lineHeight: 26 }}>
          Fill in before work starts and check it every shift. Send the exact spot (level, grid line) to 911.
        </Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {sites.map((site) => (
            <Button
              key={site.id}
              label={`Job ${site.jobNumber}`}
              tone={site.id === selected.id ? 'ink' : 'outline'}
              onPress={() => {
                setSelectedId(site.id);
                setEditing(false);
              }}
            />
          ))}
        </View>
        <Text style={{ fontSize: 22, fontWeight: '900' }}>{selected.name}</Text>
        {offline ? (
          <Text style={{ fontSize: font.label, fontWeight: '800' }}>
            Showing the site card saved on this phone.
          </Text>
        ) : null}
        <ErrorText text={error} />
        {editing ? (
          <View style={{ gap: 12 }}>
            <TextField label="SITE NAME" value={draft.name} onChangeText={(name) => setDraft({ ...draft, name })} />
            <TextField label="JOB NUMBER" value={draft.jobNumber} onChangeText={(jobNumber) => setDraft({ ...draft, jobNumber })} />
            {EMERGENCY_FIELDS.map((field) => (
              <TextField
                key={field.key}
                label={field.label}
                value={draft[field.key]}
                multiline
                onChangeText={(value) => setDraft({ ...draft, [field.key]: value })}
              />
            ))}
            <Button label={busy ? 'Saving…' : 'Save site card'} disabled={busy} onPress={() => void save()} />
            <Button label="Cancel" tone="outline" onPress={() => setEditing(false)} />
          </View>
        ) : (
          <View>
            {EMERGENCY_FIELDS.map((field) => (
              <InfoRow key={field.key} label={field.label} value={selected[field.key]} />
            ))}
            {user?.role === 'admin' ? (
              <View style={{ marginTop: 12 }}>
                <Button label="Edit this site card" onPress={startEdit} />
              </View>
            ) : (
              <Text style={{ marginTop: 12, fontSize: font.label, fontWeight: '800' }}>
                An admin fills this card in. Crews pick the job above.
              </Text>
            )}
          </View>
        )}
        <Text style={{ fontSize: 22, fontWeight: '900', marginTop: 8 }}>HOTLINES</Text>
        {HOTLINES.map((line) => (
          <Button key={line.dial} label={`${line.label}: ${line.display}`} tone={line.dial === '911' ? 'red' : 'ink'} onPress={() => void callNumber(line.dial)} />
        ))}
      </ScrollView>
    </View>
  );
}
