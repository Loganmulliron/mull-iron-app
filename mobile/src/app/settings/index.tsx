import { useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { Button, ErrorText, TextField, TopBar } from '@/components/ui';
import { BotKitPanel } from '@/components/BotKitPanel';
import { api, errorText } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { theme } from '@/lib/theme';
import { ChangePasswordCard } from '@/components/ChangePasswordCard';

type Settings = {
  wind: { cautionMph: number; stopMph: number };
  digest: { time: string };
  alerts?: { enabled: boolean; thresholds: number[]; cc: string[] };
  nonconformanceDigestSchedule?: 'monday' | 'friday' | 'both' | 'off';
};

export default function SettingsScreen() {
  const { token, user } = useAuth();
  const [enabled, setEnabled] = useState(true);
  const [thresholds, setThresholds] = useState('90, 100');
  const [cc, setCc] = useState('');
  const [caution, setCaution] = useState('20');
  const [stop, setStop] = useState('30');
  const [digest, setDigest] = useState('05:30');
  const [ncrDigest, setNcrDigest] = useState<'monday' | 'friday' | 'both' | 'off'>('monday');
  const [digestNote, setDigestNote] = useState('');
  const [error, setError] = useState('');
  const [note, setNote] = useState('');

  useEffect(() => {
    if (!token) return;
    void api<Settings>('/api/settings/operations', { token })
      .then((data) => {
        setCaution(String(data.wind.cautionMph));
        setStop(String(data.wind.stopMph));
        setDigest(data.digest.time);
        if (data.alerts) {
          setEnabled(data.alerts.enabled);
          setThresholds(data.alerts.thresholds.join(', '));
          setCc(data.alerts.cc.join(', '));
        }
        if (data.nonconformanceDigestSchedule) setNcrDigest(data.nonconformanceDigestSchedule);
      })
      .catch((err) => setError(errorText(err)));
  }, [token]);

  async function save() {
    if (!token) return;
    setError('');
    try {
      await api('/api/settings/operations', {
        method: 'PUT',
        token,
        body: {
          cautionMph: Number(caution),
          stopMph: Number(stop),
          digestTime: digest,
          alertEnabled: enabled,
          alertThresholds: thresholds,
          alertCc: cc,
          nonconformanceDigestSchedule: ncrDigest,
        },
      });
      setNote('Saved.');
    } catch (err) {
      setError(errorText(err));
    }
  }

  if (user && user.role !== 'admin') {
    return (
      <View style={{ flex: 1, backgroundColor: theme.bg }}>
        <TopBar title="Settings" />
        <ScrollView contentContainerStyle={{ padding: 16, gap: 10 }}>
          {token ? <BotKitPanel token={token} admin={false} /> : null}
          <Text>Only an admin can change operations settings.</Text>
        </ScrollView>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <TopBar title="Operations" subtitle="Wind, digest, and hour alerts" />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 10, paddingBottom: 40 }}>
        {token ? <BotKitPanel token={token} admin /> : null}
        <Text testID="alert-settings" style={{ fontSize: 18, fontWeight: '800' }}>Hour alerts</Text>
        <Text style={{ color: theme.muted }}>Email the job’s project manager and the field superintendent. Field, shop, and foreman are not on that list.</Text>
        <Pressable testID="alert-enabled" onPress={() => setEnabled((value) => !value)} style={{ minHeight: 44, justifyContent: 'center' }}>
          <Text style={{ fontWeight: '700' }}>{enabled ? 'Alerts: on' : 'Alerts: off'}</Text>
        </Pressable>
        <TextField label="Threshold percents" value={thresholds} onChangeText={setThresholds} testID="alert-thresholds" />
        <TextField label="Extra CC emails" value={cc} onChangeText={setCc} testID="alert-cc" />
        <Text style={{ fontSize: 18, fontWeight: '800', marginTop: 8 }}>Wind and morning digest</Text>
        <TextField label="Caution mph" value={caution} onChangeText={setCaution} keyboardType="decimal-pad" />
        <TextField label="Stop mph" value={stop} onChangeText={setStop} keyboardType="decimal-pad" />
        <TextField label="Digest time" value={digest} onChangeText={setDigest} />
        <Text style={{ fontSize: 18, fontWeight: '800', marginTop: 8 }}>Weekly nonconformance digest</Text>
        <Text style={{ color: theme.muted }}>Email the field superintendent. Monday covers the previous week. Friday covers this week so far.</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {([['monday', 'Monday'], ['friday', 'Friday'], ['both', 'Both'], ['off', 'Off']] as const).map(([id, label]) => (
            <Pressable key={id} testID={`ncr-digest-${id}`} onPress={() => setNcrDigest(id)} style={{ paddingHorizontal: 10, paddingVertical: 8, borderRadius: 8, backgroundColor: ncrDigest === id ? theme.blue : theme.white, borderWidth: 1, borderColor: theme.line }}>
              <Text style={{ color: ncrDigest === id ? theme.white : theme.ink, fontWeight: '700' }}>{label}</Text>
            </Pressable>
          ))}
        </View>
        <Button testID="ncr-digest-send" label="Send weekly nonconformance digest now" tone="outline" onPress={() => {
          if (!token) return;
          void api<{ total: number; from: string; to: string; message: string; recipients: { email: string }[] }>('/api/nonconformances/digest/send', { method: 'POST', token, body: {} })
            .then((data) => setDigestNote(`${data.from} to ${data.to}: ${data.total} items. ${data.message}`))
            .catch((err) => setError(errorText(err)));
        }} />
        {digestNote ? <Text>{digestNote}</Text> : null}
        <ErrorText text={error} />
        {note ? <Text style={{ color: theme.green, fontWeight: '700' }}>{note}</Text> : null}
        <ChangePasswordCard token={token} />
        <Button testID="settings-save" label="Save operations" onPress={() => void save()} />
      </ScrollView>
    </View>
  );
}
