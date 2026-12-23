import { useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Image, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { useDesktop } from '@/components/DesktopShell';
import { Button, ErrorText, TextField, TopBar } from '@/components/ui';
import { downloadExport, emailExport } from '@/lib/exportFile';
import { api, errorText } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { localISODate } from '@/lib/domain';
import { usePlans } from '@/lib/plans';
import { theme, type as font } from '@/lib/theme';
import { canCloseNcrs } from '../../../../shared/desktop';
import { OCCURRED_IN_OPTIONS, type Nonconformance } from '../../../../shared/nonconformance';

export default function NonconformancesScreen() {
  const desktop = useDesktop();
  const { ready, user, token, view } = useAuth();
  if (!ready) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.bg }}>
        <TopBar title="Nonconformances" />
        <Text style={{ padding: 16, fontSize: font.body, fontWeight: '800' }}>Loading…</Text>
      </View>
    );
  }
  if (!user || !token) return <NeedSignIn />;
  return <Logbook token={token} name={user.name} table={desktop && !!view && canCloseNcrs(view)} canClose={!!view && canCloseNcrs(view)} />;
}

function NeedSignIn() {
  const router = useRouter();
  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <TopBar title="Nonconformances" subtitle="Sign in to log a problem on a job." />
      <View style={{ padding: 16 }}>
        <Button label="Sign in" onPress={() => router.push({ pathname: '/sign-in', params: { next: '/nonconformances' } })} />
      </View>
    </View>
  );
}

function Chip({ label, active, onPress, testID }: { label: string; active: boolean; onPress: () => void; testID?: string }) {
  return (
    <Pressable testID={testID} onPress={onPress} style={{ paddingHorizontal: 10, paddingVertical: 8, borderRadius: 8, backgroundColor: active ? theme.blue : theme.white, borderWidth: 1, borderColor: active ? theme.blue : theme.line }}>
      <Text style={{ color: active ? theme.white : theme.ink, fontWeight: '700', fontSize: 13 }}>{label}</Text>
    </Pressable>
  );
}

function Logbook({ token, name, table, canClose }: { token: string; name: string; table: boolean; canClose: boolean }) {
  const { plans } = usePlans();
  const jobs = plans.filter((plan) => plan.kind === 'job' || plan.kind === 'shop');
  const [jobNumber, setJobNumber] = useState(jobs[0]?.jobNumber ?? '');
  const [description, setDescription] = useState('');
  const [reportedBy, setReportedBy] = useState(name);
  const [reportedAt, setReportedAt] = useState(localISODate(new Date()));
  const [photoDataUrl, setPhotoDataUrl] = useState<string | null>(null);
  const [occurredIn, setOccurredIn] = useState('');
  const [correctiveAction, setCorrectiveAction] = useState('');
  const [improvementNote, setImprovementNote] = useState('');
  const [items, setItems] = useState<Nonconformance[]>([]);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const [whereFilter, setWhereFilter] = useState('All');
  const [editing, setEditing] = useState<string | null>(null);
  const [editCorrective, setEditCorrective] = useState('');
  const [editImprove, setEditImprove] = useState('');
  const [editWhere, setEditWhere] = useState('');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const data = await api<{ nonconformances: Nonconformance[] }>('/api/nonconformances', { token });
        if (!cancelled) setItems(data.nonconformances);
      } catch (err) {
        if (!cancelled) setError(errorText(err));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [token]);

  const selected = jobs.find((job) => job.jobNumber === jobNumber) ?? jobs[0];
  const visible = useMemo(() => items.filter((item) => whereFilter === 'All' || item.occurredIn === whereFilter), [items, whereFilter]);

  async function submit() {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const data = await api<{ nonconformance: Nonconformance }>('/api/nonconformances', {
        method: 'POST',
        token,
        body: {
          jobNumber: selected?.jobNumber ?? jobNumber,
          jobName: selected?.name ?? '',
          description,
          reportedBy,
          reportedAt,
          photoDataUrl,
          occurredIn,
          correctiveAction,
          improvementNote,
        },
      });
      setItems((current) => [data.nonconformance, ...current]);
      setDescription('');
      setPhotoDataUrl(null);
      setOccurredIn('');
      setCorrectiveAction('');
      setImprovementNote('');
      setMessage('Saved. The project manager is not notified yet.');
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  async function saveEdit(item: Nonconformance, close: boolean) {
    setBusy(true);
    setError('');
    try {
      const data = await api<{ nonconformance: Nonconformance }>(`/api/nonconformances/${item.id}`, {
        method: 'PATCH',
        token,
        body: {
          occurredIn: editWhere || item.occurredIn,
          correctiveAction: editCorrective,
          improvementNote: editImprove,
          closed: close,
        },
      });
      setItems((current) => current.map((row) => (row.id === item.id ? data.nonconformance : row)));
      setEditing(null);
      setMessage(close ? 'Closed.' : 'Updated.');
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  function startEdit(item: Nonconformance) {
    setEditing(item.id);
    setEditCorrective(item.correctiveAction ?? '');
    setEditImprove(item.improvementNote ?? '');
    setEditWhere(item.occurredIn ?? '');
  }

  function pickPhoto() {
    if (Platform.OS !== 'web' || !('document' in globalThis)) {
      setError('Adding a photo works in the browser demo. The phone camera comes later.');
      return;
    }
    const doc = globalThis.document;
    const input = doc.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        const img = new globalThis.Image();
        img.onload = () => {
          const max = 800;
          const scale = Math.min(1, max / Math.max(img.width, img.height));
          const canvas = doc.createElement('canvas');
          canvas.width = Math.max(1, Math.round(img.width * scale));
          canvas.height = Math.max(1, Math.round(img.height * scale));
          const ctx = canvas.getContext('2d');
          if (!ctx) return;
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          setPhotoDataUrl(canvas.toDataURL('image/jpeg', 0.7));
          setError('');
        };
        img.src = String(reader.result);
      };
      reader.readAsDataURL(file);
    };
    input.click();
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <TopBar title="Nonconformances" subtitle="Field, shop, and foreman" />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 48 }} keyboardShouldPersistTaps="handled">
        <View style={{ backgroundColor: theme.brandLight, borderWidth: 1, borderColor: theme.line, borderRadius: 14, padding: 14, gap: 6 }}>
          <Text style={{ fontSize: font.body, fontWeight: '900', color: theme.ink }}>Notify the project manager — coming later</Text>
          <Text style={{ fontSize: font.label, fontWeight: '700', color: theme.text }}>
            Email to the job's project manager, and a PM view in the app, are not built yet. Nothing is sent.
          </Text>
        </View>
        <Text style={{ fontSize: font.label, fontWeight: '800' }}>Where it occurred</Text>
        <View testID="ncr-filter" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {['All', ...OCCURRED_IN_OPTIONS].map((option) => (
            <Chip key={option} testID={`ncr-filter-${option}`} label={option} active={whereFilter === option} onPress={() => setWhereFilter(option)} />
          ))}
        </View>
        {table ? (
          <View testID="ncr-table" style={{ gap: 8 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text style={{ fontSize: 22, fontWeight: '800' }}>Open nonconformances</Text>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Button label="Export PDF" tone="outline" onPress={() => void emailExport(token, 'ncr', 'pdf').then((file) => { if (file.base64) downloadExport(file); setNote(file.message ?? 'Sent'); })} />
                <Button label="Export Excel" tone="outline" onPress={() => void emailExport(token, 'ncr', 'xlsx').then((file) => { if (file.base64) downloadExport(file); setNote(file.message ?? 'Sent'); })} />
              </View>
            </View>
            {visible.filter((item) => !item.closedAt).map((item) => {
              const on = picked.includes(item.id);
              return (
                <Pressable key={item.id} onPress={() => setPicked((current) => on ? current.filter((id) => id !== item.id) : [...current, item.id])} style={{ flexDirection: 'row', gap: 8, paddingVertical: 6 }}>
                  <Text style={{ fontWeight: '800' }}>{on ? '☑' : '☐'}</Text>
                  <Text style={{ flex: 1 }}>{item.jobNumber} · {item.occurredIn || '—'} · {item.reportedAt} · {item.description}</Text>
                </Pressable>
              );
            })}
            <Button label="Close selected" onPress={() => void api<{ closed: number }>('/api/nonconformances/close', { method: 'POST', token, body: { ids: picked } }).then(async () => {
              const data = await api<{ nonconformances: Nonconformance[] }>('/api/nonconformances', { token });
              setItems(data.nonconformances);
              setPicked([]);
              setNote('Closed.');
            })} />
            {note ? <Text>{note}</Text> : null}
          </View>
        ) : null}
        <Text style={{ fontSize: 22, fontWeight: '900', color: theme.ink }}>Log one</Text>
        <Text style={{ fontSize: font.label, fontWeight: '800' }}>Job</Text>
        <View style={{ gap: 8 }}>
          {jobs.map((job) => {
            const active = job.jobNumber === (selected?.jobNumber ?? '');
            return (
              <Pressable
                key={job.id}
                testID={`nc-job-${job.jobNumber || job.id}`}
                accessibilityRole="button"
                onPress={() => setJobNumber(job.jobNumber)}
                style={{
                  minHeight: 56,
                  borderWidth: 1,
                  borderColor: active ? theme.blue : theme.line,
                  borderRadius: 14,
                  backgroundColor: active ? theme.blue : theme.white,
                  paddingHorizontal: 14,
                  justifyContent: 'center',
                }}
              >
                <Text style={{ color: active ? theme.white : theme.ink, fontSize: 18, fontWeight: '700' }}>
                  {job.kind === 'shop' ? 'Shop' : `Job ${job.jobNumber}`}
                </Text>
                <Text style={{ color: active ? theme.white : theme.ink, fontSize: 16, fontWeight: '700' }}>{job.name}</Text>
              </Pressable>
            );
          })}
        </View>
        <Text style={{ fontSize: font.label, fontWeight: '800' }}>Where it occurred</Text>
        <View testID="ncr-where" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {OCCURRED_IN_OPTIONS.map((option) => (
            <Chip key={option} testID={`ncr-where-${option}`} label={option} active={occurredIn === option} onPress={() => setOccurredIn(option)} />
          ))}
        </View>
        <TextField label="What is wrong" value={description} onChangeText={setDescription} multiline />
        <TextField testID="ncr-corrective" label="How it was corrected" value={correctiveAction} onChangeText={setCorrectiveAction} multiline />
        <Text style={{ fontSize: 18, fontWeight: '900', color: theme.ink }}>How can we improve</Text>
        <TextField testID="ncr-improve" label="Preventive steps or lessons learned" value={improvementNote} onChangeText={setImprovementNote} multiline />
        <TextField label="Who reported it" value={reportedBy} onChangeText={setReportedBy} />
        <TextField label="Date (YYYY-MM-DD)" value={reportedAt} onChangeText={setReportedAt} />
        <Button label={photoDataUrl ? 'Photo added — tap to replace' : 'Add a photo (optional)'} tone="outline" onPress={pickPhoto} />
        {photoDataUrl ? (
          <Image source={{ uri: photoDataUrl }} style={{ width: '100%', height: 180, borderRadius: 12 }} resizeMode="cover" />
        ) : null}
        <ErrorText text={error} />
        {message ? <Text style={{ fontSize: font.body, fontWeight: '800', color: theme.green }}>{message}</Text> : null}
        <Button testID="nc-save" label={busy ? 'Saving…' : 'Save nonconformance'} disabled={busy} onPress={() => void submit()} />
        <Text style={{ fontSize: 22, fontWeight: '900', color: theme.ink }}>Submitted</Text>
        {!visible.length ? <Text style={{ fontSize: font.body, fontWeight: '800' }}>None yet.</Text> : null}
        {visible.map((item) => (
          <View
            key={item.id}
            testID={`ncr-card-${item.id}`}
            style={{ backgroundColor: theme.white, borderWidth: 1, borderColor: theme.line, borderRadius: 14, padding: 14, gap: 6 }}
          >
            <Text style={{ fontSize: 20, fontWeight: '900' }}>
              {item.jobNumber === 'SHOP' || item.jobName === 'Shop' ? 'Shop' : `Job ${item.jobNumber}`}
              {item.jobName ? ` · ${item.jobName}` : ''}
            </Text>
            {item.occurredIn ? (
              <View testID={`ncr-badge-${item.id}`} style={{ alignSelf: 'flex-start', backgroundColor: theme.brandLight, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4 }}>
                <Text style={{ fontWeight: '800', fontSize: 12 }}>{item.occurredIn}</Text>
              </View>
            ) : null}
            <Text style={{ fontSize: font.body, fontWeight: '700' }}>{item.description}</Text>
            {item.correctiveAction ? <Text style={{ fontSize: font.label, fontWeight: '700' }}>How it was corrected: {item.correctiveAction}</Text> : null}
            {item.improvementNote ? (
              <View style={{ gap: 2 }}>
                <Text style={{ fontSize: font.label, fontWeight: '900' }}>How can we improve</Text>
                <Text style={{ fontSize: font.label, fontWeight: '700' }}>{item.improvementNote}</Text>
              </View>
            ) : null}
            <Text style={{ fontSize: font.label, fontWeight: '800' }}>
              {item.reportedBy} · {item.reportedAt}{item.closedAt ? ' · Closed' : ''}
            </Text>
            {item.photoDataUrl ? (
              <Image source={{ uri: item.photoDataUrl }} style={{ width: '100%', height: 160, borderRadius: 12 }} resizeMode="cover" />
            ) : null}
            {!item.closedAt ? (
              editing === item.id ? (
                <View style={{ gap: 8 }}>
                  <Text style={{ fontSize: font.label, fontWeight: '800' }}>Where it occurred</Text>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                    {OCCURRED_IN_OPTIONS.map((option) => (
                      <Chip key={option} label={option} active={editWhere === option} onPress={() => setEditWhere(option)} />
                    ))}
                  </View>
                  <TextField label="How it was corrected" value={editCorrective} onChangeText={setEditCorrective} multiline />
                  <Text style={{ fontSize: 16, fontWeight: '900' }}>How can we improve</Text>
                  <TextField label="Preventive steps or lessons learned" value={editImprove} onChangeText={setEditImprove} multiline />
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                    <Button testID={`ncr-update-${item.id}`} label="Save update" onPress={() => void saveEdit(item, false)} disabled={busy} />
                    {canClose ? <Button testID={`ncr-close-${item.id}`} label="Close" tone="outline" onPress={() => void saveEdit(item, true)} disabled={busy} /> : null}
                  </View>
                </View>
              ) : (
                <Button testID={`ncr-edit-${item.id}`} label="Update or close" tone="outline" onPress={() => startEdit(item)} />
              )
            ) : null}
            <Text style={{ fontSize: font.label, fontWeight: '900', color: theme.ink }}>Notify PM — coming later</Text>
          </View>
        ))}
      </ScrollView>
    </View>
  );
}
