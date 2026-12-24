import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { RainChance } from '@/components/RainChance';
import { Button, ErrorText, TextField } from '@/components/ui';
import { api, errorText } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { loadForecast } from '@/lib/weather';
import { activeJobs } from '@/lib/weather';
import { theme } from '@/lib/theme';
import type { OfficeJob as JobRow } from '../../../shared/desktop';

type Detail = {
  job: JobRow;
  weeks: { weekStart: string; hours: number }[];
  people: { name: string; hours: number }[];
  jhas: { id: string; jhaDate: string; title: string; source: string }[];
  talks: { id: string; talkDate: string; topic: string }[];
  ncrs: { id: string; description: string; reportedAt: string; reportedBy: string; closedAt?: string | null; occurredIn?: string; correctiveAction?: string; improvementNote?: string }[];
  dailies: { id: string; reportDate: string; foremanName: string; workCompleted: string; photoCount: number }[];
  tickets: { jobNumber: string; ticketDate?: string; description?: string; hours?: number; status?: string }[];
  injuries: { occurredOn: string; employeeName: string; summary: string }[];
  nearMisses: { id: string; whatHappened: string }[];
  shipments: { id: string; loadNumber: string; pieces: string; status: string }[];
  showInjury: boolean;
  showNear: boolean;
  showTm: boolean;
};

const TABS = ['Overview', 'Hours', 'Safety', 'Quality', 'Shipping', 'Daily', 'T&M'] as const;

export function OfficeJob({ jobNumber }: { jobNumber: string }) {
  const { token } = useAuth();
  const router = useRouter();
  const [liftPlans, setLiftPlans] = useState<{ id: string; title: string; status: string }[]>([]);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [tab, setTab] = useState<(typeof TABS)[number]>('Overview');
  const [from, setFrom] = useState('2026-10-01');
  const [to, setTo] = useState('2026-12-15');
  const [error, setError] = useState('');
  const [wind, setWind] = useState('');
  const [rain, setRain] = useState<number | null>(null);
  const [windReady, setWindReady] = useState(false);

  useEffect(() => {
    if (!token || !jobNumber) return;
    void api<Detail>(`/api/office/jobs/${jobNumber}`, { token }).then(setDetail).catch((err) => setError(errorText(err)));
    void api<{ plans: { id: string; title: string; status: string }[] }>(`/api/lift-plans?jobNumber=${encodeURIComponent(jobNumber)}`, { token })
      .then((data) => setLiftPlans(data.plans))
      .catch(() => setLiftPlans([]));
    const point = activeJobs().find((job) => job.jobNumber === jobNumber);
    if (!point) {
      setWind('No forecast for this site.');
      setRain(null);
      setWindReady(true);
      return;
    }
    void loadForecast(point).then((cast) => {
      setWind(cast ? `${cast.level} · ${cast.sustainedMph ?? '—'} mph gust ${cast.gustMph ?? '—'}` : 'Weather is offline.');
      setRain(cast?.precipChance ?? null);
      setWindReady(true);
    });
  }, [token, jobNumber]);

  const tabs = TABS.filter((item) => item !== 'T&M' || detail?.showTm);

  return (
    <ScrollView testID="office-job" contentContainerStyle={{ padding: 20, gap: 14, paddingBottom: 40 }}>
      <ErrorText text={error} />
      <Text style={{ fontSize: 22, fontWeight: '800' }}>{detail?.job.jobName ?? `Job ${jobNumber}`}</Text>
      <Text style={{ color: theme.muted }}>Job {jobNumber} · PM {detail?.job.pmName ?? '—'}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {tabs.map((item) => (
          <Pressable key={item} testID={`job-tab-${item}`} onPress={() => setTab(item)} style={{ paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8, backgroundColor: tab === item ? theme.blue : theme.white, borderWidth: 1, borderColor: theme.line }}>
            <Text style={{ color: tab === item ? theme.white : theme.ink, fontWeight: '700' }}>{item}</Text>
          </Pressable>
        ))}
      </View>
      {tab === 'Overview' ? (
        <View style={{ gap: 8 }}>
          <Overview detail={detail} wind={wind} rain={rain} windReady={windReady} />
          <Text style={{ fontWeight: '800' }}>Lift plans</Text>
          {liftPlans.map((plan) => (
            <Pressable key={plan.id} onPress={() => router.push({ pathname: '/lift-plans', params: { id: plan.id, job: jobNumber } })}>
              <Text>{plan.title} · {plan.status}</Text>
            </Pressable>
          ))}
          {!liftPlans.length ? <Text style={{ color: theme.muted }}>No lift plans on this job.</Text> : null}
          <Button testID="job-overview-lift-plans" label="Open lift plans" tone="outline" onPress={() => router.push({ pathname: '/lift-plans', params: { job: jobNumber } })} />
        </View>
      ) : null}
      {tab === 'Hours' ? (
        <View style={{ gap: 8 }}>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <View style={{ width: 160 }}><TextField label="From" value={from} onChangeText={setFrom} /></View>
            <View style={{ width: 160 }}><TextField label="To" value={to} onChangeText={setTo} /></View>
          </View>
          <HoursChart weeks={(detail?.weeks ?? []).filter((week) => (!from || week.weekStart >= from) && (!to || week.weekStart <= to))} />
          {(detail?.people ?? []).map((person) => (
            <Text key={person.name}>{person.name} · {person.hours} hours</Text>
          ))}
        </View>
      ) : null}
      {tab === 'Safety' ? (
        <View style={{ gap: 8 }}>
          <Text style={{ fontWeight: '800' }}>Lift plans</Text>
          {liftPlans.map((plan) => (
            <Pressable key={plan.id} testID={`job-lift-${plan.id}`} onPress={() => router.push({ pathname: '/lift-plans', params: { id: plan.id, job: jobNumber } })}>
              <Text>{plan.title} · {plan.status}</Text>
            </Pressable>
          ))}
          {!liftPlans.length ? <Text style={{ color: theme.muted }}>No lift plans on this job.</Text> : null}
          <Button testID="job-open-lift-plans" label="Open lift plans" tone="outline" onPress={() => router.push({ pathname: '/lift-plans', params: { job: jobNumber } })} />
          <Text style={{ fontWeight: '800' }}>JHAs</Text>
          {(detail?.jhas ?? []).map((jha) => (
            <Text key={jha.id}>{jha.jhaDate} · {jha.title}{jha.source === 'photo' ? ' · Photo proof' : ''}</Text>
          ))}
          {!detail?.jhas.length ? <Text style={{ color: theme.muted }}>No JHAs.</Text> : null}
          <Text style={{ fontWeight: '800' }}>Toolbox talks</Text>
          {(detail?.talks ?? []).map((talk) => <Text key={talk.id}>{talk.talkDate} · {talk.topic}</Text>)}
          {detail?.showNear ? (
            <>
              <Text style={{ fontWeight: '800' }}>Near misses</Text>
              {(detail.nearMisses ?? []).map((item) => <Text key={item.id}>{item.whatHappened}</Text>)}
              {!detail.nearMisses.length ? <Text style={{ color: theme.muted }}>None on this job.</Text> : null}
            </>
          ) : <Text style={{ color: theme.muted }}>Near-miss reports stay with the safety coordinator.</Text>}
          {detail?.showInjury ? (
            <>
              <Text testID="injury-list" style={{ fontWeight: '800' }}>Injury statements</Text>
              {detail.injuries.map((item, index) => <Text key={`${item.occurredOn}-${index}`}>{item.occurredOn} · {item.employeeName} · {item.summary}</Text>)}
              {!detail.injuries.length ? <Text style={{ color: theme.muted }}>No injury statements.</Text> : null}
            </>
          ) : null}
        </View>
      ) : null}
      {tab === 'Quality' ? (
        <View style={{ gap: 6 }}>
          {(detail?.ncrs ?? []).map((item) => (
            <Text key={item.id}>{item.reportedAt} · {item.reportedBy} · {item.closedAt ? 'Closed' : 'Open'}{item.occurredIn ? ` · ${item.occurredIn}` : ''} · {item.description}{item.correctiveAction ? ` · Corrected: ${item.correctiveAction}` : ''}{item.improvementNote ? ` · How can we improve: ${item.improvementNote}` : ''}</Text>
          ))}
          {!detail?.ncrs.length ? <Text style={{ color: theme.muted }}>No nonconformances.</Text> : null}
        </View>
      ) : null}
      {tab === 'Shipping' ? (
        <View style={{ gap: 6 }}>
          {(detail?.shipments ?? []).map((load) => <Text key={load.id}>{load.loadNumber} · {load.pieces} · {load.status}</Text>)}
          {!detail?.shipments.length ? <Text style={{ color: theme.muted }}>No loads.</Text> : null}
        </View>
      ) : null}
      {tab === 'Daily' ? (
        <View style={{ gap: 8 }}>
          {(detail?.dailies ?? []).map((report) => (
            <View key={report.id} style={{ gap: 4 }}>
              <Text style={{ fontWeight: '700' }}>{report.reportDate} · {report.foremanName}</Text>
              <Text>{report.workCompleted}</Text>
              <Text style={{ color: theme.muted }}>{report.photoCount} photos</Text>
            </View>
          ))}
          {!detail?.dailies.length ? <Text style={{ color: theme.muted }}>No daily reports.</Text> : null}
        </View>
      ) : null}
      {tab === 'T&M' && detail?.showTm ? (
        <View testID="tm-list" style={{ gap: 6 }}>
          {detail.tickets.map((ticket, index) => (
            <Text key={`${ticket.ticketDate}-${index}`}>{ticket.ticketDate} · {ticket.description} · {ticket.hours} hours · {ticket.status}</Text>
          ))}
          {!detail.tickets.length ? <Text style={{ color: theme.muted }}>No T&M tickets. Sync WorkMax from Admin.</Text> : null}
        </View>
      ) : null}
    </ScrollView>
  );
}

function Overview({ detail, wind, rain, windReady }: { detail: Detail | null; wind: string; rain: number | null; windReady: boolean }) {
  const job = detail?.job;
  return (
    <View style={{ gap: 10 }}>
      <Text>{job ? `${job.used} used · ${job.remaining} left · ${job.allotted} allotted · ${job.percent}%` : 'Loading…'}</Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <Text>Wind: {wind || 'Loading…'}</Text>
        {windReady ? <RainChance chance={rain} /> : null}
      </View>
      <HoursChart weeks={detail?.weeks ?? []} />
    </View>
  );
}

function HoursChart({ weeks }: { weeks: { weekStart: string; hours: number }[] }) {
  const max = Math.max(1, ...weeks.map((week) => week.hours));
  if (!weeks.length) return <Text style={{ color: theme.muted }}>No counted hours yet.</Text>;
  return (
    <View testID="hours-chart" style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8, height: 140 }}>
      {weeks.map((week) => (
        <View key={week.weekStart} style={{ alignItems: 'center', width: 48 }}>
          <Text style={{ fontSize: 11 }}>{week.hours}</Text>
          <View style={{ height: Math.max(6, (week.hours / max) * 100), width: 18, backgroundColor: theme.blue, borderRadius: 4 }} />
          <Text style={{ fontSize: 11, color: theme.muted }}>{week.weekStart.slice(5)}</Text>
        </View>
      ))}
    </View>
  );
}
