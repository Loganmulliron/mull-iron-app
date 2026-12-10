import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { JobPicker } from '@/components/JobPicker';
import { Button, ErrorText, TextField, TopBar } from '@/components/ui';
import { api, errorText } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { localISODate } from '@/lib/domain';
import { theme, type as font } from '@/lib/theme';
import type { Jha } from '../../../../shared/fieldOps';

export default function JhaScreen() {
  const { ready, user, token } = useAuth();
  const router = useRouter();
  const [jobNumber, setJobNumber] = useState('260149');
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
      const data = await api<{ jha: Jha }>('/api/jhas', {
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
          Written in the app (source: app). A later import can bring in a PDF or a file from another safety system and mark source as import. Nothing is imported yet.
        </Text>
        <JobPicker value={jobNumber} onChange={(number, name) => { setJobNumber(number); setJobName(name); }} testPrefix="jha-job" />
        {user.role === 'admin' ? (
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
        {jhas.map((jha) => {
          const mine = jha.acknowledgements.some((ack) => ack.userId === user.id);
          return (
            <View key={jha.id} style={{ backgroundColor: theme.white, borderRadius: 16, borderWidth: 1, borderColor: theme.line, padding: 16, gap: 8 }}>
              <Text style={{ fontSize: 18, fontWeight: '700' }}>{jha.title}</Text>
              <Text style={{ color: theme.muted }}>{jha.jhaDate} · Job {jha.jobNumber} · source {jha.source}</Text>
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
    </View>
  );
}
