import { useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useDesktopFilters } from '@/components/DesktopShell';
import { RainChance } from '@/components/RainChance';
import { Button, ErrorText } from '@/components/ui';
import { api, errorText } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { downloadExport, emailExport } from '@/lib/exportFile';
import { loadAllForecasts } from '@/lib/weather';
import { usePlans } from '@/lib/plans';
import { theme } from '@/lib/theme';
import { filterOfficeJobs, sortOfficeJobs, type OfficeBoard, type OfficeJob, type SortKey } from '../../../shared/desktop';
import { exportAllowed } from '../../../shared/reports';
import type { JobForecast } from '../../../shared/weather';

const COLUMNS: { key: SortKey; label: string; width: number }[] = [
  { key: 'jobNumber', label: 'Job', width: 88 },
  { key: 'jobName', label: 'Name', width: 180 },
  { key: 'pmName', label: 'PM', width: 120 },
  { key: 'allotted', label: 'Allotted', width: 80 },
  { key: 'used', label: 'Used', width: 70 },
  { key: 'remaining', label: 'Left', width: 70 },
  { key: 'percent', label: '%', width: 110 },
  { key: 'wind', label: 'Wind', width: 260 },
  { key: 'openNcrs', label: 'NCRs', width: 60 },
  { key: 'lastDaily', label: 'Last daily', width: 100 },
  { key: 'tmCount', label: 'T&M', width: 50 },
];

export function OfficeHome() {
  const router = useRouter();
  const { token, view } = useAuth();
  const filters = useDesktopFilters();
  const { plans } = usePlans();
  const [board, setBoard] = useState<OfficeBoard | null>(null);
  const [error, setError] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('jobNumber');
  const [dir, setDir] = useState<'asc' | 'desc'>('asc');
  const [note, setNote] = useState('');

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    void api<OfficeBoard>('/api/office/dashboard', { token })
      .then((data) => {
        if (cancelled) return;
        setBoard(data);
        void loadAllForecasts(undefined, plans).then((forecasts) => {
          if (cancelled || !forecasts) return;
          setBoard((current) => mergeForecasts(current ?? data, forecasts));
        }).catch(() => undefined);
      })
      .catch((err) => {
        if (!cancelled) setError(errorText(err));
      });
    return () => {
      cancelled = true;
    };
  }, [token, plans]);

  const rows = useMemo(() => {
    const filtered = (board?.jobs ?? []).filter((job) => {
      if (filters.job.trim() && !job.jobNumber.includes(filters.job.trim())) return false;
      return filterOfficeJobs([job], filters.search).length === 1;
    });
    return sortOfficeJobs(filtered, sortKey, dir);
  }, [board, filters.job, filters.search, sortKey, dir]);

  function toggle(key: SortKey) {
    if (key === sortKey) setDir((value) => (value === 'asc' ? 'desc' : 'asc'));
    else {
      setSortKey(key);
      setDir('asc');
    }
  }

  async function exp(format: 'pdf' | 'xlsx') {
    if (!token || !view || !exportAllowed(view, 'all-hours')) return;
    try {
      const file = await emailExport(token, 'all-hours', format);
      if (file.base64) downloadExport(file);
      setNote(file.message ?? `Sent to ${file.sentTo ?? 'you'}`);
    } catch (err) {
      setError(errorText(err));
    }
  }

  const kpis = board?.kpis;
  const cards: { label: string; value: string }[] = kpis
    ? [
        { label: 'Active jobs', value: String(kpis.activeJobs) },
        { label: 'At or above 90%', value: String(kpis.atOrAbove90) },
        { label: 'Open NCRs', value: String(kpis.openNcrs) },
        { label: 'JHA missing today', value: String(kpis.jhaMissingToday) },
        { label: 'Toolbox missing today', value: String(kpis.toolboxMissingToday) },
        ...(kpis.certsExpiring30 == null ? [] : [{ label: 'Certs expiring in 30 days', value: String(kpis.certsExpiring30) }]),
        { label: 'Wind alerts', value: String(kpis.windAlerts) },
      ]
    : [];

  return (
    <ScrollView testID="office-dashboard" contentContainerStyle={{ padding: 20, gap: 16, paddingBottom: 40 }}>
      <ErrorText text={error} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        {cards.map((card) => (
          <View key={card.label} testID={`kpi-${card.label}`} style={{ minWidth: 140, backgroundColor: theme.white, borderWidth: 1, borderColor: theme.line, borderRadius: 12, padding: 12 }}>
            <Text style={{ color: theme.muted, fontSize: 12, fontWeight: '700' }}>{card.label}</Text>
            <Text style={{ fontSize: 26, fontWeight: '800', color: theme.ink }}>{card.value}</Text>
          </View>
        ))}
      </View>
      <View style={{ gap: 16 }}>
        <View style={{ gap: 8 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text style={{ fontSize: 18, fontWeight: '800' }}>Jobs</Text>
            {view && exportAllowed(view, 'all-hours') ? (
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Button label="Export PDF" tone="outline" onPress={() => void exp('pdf')} />
                <Button label="Export Excel" tone="outline" onPress={() => void exp('xlsx')} />
              </View>
            ) : null}
          </View>
          {note ? <Text style={{ color: theme.muted }}>{note}</Text> : null}
          <ScrollView horizontal>
            <View testID="jobs-table">
              <View style={{ flexDirection: 'row', borderBottomWidth: 1, borderColor: theme.line, paddingBottom: 6 }}>
                {COLUMNS.map((column) => (
                  <Pressable key={column.key} onPress={() => toggle(column.key)} style={{ width: column.width }}>
                    <Text style={{ fontSize: 12, fontWeight: '800', color: theme.muted }}>{column.label}{sortKey === column.key ? (dir === 'asc' ? ' ↑' : ' ↓') : ''}</Text>
                  </Pressable>
                ))}
              </View>
              {rows.map((job) => (
                <JobLine key={job.jobNumber} job={job} onPress={() => router.push({ pathname: '/jobs/[job]', params: { job: job.jobNumber } })} />
              ))}
              {!rows.length ? <Text style={{ color: theme.muted, paddingTop: 8 }}>No jobs match.</Text> : null}
            </View>
          </ScrollView>
        </View>
        <View style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start' }}>
          <View testID="activity-feed" style={{ flex: 1, backgroundColor: theme.white, borderWidth: 1, borderColor: theme.line, borderRadius: 12, padding: 12, gap: 8 }}>
            <Text style={{ fontWeight: '800' }}>Recent activity</Text>
            {(board?.activity ?? []).map((item) => (
              <Text key={item.id} style={{ color: theme.ink }}>{item.at} · {item.jobNumber} · {item.label}</Text>
            ))}
            {!board?.activity.length ? <Text style={{ color: theme.muted }}>Nothing recent.</Text> : null}
          </View>
          <View testID="alerts-panel" style={{ width: 320, backgroundColor: theme.white, borderWidth: 1, borderColor: theme.line, borderRadius: 12, padding: 12, gap: 8 }}>
            <Text style={{ fontWeight: '800' }}>Alerts</Text>
            {(board?.alerts ?? []).map((item) => (
              <Text key={item.id}>{item.text}</Text>
            ))}
            {!board?.alerts.length ? <Text style={{ color: theme.muted }}>No jobs at 90% or above.</Text> : null}
          </View>
        </View>
      </View>
    </ScrollView>
  );
}

function mergeForecasts(board: OfficeBoard, forecasts: JobForecast[]): OfficeBoard {
  const jobs = board.jobs.map((job) => {
    const cast = forecasts.find((item) => item.jobNumber === job.jobNumber);
    if (!cast) return job;
    const wind = `${cast.level === 'stop' ? 'Stop' : cast.level === 'caution' ? 'Caution' : 'OK'} · ${cast.sustainedMph ?? '—'} mph`;
    return { ...job, wind, windLevel: cast.level, rainChance: cast.precipChance };
  });
  const windAlerts = jobs.filter((job) => job.windLevel === 'caution' || job.windLevel === 'stop').length;
  return { ...board, jobs, kpis: { ...board.kpis, windAlerts } };
}

function JobLine({ job, onPress }: { job: OfficeJob; onPress: () => void }) {
  const color = job.level === 'red' ? theme.red : job.level === 'amber' ? '#C48A00' : theme.blue;
  return (
    <Pressable testID={`job-row-${job.jobNumber}`} onPress={onPress} style={{ flexDirection: 'row', paddingVertical: 8, borderBottomWidth: 1, borderColor: theme.line, alignItems: 'center' }}>
      <Text style={{ width: 88, fontWeight: '800' }}>{job.jobNumber}</Text>
      <Text style={{ width: 180 }}>{job.jobName}</Text>
      <Text style={{ width: 120 }}>{job.pmName}</Text>
      <Text style={{ width: 80 }}>{job.allotted}</Text>
      <Text style={{ width: 70 }}>{job.used}</Text>
      <Text style={{ width: 70 }}>{job.remaining}</Text>
      <View style={{ width: 110, gap: 4 }}>
        <Text>{job.percent}%</Text>
        <View style={{ height: 6, borderRadius: 3, backgroundColor: theme.line, width: 90 }}>
          <View style={{ width: `${Math.min(job.percent, 100)}%`, height: 6, borderRadius: 3, backgroundColor: color }} />
        </View>
      </View>
      <View style={{ width: 260, flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
        <Text style={{ color: job.windLevel === 'stop' ? theme.red : job.windLevel === 'caution' ? '#8A5A00' : theme.ink }}>{job.wind}</Text>
        <RainChance chance={job.rainChance} />
      </View>
      <Text style={{ width: 60 }}>{job.openNcrs}</Text>
      <Text style={{ width: 100 }}>{job.lastDaily ?? '—'}</Text>
      <Text style={{ width: 50 }}>{job.tmCount}</Text>
    </Pressable>
  );
}
