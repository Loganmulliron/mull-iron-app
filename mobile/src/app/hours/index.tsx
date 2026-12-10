import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { Button, ErrorText, TextField, TopBar } from '@/components/ui';
import { ViewBar } from '@/components/ViewBar';
import { api, errorText } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { theme } from '@/lib/theme';
import { canSeeJobHours, seesHourSplit } from '../../../../shared/roles';
import { currentWeekStart, datesInWeek, localISODate, shiftWeek } from '../../../../shared/timesheet';

type JobRow = {
  jobNumber: string;
  jobName: string;
  allotted: number;
  used: number;
  remaining: number;
  percent: number;
  level: 'ok' | 'amber' | 'red';
  rangeUsed: number;
  fieldHours?: number;
  shopHours?: number;
};

type Preset = 'week' | 'last' | 'month' | 'custom';

function rangeFor(preset: Preset, customFrom: string, customTo: string): { from?: string; to?: string } {
  const today = localISODate(new Date());
  if (preset === 'week') {
    const start = currentWeekStart();
    return { from: start, to: datesInWeek(start)[6] };
  }
  if (preset === 'last') {
    const start = shiftWeek(currentWeekStart(), -1);
    return { from: start, to: datesInWeek(start)[6] };
  }
  if (preset === 'month') return { from: `${today.slice(0, 8)}01`, to: today };
  return { from: customFrom || undefined, to: customTo || undefined };
}

export default function HoursScreen() {
  const router = useRouter();
  const { ready, user, token, view } = useAuth();
  const [preset, setPreset] = useState<Preset>('week');
  const [customFrom, setCustomFrom] = useState('2026-10-01');
  const [customTo, setCustomTo] = useState(localISODate(new Date()));
  const [jobs, setJobs] = useState<JobRow[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!token || !view || !canSeeJobHours(view)) return;
    const range = rangeFor(preset, customFrom, customTo);
    const query = new URLSearchParams();
    if (range.from) query.set('from', range.from);
    if (range.to) query.set('to', range.to);
    void api<{ jobs: JobRow[] }>(`/api/job-hours?${query.toString()}`, { token })
      .then((data) => {
        setJobs(data.jobs);
        setError('');
      })
      .catch((err) => setError(errorText(err)));
  }, [token, view, preset, customFrom, customTo]);

  if (!ready) return <View style={{ flex: 1, backgroundColor: theme.bg }} />;
  if (!user || !token || !view || !canSeeJobHours(view)) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.bg }}>
        <TopBar title="Job hours" />
        <Text style={{ padding: 16 }}>Job hours stay with the foreman, superintendent, project manager, and admin.</Text>
      </View>
    );
  }

  const split = seesHourSplit(view);

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <TopBar title="Job hours" subtitle={view === 'foreman' ? 'Used and remaining' : 'Allotted, used, remaining'} />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 10, paddingBottom: 40 }}>
        <ViewBar />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {(
            [
              ['week', 'This week'],
              ['last', 'Last week'],
              ['month', 'This month'],
              ['custom', 'Custom'],
            ] as const
          ).map(([id, label]) => (
            <Pressable
              key={id}
              testID={`range-${id}`}
              onPress={() => setPreset(id)}
              style={{ paddingHorizontal: 12, minHeight: 36, justifyContent: 'center', borderRadius: 10, backgroundColor: preset === id ? theme.blue : theme.white, borderWidth: 1, borderColor: theme.line }}
            >
              <Text style={{ color: preset === id ? theme.white : theme.ink, fontWeight: '700' }}>{label}</Text>
            </Pressable>
          ))}
        </View>
        {preset === 'custom' ? (
          <View style={{ gap: 8 }}>
            <TextField label="From (YYYY-MM-DD)" value={customFrom} onChangeText={setCustomFrom} testID="range-from" />
            <TextField label="To (YYYY-MM-DD)" value={customTo} onChangeText={setCustomTo} testID="range-to" />
          </View>
        ) : null}
        <ErrorText text={error} />
        {jobs.map((job) => (
          <Pressable key={job.jobNumber} testID={`hours-${job.jobNumber}`} onPress={() => router.push({ pathname: '/hours/[job]', params: { job: job.jobNumber, from: rangeFor(preset, customFrom, customTo).from ?? '', to: rangeFor(preset, customFrom, customTo).to ?? '' } })} style={{ backgroundColor: theme.white, borderWidth: 1, borderColor: theme.line, borderRadius: 14, padding: 12, gap: 4 }}>
            <Text style={{ fontWeight: '800' }}>Job {job.jobNumber}</Text>
            <Text>{job.jobName}</Text>
            <Text>
              {job.allotted} allotted · {job.used} used · {job.remaining} left · {job.percent}%
            </Text>
            <Text style={{ color: theme.muted }}>{job.rangeUsed} hours in this range</Text>
            {split && job.fieldHours != null ? (
              <Text style={{ color: theme.muted }}>
                Field {job.fieldHours} · shop {job.shopHours}
              </Text>
            ) : null}
            <View style={{ height: 6, borderRadius: 3, backgroundColor: theme.line, marginTop: 4 }}>
              <View style={{ width: `${Math.min(job.percent, 100)}%`, height: 6, borderRadius: 3, backgroundColor: job.level === 'red' ? theme.red : job.level === 'amber' ? '#C48A00' : theme.blue }} />
            </View>
          </Pressable>
        ))}
        {!jobs.length ? <Text style={{ color: theme.muted }}>No jobs on this view.</Text> : null}
        <Button label="Back" tone="outline" onPress={() => router.back()} />
      </ScrollView>
    </View>
  );
}
