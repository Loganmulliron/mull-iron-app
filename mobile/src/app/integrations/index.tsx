import { useEffect, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { Button, ErrorText, TextField, TopBar } from '@/components/ui';
import { api, errorText } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { theme } from '@/lib/theme';

type Status = { adapter: string; lastSync: string | null; counts: { time: number; tm: number; injuries: number; employees: number } };

export default function IntegrationsScreen() {
  const { token, user, view } = useAuth();
  const [status, setStatus] = useState<Status | null>(null);
  const [csv, setCsv] = useState('id,name,job,code,date,reg,ot\nwm-time-9,Sam Ellis,260155,05120,2026-12-01,4,1');
  const [error, setError] = useState('');
  const [note, setNote] = useState('');

  async function load() {
    if (!token) return;
    const data = await api<Status>('/api/integrations/workmax/status', { token });
    setStatus(data);
  }

  useEffect(() => {
    void load().catch((err) => setError(errorText(err)));
  }, [token]);

  async function sync() {
    if (!token) return;
    setError('');
    try {
      await api('/api/integrations/workmax/sync', { method: 'POST', token, body: {} });
      setNote('Sample WorkMax records loaded.');
      await load();
    } catch (err) {
      setError(errorText(err));
    }
  }

  async function importCsv() {
    if (!token) return;
    setError('');
    try {
      await api('/api/integrations/workmax/import', { method: 'POST', token, body: { kind: 'time', csv } });
      setNote('CSV rows merged by WorkMax id.');
      await load();
    } catch (err) {
      setError(errorText(err));
    }
  }

  if (!user || view !== 'admin') {
    return (
      <View style={{ flex: 1, backgroundColor: theme.bg }}>
        <TopBar title="Integrations" />
        <Text style={{ padding: 16 }}>WorkMax sync is for the office admin.</Text>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <TopBar title="WorkMax" subtitle="Time, T&M, injuries, onboarding" />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 10, paddingBottom: 40 }}>
        <Text testID="workmax-status">Adapter: {status?.adapter ?? 'demo'}</Text>
        <Text>Last sync: {status?.lastSync ?? 'never'}</Text>
        <Text>
          Time {status?.counts.time ?? 0} · T&M {status?.counts.tm ?? 0} · Injuries {status?.counts.injuries ?? 0} · People {status?.counts.employees ?? 0}
        </Text>
        <Button testID="workmax-sync" label="Sync now" onPress={() => void sync()} />
        <Text style={{ color: theme.muted }}>CSV columns are this product’s import layout. WorkMax does not publish one file schema.</Text>
        <TextField label="Time CSV" value={csv} onChangeText={setCsv} multiline />
        <Button label="Import CSV" tone="outline" onPress={() => void importCsv()} />
        <ErrorText text={error} />
        {note ? <Text style={{ fontWeight: '700' }}>{note}</Text> : null}
      </ScrollView>
    </View>
  );
}
