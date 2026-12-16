import { useEffect, useState } from 'react';
import { ScrollView, Text, TextInput, View } from 'react-native';
import { Button, ErrorText } from '@/components/ui';
import { api, errorText } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { theme } from '@/lib/theme';
import type { AuditEvent } from '../../../../shared/security';

export default function ActivityScreen() {
  const { token, user, view } = useAuth();
  const [events, setEvents] = useState<AuditEvent[]>([]);
  const [alerts, setAlerts] = useState<AuditEvent[]>([]);
  const [person, setPerson] = useState('');
  const [action, setAction] = useState('');
  const [job, setJob] = useState('');
  const [q, setQ] = useState('');
  const [error, setError] = useState('');

  async function load(next = { person, action, job, q }) {
    if (!token) return;
    const params = new URLSearchParams();
    if (next.person) params.set('person', next.person);
    if (next.action) params.set('action', next.action);
    if (next.job) params.set('job', next.job);
    if (next.q) params.set('q', next.q);
    const data = await api<{ events: AuditEvent[]; alerts: AuditEvent[] }>(`/api/admin/activity?${params.toString()}`, { token });
    setEvents(data.events);
    setAlerts(data.alerts);
  }

  useEffect(() => {
    if (!token || view !== 'admin') return;
    void load().catch((err) => setError(errorText(err)));
  }, [token, view]);

  if (!user || view !== 'admin') {
    return <View style={{ flex: 1, backgroundColor: theme.bg }}><Text style={{ padding: 16 }}>Activity is for this company's admin.</Text></View>;
  }

  function download() {
    const lines = [['When', 'Person', 'Action', 'Target', 'Job', 'IP', 'Outcome', 'Detail'], ...events.map((event) => [event.at, event.actorName, event.action, event.target, event.jobNumber, event.ip, event.outcome, event.detail])];
    const csv = lines.map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(',')).join('\n');
    if (typeof document === 'undefined') return;
    const blob = new Blob([csv], { type: 'text/csv' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = 'activity.csv';
    link.click();
  }

  return (
    <ScrollView testID="activity-page" contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 40 }}>
      <Text style={{ fontSize: 28, fontWeight: '800' }}>Activity</Text>
      <ErrorText text={error} />
      {alerts.map((alert) => (
        <Text key={alert.id} testID="activity-alert" style={{ backgroundColor: theme.amberBg, padding: 10, borderRadius: 8, fontWeight: '700' }}>{alert.detail}</Text>
      ))}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <TextInput testID="activity-search" value={q} onChangeText={setQ} placeholder="Search" placeholderTextColor={theme.muted} style={{ height: 40, minWidth: 140, borderWidth: 1, borderColor: theme.line, borderRadius: 8, paddingHorizontal: 10, backgroundColor: theme.white }} />
        <TextInput value={person} onChangeText={setPerson} placeholder="Person" placeholderTextColor={theme.muted} style={{ height: 40, width: 120, borderWidth: 1, borderColor: theme.line, borderRadius: 8, paddingHorizontal: 10, backgroundColor: theme.white }} />
        <TextInput value={action} onChangeText={setAction} placeholder="Action" placeholderTextColor={theme.muted} style={{ height: 40, width: 120, borderWidth: 1, borderColor: theme.line, borderRadius: 8, paddingHorizontal: 10, backgroundColor: theme.white }} />
        <TextInput value={job} onChangeText={setJob} placeholder="Job" placeholderTextColor={theme.muted} style={{ height: 40, width: 100, borderWidth: 1, borderColor: theme.line, borderRadius: 8, paddingHorizontal: 10, backgroundColor: theme.white }} />
        <Button label="Filter" tone="outline" onPress={() => void load().catch((err) => setError(errorText(err)))} />
        <Button testID="activity-export" label="Export" tone="outline" onPress={download} />
      </View>
      {events.map((event) => (
        <View key={event.id} style={{ backgroundColor: theme.white, borderWidth: 1, borderColor: theme.line, borderRadius: 12, padding: 12, gap: 2 }}>
          <Text style={{ fontWeight: '800' }}>{event.actorName || 'Unknown'} · {event.action}</Text>
          <Text>{event.at.slice(0, 16).replace('T', ' ')} · {event.outcome} · {event.ip || 'local'} · {event.device || 'Web'}</Text>
          <Text style={{ color: theme.muted }}>{event.detail}{event.jobNumber ? ` · job ${event.jobNumber}` : ''}</Text>
        </View>
      ))}
      {!events.length ? <Text style={{ color: theme.muted }}>No activity for that filter.</Text> : null}
    </ScrollView>
  );
}
