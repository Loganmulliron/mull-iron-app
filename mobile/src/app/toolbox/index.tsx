import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { JobPicker } from '@/components/JobPicker';
import { Button, ErrorText, TextField, TopBar } from '@/components/ui';
import { api, errorText } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { localISODate } from '@/lib/domain';
import { theme, type as font } from '@/lib/theme';
import type { ToolboxTalk } from '../../../../shared/fieldOps';

const TOPICS = ['Fall protection', 'Heat illness', 'Rigging', 'Housekeeping'];

type Person = { id: string; name: string; trade?: string; role?: string };

export default function ToolboxScreen() {
  const params = useLocalSearchParams<{ job?: string }>();
  const initial = Array.isArray(params.job) ? params.job[0] : params.job;
  const { ready, user, token } = useAuth();
  const router = useRouter();
  const [jobNumber, setJobNumber] = useState(initial || '260149');
  const [jobName, setJobName] = useState('');
  const [topic, setTopic] = useState(TOPICS[0]);
  const [talkDate, setTalkDate] = useState(localISODate(new Date()));
  const [people, setPeople] = useState<Person[]>([]);
  const [directory, setDirectory] = useState<Person[]>([]);
  const [assignedIds, setAssignedIds] = useState<string[]>([]);
  const [picked, setPicked] = useState<string[]>([]);
  const [adding, setAdding] = useState(false);
  const [search, setSearch] = useState('');
  const [newName, setNewName] = useState('');
  const [newTrade, setNewTrade] = useState('');
  const [talks, setTalks] = useState<ToolboxTalk[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const canRecord = user?.role === 'foreman' || user?.role === 'admin';

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    (async () => {
      try {
        const [crew, history] = await Promise.all([
          api<{ assignments: { userId: string }[]; people: Person[] }>(`/api/crew-assignments?job=${jobNumber}`, { token }),
          api<{ talks: ToolboxTalk[] }>(`/api/toolbox?job=${jobNumber}`, { token }),
        ]);
        if (cancelled) return;
        const ids = crew.assignments.map((row) => row.userId);
        const idSet = new Set(ids);
        const synced = await api<{ employees: { workmaxId: string; name: string; onboardingStatus: 'complete' | 'incomplete' | null }[] }>(
          '/api/integrations/workmax/employees',
          { token },
        ).catch(() => ({ employees: [] }));
        const fromWorkmax = synced.employees
          .filter((person) => !crew.people.some((known) => known.name === person.name))
          .map((person) => ({ id: `wm:${person.workmaxId}`, name: person.name, trade: person.onboardingStatus === 'incomplete' ? 'Onboarding incomplete' : 'WorkMax' }));
        setDirectory([...crew.people, ...fromWorkmax]);
        setAssignedIds(ids);
        setPeople([...crew.people.filter((person) => idSet.has(person.id)), ...fromWorkmax]);
        setTalks(history.talks);
        setPicked([]);
        setAdding(false);
        setSearch('');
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
        <TopBar title="Toolbox talks" subtitle="Sign in to record attendance." />
        <View style={{ padding: 16 }}>
          <Button label="Sign in" onPress={() => router.push({ pathname: '/sign-in', params: { next: '/toolbox' } })} />
        </View>
      </View>
    );
  }

  function toggle(id: string) {
    setPicked((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]));
  }

  function label(person: Person) {
    return person.trade || person.role || '';
  }

  async function assign(nextIds: string[], nextPeople: Person[]) {
    const data = await api<{ assignments: { userId: string }[] }>(`/api/crew-assignments/${jobNumber}`, {
      method: 'PUT',
      token,
      body: { userIds: nextIds },
    });
    const ids = data.assignments.map((row) => row.userId);
    const idSet = new Set(ids);
    setAssignedIds(ids);
    setDirectory(nextPeople);
    setPeople(nextPeople.filter((person) => idSet.has(person.id)));
  }

  async function addExisting(person: Person) {
    setBusy(true);
    setError('');
    try {
      await assign([...assignedIds, person.id], directory);
      setAdding(false);
      setSearch('');
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  async function addNew() {
    setBusy(true);
    setError('');
    try {
      const created = await api<{ person: Person }>('/api/directory-people', {
        method: 'POST',
        token,
        body: { name: newName, trade: newTrade },
      });
      await assign([...assignedIds, created.person.id], [...directory, created.person]);
      setNewName('');
      setNewTrade('');
      setAdding(false);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    setBusy(true);
    setError('');
    try {
      const data = await api<{ talk: ToolboxTalk }>('/api/toolbox', {
        method: 'POST',
        token,
        body: { jobNumber, jobName, topic, talkDate, attendeeIds: picked },
      });
      setTalks((current) => [data.talk, ...current]);
      setPicked([]);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <TopBar title="Toolbox talks" subtitle="Foreman or safety manager" />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 40 }}>
        <JobPicker value={jobNumber} onChange={(number, name) => { setJobNumber(number); setJobName(name); }} testPrefix="talk-job" />
        {canRecord ? (
          <View style={{ backgroundColor: theme.white, borderWidth: 1, borderColor: theme.line, borderRadius: 16, padding: 16, gap: 12 }}>
            <Text style={{ fontSize: font.body, fontWeight: '700' }}>New talk</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {TOPICS.map((item) => (
                <Pressable key={item} onPress={() => setTopic(item)} style={{ paddingHorizontal: 12, minHeight: 36, borderRadius: 999, borderWidth: 1, borderColor: topic === item ? theme.blue : theme.line, backgroundColor: topic === item ? theme.brandLight : theme.white, justifyContent: 'center' }}>
                  <Text style={{ color: theme.ink, fontWeight: '700', fontSize: 13 }}>{item}</Text>
                </Pressable>
              ))}
            </View>
            <TextField label="Topic" value={topic} onChangeText={setTopic} />
            <TextField label="Date" value={talkDate} onChangeText={setTalkDate} />
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Text style={{ fontWeight: '700' }}>Assigned to this job</Text>
              <Button label="Select all" tone="outline" onPress={() => setPicked(people.map((person) => person.id))} />
            </View>
            {people.map((person) => {
              const on = picked.includes(person.id);
              return (
                <Pressable key={person.id} testID={`talk-person-${person.id}`} onPress={() => toggle(person.id)} style={{ minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <View style={{ width: 22, height: 22, borderRadius: 6, borderWidth: 1.5, borderColor: theme.blue, backgroundColor: on ? theme.blue : theme.white }} />
                  <Text style={{ fontSize: 16, fontWeight: '600' }}>{person.name}</Text>
                  <Text style={{ color: theme.muted }}>{label(person)}</Text>
                </Pressable>
              );
            })}
            {!people.length ? <Text style={{ color: theme.muted }}>No one is on this job yet.</Text> : null}
            <Button testID="talk-add-employee" label="Add employee to this job" tone="outline" onPress={() => setAdding(true)} />
            {adding ? (
              <View testID="talk-picker" style={{ borderTopWidth: 1, borderTopColor: theme.line, paddingTop: 12, gap: 10 }}>
                <Text style={{ fontWeight: '700' }}>Add to this job</Text>
                <TextField testID="talk-picker-search" label="Search the directory" value={search} onChangeText={setSearch} placeholder="Name or trade" />
                {directory
                  .filter((person) => !assignedIds.includes(person.id))
                  .filter((person) => {
                    const needle = search.trim().toLowerCase();
                    if (!needle) return true;
                    return `${person.name} ${label(person)}`.toLowerCase().includes(needle);
                  })
                  .map((person) => (
                    <Pressable
                      key={person.id}
                      testID={`talk-pick-${person.id}`}
                      disabled={busy}
                      onPress={() => void addExisting(person)}
                      style={{ minHeight: 48, justifyContent: 'center' }}
                    >
                      <Text style={{ fontSize: 16, fontWeight: '600' }}>{person.name}</Text>
                      <Text style={{ color: theme.muted, fontSize: 13 }}>{label(person)}</Text>
                    </Pressable>
                  ))}
                <Text style={{ fontWeight: '700', marginTop: 4 }}>Not in the directory</Text>
                <TextField testID="talk-new-name" label="Name" value={newName} onChangeText={setNewName} />
                <TextField testID="talk-new-trade" label="Trade" value={newTrade} onChangeText={setNewTrade} placeholder="Ironworker, welder…" />
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <Button label="Cancel" tone="outline" flex onPress={() => setAdding(false)} />
                  <Button testID="talk-new-save" label={busy ? 'Adding…' : 'Add person'} flex disabled={busy} onPress={() => void addNew()} />
                </View>
              </View>
            ) : null}
            <ErrorText text={error} />
            <Button testID="talk-save" label={busy ? 'Saving…' : 'Save attendance'} disabled={busy} onPress={() => void save()} />
          </View>
        ) : (
          <Text style={{ color: theme.muted, fontWeight: '600' }}>A foreman or the safety manager records the talk. You can read the history below.</Text>
        )}
        <Text style={{ fontSize: 18, fontWeight: '700' }}>History</Text>
        {talks.map((talk) => (
          <View key={talk.id} style={{ backgroundColor: theme.white, borderRadius: 16, borderWidth: 1, borderColor: theme.line, padding: 16, gap: 4 }}>
            <Text style={{ fontWeight: '700' }}>{talk.topic}</Text>
            <Text style={{ color: theme.muted }}>{talk.talkDate} · {talk.attendeeIds.length} attended · {talk.createdByName}</Text>
          </View>
        ))}
        {!talks.length ? <Text style={{ color: theme.muted }}>No talks for this job yet.</Text> : null}
      </ScrollView>
    </View>
  );
}
