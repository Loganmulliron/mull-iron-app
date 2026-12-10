import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { Button, ErrorText, TextField, TopBar } from '@/components/ui';
import { errorText } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { usePlans } from '@/lib/plans';
import { theme, type as font } from '@/lib/theme';
import type { NotifyParty, PlanInput, PlanStep } from '../../../../shared/plans';

const PARTIES: { id: NotifyParty; label: string }[] = [
  { id: 'gc', label: 'GC' },
  { id: 'medic', label: 'Medic' },
  { id: 'company', label: 'Mull Iron' },
  { id: 'union', label: 'Union' },
  { id: 'osha', label: 'OSHA' },
  { id: 'other', label: 'Other' },
];

const STARTER: PlanStep[] = [
  { id: 'new-scene', type: 'action', text: 'Make the scene safe.' },
  { id: 'new-911', type: '911' },
  { id: 'new-injury', type: 'injury' },
];

function stepLabel(step: PlanStep): string {
  if (step.type === '911') return 'Call 911';
  if (step.type === 'injury') return 'First-aid steps for the injury go here';
  if (step.type === 'action') return step.text;
  return `${step.name} · ${step.role} · ${step.phone}`;
}

export default function PlanEditScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string }>();
  const id = Array.isArray(params.id) ? params.id[0] : params.id;
  const { user, ready: authReady } = useAuth();
  const { ready, plans, savePlan, createPlan, removePlan } = usePlans();
  const [name, setName] = useState('');
  const [jobNumber, setJobNumber] = useState('');
  const [address, setAddress] = useState('');
  const [hospital, setHospital] = useState('');
  const [notes, setNotes] = useState('');
  const [exampleLabel, setExampleLabel] = useState("Example - replace with the GC's real plan");
  const [example, setExample] = useState(true);
  const [steps, setSteps] = useState<PlanStep[]>(STARTER);
  const [kind, setKind] = useState<PlanInput['kind']>('job');
  const [sortOrder, setSortOrder] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [actionText, setActionText] = useState('');
  const [person, setPerson] = useState({ name: '', role: '', phone: '', party: 'gc' as NotifyParty });

  useEffect(() => {
    if (!ready || loaded) return;
    if (!id) {
      setLoaded(true);
      return;
    }
    const found = plans.find((plan) => plan.id === id);
    if (!found) {
      setError('That plan is not on this phone.');
    } else {
      setName(found.name);
      setJobNumber(found.jobNumber);
      setAddress(found.address);
      setHospital(found.hospital);
      setNotes(found.notes);
      setExampleLabel(found.exampleLabel);
      setExample(found.example);
      setSteps(found.steps);
      setKind(found.kind);
      setSortOrder(found.sortOrder);
    }
    setLoaded(true);
  }, [ready, loaded, id, plans]);

  function move(index: number, delta: number) {
    setSteps((current) => {
      const target = index + delta;
      if (target < 0 || target >= current.length) return current;
      const next = current.slice();
      const [item] = next.splice(index, 1);
      next.splice(target, 0, item);
      return next;
    });
  }

  async function save() {
    setBusy(true);
    setError('');
    const input: PlanInput = {
      name,
      kind,
      jobNumber,
      example,
      exampleLabel,
      address,
      hospital,
      notes,
      steps,
    };
    try {
      if (id) await savePlan({ ...input, id, sortOrder });
      else await createPlan(input);
      router.back();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!id) return;
    if (!confirmRemove) {
      setConfirmRemove(true);
      return;
    }
    setBusy(true);
    setError('');
    try {
      await removePlan(id);
      router.back();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  if (authReady && user && user.role !== 'admin') {
    return (
      <View style={{ flex: 1, backgroundColor: theme.bg }}>
        <TopBar title="Site plans" />
        <View style={{ padding: 16 }}>
          <ErrorText text="Only an admin can change site plans." />
        </View>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <TopBar title={id ? 'Edit site plan' : 'New job plan'} subtitle="Call 911 stays above GC and OSHA." />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 48 }} keyboardShouldPersistTaps="handled">
        <ErrorText text={error} />
        <TextField label="Name" value={name} onChangeText={setName} />
        {kind === 'job' ? <TextField label="Job number" value={jobNumber} onChangeText={setJobNumber} /> : null}
        <TextField label="Address for 911" value={address} onChangeText={setAddress} multiline />
        <TextField label="Nearest hospital / ER" value={hospital} onChangeText={setHospital} multiline />
        <TextField label="Gate, muster, or other notes" value={notes} onChangeText={setNotes} multiline />
        <TextField label="Example label (blank when this is the real plan)" value={exampleLabel} onChangeText={setExampleLabel} />
        <Button
          label={example ? 'Marked example' : 'Marked as the real plan'}
          tone={example ? 'outline' : 'green'}
          onPress={() => setExample((value) => !value)}
        />
        <Text style={{ fontSize: 22, fontWeight: '900' }}>Order</Text>
        {steps.map((step, index) => (
          <View key={step.id} style={{ backgroundColor: theme.white, borderWidth: 3, borderColor: theme.ink, borderRadius: 14, padding: 12, gap: 8 }}>
            <Text style={{ fontSize: font.body, fontWeight: '800' }}>
              {index + 1}. {stepLabel(step)}
            </Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Button label="Up" tone="outline" flex onPress={() => move(index, -1)} />
              <Button label="Down" tone="outline" flex onPress={() => move(index, 1)} />
              {step.type === 'action' || step.type === 'person' ? (
                <Button
                  label="Remove"
                  tone="outline"
                  flex
                  onPress={() => setSteps((current) => current.filter((item) => item.id !== step.id))}
                />
              ) : null}
            </View>
          </View>
        ))}
        <TextField label="Add a step" value={actionText} onChangeText={setActionText} />
        <Button
          label="Add step"
          tone="outline"
          onPress={() => {
            const text = actionText.trim();
            if (text.length < 2) return;
            setSteps((current) => [...current, { id: `action-${Date.now()}`, type: 'action', text }]);
            setActionText('');
          }}
        />
        <Text style={{ fontSize: 20, fontWeight: '900' }}>Add someone to call</Text>
        <TextField label="Name" value={person.name} onChangeText={(value) => setPerson((current) => ({ ...current, name: value }))} />
        <TextField label="Role" value={person.role} onChangeText={(value) => setPerson((current) => ({ ...current, role: value }))} />
        <TextField label="Phone" value={person.phone} onChangeText={(value) => setPerson((current) => ({ ...current, phone: value }))} keyboardType="phone-pad" />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {PARTIES.map((item) => (
            <Button
              key={item.id}
              label={item.label}
              tone={person.party === item.id ? 'ink' : 'outline'}
              onPress={() => setPerson((current) => ({ ...current, party: item.id }))}
            />
          ))}
        </View>
        <Button
          label="Add this person"
          onPress={() => {
            if (person.name.trim().length < 2 || person.role.trim().length < 2) return;
            setSteps((current) => [
              ...current,
              {
                id: `person-${Date.now()}`,
                type: 'person',
                name: person.name.trim(),
                role: person.role.trim(),
                phone: person.phone.trim(),
                party: person.party,
              },
            ]);
            setPerson({ name: '', role: '', phone: '', party: 'gc' });
          }}
        />
        <Button label={busy ? 'Saving…' : 'Save plan'} disabled={busy} onPress={() => void save()} />
        {id && kind === 'job' ? (
          <Button
            label={confirmRemove ? 'Tap again to remove' : 'Remove this job plan'}
            tone="outline"
            disabled={busy}
            onPress={() => void remove()}
          />
        ) : null}
      </ScrollView>
    </View>
  );
}
