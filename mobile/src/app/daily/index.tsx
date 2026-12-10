import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Image, Pressable, ScrollView, Text, View } from 'react-native';
import { Button, ErrorText, TextField, TopBar } from '@/components/ui';
import { api, errorText } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { localISODate } from '@/lib/domain';
import { pickPhoto } from '@/lib/photo';
import { usePlans } from '@/lib/plans';
import { theme } from '@/lib/theme';
import type { DailyCrewLine, DailyReport } from '../../../../shared/compliance';

export default function DailyScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ job?: string }>();
  const { ready, user, token } = useAuth();
  if (!ready) return <View style={{ flex: 1, backgroundColor: theme.bg }} />;
  if (!user || !token || (user.role !== 'foreman' && user.role !== 'admin')) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.bg }}>
        <TopBar title="Daily report" subtitle="Foreman or admin" />
        <View style={{ padding: 16 }}>
          <Button label={user ? 'Back' : 'Sign in'} onPress={() => (user ? router.back() : router.push({ pathname: '/sign-in', params: { next: '/daily' } }))} />
        </View>
      </View>
    );
  }
  return <Form token={token} preset={typeof params.job === 'string' ? params.job : ''} />;
}

function Form({ token, preset }: { token: string; preset: string }) {
  const { plans } = usePlans();
  const jobs = plans.filter((plan) => plan.kind === 'job');
  const today = localISODate(new Date());
  const [jobNumber, setJobNumber] = useState(preset || jobs[0]?.jobNumber || '');
  const [reportDate, setReportDate] = useState(today);
  const [crew, setCrew] = useState<DailyCrewLine[]>([]);
  const [work, setWork] = useState('');
  const [delays, setDelays] = useState('');
  const [deliveries, setDeliveries] = useState('');
  const [visitors, setVisitors] = useState('');
  const [notes, setNotes] = useState('');
  const [photos, setPhotos] = useState<string[]>([]);
  const [history, setHistory] = useState<DailyReport[]>([]);
  const [error, setError] = useState('');

  async function loadCrew(job: string) {
    const data = await api<{ assignments: { userId: string }[]; people: { id: string; name: string }[] }>(`/api/crew-assignments?job=${job}`, { token });
    const ids = new Set(data.assignments.map((row) => row.userId));
    setCrew(data.people.filter((person) => ids.has(person.id)).map((person) => ({ userId: person.id, name: person.name, hours: 8 })));
  }

  useEffect(() => {
    if (!jobNumber) return;
    void loadCrew(jobNumber).catch((err) => setError(errorText(err)));
    void api<{ reports: DailyReport[] }>(`/api/daily-reports?job=${jobNumber}`, { token })
      .then((data) => setHistory(data.reports))
      .catch((err) => setError(errorText(err)));
  }, [jobNumber, token]);

  function copyYesterday() {
    const prior = [...history].filter((item) => item.reportDate < reportDate).sort((a, b) => b.reportDate.localeCompare(a.reportDate))[0];
    if (!prior) {
      setError('No earlier report on this job to copy.');
      return;
    }
    setCrew(prior.crew.map((line) => ({ ...line })));
    setError('');
  }

  async function save() {
    const job = jobs.find((item) => item.jobNumber === jobNumber);
    try {
      const data = await api<{ report: DailyReport }>('/api/daily-reports', {
        method: 'POST',
        token,
        body: {
          jobNumber,
          jobName: job?.name ?? '',
          reportDate,
          crew,
          workCompleted: work,
          delays,
          deliveries,
          visitors,
          notes,
          photos,
        },
      });
      setHistory((current) => [data.report, ...current]);
      setWork('');
      setPhotos([]);
      setError('');
    } catch (err) {
      setError(errorText(err));
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <TopBar title="Daily report" subtitle="Crew, work, weather, photos" />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 10, paddingBottom: 48 }}>
        <ErrorText text={error} />
        {jobs.map((job) => {
          const on = job.jobNumber === jobNumber;
          return (
            <Pressable key={job.id} testID={`daily-job-${job.jobNumber}`} onPress={() => setJobNumber(job.jobNumber)} style={{ minHeight: 48, borderRadius: 12, borderWidth: 1, borderColor: on ? theme.blue : theme.line, backgroundColor: on ? theme.blue : theme.white, justifyContent: 'center', paddingHorizontal: 12 }}>
              <Text style={{ color: on ? theme.white : theme.ink, fontWeight: '700' }}>Job {job.jobNumber} · {job.name}</Text>
            </Pressable>
          );
        })}
        <TextField label="Date (YYYY-MM-DD)" value={reportDate} onChangeText={setReportDate} testID="daily-date" />
        <Button label="Copy yesterday's crew" tone="outline" onPress={copyYesterday} />
        {crew.map((line) => (
          <TextField
            key={line.userId}
            label={`${line.name} hours`}
            value={String(line.hours)}
            keyboardType="decimal-pad"
            onChangeText={(value) => setCrew((current) => current.map((item) => (item.userId === line.userId ? { ...item, hours: Number(value) || 0 } : item)))}
          />
        ))}
        <TextField label="Work completed" value={work} onChangeText={setWork} multiline testID="daily-work" />
        <TextField label="Delays / weather" value={delays} onChangeText={setDelays} multiline />
        <TextField label="Deliveries" value={deliveries} onChangeText={setDeliveries} />
        <TextField label="Visitors" value={visitors} onChangeText={setVisitors} />
        <TextField label="Notes" value={notes} onChangeText={setNotes} multiline />
        <Button label="Add a photo" tone="outline" onPress={() => pickPhoto((url) => setPhotos((current) => [...current, url]), setError)} />
        {photos.map((uri) => (
          <Image key={uri.slice(0, 40)} source={{ uri }} style={{ width: '100%', height: 140, borderRadius: 12 }} />
        ))}
        <Button testID="daily-save" label="Save daily report" onPress={() => void save()} />
        <Text style={{ fontSize: 20, fontWeight: '800' }}>History</Text>
        {history.map((item) => (
          <Text key={item.id}>{item.reportDate} · {item.foremanName} · {item.workCompleted || 'No work note'} · {item.photos.length} photos</Text>
        ))}
        {!history.length ? <Text style={{ color: theme.muted }}>None yet.</Text> : null}
      </ScrollView>
    </View>
  );
}
