import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Image, Pressable, ScrollView, Text, View } from 'react-native';
import { JobPicker } from '@/components/JobPicker';
import { Button, ErrorText, TextField, TopBar } from '@/components/ui';
import { api, errorText } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { localISODate } from '@/lib/domain';
import { pickPhotos } from '@/lib/photo';
import { theme, type as font } from '@/lib/theme';
import type { Jha } from '../../../../shared/fieldOps';
import { formatJhaSavedBanner, jhaNeedsSignOff, sortJhasForSignOff, type NotifiedForeman } from '../../../../shared/jhaNotify';

export default function JhaScreen() {
  const { ready, user, token } = useAuth();
  const router = useRouter();
  const params = useLocalSearchParams<{ job?: string }>();
  const paramJob = Array.isArray(params.job) ? params.job[0] : params.job;
  const [jobNumber, setJobNumber] = useState(paramJob || '260149');
  const [jobName, setJobName] = useState('');
  const [jhas, setJhas] = useState<Jha[]>([]);
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [jhaDate, setJhaDate] = useState(localISODate(new Date()));
  const [step, setStep] = useState('');
  const [hazard, setHazard] = useState('');
  const [control, setControl] = useState('');
  const [ppe, setPpe] = useState('Hard hat, glasses, gloves, harness');
  const [tieOffPlan, setTieOffPlan] = useState('');
  const [competentPerson, setCompetentPerson] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [photoOpen, setPhotoOpen] = useState(false);
  const [note, setNote] = useState('');
  const [photos, setPhotos] = useState<string[]>([]);
  const [viewer, setViewer] = useState<Jha | null>(null);
  const [savedBanner, setSavedBanner] = useState('');

  useEffect(() => {
    if (paramJob) setJobNumber(paramJob);
  }, [paramJob]);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    (async () => {
      try {
        const data = await api<{ jhas: Jha[] }>(`/api/jhas?job=${jobNumber}`, { token });
        if (!cancelled) setJhas(data.jhas);
      } catch (err) {
        if (!cancelled) setError(errorText(err));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [token, jobNumber]);

  if (!ready) return <View style={{ flex: 1, backgroundColor: theme.bg }} />;
  if (!user || !token) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.bg }}>
        <TopBar title="Job hazard analysis" />
        <View style={{ padding: 16 }}>
          <Button label="Sign in" onPress={() => router.push({ pathname: '/sign-in', params: { next: '/jha' } })} />
        </View>
      </View>
    );
  }

  async function save() {
    setBusy(true);
    setError('');
    try {
      const data = await api<{ jha: Jha; notifiedForemen?: NotifiedForeman[] }>('/api/jhas', {
        method: 'POST',
        token,
        body: {
          jobNumber,
          jobName,
          title,
          jhaDate,
          tasks: [{ step, hazard, control }],
          ppe,
          tieOffPlan,
          competentPerson,
          signedOffBy: user?.name,
          source: 'app',
        },
      });
      setJhas((current) => [data.jha, ...current]);
      setSavedBanner(formatJhaSavedBanner(data.jha.jobNumber, data.notifiedForemen ?? []));
      setOpen(false);
      setTitle('');
      setStep('');
      setHazard('');
      setControl('');
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  async function savePhoto() {
    setBusy(true);
    setError('');
    try {
      const data = await api<{ jha: Jha; notifiedForemen?: NotifiedForeman[] }>('/api/jhas/photo', {
        method: 'POST',
        token,
        body: { jobNumber, jobName, jhaDate, note, photos },
      });
      setJhas((current) => [data.jha, ...current.filter((item) => item.id !== data.jha.id)]);
      setSavedBanner(formatJhaSavedBanner(data.jha.jobNumber, data.notifiedForemen ?? []));
      setPhotoOpen(false);
      setNote('');
      setPhotos([]);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  function addPhotos(capture: boolean) {
    pickPhotos({ capture, multiple: !capture }, (urls) => setPhotos((current) => [...current, ...urls].slice(0, 4)), setError);
  }

  async function ack(id: string) {
    setError('');
    try {
      const data = await api<{ jha: Jha }>(`/api/jhas/${id}/ack`, { method: 'POST', token });
      setJhas((current) => current.map((item) => (item.id === id ? data.jha : item)));
    } catch (err) {
      setError(errorText(err));
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <TopBar title="JHAs" subtitle="Safety manager writes them. Crew acknowledges." />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 40 }}>
        <Text style={{ color: theme.muted, fontSize: font.label, lineHeight: 18 }}>
          Submit a photo of a finished JHA, or write one here. A photo counts for that job and date.
        </Text>
        <JobPicker value={jobNumber} onChange={(number, name) => { setJobNumber(number); setJobName(name); }} testPrefix="jha-job" />
        <Button testID="jha-photo-open" label={photoOpen ? 'Close photo form' : 'Submit JHA photo'} tone={photoOpen ? 'outline' : 'ink'} onPress={() => setPhotoOpen((value) => !value)} />
        {photoOpen ? (
          <View style={{ backgroundColor: theme.white, borderRadius: 16, borderWidth: 1, borderColor: theme.line, padding: 16, gap: 10 }}>
            <TextField label="Date" value={jhaDate} onChangeText={setJhaDate} testID="jha-photo-date" />
            <TextField label="Note (optional)" value={note} onChangeText={setNote} testID="jha-photo-note" />
            <Button testID="jha-take-photo" label="Take photo" tone="outline" onPress={() => addPhotos(true)} />
            <Button testID="jha-upload-photo" label="Upload photo / screenshot" tone="outline" onPress={() => addPhotos(false)} />
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {photos.map((uri) => (
                <Image key={uri.slice(-24)} source={{ uri }} style={{ width: 72, height: 96, borderRadius: 8 }} />
              ))}
            </View>
            <Button testID="jha-photo-save" label={busy ? 'Saving…' : 'Submit photo proof'} disabled={busy || !photos.length} onPress={() => void savePhoto()} />
          </View>
        ) : null}
        {user.role === 'admin' || user.safetyCoordinator ? (
          <Button label={open ? 'Close form' : 'New JHA'} tone={open ? 'outline' : 'ink'} onPress={() => setOpen((value) => !value)} />
        ) : null}
        {open ? (
          <View style={{ backgroundColor: theme.white, borderRadius: 16, borderWidth: 1, borderColor: theme.line, padding: 16, gap: 10 }}>
            <TextField label="Title" value={title} onChangeText={setTitle} />
            <TextField label="Date" value={jhaDate} onChangeText={setJhaDate} />
            <TextField label="Task / step" value={step} onChangeText={setStep} />
            <TextField label="Hazard" value={hazard} onChangeText={setHazard} />
            <TextField label="Control" value={control} onChangeText={setControl} />
            <TextField label="PPE" value={ppe} onChangeText={setPpe} />
            <TextField label="Tie-off plan" value={tieOffPlan} onChangeText={setTieOffPlan} multiline />
            <TextField label="Competent person" value={competentPerson} onChangeText={setCompetentPerson} />
            <Button testID="jha-save" label={busy ? 'Saving…' : 'Save and sign'} disabled={busy} onPress={() => void save()} />
          </View>
        ) : null}
        <ErrorText text={error} />
        {savedBanner ? (
          <Text testID="jha-saved-banner" style={{ color: theme.green, fontWeight: '700', lineHeight: 22 }}>{savedBanner}</Text>
        ) : null}
        {sortJhasForSignOff(jhas, user.id).map((jha) => {
          const mine = jha.acknowledgements.some((ack) => ack.userId === user.id);
          const needsSignOff = jhaNeedsSignOff(jha, user.id);
          return (
            <View key={jha.id} testID={needsSignOff ? `jha-needs-signoff-${jha.id}` : `jha-${jha.id}`} style={{ backgroundColor: theme.white, borderRadius: 16, borderWidth: 1, borderColor: needsSignOff ? theme.red : theme.line, padding: 16, gap: 8 }}>
              {needsSignOff ? (
                <Text testID={`jha-signoff-badge-${jha.id}`} style={{ alignSelf: 'flex-start', backgroundColor: '#FDECEC', color: theme.red, fontWeight: '800', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4 }}>
                  Needs your sign-off · Job {jha.jobNumber}
                </Text>
              ) : null}
              <Text style={{ fontSize: 18, fontWeight: '700' }}>{jha.title}</Text>
              <Text style={{ color: theme.muted }}>{jha.jhaDate} · Job {jha.jobNumber} · {jha.signedOffBy || '—'}</Text>
              {jha.source === 'photo' ? (
                <Pressable testID={`jha-view-${jha.id}`} onPress={() => setViewer(jha)} style={{ alignSelf: 'flex-start', backgroundColor: theme.brandLight, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4 }}>
                  <Text style={{ color: theme.blue, fontWeight: '700' }}>Photo proof</Text>
                </Pressable>
              ) : null}
              <View style={{ flexDirection: 'row', gap: 8 }}>
                {(jha.photos ?? []).map((uri) => (
                  <Pressable key={uri.slice(-20)} onPress={() => setViewer(jha)}>
                    <Image source={{ uri }} style={{ width: 64, height: 86, borderRadius: 8, backgroundColor: theme.line }} />
                  </Pressable>
                ))}
              </View>
              {jha.tasks.map((task) => (
                <Text key={task.id} style={{ lineHeight: 22 }}>
                  {task.step}. Hazard: {task.hazard}. Control: {task.control}
                </Text>
              ))}
              {jha.ppe ? <Text>PPE: {jha.ppe}</Text> : null}
              {jha.tieOffPlan ? <Text>Tie-off: {jha.tieOffPlan}</Text> : null}
              <Text style={{ color: theme.muted }}>Competent person: {jha.competentPerson || '—'}</Text>
              <Text style={{ color: theme.muted }}>Signed: {jha.signedOffBy || '—'}</Text>
              <Text style={{ color: theme.muted }}>{jha.acknowledgements.length} crew acknowledged</Text>
              {mine ? (
                <Text style={{ color: theme.green, fontWeight: '700' }}>You reviewed this.</Text>
              ) : (
                <Button testID={`jha-ack-${jha.id}`} label="I reviewed this" tone="outline" onPress={() => void ack(jha.id)} />
              )}
            </View>
          );
        })}
        {!jhas.length ? <Text style={{ color: theme.muted }}>No JHA for this job yet.</Text> : null}
      </ScrollView>
      {viewer ? (
        <View testID="jha-viewer" style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: '#1C2434' }}>
          <View style={{ padding: 16, paddingTop: 48, gap: 4 }}>
            <Text style={{ color: theme.white, fontSize: 20, fontWeight: '700' }}>{viewer.title}</Text>
            <Text style={{ color: 'rgba(255,255,255,0.8)' }}>Job {viewer.jobNumber} · {viewer.jhaDate}</Text>
            <Text style={{ color: 'rgba(255,255,255,0.8)' }}>{viewer.signedOffBy} · {viewer.signedOffAt?.slice(0, 16).replace('T', ' ') ?? ''}</Text>
          </View>
          <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }}>
            {(viewer.photos ?? []).map((uri) => (
              <Image key={uri.slice(-24)} source={{ uri }} style={{ width: '100%', height: 460, borderRadius: 12 }} resizeMode="contain" />
            ))}
          </ScrollView>
          <View style={{ padding: 16 }}>
            <Button label="Close" tone="outline" onPress={() => setViewer(null)} />
          </View>
        </View>
      ) : null}
    </View>
  );
}
