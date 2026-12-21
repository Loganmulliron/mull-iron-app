import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { Button, ErrorText, TopBar } from '@/components/ui';
import { api, errorText } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useCompany } from '@/lib/company';
import { downloadExport } from '@/lib/exportFile';
import { localISODate } from '@/lib/domain';
import { theme } from '@/lib/theme';
import { categoryColor, isOverdue, type ScheduleCategory, type ScheduleHoliday, type ScheduleTask } from '../../../../shared/schedule';
import { usePermissions } from '@/lib/permissions';
import { allows } from '../../../../shared/permissions';

type Zoom = 'day' | 'week' | 'month' | 'quarter';

export default function ScheduleScreen() {
  const { token, view } = useAuth();
  const company = useCompany();
  const width = useWindowDimensions().width;
  const desktop = width >= 1024;
  const today = localISODate(new Date());
  const [tasks, setTasks] = useState<ScheduleTask[]>([]);
  const [holidays, setHolidays] = useState<ScheduleHoliday[]>([]);
  const [categories, setCategories] = useState<ScheduleCategory[]>([]);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [zoom, setZoom] = useState<Zoom>('week');
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [contract, setContract] = useState(false);
  const [pm, setPm] = useState('');
  const [job, setJob] = useState('');
  const [category, setCategory] = useState('');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<ScheduleTask | null>(null);
  const [holidayOpen, setHolidayOpen] = useState(false);
  const [holidayDraft, setHolidayDraft] = useState('');
  const [preview, setPreview] = useState('');
  const [pendingFile, setPendingFile] = useState('');
  const [error, setError] = useState('');
  const permissions = usePermissions();
  const editable = allows(permissions.schedule, 'edit');

  async function reload() {
    if (!token) return;
    const data = await api<{ tasks: ScheduleTask[]; holidays: ScheduleHoliday[]; categories: ScheduleCategory[] }>('/api/schedule', { token });
    setTasks(data.tasks);
    setHolidays(data.holidays);
    setCategories(data.categories);
  }

  useEffect(() => {
    if (!token || !view || !allows(permissions.schedule, 'view')) return;
    void reload().catch((err) => setError(errorText(err)));
  }, [token, view]);

  const visible = useMemo(() => tasks.filter((task) => {
    if (job && task.jobNumber !== job) return false;
    if (pm && task.assignedTo !== pm) return false;
    if (category && task.category !== category) return false;
    if (query && !`${task.task} ${task.jobNumber} ${task.assignedTo}`.toLowerCase().includes(query.trim().toLowerCase())) return false;
    if (overdueOnly && task.level === 2 && !isOverdue(task, today)) return false;
    if (task.level === 2 && collapsed[task.jobNumber]) return false;
    return true;
  }), [tasks, job, pm, category, query, overdueOnly, collapsed, today]);

  const span = useMemo(() => {
    const dates = visible.flatMap((task) => [task.startDate, task.endDate]).filter(Boolean).sort();
    return { start: dates[0] ?? today, end: dates.at(-1) ?? today };
  }, [visible, today]);

  if (!view || !allows(permissions.schedule, 'view')) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.bg }}>
        <TopBar title="Schedule" />
        <Text style={{ padding: 16 }}>You do not have access to the schedule.</Text>
      </View>
    );
  }

  async function patch(task: ScheduleTask, body: Partial<ScheduleTask>) {
    if (!token || !editable) return;
    try {
      const data = await api<{ tasks: ScheduleTask[] }>(`/api/schedule/tasks/${task.id}`, { method: 'PATCH', token, body });
      setTasks(data.tasks);
      setSelected(data.tasks.find((item) => item.id === task.id) ?? null);
    } catch (err) {
      setError(errorText(err));
    }
  }

  async function add(level: 1 | 2) {
    if (!token) return;
    const jobNumber = job || tasks.find((task) => task.level === 1)?.jobNumber || '';
    const data = await api<{ tasks: ScheduleTask[] }>('/api/schedule/tasks', { method: 'POST', token, body: { level, jobNumber, task: level === 1 ? `${jobNumber} New job` : 'New task', startDate: today, workDays: 3, category: 'Shop' } });
    setTasks(data.tasks);
  }

  async function exportFile(format: 'xlsx' | 'pdf') {
    if (!token) return;
    const file = await api<{ filename: string; contentType: string; base64: string }>(`/api/schedule/export?format=${format}`, { token });
    downloadExport(file);
  }

  function pickImport() {
    if (!token || typeof document === 'undefined') return;
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.xlsx';
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) return;
      void file.arrayBuffer().then(async (buffer) => {
        const bytes = new Uint8Array(buffer);
        let binary = '';
        bytes.forEach((byte) => { binary += String.fromCharCode(byte); });
        const xlsxBase64 = btoa(binary);
        const data = await api<{ preview: { jobs: number; tasks: number; holidays: number } }>('/api/schedule/import', { method: 'POST', token, body: { xlsxBase64, preview: true } });
        setPendingFile(xlsxBase64);
        setPreview(`${data.preview.jobs} jobs, ${data.preview.tasks} tasks, ${data.preview.holidays} holidays`);
      }).catch((err) => setError(errorText(err)));
    };
    input.click();
  }

  const jobs = [...new Set(tasks.map((task) => task.jobNumber))];
  const pms = [...new Set(tasks.map((task) => task.assignedTo).filter(Boolean))];
  const dayWidth = zoom === 'day' ? 28 : zoom === 'week' ? 16 : zoom === 'month' ? 8 : 4;
  const days = Math.max(1, Math.round((new Date(span.end).getTime() - new Date(span.start).getTime()) / 86400000) + 1);

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <TopBar title="Schedule" subtitle={editable ? 'Job schedule' : 'Read only'} />
      <ScrollView testID="schedule-page" contentContainerStyle={{ padding: 12, gap: 10, paddingBottom: 40 }}>
        <ErrorText text={error} />
        <TextInput testID="schedule-search" value={query} onChangeText={setQuery} placeholder="Search task, job, PM" placeholderTextColor={theme.muted} style={field} />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {(['day', 'week', 'month', 'quarter'] as Zoom[]).map((item) => <Chip key={item} testID={`schedule-zoom-${item}`} label={item === 'day' ? 'Daily' : item === 'week' ? 'Weekly' : item === 'month' ? 'Monthly' : 'Quarterly'} active={zoom === item} onPress={() => setZoom(item)} />)}
          <Chip testID="schedule-overdue" label={overdueOnly ? 'Show Overdue: on' : 'Show Overdue'} active={overdueOnly} onPress={() => setOverdueOnly((value) => !value)} />
          <Chip testID="schedule-contract" label={contract ? 'Display Contract: on' : 'Display Contract'} active={contract} onPress={() => setContract((value) => !value)} />
          {jobs.map((item) => <Chip key={item} label={item} active={job === item} onPress={() => setJob(job === item ? '' : item)} />)}
          {pms.map((item) => <Chip key={item} label={item} active={pm === item} onPress={() => setPm(pm === item ? '' : item)} />)}
          {categories.map((item) => <Chip key={item.id} label={item.label} active={category === item.label} onPress={() => setCategory(category === item.label ? '' : item.label)} />)}
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {editable ? <Button testID="schedule-add-job" label="+ Add Job" onPress={() => void add(1)} /> : null}
          {editable ? <Button testID="schedule-add-task" label="+ Add Task" onPress={() => void add(2)} /> : null}
          <Button testID="schedule-holidays" label="Holidays" tone="outline" onPress={() => setHolidayOpen((value) => !value)} />
          <Button label="Export Excel" tone="outline" onPress={() => void exportFile('xlsx')} />
          <Button label="Export PDF" tone="outline" onPress={() => void exportFile('pdf')} />
          {editable ? <Button testID="schedule-import" label="Import Excel" tone="outline" onPress={pickImport} /> : null}
        </View>
        {preview ? (
          <View testID="schedule-import-preview" style={{ backgroundColor: theme.white, padding: 12, borderRadius: 12, gap: 8 }}>
            <Text>Preview: {preview}</Text>
            <Button label="Confirm import" onPress={() => {
              if (!token) return;
              void api<{ tasks: ScheduleTask[]; holidays: ScheduleHoliday[] }>('/api/schedule/import', { method: 'POST', token, body: { xlsxBase64: pendingFile } }).then((data) => {
                setTasks(data.tasks);
                setHolidays(data.holidays);
                setPreview('');
              }).catch((err) => setError(errorText(err)));
            }} />
          </View>
        ) : null}
        {holidayOpen ? (
          <View testID="schedule-holiday-modal" style={{ backgroundColor: theme.white, padding: 12, borderRadius: 12, gap: 6 }}>
            <Text style={{ fontWeight: '800' }}>Holidays</Text>
            {holidays.map((item) => <Text key={item.date}>{item.date} · {item.name}</Text>)}
            {editable ? (
              <>
                <TextInput value={holidayDraft} onChangeText={setHolidayDraft} placeholder="YYYY-MM-DD Holiday name" placeholderTextColor={theme.muted} style={field} />
                <Button label="Add holiday" onPress={() => {
                  const [date, ...name] = holidayDraft.trim().split(' ');
                  if (!token || !date) return;
                  void api<{ holidays: ScheduleHoliday[]; tasks: ScheduleTask[] }>('/api/schedule/holidays', { method: 'PUT', token, body: { holidays: [...holidays, { date, name: name.join(' ') || 'Holiday' }] } }).then((data) => {
                    setHolidays(data.holidays);
                    setTasks(data.tasks);
                    setHolidayDraft('');
                  });
                }} />
              </>
            ) : null}
          </View>
        ) : null}
        {desktop ? (
          <View testID="schedule-gantt" style={{ flexDirection: 'row', borderWidth: 1, borderColor: theme.line, backgroundColor: theme.white }}>
            <View style={{ width: 520 }}>
              <View style={{ flexDirection: 'row', backgroundColor: theme.brandLight, paddingVertical: 6 }}>
                {['WBS', 'Task', 'Tons', 'PM', 'Start', 'Days', 'End', '%'].map((label) => <Text key={label} style={{ width: label === 'Task' ? 150 : 52, fontWeight: '800', fontSize: 12 }}>{label}</Text>)}
              </View>
              {visible.map((task) => (
                <Pressable key={task.id} testID={`schedule-row-${task.wbs}`} onPress={() => task.level === 1 ? setCollapsed((current) => ({ ...current, [task.jobNumber]: !current[task.jobNumber] })) : setSelected(task)} style={{ flexDirection: 'row', paddingVertical: 6, backgroundColor: task.level === 1 ? theme.brandLight : theme.white, borderBottomWidth: 1, borderColor: theme.line }}>
                  <Text style={{ width: 52, fontWeight: task.level === 1 ? '800' : '600' }}>{task.wbs}</Text>
                  <Text style={{ width: 150 }} numberOfLines={1}>{task.task}</Text>
                  <Text style={{ width: 52 }}>{task.tons ?? ''}</Text>
                  <Text style={{ width: 52 }} numberOfLines={1}>{task.assignedTo.split(' ')[0]}</Text>
                  <Text style={{ width: 52, fontSize: 11 }}>{task.startDate.slice(5)}</Text>
                  <Text style={{ width: 52 }}>{task.workDays}</Text>
                  <Text style={{ width: 52, fontSize: 11, color: isOverdue(task, today) ? theme.red : theme.ink }}>{task.endDate.slice(5)}</Text>
                  <Text style={{ width: 52 }}>{task.percentDone}</Text>
                </Pressable>
              ))}
            </View>
            <ScrollView horizontal>
              <View style={{ width: days * dayWidth }}>
                <View style={{ height: 28, backgroundColor: theme.brandLight }}>
                  <Text style={{ fontSize: 11, padding: 6 }}>{span.start} – {span.end}</Text>
                </View>
                {visible.map((task) => {
                  const left = Math.max(0, Math.round((new Date(task.startDate).getTime() - new Date(span.start).getTime()) / 86400000)) * dayWidth;
                  const bar = Math.max(dayWidth, Math.round((new Date(task.endDate).getTime() - new Date(task.startDate).getTime()) / 86400000) + 1) * dayWidth;
                  const todayLeft = Math.round((new Date(today).getTime() - new Date(span.start).getTime()) / 86400000) * dayWidth;
                  return (
                    <View key={task.id} style={{ height: 33, borderBottomWidth: 1, borderColor: theme.line }}>
                      <View style={{ position: 'absolute', left: todayLeft, top: 0, bottom: 0, width: 2, backgroundColor: theme.red }} />
                      <View style={{ position: 'absolute', left, top: 8, width: bar, height: 16, backgroundColor: categoryColor(task.category, categories), borderRadius: 4, borderWidth: isOverdue(task, today) ? 2 : 0, borderColor: theme.red }}>
                        <View style={{ width: `${task.percentDone}%`, height: 16, backgroundColor: 'rgba(255,255,255,0.35)' }} />
                      </View>
                      {contract && task.contractStart ? <View style={{ position: 'absolute', left: Math.max(0, Math.round((new Date(task.contractStart).getTime() - new Date(span.start).getTime()) / 86400000)) * dayWidth, top: 4, width: 2, height: 24, backgroundColor: theme.ink }} /> : null}
                    </View>
                  );
                })}
              </View>
            </ScrollView>
          </View>
        ) : visible.filter((task) => task.level === 1 || !collapsed[task.jobNumber]).map((task) => (
          <Pressable key={task.id} onPress={() => task.level === 1 ? setCollapsed((current) => ({ ...current, [task.jobNumber]: !current[task.jobNumber] })) : setSelected(task)} style={{ backgroundColor: theme.white, borderRadius: 12, padding: 12, borderWidth: 1, borderColor: isOverdue(task, today) ? theme.red : theme.line, gap: 4 }}>
            <Text style={{ fontWeight: '800' }}>{task.wbs} · {task.task}</Text>
            <Text style={{ color: categoryColor(task.category, categories), fontWeight: '700' }}>{task.category}</Text>
            <Text>{task.startDate} → {task.endDate} · {task.percentDone}%</Text>
            <View style={{ height: 8, backgroundColor: theme.line, borderRadius: 4 }}>
              <View style={{ width: `${task.percentDone}%`, height: 8, backgroundColor: categoryColor(task.category, categories), borderRadius: 4 }} />
            </View>
          </Pressable>
        ))}
        {selected && editable ? (
          <View testID="schedule-edit" style={{ backgroundColor: theme.white, padding: 12, borderRadius: 12, gap: 6 }}>
            <Text style={{ fontWeight: '800' }}>{selected.task}</Text>
            <TextInput defaultValue={String(selected.percentDone)} keyboardType="number-pad" onEndEditing={(event) => void patch(selected, { percentDone: Number(event.nativeEvent.text) })} style={field} />
            <TextInput defaultValue={selected.startDate} onEndEditing={(event) => void patch(selected, { startDate: event.nativeEvent.text })} style={field} />
            <TextInput defaultValue={String(selected.workDays)} keyboardType="number-pad" onEndEditing={(event) => void patch(selected, { workDays: Number(event.nativeEvent.text) })} style={field} />
            <TextInput defaultValue={selected.predecessors} onEndEditing={(event) => void patch(selected, { predecessors: event.nativeEvent.text })} style={field} />
            <TextInput defaultValue={selected.assignedTo} onEndEditing={(event) => void patch(selected, { assignedTo: event.nativeEvent.text })} style={field} />
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {categories.map((item) => <Chip key={item.id} label={item.label} active={selected.category === item.label} onPress={() => void patch(selected, { category: item.label })} />)}
            </View>
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}

const field = { height: 40, borderWidth: 1, borderColor: theme.line, borderRadius: 8, paddingHorizontal: 10, backgroundColor: theme.white } as const;

function Chip({ label, onPress, active, testID }: { label: string; onPress: () => void; active?: boolean; testID?: string }) {
  return (
    <Pressable testID={testID} onPress={onPress} style={{ borderWidth: 1, borderColor: theme.line, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 6, backgroundColor: active ? theme.blue : theme.white }}>
      <Text style={{ color: active ? theme.white : theme.ink, fontWeight: '700', fontSize: 12 }}>{label}</Text>
    </Pressable>
  );
}
