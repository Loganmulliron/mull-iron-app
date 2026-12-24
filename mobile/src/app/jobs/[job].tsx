import type { ReactNode } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useDesktop } from '@/components/DesktopShell';
import { OfficeJob } from '@/components/OfficeJob';
import { RainChance } from '@/components/RainChance';
import { Button, ErrorText, TopBar } from '@/components/ui';
import { api, errorText } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { usePlans } from '@/lib/plans';
import { theme } from '@/lib/theme';
import type { Inspection } from '../../../../shared/compliance';
import type { Jha, Shipment, ToolboxTalk } from '../../../../shared/fieldOps';
import { jhaNeedsSignOff, sortJhasForSignOff } from '../../../../shared/jhaNotify';
import { loadForecast } from '@/lib/weather';
import type { JobForecast } from '../../../../shared/weather';
import { isOfficeView } from '../../../../shared/desktop';
import { canSeeTm, type WorkMaxTmTicket } from '../../../../shared/workmax';

type Person = { id: string; name: string; role: string };

export default function JobScreen() {
  const params = useLocalSearchParams<{ job: string }>();
  const jobNumber = Array.isArray(params.job) ? params.job[0] : params.job;
  const router = useRouter();
  const { ready, user, token, view } = useAuth();
  const desktop = useDesktop();
  const { plans } = usePlans();
  const plan = plans.find((item) => item.jobNumber === jobNumber);
  const [people, setPeople] = useState<Person[]>([]);
  const [assigned, setAssigned] = useState<string[]>([]);
  const [allPeople, setAllPeople] = useState<Person[]>([]);
  const [talks, setTalks] = useState<ToolboxTalk[]>([]);
  const [jhas, setJhas] = useState<Jha[]>([]);
  const [loads, setLoads] = useState<Shipment[]>([]);
  const [tagged, setTagged] = useState<Inspection[]>([]);
  const [forecast, setForecast] = useState<JobForecast | null>(null);
  const [weatherNote, setWeatherNote] = useState('');
  const [error, setError] = useState('');
  const [tickets, setTickets] = useState<WorkMaxTmTicket[]>([]);

  useEffect(() => {
    if (!token || !jobNumber) return;
    let cancelled = false;
    (async () => {
      try {
        const [crew, history, hazard, shipping, inspections] = await Promise.all([
          api<{ assignments: { userId: string }[]; people: Person[] }>(`/api/crew-assignments?job=${jobNumber}`, { token }),
          api<{ talks: ToolboxTalk[] }>(`/api/toolbox?job=${jobNumber}`, { token }),
          api<{ jhas: Jha[] }>(`/api/jhas?job=${jobNumber}`, { token }),
          api<{ shipments: Shipment[] }>(`/api/shipments?job=${jobNumber}`, { token }),
          api<{ inspections: Inspection[] }>(`/api/inspections?job=${jobNumber}&tagged=1`, { token }),
        ]);
        if (cancelled) return;
        const ids = crew.assignments.map((row) => row.userId);
        setAssigned(ids);
        setAllPeople(crew.people);
        setPeople(crew.people.filter((person) => ids.includes(person.id)));
        setTalks(history.talks);
        setJhas(hazard.jhas);
        setLoads(shipping.shipments);
        setTagged(inspections.inspections);
      } catch (err) {
        if (!cancelled) setError(errorText(err));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [token, jobNumber]);

  useEffect(() => {
    if (!token || !jobNumber || !canSeeTm(view ?? '')) return;
    let cancelled = false;
    void api<{ tickets: WorkMaxTmTicket[] }>(`/api/integrations/workmax/tm?job=${jobNumber}`, { token })
      .then((data) => {
        if (!cancelled) setTickets(data.tickets);
      })
      .catch(() => {
        if (!cancelled) setTickets([]);
      });
    return () => {
      cancelled = true;
    };
  }, [token, jobNumber, view]);

  useEffect(() => {
    if (!plan?.latitude || !plan.longitude || !jobNumber) return;
    let cancelled = false;
    void loadForecast({ jobNumber, jobName: plan.name, latitude: plan.latitude, longitude: plan.longitude }).then((row) => {
      if (cancelled) return;
      setForecast(row);
      setWeatherNote(row ? '' : 'Weather is offline.');
    });
    return () => {
      cancelled = true;
    };
  }, [plan?.latitude, plan?.longitude, plan?.name, jobNumber]);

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
  if (desktop && view && isOfficeView(view) && user && token) return <OfficeJob jobNumber={jobNumber} />;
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
        <Section title="Wind">
          {forecast ? (
            <View testID="job-wind" style={{ gap: 4 }}>
              <Text>Now {forecast.tempF ?? '—'}° · high {forecast.highF ?? '—'}° / low {forecast.lowF ?? '—'}°</Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <Text>Sustained {forecast.sustainedMph ?? '—'} mph{forecast.sustainedAt ? ` at ${forecast.sustainedAt}` : ''}</Text>
                <RainChance chance={forecast.precipChance} />
              </View>
              <Text>Gusts {forecast.gustMph ?? '—'} mph{forecast.gustAt ? ` at ${forecast.gustAt}` : ''}</Text>
              <Text style={{ fontWeight: '800', color: forecast.level === 'stop' ? theme.red : forecast.level === 'caution' ? '#8A5A00' : theme.green }}>
                {forecast.level === 'stop' ? 'Stop' : forecast.level === 'caution' ? 'Caution' : 'OK'}
              </Text>
              {forecast.headsUp ? <Text>{forecast.headsUp}</Text> : <Text style={{ color: theme.muted }}>Follow the site wind policy and the competent person.</Text>}
            </View>
          ) : (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <Text style={{ color: theme.muted }}>{weatherNote || 'No forecast for this site.'}</Text>
              <RainChance chance={null} />
            </View>
          )}
        </Section>
        <Section title="Tagged out">
          {tagged.map((item) => (
            <Text key={item.id} testID={`job-tagged-${item.id}`} style={{ color: theme.red, fontWeight: '800' }}>
              {item.equipmentLabel} — Tagged out - do not use
            </Text>
          ))}
          {!tagged.length ? <Text style={{ color: theme.muted }}>Nothing tagged out.</Text> : null}
        </Section>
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
        <Section title="Lift plans">
          <Text style={{ color: theme.muted }}>Open, review, or export a crane lift plan for this job.</Text>
          <Button testID="job-lift-plans" label="Open lift plans" tone="outline" onPress={() => router.push({ pathname: '/lift-plans', params: { job: jobNumber } })} />
        </Section>
        <Section title="JHAs">
          {sortJhasForSignOff(jhas, user.id).map((jha) => {
            const needsSignOff = jhaNeedsSignOff(jha, user.id);
            return (
              <View key={jha.id} style={{ gap: 4 }}>
                {needsSignOff ? (
                  <Text testID={`job-jha-signoff-${jha.id}`} style={{ color: theme.red, fontWeight: '800' }}>Needs your sign-off · Job {jha.jobNumber}</Text>
                ) : null}
                <Text>{jha.jhaDate} · {jha.title} · {jha.acknowledgements.length} reviewed</Text>
              </View>
            );
          })}
          {!jhas.length ? <Text style={{ color: theme.muted }}>None yet.</Text> : null}
          <Button label="Open JHAs" tone="outline" onPress={() => router.push({ pathname: '/jha', params: { job: jobNumber } })} />
        </Section>
        {canSeeTm(view ?? '') ? (
          <Section title="T&M tickets">
            {tickets.map((ticket) => (
              <Text key={ticket.workmaxId} testID={`tm-${ticket.workmaxId}`}>
                {ticket.ticketDate} · {ticket.description} · {ticket.hours} hours · {ticket.status}
              </Text>
            ))}
            {!tickets.length ? <Text style={{ color: theme.muted }}>No WorkMax T&M tickets on this job.</Text> : null}
          </Section>
        ) : null}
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
