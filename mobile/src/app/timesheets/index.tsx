import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Platform, Pressable, ScrollView, Share, Text, TextInput, View } from 'react-native';
import { Button, ErrorText, TextField, TopBar } from '@/components/ui';
import { api, apiText, errorText } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import {
  currentWeekStart,
  datesInWeek,
  formatDay,
  formatHours,
  formatWeekRange,
  round2,
  shiftWeek,
  summarize,
  validateWeek,
  WEEKDAYS,
  type HoursLine,
  type TimesheetLine,
  type TimesheetWeek,
  type User,
  type WeekStatus,
} from '@/lib/domain';
import { useSites } from '@/lib/sites';
import { theme, type as font } from '@/lib/theme';

type CrewPerson = { id: string; name: string; role: string };

type MineLine = TimesheetLine & { weekStart: string; status: string; foremanName: string };

function lineFrom(entry: TimesheetLine): HoursLine {
  return {
    workerId: entry.workerId,
    workerName: entry.workerName,
    jobNumber: entry.jobNumber,
    jobName: entry.jobName,
    costCode: entry.costCode,
    workDate: entry.workDate,
    regularHours: entry.regularHours,
    overtimeHours: entry.overtimeHours,
    notes: entry.notes,
  };
}

function snapshot(lines: HoursLine[]): string {
  return JSON.stringify(lines);
}

export default function TimesheetsScreen() {
  const { ready, user, token } = useAuth();
  if (!ready) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.bg }}>
        <TopBar title="Timesheets" />
        <Text style={{ padding: 16, fontSize: font.body, fontWeight: '800' }}>Loading…</Text>
      </View>
    );
  }
  if (!user || !token) return <NeedSignIn />;
  if (user.role === 'admin') return <AdminReview token={token} />;
  if (user.role === 'worker' || user.role === 'shop') return <MyHours token={token} name={user.name} />;
  return <ForemanWeek token={token} user={user} />;
}

function NeedSignIn() {
  const router = useRouter();
  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <TopBar title="Timesheets" subtitle="Sign in to enter or review hours." />
      <View style={{ padding: 16 }}>
        <Button label="Sign in" onPress={() => router.push({ pathname: '/sign-in', params: { next: '/timesheets' } })} />
      </View>
    </View>
  );
}

function StatusBadge({ status }: { status: WeekStatus | string }) {
  const color = status === 'approved' ? theme.green : status === 'rejected' ? theme.red : status === 'submitted' ? theme.blue : '#8A5A00';
  return (
    <Text style={{ fontSize: 16, fontWeight: '900', color, textTransform: 'uppercase' }}>{status}</Text>
  );
}

function ForemanWeek({ token, user }: { token: string; user: User }) {
  const { selected, sites } = useSites();
  const [weekStart, setWeekStart] = useState(currentWeekStart());
  const [lines, setLines] = useState<HoursLine[]>([]);
  const [saved, setSaved] = useState('[]');
  const [status, setStatus] = useState<WeekStatus>('draft');
  const [reviewNote, setReviewNote] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [editing, setEditing] = useState<number | 'new' | null>(null);
  const [pendingWeek, setPendingWeek] = useState<string | null>(null);
  const [crew, setCrew] = useState<CrewPerson[]>([]);
  const dirty = snapshot(lines) !== saved;
  const locked = status === 'submitted' || status === 'approved';
  const totals = summarize(lines);

  function apply(week: TimesheetWeek | null) {
    const next = week?.lines.map(lineFrom) ?? [];
    setLines(next);
    setSaved(snapshot(next));
    setStatus(week?.status ?? 'draft');
    setReviewNote(week?.reviewNote ?? '');
  }

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError('');
      try {
        const data = await api<{ week: TimesheetWeek | null }>(`/api/timesheets/week/${weekStart}`, { token });
        if (!cancelled) apply(data.week);
      } catch (err) {
        if (!cancelled) setError(errorText(err));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [token, weekStart]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const data = await api<{ crew: CrewPerson[] }>('/api/crew', { token });
        if (!cancelled) setCrew(data.crew);
      } catch {
        /* the name field still works */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [token]);

  function changeWeek(next: string) {
    if (snapshot(lines) !== saved) setPendingWeek(next);
    else {
      setEditing(null);
      setWeekStart(next);
    }
  }

  async function persist(action: 'save' | 'submit') {
    const errors = validateWeek(lines, weekStart);
    if (action === 'submit' && lines.length === 0) errors.push('Add hours before submitting the week.');
    if (errors.length) {
      setError(errors.join('\n'));
      return;
    }
    setLoading(true);
    setError('');
    setMessage('');
    try {
      const data = await api<{ week: TimesheetWeek }>(`/api/timesheets/week/${weekStart}`, {
        method: 'PUT',
        token,
        body: { action, lines },
      });
      apply(data.week);
      setEditing(null);
      setMessage(action === 'submit' ? 'Week submitted to the office.' : 'Draft saved.');
    } catch (err) {
      setError(errorText(err));
    } finally {
      setLoading(false);
    }
  }

  const days = datesInWeek(weekStart);
  const freshLine = (): HoursLine => {
    const today = currentWeekStart() === weekStart ? new Date() : null;
    const todayIso = today
      ? `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`
      : days[0];
    return {
      workerId: user.id,
      workerName: user.name,
      jobNumber: selected.jobNumber,
      jobName: selected.name,
      costCode: '',
      workDate: days.includes(todayIso) ? todayIso : days[0],
      regularHours: 8,
      overtimeHours: 0,
      notes: '',
    };
  };

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <TopBar title="Timesheets" subtitle={`${user.name} · foreman`} />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 48 }} keyboardShouldPersistTaps="handled">
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
          <Button label="Prev" tone="outline" flex onPress={() => changeWeek(shiftWeek(weekStart, -1))} />
          <View style={{ flex: 2, alignItems: 'center' }}>
            <Text style={{ fontSize: 18, fontWeight: '900', textAlign: 'center' }}>{formatWeekRange(weekStart)}</Text>
            <StatusBadge status={status} />
          </View>
          <Button label="Next" tone="outline" flex onPress={() => changeWeek(shiftWeek(weekStart, 1))} />
        </View>
        {pendingWeek ? (
          <View style={{ gap: 8 }}>
            <Text style={{ fontSize: font.body, fontWeight: '800' }}>Discard unsaved hours and leave this week?</Text>
            <Button
              label="Discard"
              tone="red"
              onPress={() => {
                setEditing(null);
                setWeekStart(pendingWeek);
                setPendingWeek(null);
              }}
            />
            <Button label="Stay" tone="outline" onPress={() => setPendingWeek(null)} />
          </View>
        ) : null}
        <Text style={{ fontSize: 20, fontWeight: '900' }}>
          Regular {formatHours(totals.regular)} · OT {formatHours(totals.overtime)}
        </Text>
        {reviewNote ? (
          <View style={{ backgroundColor: '#FFF1F2', borderWidth: 3, borderColor: theme.red, borderRadius: 12, padding: 12 }}>
            <Text style={{ fontSize: font.body, fontWeight: '800', color: theme.red }}>Office note: {reviewNote}</Text>
          </View>
        ) : null}
        {dirty ? <Text style={{ fontSize: font.label, fontWeight: '900' }}>UNSAVED CHANGES — tap Save draft.</Text> : null}
        {message ? <Text style={{ fontSize: font.body, fontWeight: '800', color: theme.green }}>{message}</Text> : null}
        <ErrorText text={error} />
        {loading ? <Text style={{ fontSize: font.body, fontWeight: '800' }}>Working…</Text> : null}
        {editing !== null && !locked ? (
          <LineEditor
            initial={editing === 'new' ? freshLine() : lines[editing]}
            others={lines.filter((_, index) => index !== editing)}
            weekStart={weekStart}
            crew={crew}
            sites={sites}
            onCancel={() => setEditing(null)}
            onSave={(line) => {
              setLines((current) => {
                if (editing === 'new') return [...current, line];
                return current.map((item, index) => (index === editing ? line : item));
              });
              setEditing(null);
              setMessage('');
            }}
          />
        ) : (
          <View style={{ gap: 10 }}>
            {lines.map((line, index) => (
              <View key={`${line.workerName}-${line.jobNumber}-${line.workDate}-${index}`} style={cardStyle}>
                <Text style={{ fontSize: 20, fontWeight: '900' }}>{line.workerName}</Text>
                <Text style={{ fontSize: font.body, fontWeight: '700' }}>
                  {formatDay(line.workDate)} · Job {line.jobNumber}
                  {line.costCode ? ` · Cost ${line.costCode}` : ''}
                </Text>
                <Text style={{ fontSize: font.body, fontWeight: '900' }}>
                  Regular {formatHours(line.regularHours)} · OT {formatHours(line.overtimeHours)}
                </Text>
                {line.notes ? <Text style={{ fontSize: font.label, fontWeight: '700' }}>{line.notes}</Text> : null}
                {!locked ? (
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    <Button label="Edit" tone="outline" flex onPress={() => setEditing(index)} />
                    <Button
                      label="Remove"
                      tone="outline"
                      flex
                      onPress={() => setLines((current) => current.filter((_, item) => item !== index))}
                    />
                  </View>
                ) : null}
              </View>
            ))}
            {!lines.length && !loading ? (
              <Text style={{ fontSize: font.body, fontWeight: '800' }}>No hours on this week yet.</Text>
            ) : null}
            {!locked ? (
              <Button testID="timesheet-add" label="Add hours" onPress={() => setEditing('new')} />
            ) : (
              <Text style={{ fontSize: font.body, fontWeight: '800' }}>
                {status === 'approved' ? 'The office approved this week.' : 'Waiting on the office. Hours are locked.'}
              </Text>
            )}
            {!locked ? (
              <>
                <Button testID="timesheet-save" label="Save draft" tone="outline" disabled={!dirty || loading} onPress={() => void persist('save')} />
                <Button testID="timesheet-submit" label="Submit week" disabled={!lines.length || loading} onPress={() => void persist('submit')} />
              </>
            ) : null}
          </View>
        )}
      </ScrollView>
    </View>
  );
}

function LineEditor({
  initial,
  others,
  weekStart,
  crew,
  sites,
  onSave,
  onCancel,
}: {
  initial: HoursLine;
  others: HoursLine[];
  weekStart: string;
  crew: CrewPerson[];
  sites: { jobNumber: string; name: string }[];
  onSave: (line: HoursLine) => void;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState(initial);
  const [error, setError] = useState('');
  const days = datesInWeek(weekStart);
  const ordered = [...crew].sort((a, b) => a.name.localeCompare(b.name));

  function save() {
    const single = validateWeek([draft], weekStart);
    const duplicate = others.some(
      (line) =>
        line.workerName.trim().toLowerCase() === draft.workerName.trim().toLowerCase() &&
        line.jobNumber.trim().toLowerCase() === draft.jobNumber.trim().toLowerCase() &&
        line.workDate === draft.workDate,
    );
    const dayTotal = others
      .filter(
        (line) =>
          line.workerName.trim().toLowerCase() === draft.workerName.trim().toLowerCase() &&
          line.workDate === draft.workDate,
      )
      .reduce((sum, line) => sum + Number(line.regularHours) + Number(line.overtimeHours), 0);
    const errors = [...single];
    if (duplicate) errors.push(`${draft.workerName} already has hours on job ${draft.jobNumber} for that day.`);
    if (round2(dayTotal + Number(draft.regularHours) + Number(draft.overtimeHours)) > 24) {
      errors.push(`${draft.workerName} would be over 24 hours on ${draft.workDate}.`);
    }
    if (errors.length) {
      setError(errors.join('\n'));
      return;
    }
    onSave({
      ...draft,
      workerName: draft.workerName.trim(),
      jobNumber: draft.jobNumber.trim(),
      costCode: (draft.costCode ?? '').trim(),
      notes: (draft.notes ?? '').trim(),
      regularHours: round2(Number(draft.regularHours)),
      overtimeHours: round2(Number(draft.overtimeHours)),
    });
  }

  return (
    <View style={{ gap: 12 }}>
      <Text style={{ fontSize: 22, fontWeight: '900' }}>Hours</Text>
      <ErrorText text={error} />
      <Text style={{ fontSize: font.label, fontWeight: '900' }}>WORKER</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {ordered.map((person) => (
          <Button
            key={person.id}
            label={person.name}
            tone={draft.workerId === person.id ? 'ink' : 'outline'}
            onPress={() => setDraft({ ...draft, workerId: person.id, workerName: person.name })}
          />
        ))}
      </View>
      <TextField
        label="Name"
        value={draft.workerName}
        onChangeText={(workerName) => setDraft({ ...draft, workerName, workerId: null })}
      />
      <Text style={{ fontSize: font.label, fontWeight: '900' }}>JOB</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {sites.map((site) => (
          <Button
            key={site.jobNumber}
            label={site.jobNumber}
            tone={draft.jobNumber === site.jobNumber ? 'ink' : 'outline'}
            onPress={() => setDraft({ ...draft, jobNumber: site.jobNumber, jobName: site.name })}
          />
        ))}
      </View>
      <TextField label="Job number" value={draft.jobNumber} onChangeText={(jobNumber) => setDraft({ ...draft, jobNumber })} />
      <Text style={{ fontSize: font.label, fontWeight: '900' }}>DAY</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {days.map((day, index) => (
          <Pressable
            key={day}
            accessibilityRole="button"
            onPress={() => setDraft({ ...draft, workDate: day })}
            style={{
              minWidth: 72,
              minHeight: 64,
              padding: 8,
              borderRadius: 12,
              borderWidth: 3,
              borderColor: theme.ink,
              backgroundColor: draft.workDate === day ? theme.ink : theme.white,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Text style={{ color: draft.workDate === day ? theme.white : theme.ink, fontWeight: '900' }}>{WEEKDAYS[index]}</Text>
            <Text style={{ color: draft.workDate === day ? theme.white : theme.ink, fontWeight: '800' }}>{day.slice(8)}</Text>
          </Pressable>
        ))}
      </View>
      <HoursControl label="Regular hours" value={draft.regularHours} presets={[4, 8, 10, 12]} onChange={(regularHours) => setDraft({ ...draft, regularHours })} />
      <HoursControl label="Overtime hours" value={draft.overtimeHours} presets={[0, 2, 4]} onChange={(overtimeHours) => setDraft({ ...draft, overtimeHours })} />
      <TextField label="Cost code (optional)" value={draft.costCode ?? ''} onChangeText={(costCode) => setDraft({ ...draft, costCode })} />
      <TextField label="Notes (optional)" value={draft.notes ?? ''} multiline onChangeText={(notes) => setDraft({ ...draft, notes })} />
      <Button testID="timesheet-save-line" label="Save line" onPress={save} />
      <Button label="Cancel" tone="outline" onPress={onCancel} />
    </View>
  );
}

function HoursControl({
  label,
  value,
  presets,
  onChange,
}: {
  label: string;
  value: number;
  presets: number[];
  onChange: (value: number) => void;
}) {
  const [text, setText] = useState(formatHours(value));
  const [focused, setFocused] = useState(false);
  const shown = focused ? text : formatHours(value);

  function commit(raw: string) {
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) {
      setText(formatHours(value));
      return;
    }
    const next = round2(Math.min(24, Math.max(0, parsed)));
    onChange(next);
    setText(formatHours(next));
  }

  return (
    <View style={{ gap: 8 }}>
      <Text style={{ fontSize: font.label, fontWeight: '900' }}>{label}</Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Decrease ${label}`}
          onPress={() => onChange(round2(Math.max(0, value - 0.5)))}
          style={stepStyle}
        >
          <Text style={stepText}>−</Text>
        </Pressable>
        <TextInput
          testID={label.startsWith('Regular') ? 'hours-regular' : 'hours-overtime'}
          value={shown}
          onChangeText={setText}
          onFocus={() => setFocused(true)}
          onBlur={() => {
            setFocused(false);
            commit(text);
          }}
          keyboardType="decimal-pad"
          style={{
            flex: 1,
            minHeight: 64,
            borderWidth: 3,
            borderColor: theme.ink,
            borderRadius: 12,
            textAlign: 'center',
            fontSize: 28,
            fontWeight: '900',
            color: theme.ink,
            backgroundColor: theme.white,
          }}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Increase ${label}`}
          onPress={() => onChange(round2(Math.min(24, value + 0.5)))}
          style={stepStyle}
        >
          <Text style={stepText}>+</Text>
        </Pressable>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {presets.map((preset) => (
          <Pressable
            key={preset}
            accessibilityRole="button"
            onPress={() => onChange(preset)}
            style={{
              minWidth: 72,
              minHeight: 52,
              borderRadius: 12,
              borderWidth: 3,
              borderColor: theme.ink,
              backgroundColor: value === preset ? theme.ink : theme.white,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Text style={{ color: value === preset ? theme.white : theme.ink, fontWeight: '900', fontSize: 18 }}>
              {formatHours(preset)}
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

function AdminReview({ token }: { token: string }) {
  const [mode, setMode] = useState<'review' | 'week'>('review');
  const [weekStart, setWeekStart] = useState(currentWeekStart());
  const [weeks, setWeeks] = useState<TimesheetWeek[]>([]);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [job, setJob] = useState('');
  const [allWeeks, setAllWeeks] = useState(false);
  const [approvedOnly, setApprovedOnly] = useState(true);
  const [rejectId, setRejectId] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const path = mode === 'review' ? '/api/timesheets?status=submitted' : `/api/timesheets?week=${weekStart}`;
        const data = await api<{ weeks: TimesheetWeek[] }>(path, { token });
        if (!cancelled) setWeeks(data.weeks);
      } catch (err) {
        if (!cancelled) setError(errorText(err));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [mode, weekStart, token]);

  async function review(id: string, decision: 'approved' | 'rejected' | 'reopen', reviewNote = '') {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await api(`/api/timesheets/${id}/review`, {
        method: 'POST',
        token,
        body: { decision, note: reviewNote },
      });
      setRejectId(null);
      setNote('');
      setMessage(decision === 'approved' ? 'Approved.' : decision === 'rejected' ? 'Sent back to the foreman.' : 'Reopened.');
      const path = mode === 'review' ? '/api/timesheets?status=submitted' : `/api/timesheets?week=${weekStart}`;
      const data = await api<{ weeks: TimesheetWeek[] }>(path, { token });
      setWeeks(data.weeks);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  async function exportCsv() {
    setError('');
    try {
      const params = new URLSearchParams();
      if (!allWeeks) params.set('week', weekStart);
      if (job.trim()) params.set('job', job.trim());
      params.set('approvedOnly', approvedOnly ? '1' : '0');
      const text = await apiText(`/api/timesheets/export.csv?${params.toString()}`, token);
      const filename = `mull-iron-timesheets${allWeeks ? '' : `-${weekStart}`}${job.trim() ? `-job-${job.trim()}` : ''}.csv`;
      if (Platform.OS === 'web' && 'document' in globalThis) {
        const doc = globalThis.document;
        const blob = new Blob([text], { type: 'text/csv;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const anchor = doc.createElement('a');
        anchor.href = url;
        anchor.download = filename;
        doc.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
        URL.revokeObjectURL(url);
      } else {
        await Share.share({ message: text, title: filename });
      }
      setMessage('CSV ready.');
    } catch (err) {
      setError(errorText(err));
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <TopBar title="Review hours" subtitle="Admin" />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 48 }} keyboardShouldPersistTaps="handled">
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Button label="Needs review" tone={mode === 'review' ? 'ink' : 'outline'} flex onPress={() => setMode('review')} />
          <Button label="By week" tone={mode === 'week' ? 'ink' : 'outline'} flex onPress={() => setMode('week')} />
        </View>
        {mode === 'week' ? (
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
            <Button label="Prev" tone="outline" flex onPress={() => setWeekStart(shiftWeek(weekStart, -1))} />
            <Text style={{ flex: 2, textAlign: 'center', fontWeight: '900' }}>{formatWeekRange(weekStart)}</Text>
            <Button label="Next" tone="outline" flex onPress={() => setWeekStart(shiftWeek(weekStart, 1))} />
          </View>
        ) : null}
        <View style={cardStyle}>
          <Text style={{ fontSize: 20, fontWeight: '900' }}>Export CSV</Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button label={allWeeks ? 'All weeks' : 'This week'} tone="outline" flex onPress={() => setAllWeeks((value) => !value)} />
            <Button label={approvedOnly ? 'Approved only' : 'All statuses'} tone="outline" flex onPress={() => setApprovedOnly((value) => !value)} />
          </View>
          <TextField label="Job number (optional)" value={job} onChangeText={setJob} />
          <Button label="Download CSV" onPress={() => void exportCsv()} />
        </View>
        {message ? <Text style={{ fontSize: font.body, fontWeight: '800', color: theme.green }}>{message}</Text> : null}
        <ErrorText text={error} />
        {!weeks.length ? <Text style={{ fontSize: font.body, fontWeight: '800' }}>Nothing in this list.</Text> : null}
        {weeks.map((week) => (
          <View key={week.id} style={cardStyle}>
            <Text style={{ fontSize: 20, fontWeight: '900' }}>{week.foremanName}</Text>
            <Text style={{ fontWeight: '800' }}>{formatWeekRange(week.weekStart)}</Text>
            <StatusBadge status={week.status} />
            <Text style={{ fontWeight: '800' }}>
              Regular {formatHours(week.totals.regular)} · OT {formatHours(week.totals.overtime)}
            </Text>
            {week.reviewNote ? <Text style={{ fontWeight: '700' }}>Note: {week.reviewNote}</Text> : null}
            {week.lines.map((line) => (
              <Text key={line.id} style={{ fontSize: 16, fontWeight: '700' }}>
                {formatDay(line.workDate)} · {line.workerName} · Job {line.jobNumber} · {formatHours(line.regularHours)} / OT {formatHours(line.overtimeHours)}
              </Text>
            ))}
            {week.status === 'submitted' ? (
              <View style={{ gap: 8 }}>
                <Button label="Approve" tone="green" disabled={busy} onPress={() => void review(week.id, 'approved', 'Approved.')} />
                {rejectId === week.id ? (
                  <>
                    <TextField label="Reason for rejection" value={note} onChangeText={setNote} multiline />
                    <Button label="Confirm reject" tone="red" disabled={busy} onPress={() => void review(week.id, 'rejected', note)} />
                  </>
                ) : (
                  <Button label="Reject" tone="outline" onPress={() => setRejectId(week.id)} />
                )}
              </View>
            ) : null}
            {week.status === 'approved' || week.status === 'rejected' ? (
              <Button label="Reopen" tone="outline" disabled={busy} onPress={() => void review(week.id, 'reopen')} />
            ) : null}
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

function MyHours({ token, name }: { token: string; name: string }) {
  const [lines, setLines] = useState<MineLine[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const data = await api<{ lines: MineLine[] }>('/api/timesheets/mine', { token });
        if (!cancelled) setLines(data.lines);
      } catch (err) {
        if (!cancelled) setError(errorText(err));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [token]);

  const weeks = new Map<string, MineLine[]>();
  for (const line of lines) {
    const list = weeks.get(line.weekStart) ?? [];
    list.push(line);
    weeks.set(line.weekStart, list);
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <TopBar title="Your hours" subtitle={name} />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 40 }}>
        <Text style={{ fontSize: font.body, fontWeight: '800' }}>
          Your foreman enters hours. This is what the office has for you.
        </Text>
        <ErrorText text={error} />
        {!lines.length ? <Text style={{ fontSize: font.body, fontWeight: '800' }}>No hours yet.</Text> : null}
        {[...weeks.entries()].map(([week, entries]) => (
          <View key={week} style={cardStyle}>
            <Text style={{ fontSize: 20, fontWeight: '900' }}>{formatWeekRange(week)}</Text>
            <StatusBadge status={entries[0].status} />
            <Text style={{ fontWeight: '700' }}>Entered by {entries[0].foremanName}</Text>
            {entries.map((entry) => (
              <Text key={entry.id} style={{ fontSize: 16, fontWeight: '700' }}>
                {formatDay(entry.workDate)} · Job {entry.jobNumber} · {formatHours(entry.regularHours)} / OT {formatHours(entry.overtimeHours)}
              </Text>
            ))}
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

const cardStyle = {
  backgroundColor: theme.white,
  borderWidth: 3,
  borderColor: theme.ink,
  borderRadius: 14,
  padding: 14,
  gap: 8,
} as const;

const stepStyle = {
  width: 64,
  height: 64,
  borderRadius: 12,
  backgroundColor: theme.ink,
  alignItems: 'center' as const,
  justifyContent: 'center' as const,
};

const stepText = { color: theme.white, fontSize: 32, fontWeight: '900' as const };
