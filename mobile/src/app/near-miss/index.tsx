import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Image, Pressable, ScrollView, Text, View } from 'react-native';
import { Button, ErrorText, TextField, TopBar } from '@/components/ui';
import { api, errorText } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { pickPhoto } from '@/lib/photo';
import { usePlans } from '@/lib/plans';
import { theme } from '@/lib/theme';
import { isSafetyCoordinator, type NearMiss } from '../../../../shared/compliance';
import { canSeeInjury, type WorkMaxInjury } from '../../../../shared/workmax';

export default function NearMissScreen() {
  const router = useRouter();
  const { ready, user, token, view } = useAuth();
  if (!ready) return <View style={{ flex: 1, backgroundColor: theme.bg }} />;
  if (!user || !token) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.bg }}>
        <TopBar title="Near misses" />
        <View style={{ padding: 16 }}>
          <Button label="Sign in" onPress={() => router.push({ pathname: '/sign-in', params: { next: '/near-miss' } })} />
        </View>
      </View>
    );
  }
  return <Form token={token} canRead={isSafetyCoordinator(user) && (view === 'admin' || view === 'safetyCoordinator')} canSeeInjuries={canSeeInjury(view ?? '')} />;
}

function Form({ token, canRead, canSeeInjuries }: { token: string; canRead: boolean; canSeeInjuries: boolean }) {
  const { plans } = usePlans();
  const jobs = plans.filter((plan) => plan.kind === 'job' || plan.kind === 'shop');
  const [jobNumber, setJobNumber] = useState(jobs[0]?.jobNumber ?? '');
  const [what, setWhat] = useState('');
  const [could, setCould] = useState('');
  const [anonymous, setAnonymous] = useState(false);
  const [photo, setPhoto] = useState<string | null>(null);
  const [items, setItems] = useState<NearMiss[]>([]);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [injuries, setInjuries] = useState<WorkMaxInjury[]>([]);

  useEffect(() => {
    if (!canRead) return;
    void api<{ nearMisses: NearMiss[] }>('/api/near-misses', { token })
      .then((data) => setItems(data.nearMisses))
      .catch((err) => setError(errorText(err)));
  }, [token, canRead]);

  useEffect(() => {
    if (!canSeeInjuries) return;
    void api<{ injuries: WorkMaxInjury[] }>('/api/integrations/workmax/injuries', { token })
      .then((data) => setInjuries(data.injuries))
      .catch(() => setInjuries([]));
  }, [token, canSeeInjuries]);

  async function save() {
    const job = jobs.find((item) => item.jobNumber === jobNumber);
    try {
      const data = await api<{ nearMiss: NearMiss }>('/api/near-misses', {
        method: 'POST',
        token,
        body: { jobNumber, jobName: job?.name ?? '', whatHappened: what, whatCouldHave: could, anonymous, photoDataUrl: photo },
      });
      if (canRead) setItems((current) => [data.nearMiss, ...current]);
      setWhat('');
      setCould('');
      setPhoto(null);
      setMessage(anonymous ? 'Saved without your name.' : 'Saved.');
      setError('');
    } catch (err) {
      setError(errorText(err));
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <TopBar title="Near misses" subtitle="Safety coordinator and admin can read these" />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 10, paddingBottom: 48 }}>
        <ErrorText text={error} />
        {jobs.map((job) => {
          const on = job.jobNumber === jobNumber;
          return (
            <Pressable key={job.id} testID={`nm-job-${job.jobNumber || 'shop'}`} onPress={() => setJobNumber(job.jobNumber)} style={{ minHeight: 44, justifyContent: 'center' }}>
              <Text style={{ fontWeight: on ? '800' : '600', color: on ? theme.blue : theme.ink }}>{job.jobNumber || 'Shop'} · {job.name}</Text>
            </Pressable>
          );
        })}
        <TextField label="What happened" value={what} onChangeText={setWhat} multiline testID="nm-what" />
        <TextField label="What could have happened" value={could} onChangeText={setCould} multiline testID="nm-could" />
        <Pressable testID="nm-anon" onPress={() => setAnonymous((value) => !value)} style={{ minHeight: 44, justifyContent: 'center' }}>
          <Text style={{ fontWeight: '700' }}>{anonymous ? 'Anonymous: on' : 'Anonymous: off'}</Text>
        </Pressable>
        <Button label={photo ? 'Photo added' : 'Add a photo (optional)'} tone="outline" onPress={() => pickPhoto(setPhoto, setError)} />
        {photo ? <Image source={{ uri: photo }} style={{ width: '100%', height: 140, borderRadius: 12 }} /> : null}
        <Button testID="nm-save" label="Save near miss" onPress={() => void save()} />
        {message ? <Text style={{ color: theme.green, fontWeight: '700' }}>{message}</Text> : null}
        {canSeeInjuries ? (
          <>
            <Text testID="injury-list" style={{ fontSize: 20, fontWeight: '800' }}>Injury statements</Text>
            {injuries.map((item) => (
              <View key={item.workmaxId} style={{ backgroundColor: theme.white, borderRadius: 12, borderWidth: 1, borderColor: theme.line, padding: 12, gap: 4 }}>
                <Text style={{ fontWeight: '800' }}>Job {item.jobNumber} · {item.occurredOn}</Text>
                <Text>{item.summary}</Text>
                <Text style={{ color: theme.muted }}>{item.employeeName} · WorkMax</Text>
              </View>
            ))}
            {!injuries.length ? <Text style={{ color: theme.muted }}>No injury statements synced from WorkMax.</Text> : null}
          </>
        ) : null}
        {canRead ? (
          <>
            <Text testID="nm-list" style={{ fontSize: 20, fontWeight: '800' }}>Reports</Text>
            {items.map((item) => (
              <View key={item.id} style={{ backgroundColor: theme.white, borderRadius: 12, borderWidth: 1, borderColor: theme.line, padding: 12, gap: 4 }}>
                <Text style={{ fontWeight: '800' }}>Job {item.jobNumber}</Text>
                <Text>{item.whatHappened}</Text>
                <Text style={{ color: theme.muted }}>{item.whatCouldHave}</Text>
                <Text style={{ color: theme.muted }}>{item.anonymous || !item.reportedBy ? 'Anonymous' : item.reportedBy}</Text>
              </View>
            ))}
          </>
        ) : (
          <Text style={{ color: theme.muted }}>Your report is stored. Only the safety coordinator and admin can open the list.</Text>
        )}
      </ScrollView>
    </View>
  );
}
