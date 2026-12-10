import type { ReactNode } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { Button, ErrorText, TopBar } from '@/components/ui';
import { api, errorText } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { usePlans } from '@/lib/plans';
import { theme } from '@/lib/theme';
import type { Jha, Shipment, ToolboxTalk } from '../../../../shared/fieldOps';

type Person = { id: string; name: string; role: string };

export default function JobScreen() {
  const params = useLocalSearchParams<{ job: string }>();
  const jobNumber = Array.isArray(params.job) ? params.job[0] : params.job;
  const router = useRouter();
  const { ready, user, token } = useAuth();
  const { plans } = usePlans();
  const plan = plans.find((item) => item.jobNumber === jobNumber);
  const [people, setPeople] = useState<Person[]>([]);
  const [assigned, setAssigned] = useState<string[]>([]);
  const [allPeople, setAllPeople] = useState<Person[]>([]);
  const [talks, setTalks] = useState<ToolboxTalk[]>([]);
  const [jhas, setJhas] = useState<Jha[]>([]);
  const [loads, setLoads] = useState<Shipment[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!token || !jobNumber) return;
    let cancelled = false;
    (async () => {
      try {
        const [crew, history, hazard, shipping] = await Promise.all([
          api<{ assignments: { userId: string }[]; people: Person[] }>(`/api/crew-assignments?job=${jobNumber}`, { token }),
          api<{ talks: ToolboxTalk[] }>(`/api/toolbox?job=${jobNumber}`, { token }),
          api<{ jhas: Jha[] }>(`/api/jhas?job=${jobNumber}`, { token }),
          api<{ shipments: Shipment[] }>(`/api/shipments?job=${jobNumber}`, { token }),
        ]);
        if (cancelled) return;
        const ids = crew.assignments.map((row) => row.userId);
        setAssigned(ids);
        setAllPeople(crew.people);
        setPeople(crew.people.filter((person) => ids.includes(person.id)));
        setTalks(history.talks);
        setJhas(hazard.jhas);
        setLoads(shipping.shipments);
      } catch (err) {
        if (!cancelled) setError(errorText(err));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [token, jobNumber]);

  async function saveCrew(next: string[]) {
    if (!token || !jobNumber) return;
    setError('');
    try {
      const data = await api<{ assignments: { userId: string }[] }>(`/api/crew-assignments/${jobNumber}`, {
        method: 'PUT',
        token,
        body: { userIds: next },
      });
      const ids = data.assignments.map((row) => row.userId);
      setAssigned(ids);
      setPeople(allPeople.filter((person) => ids.includes(person.id)));
    } catch (err) {
      setError(errorText(err));
    }
  }

  if (!ready || !jobNumber) return <View style={{ flex: 1, backgroundColor: theme.bg }} />;
  if (!user || !token) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.bg }}>
        <TopBar title="Job" />
        <View style={{ padding: 16 }}>
          <Button label="Sign in" onPress={() => router.push('/sign-in')} />
        </View>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <TopBar title={plan?.name ?? `Job ${jobNumber}`} subtitle={`Job ${jobNumber}`} />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: 40 }}>
        <ErrorText text={error} />
        <Section title="Crew">
          {people.map((person) => (
            <Text key={person.id} style={{ fontSize: 16 }}>{person.name} · {person.role}</Text>
          ))}
          {!people.length ? <Text style={{ color: theme.muted }}>No one assigned.</Text> : null}
          {user.role === 'admin' ? (
            <View style={{ gap: 8, marginTop: 8 }}>
              <Text style={{ color: theme.muted, fontWeight: '700' }}>Edit who is assigned</Text>
              {allPeople.map((person) => {
                const on = assigned.includes(person.id);
                return (
                  <Pressable
                    key={person.id}
                    onPress={() => {
                      const next = on ? assigned.filter((id) => id !== person.id) : [...assigned, person.id];
                      void saveCrew(next);
                    }}
                    style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 10 }}
                  >
                    <View style={{ width: 20, height: 20, borderRadius: 6, borderWidth: 1.5, borderColor: theme.blue, backgroundColor: on ? theme.blue : theme.white }} />
                    <Text>{person.name}</Text>
                  </Pressable>
                );
              })}
            </View>
          ) : null}
        </Section>
        <Section title="Toolbox talks">
          {talks.slice(0, 3).map((talk) => (
            <Text key={talk.id}>{talk.talkDate} · {talk.topic} · {talk.attendeeIds.length} people</Text>
          ))}
          {!talks.length ? <Text style={{ color: theme.muted }}>None yet.</Text> : null}
          <Button label="Open toolbox talks" tone="outline" onPress={() => router.push({ pathname: '/toolbox', params: { job: jobNumber } })} />
        </Section>
        <Section title="JHAs">
          {jhas.map((jha) => (
            <Text key={jha.id}>{jha.jhaDate} · {jha.title} · {jha.acknowledgements.length} reviewed</Text>
          ))}
          {!jhas.length ? <Text style={{ color: theme.muted }}>None yet.</Text> : null}
          <Button label="Open JHAs" tone="outline" onPress={() => router.push('/jha')} />
        </Section>
        <Section title="Loads">
          {loads.map((load) => (
            <Text key={load.id}>{load.loadNumber} · {load.pieces} · {load.status}</Text>
          ))}
          {!loads.length ? <Text style={{ color: theme.muted }}>None yet.</Text> : null}
          <Button label="Open shipping" tone="outline" onPress={() => router.push('/shipping')} />
        </Section>
      </ScrollView>
    </View>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={{ backgroundColor: theme.white, borderRadius: 16, borderWidth: 1, borderColor: theme.line, padding: 16, gap: 8 }}>
      <Text style={{ fontSize: 16, fontWeight: '700', color: theme.ink }}>{title}</Text>
      {children}
    </View>
  );
}
