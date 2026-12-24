import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { RainChance } from '@/components/RainChance';
import { Button, ErrorText, TextField, TopBar } from '@/components/ui';
import { api, errorText } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { loadAllForecasts } from '@/lib/weather';
import { usePlans } from '@/lib/plans';
import { theme } from '@/lib/theme';
import { DEFAULT_DIGEST, DEFAULT_WIND, isFieldSuperintendent, type WindLimits } from '../../../../shared/compliance';
import type { JobForecast } from '../../../../shared/weather';

export default function WeatherScreen() {
  const router = useRouter();
  const { ready, user, token } = useAuth();
  if (!ready) return <View style={{ flex: 1, backgroundColor: theme.bg }} />;
  if (!user || !token) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.bg }}>
        <TopBar title="All jobs weather" />
        <View style={{ padding: 16 }}>
          <Button label="Sign in" onPress={() => router.push({ pathname: '/sign-in', params: { next: '/weather' } })} />
        </View>
      </View>
    );
  }
  if (!isFieldSuperintendent(user)) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.bg }}>
        <TopBar title="All jobs weather" subtitle="Field superintendent" />
        <Text style={{ padding: 16 }}>This digest is for the field superintendent. An admin can assign that permission.</Text>
      </View>
    );
  }
  return <Digest token={token} admin={user.role === 'admin'} />;
}

function flagColor(level: JobForecast['level']) {
  if (level === 'stop') return { bg: '#FDECEC', ink: theme.red, label: 'Stop' };
  if (level === 'caution') return { bg: theme.amberBg, ink: '#8A5A00', label: 'Caution' };
  return { bg: '#E8F5E9', ink: theme.green, label: 'OK' };
}

function Digest({ token, admin }: { token: string; admin: boolean }) {
  const { plans } = usePlans();
  const [limits, setLimits] = useState<WindLimits>(DEFAULT_WIND);
  const [time, setTime] = useState(DEFAULT_DIGEST.time);
  const [rows, setRows] = useState<JobForecast[] | null>(null);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');

  async function load(next = limits) {
    const forecasts = await loadAllForecasts(next, plans);
    setRows(forecasts);
    if (!forecasts) setError('Weather is offline. Try again when you have a signal.');
    else setError('');
    await api('/api/reports/morning-weather', { token }).catch(() => undefined);
  }

  useEffect(() => {
    void (async () => {
      try {
        const settings = await api<{ wind: WindLimits; digest: { time: string } }>('/api/settings/operations', { token });
        setLimits(settings.wind);
        setTime(settings.digest.time);
        await load(settings.wind);
      } catch (err) {
        setError(errorText(err));
      }
    })();
  }, [token, plans]);

  async function saveSettings() {
    try {
      const settings = await api<{ wind: WindLimits; digest: { time: string } }>('/api/settings/operations', {
        method: 'PUT',
        token,
        body: { cautionMph: limits.cautionMph, stopMph: limits.stopMph, digestTime: time },
      });
      setLimits(settings.wind);
      setTime(settings.digest.time);
      setNote('Saved. The morning digest still does not send.');
      await load(settings.wind);
    } catch (err) {
      setError(errorText(err));
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <TopBar title="All jobs weather" subtitle={`Digest stub ${time} ${DEFAULT_DIGEST.timezone}`} />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 48 }}>
        <Text testID="weather-intro" style={{ color: theme.muted }}>
          Today's Open-Meteo summary for every active job. Amber at {limits.cautionMph} mph, red at {limits.stopMph} mph. Follow the site wind policy and the competent person.
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <ErrorText text={error} />
          {!rows ? <RainChance chance={null} /> : null}
        </View>
        {(rows ?? []).map((job) => {
          const flag = flagColor(job.level);
          return (
            <View key={job.jobNumber} testID={`weather-${job.jobNumber}`} style={{ backgroundColor: theme.white, borderRadius: 16, borderWidth: 1, borderColor: theme.line, padding: 14, gap: 6 }}>
              <Text style={{ fontSize: 18, fontWeight: '800' }}>Job {job.jobNumber}</Text>
              <Text>{job.jobName}</Text>
              <Text>High {job.highF ?? '—'}° / low {job.lowF ?? '—'}°</Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <Text>Sustained {job.sustainedMph ?? '—'} mph{job.sustainedAt ? ` at ${job.sustainedAt}` : ''}</Text>
                <RainChance chance={job.precipChance} />
              </View>
              <Text>Gusts {job.gustMph ?? '—'} mph{job.gustAt ? ` at ${job.gustAt}` : ''}</Text>
              <View style={{ alignSelf: 'flex-start', backgroundColor: flag.bg, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 4 }}>
                <Text style={{ color: flag.ink, fontWeight: '800' }}>{flag.label}</Text>
              </View>
              {job.headsUp ? <Text testID={`heads-${job.jobNumber}`}>{job.headsUp}</Text> : null}
            </View>
          );
        })}
        {admin ? (
          <View style={{ gap: 8 }}>
            <Text style={{ fontSize: 18, fontWeight: '800' }}>Admin</Text>
            <TextField label="Caution mph" value={String(limits.cautionMph)} keyboardType="decimal-pad" onChangeText={(value) => setLimits((current) => ({ ...current, cautionMph: Number(value) || 0 }))} />
            <TextField label="Stop mph" value={String(limits.stopMph)} keyboardType="decimal-pad" onChangeText={(value) => setLimits((current) => ({ ...current, stopMph: Number(value) || 0 }))} />
            <TextField label="Digest time (HH:MM)" value={time} onChangeText={setTime} testID="digest-time" />
            <Button label="Save wind and digest time" onPress={() => void saveSettings()} />
            {note ? <Text>{note}</Text> : null}
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}
