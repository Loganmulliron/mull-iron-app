import { useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { Button, ErrorText } from '@/components/ui';
import { api, errorText } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { theme } from '@/lib/theme';

type Person = { id: string; name: string; title: string };
type Session = { id: string; device: string; ip: string; lastSeen: string | number; revoked: boolean };

function seenLabel(value: string | number): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

export default function DevicesScreen() {
  const { token, user, view } = useAuth();
  const [people, setPeople] = useState<Person[]>([]);
  const [picked, setPicked] = useState('');
  const [sessions, setSessions] = useState<Session[]>([]);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');

  useEffect(() => {
    if (!token || view !== 'admin') return;
    void api<{ people: Person[] }>('/api/people', { token }).then((data) => {
      setPeople(data.people);
      setPicked(data.people[0]?.id ?? '');
    }).catch((err) => setError(errorText(err)));
  }, [token, view]);

  useEffect(() => {
    if (!token || !picked) return;
    void api<{ sessions: Session[] }>(`/api/people/${picked}/sessions`, { token }).then((data) => setSessions(data.sessions)).catch((err) => setError(errorText(err)));
  }, [token, picked]);

  if (!user || view !== 'admin') {
    return <View style={{ flex: 1, backgroundColor: theme.bg }}><Text style={{ padding: 16 }}>Devices are for this company's admin.</Text></View>;
  }

  async function revokeAll() {
    if (!token || !picked) return;
    await api(`/api/people/${picked}/sessions/revoke-all`, { method: 'POST', token, body: {} });
    setSessions((rows) => rows.map((row) => ({ ...row, revoked: true })));
    setNote('Signed out. That device clears its cache on the next request.');
  }

  const person = people.find((item) => item.id === picked);

  return (
    <ScrollView testID="devices-page" contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 40 }}>
      <Text style={{ fontSize: 28, fontWeight: '800' }}>Devices</Text>
      <Text style={{ color: theme.muted }}>Sign a person out of a lost phone. Location is the IP address.</Text>
      <ErrorText text={error} />
      {note ? <Text style={{ fontWeight: '700' }}>{note}</Text> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {people.map((item) => (
          <Pressable key={item.id} testID={`device-person-${item.id}`} onPress={() => setPicked(item.id)}>
            <Text style={{ fontWeight: picked === item.id ? '800' : '600', color: picked === item.id ? theme.blue : theme.ink }}>{item.name}</Text>
          </Pressable>
        ))}
      </View>
      <Text style={{ fontWeight: '800' }}>{person?.name ?? 'Person'}</Text>
      {sessions.filter((item) => !item.revoked).map((item) => (
        <View key={item.id} testID={`session-${item.id}`} style={{ backgroundColor: theme.white, borderWidth: 1, borderColor: theme.line, borderRadius: 12, padding: 12 }}>
          <Text style={{ fontWeight: '800' }}>{item.device || 'Web'}</Text>
          <Text>{item.ip || 'local'} · last seen {seenLabel(item.lastSeen)}</Text>
        </View>
      ))}
      {!sessions.some((item) => !item.revoked) ? <Text style={{ color: theme.muted }}>No open sessions.</Text> : null}
      <Button testID="devices-revoke" label="Sign out everywhere" onPress={() => void revokeAll().catch((err) => setError(errorText(err)))} />
    </ScrollView>
  );
}
