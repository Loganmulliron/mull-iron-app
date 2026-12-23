import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { Button, ErrorText, TextField } from '@/components/ui';
import { BotKitPanel } from '@/components/BotKitPanel';
import { api, errorText } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { theme } from '@/lib/theme';

type Person = { id: string; name: string; role: string; title: string; safetyCoordinator: boolean; fieldSuperintendent: boolean; projectManager: boolean };
type Status = { adapter: string; lastSync: string | null; counts: { time: number; tm: number; injuries: number; employees: number } };

export default function AdminScreen() {
  const router = useRouter();
  const { token, user, view } = useAuth();
  const [people, setPeople] = useState<Person[]>([]);
  const [picked, setPicked] = useState<string[]>([]);
  const [job, setJob] = useState('260149');
  const [pinPerson, setPinPerson] = useState('');
  const [status, setStatus] = useState<Status | null>(null);
  const [caution, setCaution] = useState('20');
  const [stop, setStop] = useState('30');
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [unlock, setUnlock] = useState('user-parker');
  const [resetId, setResetId] = useState('');
  const [resetPassword, setResetPassword] = useState('');
  const [resetConfirm, setResetConfirm] = useState('');
  const [resetNote, setResetNote] = useState('');

  useEffect(() => {
    if (!token || view !== 'admin') return;
    void api<{ people: Person[] }>('/api/people', { token }).then((data) => {
      setPeople(data.people);
      setPinPerson(data.people[0]?.id ?? '');
    }).catch((err) => setError(errorText(err)));
    void api<Status>('/api/integrations/workmax/status', { token }).then(setStatus).catch(() => undefined);
    void api<{ wind: { cautionMph: number; stopMph: number } }>('/api/settings/operations', { token }).then((data) => {
      setCaution(String(data.wind.cautionMph));
      setStop(String(data.wind.stopMph));
    }).catch(() => undefined);
  }, [token, view]);

  if (!user || view !== 'admin') {
    return (
      <View style={{ flex: 1, backgroundColor: theme.bg }}>
        <Text style={{ padding: 16 }}>The admin area is for Office / Admin.</Text>
      </View>
    );
  }

  async function toggle(person: Person, key: 'safetyCoordinator' | 'fieldSuperintendent' | 'projectManager') {
    const next = { ...person, [key]: !person[key] };
    await api(`/api/people/${person.id}/permissions`, {
      method: 'PUT',
      token,
      body: { safetyCoordinator: next.safetyCoordinator, fieldSuperintendent: next.fieldSuperintendent, projectManager: next.projectManager },
    });
    setPeople((current) => current.map((item) => (item.id === person.id ? next : item)));
  }

  async function assign() {
    if (!token) return;
    const crew = await api<{ assignments: { userId: string }[] }>(`/api/crew-assignments?job=${job}`, { token });
    const ids = [...new Set([...crew.assignments.map((row) => row.userId), ...picked])];
    await api(`/api/crew-assignments/${job}`, { method: 'PUT', token, body: { userIds: ids } });
    setNote(`Assigned ${picked.length} people to job ${job}.`);
    setPicked([]);
  }

  async function resetPin() {
    if (!token || !pinPerson) return;
    await api(`/api/people/${pinPerson}/pin`, { method: 'POST', token, body: { pin: '1111' } });
    setNote('PIN reset to 1111.');
  }

  async function unlockAccount() {
    if (!token || !unlock.trim()) return;
    await api('/api/admin/unlock', { method: 'POST', token, body: { account: unlock.trim() } });
    setNote(`Unlocked ${unlock.trim()}.`);
  }

  async function saveWind() {
    if (!token) return;
    await api('/api/settings/operations', { method: 'PUT', token, body: { cautionMph: Number(caution), stopMph: Number(stop), digestTime: '05:30', alertEnabled: true, alertThresholds: '90, 100', alertCc: '' } });
    setNote('Operations saved.');
  }

  async function sync() {
    if (!token) return;
    await api('/api/integrations/workmax/sync', { method: 'POST', token, body: {} });
    const next = await api<Status>('/api/integrations/workmax/status', { token });
    setStatus(next);
    setNote('WorkMax sample loaded.');
  }

  return (
    <ScrollView testID="admin-page" contentContainerStyle={{ padding: 20, gap: 16, paddingBottom: 48 }}>
      <Text style={{ fontSize: 22, fontWeight: '800' }}>Admin</Text>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button testID="admin-activity" label="Activity" tone="outline" onPress={() => router.push('/admin/activity')} />
        <Button testID="admin-devices" label="Devices" tone="outline" onPress={() => router.push('/admin/devices')} />
        <Button testID="admin-permissions" label="Permissions" tone="outline" onPress={() => router.push('/admin/permissions')} />
        <Button testID="admin-import" label="Import" tone="outline" onPress={() => router.push('/import')} />
      </View>
      <ErrorText text={error} />
      {token ? <BotKitPanel token={token} admin /> : null}
      {note ? <Text style={{ fontWeight: '700' }}>{note}</Text> : null}
      <View testID="admin-people" style={{ backgroundColor: theme.white, borderWidth: 1, borderColor: theme.line, borderRadius: 12, padding: 14, gap: 8 }}>
        <Text style={{ fontWeight: '800' }}>People and roles</Text>
        <Text style={{ color: theme.muted }}>A check adds a role the person already can hold. It does not invent a login.</Text>
        {people.map((person) => {
          const on = picked.includes(person.id);
          return (
            <View key={person.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <Pressable testID={`admin-pick-${person.id}`} onPress={() => setPicked((current) => on ? current.filter((id) => id !== person.id) : [...current, person.id])}>
                <Text style={{ fontWeight: '700' }}>{on ? '☑' : '☐'} {person.name}</Text>
              </Pressable>
              <Text style={{ color: theme.muted }}>{person.title}</Text>
              <Pressable testID={`admin-reset-${person.id}`} onPress={() => { setResetId(person.id); setResetPassword(''); setResetConfirm(''); setResetNote(''); }}>
                <Text style={{ color: theme.blue, fontWeight: '700' }}>Reset password</Text>
              </Pressable>
              {(['safetyCoordinator', 'fieldSuperintendent', 'projectManager'] as const).map((key) => (
                <Pressable key={key} onPress={() => void toggle(person, key)}>
                  <Text style={{ color: person[key] ? theme.blue : theme.muted, fontWeight: '700' }}>{key === 'safetyCoordinator' ? 'Safety' : key === 'fieldSuperintendent' ? 'Super' : 'PM'}</Text>
                </Pressable>
              ))}
            </View>
          );
        })}
        {resetId ? (
          <View testID="admin-reset-form" style={{ gap: 8, borderTopWidth: 1, borderTopColor: theme.line, paddingTop: 8 }}>
            <Text style={{ fontWeight: '800' }}>New password for {people.find((person) => person.id === resetId)?.name}</Text>
            <TextField label="New password" value={resetPassword} onChangeText={setResetPassword} secureTextEntry testID="admin-reset-password" />
            <TextField label="Confirm password" value={resetConfirm} onChangeText={setResetConfirm} secureTextEntry testID="admin-reset-confirm" />
            {resetNote ? <Text testID="admin-reset-note" style={{ fontWeight: '700' }}>{resetNote}</Text> : null}
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Button testID="admin-reset-save" label="Save" onPress={() => {
                if (!token) return;
                if (resetPassword.trim().length < 10) { setResetNote('Use a password of at least 10 characters.'); return; }
                if (resetPassword !== resetConfirm) { setResetNote('The passwords do not match.'); return; }
                void api(`/api/admin/users/${resetId}/reset-password`, { method: 'POST', token, body: { password: resetPassword.trim() } }).then(() => {
                  setResetPassword('');
                  setResetConfirm('');
                  setResetNote('Password reset.');
                }).catch((err) => setResetNote(errorText(err)));
              }} />
              <Button label="Cancel" tone="outline" onPress={() => { setResetId(''); setResetPassword(''); setResetConfirm(''); setResetNote(''); }} />
            </View>
          </View>
        ) : null}
      </View>
      <View testID="admin-assign" style={{ backgroundColor: theme.white, borderWidth: 1, borderColor: theme.line, borderRadius: 12, padding: 14, gap: 8 }}>
        <Text style={{ fontWeight: '800' }}>Job assignments</Text>
        <TextField label="Job number" value={job} onChangeText={setJob} />
        <Button label="Assign selected people" onPress={() => void assign().catch((err) => setError(errorText(err)))} />
      </View>
      <View testID="admin-unlock" style={{ backgroundColor: theme.white, borderWidth: 1, borderColor: theme.line, borderRadius: 12, padding: 14, gap: 8 }}>
        <Text style={{ fontWeight: '800' }}>Unlock an account</Text>
        <Text style={{ color: theme.muted }}>Use the email or the user id. This clears the lock for this company.</Text>
        <TextField label="Email or user id" value={unlock} onChangeText={setUnlock} testID="admin-unlock-account" />
        <Button testID="admin-unlock-save" label="Unlock" onPress={() => void unlockAccount().catch((err) => setError(errorText(err)))} />
      </View>
      <View testID="admin-pin" style={{ backgroundColor: theme.white, borderWidth: 1, borderColor: theme.line, borderRadius: 12, padding: 14, gap: 8 }}>
        <Text style={{ fontWeight: '800' }}>PIN reset</Text>
        {people.map((person) => (
          <Pressable key={person.id} onPress={() => setPinPerson(person.id)}>
            <Text style={{ fontWeight: pinPerson === person.id ? '800' : '600', color: pinPerson === person.id ? theme.blue : theme.ink }}>{person.name}</Text>
          </Pressable>
        ))}
        <Button label="Reset PIN to 1111" tone="outline" onPress={() => void resetPin().catch((err) => setError(errorText(err)))} />
      </View>
      <View testID="admin-ops" style={{ backgroundColor: theme.white, borderWidth: 1, borderColor: theme.line, borderRadius: 12, padding: 14, gap: 8 }}>
        <Text style={{ fontWeight: '800' }}>Operations and alerts</Text>
        <Text style={{ color: theme.muted }}>Hour alerts stay at 90% and 100%, emailed to the PM and the field superintendent.</Text>
        <TextField label="Wind caution mph" value={caution} onChangeText={setCaution} />
        <TextField label="Wind stop mph" value={stop} onChangeText={setStop} />
        <Button label="Save wind limits" tone="outline" onPress={() => void saveWind().catch((err) => setError(errorText(err)))} />
        <Button label="Open full operations" tone="outline" onPress={() => router.push('/settings')} />
      </View>
      <View testID="admin-integrations" style={{ backgroundColor: theme.white, borderWidth: 1, borderColor: theme.line, borderRadius: 12, padding: 14, gap: 8 }}>
        <Text style={{ fontWeight: '800' }}>Integrations · WorkMax</Text>
        <Text>Adapter {status?.adapter ?? 'demo'} · last sync {status?.lastSync ?? 'never'}</Text>
        <Text>Time {status?.counts.time ?? 0} · T&M {status?.counts.tm ?? 0} · Injuries {status?.counts.injuries ?? 0} · People {status?.counts.employees ?? 0}</Text>
        <Button testID="workmax-sync" label="Sync now" onPress={() => void sync().catch((err) => setError(errorText(err)))} />
        <Button label="Open import" tone="outline" onPress={() => router.push('/integrations')} />
      </View>
    </ScrollView>
  );
}
