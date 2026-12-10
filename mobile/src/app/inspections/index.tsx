import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { Button, ErrorText, TextField, TopBar } from '@/components/ui';
import { api, errorText } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { localISODate } from '@/lib/domain';
import { pickPhoto } from '@/lib/photo';
import { usePlans } from '@/lib/plans';
import { theme } from '@/lib/theme';
import { INSPECTION_LISTS, isSafetyCoordinator, type CheckItem, type Inspection, type InspectionKind } from '../../../../shared/compliance';

const KINDS = Object.keys(INSPECTION_LISTS) as InspectionKind[];

export default function InspectionsScreen() {
  const router = useRouter();
  const { ready, user, token } = useAuth();
  if (!ready) return <View style={{ flex: 1, backgroundColor: theme.bg }} />;
  if (!user || !token) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.bg }}>
        <TopBar title="Inspections" />
        <View style={{ padding: 16 }}>
          <Button label="Sign in" onPress={() => router.push({ pathname: '/sign-in', params: { next: '/inspections' } })} />
        </View>
      </View>
    );
  }
  const canClear = user.role === 'foreman' || isSafetyCoordinator(user);
  return <Form token={token} canClear={canClear} name={user.name} />;
}

function Form({ token, canClear }: { token: string; canClear: boolean; name: string }) {
  const { plans } = usePlans();
  const jobs = plans.filter((plan) => plan.kind === 'job' || plan.kind === 'shop');
  const [kind, setKind] = useState<InspectionKind>('harness');
  const [jobNumber, setJobNumber] = useState(jobs[0]?.jobNumber ?? '');
  const [label, setLabel] = useState('');
  const [items, setItems] = useState<CheckItem[]>([]);
  const [notes, setNotes] = useState('');
  const [photo, setPhoto] = useState<string | null>(null);
  const [list, setList] = useState<Inspection[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    setItems(INSPECTION_LISTS[kind].items.map((text) => ({ id: text, label: text, result: 'pass', note: '' })));
    setLabel(INSPECTION_LISTS[kind].label);
  }, [kind]);

  async function reload() {
    const data = await api<{ inspections: Inspection[] }>('/api/inspections', { token });
    setList(data.inspections);
  }

  useEffect(() => {
    void reload().catch((err) => setError(errorText(err)));
  }, [token]);

  async function save() {
    const job = jobs.find((item) => item.jobNumber === jobNumber);
    try {
      const data = await api<{ inspection: Inspection }>('/api/inspections', {
        method: 'POST',
        token,
        body: {
          jobNumber,
          jobName: job?.name ?? '',
          kind,
          equipmentLabel: label,
          inspectedOn: localISODate(new Date()),
          items,
          notes,
          photoDataUrl: photo,
        },
      });
      setList((current) => [data.inspection, ...current]);
      setPhoto(null);
      setNotes('');
      setError('');
    } catch (err) {
      setError(errorText(err));
    }
  }

  async function clear(id: string) {
    try {
      const data = await api<{ inspection: Inspection }>(`/api/inspections/${id}/clear`, { method: 'POST', token, body: {} });
      setList((current) => current.map((item) => (item.id === id ? data.inspection : item)));
    } catch (err) {
      setError(errorText(err));
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <TopBar title="Equipment inspections" subtitle="A fail tags the piece out" />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 10, paddingBottom: 48 }}>
        <ErrorText text={error} />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {KINDS.map((item) => (
            <Pressable key={item} testID={`inspect-${item}`} onPress={() => setKind(item)} style={{ paddingHorizontal: 12, minHeight: 40, justifyContent: 'center', borderRadius: 10, backgroundColor: kind === item ? theme.blue : theme.white, borderWidth: 1, borderColor: theme.line }}>
              <Text style={{ color: kind === item ? theme.white : theme.ink, fontWeight: '700' }}>{INSPECTION_LISTS[item].label}</Text>
            </Pressable>
          ))}
        </View>
        {jobs.map((job) => {
          const on = job.jobNumber === jobNumber;
          return (
            <Pressable key={job.id} onPress={() => setJobNumber(job.jobNumber)} style={{ minHeight: 44, justifyContent: 'center' }}>
              <Text style={{ fontWeight: on ? '800' : '600', color: on ? theme.blue : theme.ink }}>{job.jobNumber || 'Shop'} · {job.name}</Text>
            </Pressable>
          );
        })}
        <TextField label="Equipment label" value={label} onChangeText={setLabel} testID="inspect-label" />
        {items.map((item, index) => (
          <View key={item.label} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Text style={{ flex: 1 }}>{item.label}</Text>
            {(['pass', 'fail'] as const).map((result) => (
              <Pressable
                key={result}
                testID={`check-${index}-${result}`}
                onPress={() => setItems((current) => current.map((row, i) => (i === index ? { ...row, result } : row)))}
                style={{ minWidth: 64, minHeight: 40, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: item.result === result ? (result === 'fail' ? theme.red : theme.green) : theme.white, borderWidth: 1, borderColor: theme.line }}
              >
                <Text style={{ color: item.result === result ? theme.white : theme.ink, fontWeight: '700' }}>{result}</Text>
              </Pressable>
            ))}
          </View>
        ))}
        <TextField label="Notes" value={notes} onChangeText={setNotes} multiline />
        <Button label={photo ? 'Photo added' : 'Add a photo'} tone="outline" onPress={() => pickPhoto(setPhoto, setError)} />
        <Button testID="inspect-save" label="Save inspection" onPress={() => void save()} />
        <Text style={{ fontSize: 20, fontWeight: '800' }}>Recent</Text>
        {list.map((item) => (
          <View key={item.id} style={{ backgroundColor: item.taggedOut ? '#FDECEC' : theme.white, borderRadius: 12, borderWidth: 1, borderColor: theme.line, padding: 12, gap: 6 }}>
            <Text style={{ fontWeight: '800' }}>{item.equipmentLabel} · job {item.jobNumber}</Text>
            {item.taggedOut ? <Text testID={`tagged-${item.id}`} style={{ color: theme.red, fontWeight: '800' }}>Tagged out - do not use</Text> : <Text>Cleared{item.clearedBy ? ` by ${item.clearedBy}` : ''}</Text>}
            {item.taggedOut && canClear ? <Button label="Clear tag" tone="outline" onPress={() => void clear(item.id)} /> : null}
          </View>
        ))}
      </ScrollView>
    </View>
  );
}
