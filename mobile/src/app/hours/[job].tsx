import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { Button, ErrorText, TextField, TopBar } from '@/components/ui';
import { api, errorText } from '@/lib/api';
import { useCompany } from '@/lib/company';
import { useAuth } from '@/lib/auth';
import { isDemoMode } from '@/lib/demoApi';
import { theme } from '@/lib/theme';
import { canEditHoursBudget } from '../../../../shared/roles';

type Detail = {
  job: {
    jobNumber: string;
    jobName: string;
    allotted: number;
    used: number;
    remaining: number;
    percent: number;
    level: string;
    rangeUsed: number;
    fieldHours?: number;
    shopHours?: number;
    canEdit?: boolean;
  };
  people: { name: string; hours: number }[];
  weeks: { weekStart: string; hours: number }[];
  pacePerWeek: number;
};

export default function JobHoursScreen() {
  const params = useLocalSearchParams<{ job: string; from?: string; to?: string }>();
  const job = Array.isArray(params.job) ? params.job[0] : params.job;
  const from = Array.isArray(params.from) ? params.from[0] : params.from;
  const to = Array.isArray(params.to) ? params.to[0] : params.to;
  const { token, view } = useAuth();
  const company = useCompany();
  const [detail, setDetail] = useState<Detail | null>(null);
  const [fieldHours, setFieldHours] = useState('');
  const [shopHours, setShopHours] = useState('');
  const [error, setError] = useState('');
  const [mailNote, setMailNote] = useState('');
  const [preview, setPreview] = useState<{ subject: string; text: string; sentTo: string } | null>(null);

  async function load() {
    if (!token || !job) return;
    const query = new URLSearchParams();
    if (from) query.set('from', from);
    if (to) query.set('to', to);
    const data = await api<Detail>(`/api/job-hours/${job}?${query.toString()}`, { token });
    setDetail(data);
    if (data.job.fieldHours != null) {
      setFieldHours(String(data.job.fieldHours));
      setShopHours(String(data.job.shopHours ?? 0));
    }
  }

  useEffect(() => {
    void load().catch((err) => setError(errorText(err)));
  }, [token, job, from, to]);

  async function save() {
    if (!token || !job) return;
    try {
      await api(`/api/job-hours/${job}`, { method: 'PUT', token, body: { fieldHours: Number(fieldHours), shopHours: Number(shopHours) } });
      await load();
    } catch (err) {
      setError(errorText(err));
    }
  }

  async function logDemoHours() {
    if (!token || !job) return;
    setError('');
    try {
      const data = await api<{ message: string; preview: { subject: string; text: string; sentTo: string } | null }>(`/api/demo/log-hours`, {
        method: 'POST',
        token,
        body: { jobNumber: job },
      });
      setMailNote(data.message);
      setPreview(data.preview);
      await load();
    } catch (err) {
      setError(errorText(err));
    }
  }

  const max = Math.max(detail?.pacePerWeek ?? 0, ...(detail?.weeks.map((week) => week.hours) ?? [1]), 1);

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <TopBar title={detail ? `Job ${detail.job.jobNumber}` : 'Job hours'} subtitle={detail?.job.jobName} />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 10, paddingBottom: 40 }}>
        <ErrorText text={error} />
        {detail ? (
          <>
            <Text testID="hours-detail">
              {detail.job.allotted} allotted · {detail.job.used} used · {detail.job.remaining} left · {detail.job.percent}%
            </Text>
            <Text style={{ color: theme.muted }}>{detail.job.rangeUsed} hours in the selected range</Text>
            {isDemoMode() && detail.job.percent < 90 ? (
              <Button testID="log-demo-hours" label="Log 56 hours (demo)" onPress={() => void logDemoHours()} />
            ) : null}
            {mailNote ? <Text testID="email-sent" style={{ fontWeight: '700' }}>{mailNote}</Text> : null}
            {preview ? (
              <View testID="email-preview" style={{ borderWidth: 1, borderColor: theme.line, borderRadius: 14, overflow: 'hidden' }}>
                <View style={{ backgroundColor: theme.blue, padding: 12 }}>
                  <Text style={{ color: theme.white, fontWeight: '800' }}>{(company?.shortName ?? 'Company').toUpperCase()}</Text>
                </View>
                <View style={{ padding: 12, gap: 6, backgroundColor: theme.white }}>
                  <Text style={{ fontWeight: '800' }}>{preview.subject}</Text>
                  <Text>Email sent to {preview.sentTo}</Text>
                  <Text>{preview.text}</Text>
                </View>
              </View>
            ) : null}
            <Text style={{ fontWeight: '800' }}>By person</Text>
            {detail.people.map((person) => (
              <Text key={person.name}>
                {person.name} · {person.hours}
              </Text>
            ))}
            <Text style={{ fontWeight: '800' }}>By week</Text>
            <View style={{ height: 120, flexDirection: 'row', alignItems: 'flex-end', gap: 6 }}>
              <View style={{ position: 'absolute', left: 0, right: 0, bottom: `${(detail.pacePerWeek / max) * 100}%`, borderTopWidth: 1, borderStyle: 'dashed', borderColor: theme.red }} />
              {detail.weeks.map((week) => (
                <View key={week.weekStart} style={{ flex: 1, alignItems: 'center', gap: 4 }}>
                  <View style={{ width: '70%', height: Math.max(4, (week.hours / max) * 100), backgroundColor: theme.blue, borderRadius: 4 }} />
                  <Text style={{ fontSize: 10, color: theme.muted }}>{week.weekStart.slice(5)}</Text>
                </View>
              ))}
            </View>
            <Text style={{ color: theme.muted }}>Dashed line is the budget pace, {detail.pacePerWeek} hours a week.</Text>
            {view && canEditHoursBudget(view) && detail.job.fieldHours != null ? (
              <View style={{ gap: 8 }}>
                <Text style={{ fontWeight: '800' }}>Hours allotted</Text>
                <TextField label="Field erection hours" value={fieldHours} onChangeText={setFieldHours} keyboardType="decimal-pad" testID="budget-field" />
                <TextField label="Shop fab hours" value={shopHours} onChangeText={setShopHours} keyboardType="decimal-pad" testID="budget-shop" />
                <Button label="Save hours allotted" onPress={() => void save()} />
              </View>
            ) : null}
          </>
        ) : null}
      </ScrollView>
    </View>
  );
}
