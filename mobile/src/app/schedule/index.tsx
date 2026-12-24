import { createElement, memo, useEffect, useMemo, useRef, useState } from 'react';
import { Modal, Platform, Pressable, ScrollView, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { Button, ErrorText, TopBar } from '@/components/ui';
import { api, errorText } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { downloadExport } from '@/lib/exportFile';
import { localISODate } from '@/lib/domain';
import { theme } from '@/lib/theme';
import {
  barColor,
  activeScheduleRows,
  canonicalCategory,
  categoryCode,
  categoryColor,
  formatDateRange,
  formatMonthDay,
  formatShortDate,
  ganttHeader,
  isMilestone,
  isOverdue,
  isWeekend,
  recalculateSchedule,
  scheduleSpanFromEnd,
  scheduleSpanFromStartDays,
  type ScheduleCategory,
  type ScheduleHoliday,
  type ScheduleTask,
  type ScheduleZoom,
} from '../../../../shared/schedule';
import { usePermissions } from '@/lib/permissions';
import { allows } from '../../../../shared/permissions';

const ROW = 38;
const LEFT = 812;
const CHART_PAD = 180;
const COLS = { grip: 22, fold: 22, wbs: 40, task: 128, color: 52, tons: 40, pm: 72, start: 118, days: 44, end: 118, pct: 32, actions: 92 };
type EditField = 'task' | 'tons' | 'assignedTo' | 'startDate' | 'workDays' | 'endDate' | 'percentDone';

export default function ScheduleScreen() {
  const { token, view } = useAuth();
  const width = useWindowDimensions().width;
  const desktop = width >= 1024;
  const today = localISODate(new Date());
  const [tasks, setTasks] = useState<ScheduleTask[]>([]);
  const [holidays, setHolidays] = useState<ScheduleHoliday[]>([]);
  const [categories, setCategories] = useState<ScheduleCategory[]>([]);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const collapseTouched = useRef(false);
  const [zoom, setZoom] = useState<ScheduleZoom>('week');
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [contract, setContract] = useState(false);
  const [pm, setPm] = useState('');
  const [job, setJob] = useState('');
  const [category, setCategory] = useState('');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<ScheduleTask | null>(null);
  const [draft, setDraft] = useState<Partial<ScheduleTask> & { level: 1 | 2; afterId?: string } | null>(null);
  const [editing, setEditing] = useState<{ id: string; field: EditField; value: string } | null>(null);
  const [confirm, setConfirm] = useState<ScheduleTask | null>(null);
  const [hiddenOpen, setHiddenOpen] = useState(false);
  const [dragId, setDragId] = useState<string | null>(null);
  const [dropId, setDropId] = useState<string | null>(null);
  const [picker, setPicker] = useState<string | null>(null);
  const [holidayOpen, setHolidayOpen] = useState(false);
  const [holidayDraft, setHolidayDraft] = useState('');
  const [preview, setPreview] = useState('');
  const [pendingFile, setPendingFile] = useState('');
  const [error, setError] = useState('');
  const [companyPms, setCompanyPms] = useState<string[]>([]);
  const [extraPms, setExtraPms] = useState<string[]>([]);
  const [pmPicker, setPmPicker] = useState<{ id: string; x: number; y: number } | null>(null);
  const editingRef = useRef(editing);
  editingRef.current = editing;
  function setEditingAndRef(next: { id: string; field: EditField; value: string } | null) {
    editingRef.current = next;
    setEditing(next);
  }
  const permissions = usePermissions();
  const editable = allows(permissions.schedule, 'edit');
  const holidaySet = useMemo(() => new Set(holidays.map((item) => item.date)), [holidays]);

  async function reload() {
    if (!token) return;
    const data = await api<{ tasks: ScheduleTask[]; holidays: ScheduleHoliday[]; categories: ScheduleCategory[]; pms?: string[] }>('/api/schedule', { token });
    setTasks(data.tasks);
    setHolidays(data.holidays);
    setCategories(data.categories);
    setCompanyPms(data.pms ?? []);
    collapseIfHuge(data.tasks);
  }

  function collapseIfHuge(nextTasks: ScheduleTask[]) {
    if (collapseTouched.current) return;
    const rows = activeScheduleRows(nextTasks);
    if (rows.length <= 150) return;
    const next: Record<string, boolean> = {};
    for (const task of rows) {
      if (task.level === 1) next[task.jobNumber] = true;
    }
    setCollapsed(next);
  }

  function setAllCollapsed(value: boolean) {
    collapseTouched.current = true;
    if (!value) {
      setCollapsed({});
      return;
    }
    const next: Record<string, boolean> = {};
    for (const task of tasks) {
      if (task.level === 1) next[task.jobNumber] = true;
    }
    setCollapsed(next);
  }

  useEffect(() => {
    if (!token || !view || !allows(permissions.schedule, 'view')) return;
    void reload().catch((err) => setError(errorText(err)));
  }, [token, view]);

  const dragRef = useRef<string | null>(null);
  const dropRef = useRef<string | null>(null);
  dragRef.current = dragId;
  dropRef.current = dropId;

  useEffect(() => {
    if (!dragId || typeof window === 'undefined') return;
    const move = (event: PointerEvent) => {
      const node = document.elementFromPoint(event.clientX, event.clientY) as HTMLElement | null;
      const row = node?.closest?.('[data-schedule-id]') as HTMLElement | null;
      const id = row?.getAttribute('data-schedule-id') ?? null;
      dropRef.current = id;
      setDropId(id);
    };
    const up = () => {
      const moving = dragRef.current;
      const target = dropRef.current;
      setDragId(null);
      setDropId(null);
      if (moving && target) void reorder(moving, target);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
  }, [dragId]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && editing) setEditing(null);
      if (!selected || !event.altKey) return;
      if (event.key === 'ArrowUp') void moveBy(selected, -1);
      if (event.key === 'ArrowDown') void moveBy(selected, 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [editing, selected, tasks]);

  const active = useMemo(() => activeScheduleRows(tasks), [tasks]);
  const hiddenRows = useMemo(() => tasks.filter((task) => task.hidden || (task.level === 2 && tasks.some((job) => job.level === 1 && job.jobNumber === task.jobNumber && job.hidden))), [tasks]);
  const displayWbs = useMemo(() => {
    const map = new Map<string, string>();
    const jobs = [...new Set(active.map((task) => task.jobNumber))];
    jobs.forEach((jobNumber, jobIndex) => {
      const summary = active.find((task) => task.level === 1 && task.jobNumber === jobNumber);
      if (summary) map.set(summary.id, String(jobIndex + 1));
      active.filter((task) => task.level === 2 && task.jobNumber === jobNumber).forEach((task, index) => map.set(task.id, `${jobIndex + 1}.${index + 1}`));
    });
    return map;
  }, [active]);
  const visible = useMemo(() => {
    const matched = new Set(active.filter((task) => {
      if (task.level !== 2) return false;
      if (job && task.jobNumber !== job) return false;
      if (pm && task.assignedTo !== pm) return false;
      if (category && canonicalCategory(task.category, categories) !== category) return false;
      if (query && !`${task.task} ${task.jobNumber} ${task.assignedTo}`.toLowerCase().includes(query.trim().toLowerCase())) return false;
      if (overdueOnly && !isOverdue(task, today)) return false;
      return true;
    }).map((task) => task.jobNumber));
    return active.filter((task) => {
      if (job && task.jobNumber !== job) return false;
      if (pm && task.level === 2 && task.assignedTo !== pm) return false;
      if (task.level === 1) return matched.has(task.jobNumber) || (!category && !overdueOnly && !query && !pm);
      if (category && canonicalCategory(task.category, categories) !== category) return false;
      if (query && !`${task.task} ${task.jobNumber} ${task.assignedTo}`.toLowerCase().includes(query.trim().toLowerCase())) return false;
      if (overdueOnly && !isOverdue(task, today)) return false;
      if (!job && !pm && !category && !query && !overdueOnly && collapsed[task.jobNumber]) return false;
      return true;
    });
  }, [active, job, pm, category, query, overdueOnly, collapsed, today, categories]);

  const span = useMemo(() => {
    const dates = visible.flatMap((task) => [task.startDate, task.endDate, contract ? task.contractStart : '', contract ? task.contractEnd : '']).filter(Boolean).sort();
    return { start: dates[0] ?? today, end: dates.at(-1) ?? today };
  }, [visible, today, contract]);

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
    const updated = tasks.map((item) => item.id === task.id ? { ...item, ...body, id: item.id, jobNumber: item.jobNumber, level: item.level } : item);
    const preview = recalculateSchedule(updated, holidays, body.startDate || body.workDays != null || body.endDate ? [task.id] : []);
    if (preview.ok) setTasks(preview.tasks);
    try {
      const data = await api<{ tasks: ScheduleTask[] }>(`/api/schedule/tasks/${task.id}`, { method: 'PATCH', token, body });
      setTasks(data.tasks);
      setSelected(data.tasks.find((item) => item.id === task.id) ?? null);
      setPicker(null);
      setPmPicker(null);
    } catch (err) {
      setError(errorText(err));
      void reload().catch(() => undefined);
    }
  }

  async function add(level: 1 | 2, jobNumber?: string, afterId?: string) {
    if (!token) return;
    const targetJob = jobNumber || job || tasks.find((task) => task.level === 1)?.jobNumber || '';
    const data = await api<{ tasks: ScheduleTask[] }>('/api/schedule/tasks', { method: 'POST', token, body: { level, jobNumber: targetJob, afterId, task: level === 1 ? `${targetJob} New job` : 'New task', startDate: today, workDays: 3, category: 'Shop' } });
    setTasks(data.tasks);
  }

  async function hideRow(task: ScheduleTask, hidden: boolean) {
    if (!token || !editable) return;
    try {
      const data = await api<{ tasks: ScheduleTask[] }>(`/api/schedule/tasks/${task.id}/hidden`, { method: 'POST', token, body: { hidden } });
      setTasks(data.tasks);
    } catch (err) {
      setError(errorText(err));
    }
  }

  async function remove(task: ScheduleTask) {
    if (!token || !editable) return;
    try {
      const data = await api<{ tasks: ScheduleTask[] }>(`/api/schedule/tasks/${task.id}`, { method: 'DELETE', token });
      setTasks(data.tasks);
      setConfirm(null);
      setSelected(null);
      setDraft(null);
    } catch (err) {
      setError(errorText(err));
    }
  }

  async function reorder(movingId: string, targetId: string) {
    if (!token || !editable || movingId === targetId) return;
    try {
      const data = await api<{ tasks: ScheduleTask[] }>('/api/schedule/reorder', { method: 'POST', token, body: { movingId, targetId } });
      setTasks(data.tasks);
    } catch (err) {
      setError(errorText(err));
    }
  }

  async function moveBy(task: ScheduleTask, delta: number) {
    const rows = tasks.filter((item) => task.level === 1 ? item.level === 1 : item.jobNumber === task.jobNumber && item.level === 2);
    const index = rows.findIndex((item) => item.id === task.id);
    const target = rows[index + delta];
    if (target) await reorder(task.id, target.id);
  }

  async function saveCell() {
    const current = editingRef.current;
    if (!current) return;
    const task = tasks.find((item) => item.id === current.id);
    setEditing(null);
    if (!task) return;
    const raw = current.value.trim();
    if (current.field === 'task') await patch(task, { task: raw || task.task });
    else if (current.field === 'tons') await patch(task, { tons: raw === '' ? undefined : Number(raw) });
    else if (current.field === 'assignedTo') await patch(task, { assignedTo: raw });
    else if (current.field === 'startDate') await patch(task, scheduleSpanFromStartDays(raw || task.startDate, task.workDays, holidaySet));
    else if (current.field === 'workDays') await patch(task, { workDays: Math.max(1, Number(raw) || task.workDays) });
    else if (current.field === 'endDate') await patch(task, scheduleSpanFromEnd(task.startDate, raw || task.endDate, holidaySet));
    else await patch(task, { percentDone: Number(raw) || 0 });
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
  const pms = [...new Set([...companyPms, ...extraPms, ...tasks.map((task) => task.assignedTo)].filter(Boolean))];
  const dayWidth = zoom === 'day' ? 32 : zoom === 'week' ? 18 : zoom === 'month' ? 8 : 4;
  const header = ganttHeader(span.start, span.end, zoom);
  const chartWidth = Math.max(1, header.days.length) * dayWidth + CHART_PAD;
  const headerHeight = zoom === 'day' ? 58 : 40;
  const legend = categories.filter((item) => item.code !== 'X');
  const counts = Object.fromEntries(categories.map((item) => [item.label, tasks.filter((task) => task.level === 2 && canonicalCategory(task.category, categories) === item.label).length]));

  function dayOffset(iso: string): number {
    if (!iso) return 0;
    return Math.round((new Date(`${iso}T00:00:00`).getTime() - new Date(`${span.start}T00:00:00`).getTime()) / 86400000);
  }
  function toggleJob(jobNumber: string) {
    collapseTouched.current = true;
    setCollapsed((current) => ({ ...current, [jobNumber]: !current[jobNumber] }));
  }
  function pickColor(id: string) {
    setPicker((current) => (current === id ? null : id));
  }
  function cancelEdit() {
    setEditing(null);
  }
  function saveEdit() {
    void saveCell();
  }
  function addAfter(jobNumber: string, afterId: string) {
    void add(2, jobNumber, afterId);
  }
  function openTask(task: ScheduleTask) {
    setSelected(task);
    setDraft({ ...task });
  }
  function hideTask(task: ScheduleTask) {
    void hideRow(task, true);
  }
  function selectTask(task: ScheduleTask) {
    setSelected(task);
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <TopBar title="Schedule" subtitle={editable ? 'Job schedule' : 'Read only'} />
      <ScrollView testID="schedule-page" contentContainerStyle={{ padding: 12, gap: 10, paddingBottom: 40 }}>
        <ErrorText text={error} />
        <TextInput testID="schedule-search" value={query} onChangeText={setQuery} placeholder="Search task, job, PM" placeholderTextColor={theme.muted} style={field} />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {(['day', 'week', 'month', 'quarter'] as ScheduleZoom[]).map((item) => <Chip key={item} testID={`schedule-zoom-${item}`} label={item === 'day' ? 'Daily' : item === 'week' ? 'Weekly' : item === 'month' ? 'Monthly' : 'Quarterly'} active={zoom === item} onPress={() => setZoom(item)} />)}
          <Chip testID="schedule-overdue" label={overdueOnly ? 'Show Overdue: on' : 'Show Overdue'} active={overdueOnly} onPress={() => setOverdueOnly((value) => !value)} />
          <Chip testID="schedule-contract" label={contract ? 'Display Contract: on' : 'Display Contract'} active={contract} onPress={() => setContract((value) => !value)} />
          <Chip testID="schedule-expand-all" label="Expand all" active={false} onPress={() => setAllCollapsed(false)} />
          <Chip testID="schedule-collapse-all" label="Collapse all" active={false} onPress={() => setAllCollapsed(true)} />
          <Chip testID="schedule-hidden" label={`Hidden (${hiddenRows.length})`} active={hiddenOpen} onPress={() => setHiddenOpen(true)} />
          {jobs.map((item) => <Chip key={item} label={item} active={job === item} onPress={() => setJob(job === item ? '' : item)} />)}
          {pms.map((item) => <Chip key={item} label={item} active={pm === item} onPress={() => setPm(pm === item ? '' : item)} />)}
        </View>
        <View testID="schedule-color-key" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center', backgroundColor: theme.white, borderWidth: 1, borderColor: theme.line, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8 }}>
          <Text style={{ fontWeight: '800', fontSize: 12 }}>Color Key</Text>
          {legend.map((item) => (
            <Pressable key={item.id} testID={`schedule-key-${item.code}`} onPress={() => setCategory(category === item.label ? '' : item.label)} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 6, paddingVertical: 4, borderRadius: 6, backgroundColor: category === item.label ? theme.brandLight : 'transparent' }}>
              {item.code === 'M' ? <View style={{ width: 10, height: 10, backgroundColor: item.color, transform: [{ rotate: '45deg' }] }} /> : <View style={{ width: 14, height: 14, borderRadius: 3, backgroundColor: item.color }} />}
              <Text style={{ fontWeight: '800', fontSize: 12 }}>{item.code}</Text>
              <Text style={{ fontSize: 12 }}>{item.label}</Text>
              <Text style={{ fontSize: 11, color: theme.muted }}>{counts[item.label] ?? 0}</Text>
            </Pressable>
          ))}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <View style={{ width: 16, height: 3, backgroundColor: theme.ink }} />
            <Text style={{ fontSize: 12 }}>Contract</Text>
          </View>
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {editable ? <Button testID="schedule-add-job" label="+ Add Job" onPress={() => setDraft({ level: 1, jobNumber: '', task: '', startDate: today, workDays: 1, category: 'Shop' })} /> : null}
          {editable ? <Button testID="schedule-add-task" label="+ Add Task" onPress={() => setDraft({ level: 2, jobNumber: job || tasks.find((task) => task.level === 1)?.jobNumber || '', task: '', startDate: today, workDays: 3, category: 'Shop' })} /> : null}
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
                collapseIfHuge(data.tasks);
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
          <GanttBoard
            visible={visible}
            displayWbs={displayWbs}
            dropId={dropId}
            collapsed={collapsed}
            editing={editing}
            editable={editable}
            categories={categories}
            today={today}
            header={header}
            headerHeight={headerHeight}
            dayWidth={dayWidth}
            chartWidth={chartWidth}
            zoom={zoom}
            spanStart={span.start}
            holidaySet={holidaySet}
            contract={contract}
            dragRef={dragRef}
            onDrag={setDragId}
            onToggle={toggleJob}
            onPick={pickColor}
            onEdit={setEditingAndRef}
            onSave={saveEdit}
            onCancelEdit={cancelEdit}
            onAdd={addAfter}
            onOpen={openTask}
            onHide={hideTask}
            onSelect={selectTask}
            onPickPm={(task, point) => setPmPicker({ id: task.id, ...point })}
            dayOffset={dayOffset}
            days={header.days}
          />
        ) : visible.map((task) => (
          <Pressable key={task.id} onPress={() => task.level === 1 ? setCollapsed((current) => ({ ...current, [task.jobNumber]: !current[task.jobNumber] })) : setSelected(task)} style={{ backgroundColor: theme.white, borderRadius: 12, padding: 12, borderWidth: 1, borderColor: isOverdue(task, today) ? theme.red : theme.line, gap: 4 }}>
            <Text style={{ fontWeight: '800' }}>{task.wbs} · {task.task}</Text>
            <Text style={{ color: categoryColor(task.category, categories), fontWeight: '700' }}>{categoryCode(task.category, categories)} · {canonicalCategory(task.category, categories)}</Text>
            <Text>{formatShortDate(task.startDate)} → {formatShortDate(task.endDate)} · {task.percentDone}%</Text>
            <View style={{ height: 8, backgroundColor: theme.line, borderRadius: 4 }}>
              <View style={{ width: `${task.percentDone}%`, height: 8, backgroundColor: barColor(task, categories), borderRadius: 4 }} />
            </View>
          </Pressable>
        ))}
      </ScrollView>
      {pmPicker && editable ? (
        <PmPicker
          task={tasks.find((task) => task.id === pmPicker.id) ?? null}
          names={pms}
          x={pmPicker.x}
          y={pmPicker.y}
          onClose={() => setPmPicker(null)}
          onPick={(name) => {
            const task = tasks.find((item) => item.id === pmPicker.id);
            if (!task) return;
            if (name) setExtraPms((current) => current.includes(name) ? current : [...current, name]);
            void patch(task, { assignedTo: name });
          }}
        />
      ) : null}
      {picker && editable ? (
        <View testID="schedule-color-picker" style={overlay}>
          <View style={modalCard}>
            <Text style={{ fontWeight: '800' }}>Color</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {categories.map((item) => {
                const task = tasks.find((row) => row.id === picker);
                if (!task) return null;
                return (
                  <Pressable key={item.id} testID={`schedule-pick-${item.code}`} onPress={() => void patch(task, { category: item.label })} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderColor: theme.line, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 6 }}>
                    <View style={{ width: 14, height: 14, borderRadius: 3, backgroundColor: item.color }} />
                    <Text style={{ fontWeight: '800' }}>{item.code}</Text>
                    <Text>{item.label}</Text>
                  </Pressable>
                );
              })}
            </View>
            <Button label="Close" tone="outline" onPress={() => setPicker(null)} />
          </View>
        </View>
      ) : null}
      {draft && editable ? (
        <View testID="schedule-edit" style={overlay}>
          <ScrollView style={modalCard} contentContainerStyle={{ gap: 8, paddingBottom: 8 }}>
            <Text style={{ fontWeight: '800', fontSize: 18 }}>{draft.id ? 'Edit details' : draft.level === 1 ? 'Add job' : 'Add task'}</Text>
            {draft.level === 1 && !draft.id ? <TextInput testID="schedule-draft-job" value={draft.jobNumber ?? ''} onChangeText={(jobNumber) => setDraft({ ...draft, jobNumber })} placeholder="Job #" placeholderTextColor={theme.muted} style={modalField} /> : null}
            <TextInput testID="schedule-draft-task" value={draft.task ?? ''} onChangeText={(task) => setDraft({ ...draft, task })} placeholder="Task" placeholderTextColor={theme.muted} style={modalField} />
            <TextInput value={draft.assignedTo ?? ''} onChangeText={(assignedTo) => setDraft({ ...draft, assignedTo })} placeholder="PM" placeholderTextColor={theme.muted} style={modalField} />
            <TextInput value={draft.startDate ?? ''} onChangeText={(startDate) => setDraft({ ...draft, startDate })} placeholder="Start YYYY-MM-DD" placeholderTextColor={theme.muted} style={modalField} />
            <TextInput value={String(draft.workDays ?? 1)} onChangeText={(workDays) => setDraft({ ...draft, workDays: Number(workDays) || 1 })} placeholder="Work days" placeholderTextColor={theme.muted} style={modalField} />
            <TextInput value={String(draft.percentDone ?? 0)} onChangeText={(percentDone) => setDraft({ ...draft, percentDone: Number(percentDone) || 0 })} placeholder="% Done" placeholderTextColor={theme.muted} style={modalField} />
            <TextInput value={draft.predecessors ?? ''} onChangeText={(predecessors) => setDraft({ ...draft, predecessors })} placeholder="Predecessors" placeholderTextColor={theme.muted} style={modalField} />
            <TextInput value={String(draft.leadLagDays ?? 0)} onChangeText={(leadLagDays) => setDraft({ ...draft, leadLagDays: Number(leadLagDays) || 0 })} placeholder="Lead / Lag" placeholderTextColor={theme.muted} style={modalField} />
            <TextInput value={draft.priority ?? 'Normal'} onChangeText={(priority) => setDraft({ ...draft, priority: priority as ScheduleTask['priority'] })} placeholder="Priority" placeholderTextColor={theme.muted} style={modalField} />
            <TextInput value={draft.contractStart ?? ''} onChangeText={(contractStart) => setDraft({ ...draft, contractStart })} placeholder="Contract start" placeholderTextColor={theme.muted} style={modalField} />
            <TextInput value={draft.contractEnd ?? ''} onChangeText={(contractEnd) => setDraft({ ...draft, contractEnd })} placeholder="Contract end" placeholderTextColor={theme.muted} style={modalField} />
            <TextInput value={draft.notes ?? ''} onChangeText={(notes) => setDraft({ ...draft, notes })} placeholder="Notes" placeholderTextColor={theme.muted} style={modalField} />
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {categories.map((item) => (
                <Pressable key={item.id} testID={`schedule-edit-color-${item.code}`} onPress={() => setDraft({ ...draft, category: item.label })} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, borderWidth: 1, borderColor: draft.category === item.label ? theme.blue : theme.line, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 6 }}>
                  <View style={{ width: 12, height: 12, borderRadius: 2, backgroundColor: item.color }} />
                  <Text style={{ fontWeight: '800', fontSize: 12 }}>{item.code}</Text>
                  <Text style={{ fontSize: 12 }}>{item.label}</Text>
                </Pressable>
              ))}
            </View>
            {draft.id ? (
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Button testID="schedule-move-up" label="Move up" tone="outline" onPress={() => selected && void moveBy(selected, -1)} />
                <Button testID="schedule-move-down" label="Move down" tone="outline" onPress={() => selected && void moveBy(selected, 1)} />
              </View>
            ) : null}
            <Button testID="schedule-draft-save" label="Save" onPress={() => {
              if (!token || !draft) return;
              if (draft.id && selected) {
                void patch(selected, draft).then(() => setDraft(null));
                return;
              }
              void api<{ tasks: ScheduleTask[] }>('/api/schedule/tasks', { method: 'POST', token, body: { ...draft, jobNumber: draft.jobNumber, task: draft.task || (draft.level === 1 ? `${draft.jobNumber} New job` : 'New task') } }).then((data) => {
                setTasks(data.tasks);
                setDraft(null);
              }).catch((err) => setError(errorText(err)));
            }} />
            {draft.id && selected ? <Button testID="schedule-modal-delete" label="Delete" tone="outline" onPress={() => setConfirm(selected)} /> : null}
            <Button label="Cancel" tone="outline" onPress={() => { setDraft(null); setSelected(null); }} />
          </ScrollView>
        </View>
      ) : null}
      {hiddenOpen ? (
        <View testID="schedule-hidden-modal" style={overlay}>
          <ScrollView style={modalCard} contentContainerStyle={{ gap: 8 }}>
            <Text style={{ fontWeight: '800', fontSize: 18 }}>Hidden</Text>
            {hiddenRows.length ? hiddenRows.filter((task) => task.level === 1 || !tasks.some((job) => job.level === 1 && job.jobNumber === task.jobNumber && job.hidden)).map((task) => (
              <View key={task.id} testID={`schedule-hidden-${task.id}`} style={{ borderWidth: 1, borderColor: theme.line, borderRadius: 8, padding: 8, gap: 4 }}>
                <Text style={{ fontWeight: '800' }}>{task.level === 1 ? 'Job' : 'Line'} · {task.task}</Text>
                <Text style={{ fontSize: 12 }}>{task.level === 1 ? `${tasks.filter((item) => item.jobNumber === task.jobNumber && item.level === 2).length} tasks` : task.jobNumber} · {formatShortDate(task.startDate)} – {formatShortDate(task.endDate)}</Text>
                {editable ? <Button testID={`schedule-unhide-${task.id}`} label="Unhide" onPress={() => void hideRow(task, false)} /> : null}
                {editable ? <Button testID={`schedule-hidden-delete-${task.id}`} label="Delete" tone="outline" onPress={() => { setHiddenOpen(false); setConfirm(task); }} /> : null}
              </View>
            )) : <Text>Nothing is hidden.</Text>}
            <Button label="Close" tone="outline" onPress={() => setHiddenOpen(false)} />
          </ScrollView>
        </View>
      ) : null}
      {confirm ? (
        <View testID="schedule-delete-modal" style={overlay}>
          <View style={modalCard}>
            <Text style={{ fontWeight: '800' }}>Delete {confirm.level === 1 ? 'job' : 'task'}?</Text>
            <Text>{confirm.level === 1 ? `${tasks.filter((task) => task.jobNumber === confirm.jobNumber && task.level === 2).length} tasks will be removed with this job.` : `${confirm.wbs} ${confirm.task} will be removed and the WBS will renumber.`}</Text>
            <Button testID="schedule-delete-confirm" label="Delete" onPress={() => void remove(confirm)} />
            <Button label="Cancel" tone="outline" onPress={() => setConfirm(null)} />
          </View>
        </View>
      ) : null}
    </View>
  );
}

const GanttBoard = memo(function GanttBoard({
  visible,
  displayWbs,
  dropId,
  collapsed,
  editing,
  editable,
  categories,
  today,
  header,
  headerHeight,
  dayWidth,
  chartWidth,
  zoom,
  spanStart,
  holidaySet,
  contract,
  dragRef,
  onDrag,
  onToggle,
  onPick,
  onEdit,
  onSave,
  onCancelEdit,
  onAdd,
  onOpen,
  onHide,
  onSelect,
  onPickPm,
  dayOffset,
  days,
}: {
  visible: ScheduleTask[];
  displayWbs: Map<string, string>;
  dropId: string | null;
  collapsed: Record<string, boolean>;
  editing: { id: string; field: EditField; value: string } | null;
  editable: boolean;
  categories: ScheduleCategory[];
  today: string;
  header: ReturnType<typeof ganttHeader>;
  headerHeight: number;
  dayWidth: number;
  chartWidth: number;
  zoom: ScheduleZoom;
  spanStart: string;
  holidaySet: Set<string>;
  contract: boolean;
  dragRef: { current: string | null };
  onDrag: (id: string) => void;
  onToggle: (jobNumber: string) => void;
  onPick: (id: string) => void;
  onEdit: (next: { id: string; field: EditField; value: string } | null) => void;
  onSave: () => void;
  onCancelEdit: () => void;
  onAdd: (jobNumber: string, afterId: string) => void;
  onOpen: (task: ScheduleTask) => void;
  onHide: (task: ScheduleTask) => void;
  onSelect: (task: ScheduleTask) => void;
  onPickPm: (task: ScheduleTask, point: { x: number; y: number }) => void;
  dayOffset: (iso: string) => number;
  days: string[];
}) {
  const [hover, setHover] = useState<ScheduleTask | null>(null);
  const chartRef = useRef<{ scrollTo: (opts: { x: number; animated?: boolean }) => void } | null>(null);
  const [scrollX, setScrollX] = useState(0);
  const [viewport, setViewport] = useState(0);
  const maxScroll = Math.max(0, chartWidth - viewport);
  function scrollChart(next: number) {
    const x = Math.max(0, Math.min(maxScroll, next));
    setScrollX(x);
    chartRef.current?.scrollTo({ x, animated: false });
  }
  return (
    <View testID="schedule-gantt" style={{ borderWidth: 1, borderColor: theme.line, backgroundColor: theme.white }}>
      <ScrollView style={{ maxHeight: 620 }}>
        <View style={{ flexDirection: 'row' }}>
          <View style={{ width: LEFT }}>
            <View style={{ height: headerHeight, flexDirection: 'row', alignItems: 'flex-end', backgroundColor: '#F3F4F6', borderBottomWidth: 1, borderColor: theme.line, paddingBottom: 4 }}>
              {[['', COLS.grip], ['', COLS.fold], ['WBS', COLS.wbs], ['Task', COLS.task], ['Color', COLS.color], ['Tons', COLS.tons], ['PM', COLS.pm], ['Start', COLS.start], ['Days', COLS.days], ['End', COLS.end], ['%', COLS.pct], ['', COLS.actions]].map(([label, size], index) => (
                <Text key={`${label}-${index}`} style={{ width: Number(size), fontWeight: '800', fontSize: 11, paddingLeft: 2 }}>{label}</Text>
              ))}
            </View>
            {visible.map((task) => (
              <ScheduleLeftRow
                key={task.id}
                task={task}
                wbs={displayWbs.get(task.id) ?? task.wbs}
                drop={dropId === task.id}
                collapsed={Boolean(collapsed[task.jobNumber])}
                editing={editing}
                editable={editable}
                categories={categories}
                today={today}
                dragRef={dragRef}
                onDrag={onDrag}
                onToggle={onToggle}
                onPick={onPick}
                onEdit={onEdit}
                onSave={onSave}
                onCancelEdit={onCancelEdit}
                onAdd={onAdd}
                onOpen={onOpen}
                onHide={onHide}
                onPickPm={onPickPm}
              />
            ))}
          </View>
          <ScrollView
            horizontal
            ref={chartRef as never}
            style={{ flex: 1 }}
            scrollEventThrottle={16}
            onLayout={(event) => setViewport(event.nativeEvent.layout.width)}
            onScroll={(event) => setScrollX(event.nativeEvent.contentOffset.x)}
          >
            <View style={{ width: chartWidth }}>
              <HeaderRows header={header} dayWidth={dayWidth} zoom={zoom} height={headerHeight} today={today} spanStart={spanStart} holidays={holidaySet} />
              <View style={{ position: 'relative' }}>
                <TimelineBackdrop
                  days={header.days}
                  columnDays={header.columnDays}
                  dayWidth={dayWidth}
                  holidaySet={holidaySet}
                  todayOffset={dayOffset(today)}
                  height={visible.length * ROW}
                />
                {visible.map((task) => (
                  <ScheduleBarRow
                    key={task.id}
                    task={task}
                    categories={categories}
                    today={today}
                    dayWidth={dayWidth}
                    contract={contract}
                    dayOffset={dayOffset}
                    onHover={setHover}
                    onHoverOut={(id) => setHover((current) => (current?.id === id ? null : current))}
                    onSelect={onSelect}
                  />
                ))}
              </View>
            </View>
          </ScrollView>
        </View>
      </ScrollView>
      <TimelineBar
        days={days}
        dayWidth={dayWidth}
        scrollX={scrollX}
        viewport={viewport}
        maxScroll={maxScroll}
        todayOffset={dayOffset(today)}
        onScroll={scrollChart}
      />
      {hover ? (
        <View testID="schedule-tooltip" pointerEvents="none" style={{ position: 'absolute', right: 12, top: headerHeight + 8, width: 260, backgroundColor: theme.white, borderWidth: 1, borderColor: theme.line, borderRadius: 8, padding: 8, gap: 2 }}>
          <Text style={{ fontWeight: '800' }}>{hover.task}</Text>
          <Text style={{ fontSize: 12 }}>Job # {hover.jobNumber}</Text>
          <Text style={{ fontSize: 12 }}>{formatMonthDay(hover.startDate)} → {formatMonthDay(hover.endDate)}</Text>
          <Text style={{ fontSize: 12 }}>Work days {hover.workDays} · Calendar days {hover.calendarDays}</Text>
          <Text style={{ fontSize: 12 }}>Tons {hover.tons ?? '—'} · PM {hover.assignedTo || '—'}</Text>
          <Text style={{ fontSize: 12 }}>{hover.percentDone}% done</Text>
          <Text style={{ fontSize: 12 }}>Predecessors {hover.predecessors || '—'}</Text>
          <Text style={{ fontSize: 12 }}>Contract {hover.contractStart ? `${formatMonthDay(hover.contractStart)} → ${formatMonthDay(hover.contractEnd)}` : '—'}</Text>
        </View>
      ) : null}
    </View>
  );
});

const ScheduleLeftRow = memo(function ScheduleLeftRow({
  task,
  wbs,
  drop,
  collapsed,
  editing,
  editable,
  categories,
  today,
  dragRef,
  onDrag,
  onToggle,
  onPick,
  onEdit,
  onSave,
  onCancelEdit,
  onAdd,
  onOpen,
  onHide,
  onPickPm,
}: {
  task: ScheduleTask;
  wbs: string;
  drop: boolean;
  collapsed: boolean;
  editing: { id: string; field: EditField; value: string } | null;
  editable: boolean;
  categories: ScheduleCategory[];
  today: string;
  dragRef: { current: string | null };
  onDrag: (id: string) => void;
  onToggle: (jobNumber: string) => void;
  onPick: (id: string) => void;
  onEdit: (next: { id: string; field: EditField; value: string } | null) => void;
  onSave: () => void;
  onCancelEdit: () => void;
  onAdd: (jobNumber: string, afterId: string) => void;
  onOpen: (task: ScheduleTask) => void;
  onHide: (task: ScheduleTask) => void;
  onPickPm: (task: ScheduleTask, point: { x: number; y: number }) => void;
}) {
  const rowTask = { ...task, wbs };
  return (
    <View
      testID={`schedule-line-${task.id}`}
      // @ts-expect-error web data attribute for drag targets
      dataSet={{ scheduleId: task.id }}
      style={{ height: ROW, flexDirection: 'row', alignItems: 'center', backgroundColor: drop ? '#DBEAFE' : task.level === 1 ? '#F3F4F6' : theme.white, borderBottomWidth: drop ? 2 : 1, borderColor: drop ? theme.blue : theme.line }}
    >
      <View
        testID={`schedule-grip-${wbs}`}
        ref={(node) => {
          if (!editable || !node || typeof window === 'undefined') return;
          const el = node as unknown as HTMLElement;
          el.style.cursor = 'grab';
          el.onpointerdown = (event) => {
            event.preventDefault();
            dragRef.current = task.id;
            onDrag(task.id);
          };
        }}
        style={{ width: 22, alignItems: 'center' }}
      >
        <Text style={{ fontSize: 12, color: theme.muted }}>⋮⋮</Text>
      </View>
      <Pressable testID={task.level === 1 ? `schedule-collapse-${task.jobNumber}` : undefined} disabled={task.level !== 1} onPress={() => onToggle(task.jobNumber)} style={{ width: 22, alignItems: 'center' }}>
        <Text style={{ fontSize: 12 }}>{task.level === 1 ? (collapsed ? '▸' : '▾') : ''}</Text>
      </Pressable>
      <Text testID={`schedule-row-${wbs}`} style={{ width: 40, fontWeight: task.level === 1 ? '800' : '600', fontSize: 12 }}>{wbs}</Text>
      <EditableCell task={rowTask} field="task" width={COLS.task} display={task.task} editable={editable && task.level === 2} editing={editing} setEditing={onEdit} onSave={onSave} onCancel={onCancelEdit} />
      <Pressable testID={`schedule-color-${wbs}`} disabled={!editable || task.level === 1} onPress={() => onPick(task.id)} style={{ width: COLS.color, flexDirection: 'row', alignItems: 'center', gap: 4 }}>
        <View style={{ width: 14, height: 14, borderRadius: 3, backgroundColor: barColor(task, categories) }} />
        <Text style={{ fontWeight: '800', fontSize: 12 }}>{task.level === 1 ? 'K' : categoryCode(task.category, categories)}</Text>
      </Pressable>
      <EditableCell task={rowTask} field="tons" width={COLS.tons} display={task.tons == null ? '' : String(task.tons)} editable={editable && task.level === 2} editing={editing} setEditing={onEdit} onSave={onSave} onCancel={onCancelEdit} />
      <PmCell task={rowTask} width={COLS.pm} editable={editable && task.level === 2} onPick={onPickPm} />
      <DateCell task={rowTask} field="startDate" width={COLS.start} display={formatShortDate(task.startDate)} value={task.startDate} editable={editable && task.level === 2} editing={editing} setEditing={onEdit} onSave={onSave} onCancel={onCancelEdit} />
      <EditableCell task={rowTask} field="workDays" width={COLS.days} display={String(task.workDays)} editable={editable && task.level === 2} editing={editing} setEditing={onEdit} onSave={onSave} onCancel={onCancelEdit} />
      <DateCell task={rowTask} field="endDate" width={COLS.end} display={formatShortDate(task.endDate)} value={task.endDate} editable={editable && task.level === 2} editing={editing} setEditing={onEdit} onSave={onSave} onCancel={onCancelEdit} overdue={isOverdue(task, today)} />
      <EditableCell task={rowTask} field="percentDone" width={COLS.pct} display={String(task.percentDone)} editable={editable && task.level === 2} editing={editing} setEditing={onEdit} onSave={onSave} onCancel={onCancelEdit} />
      {editable ? (
        <View style={{ width: COLS.actions, flexDirection: 'row', gap: 2 }}>
          <Pressable testID={`schedule-insert-${wbs}`} onPress={() => onAdd(task.jobNumber, task.id)} style={iconBtn}><Text style={iconText}>+</Text></Pressable>
          {task.level === 2 ? <Pressable testID={`schedule-edit-${wbs}`} onPress={() => onOpen(task)} style={iconBtn}><Text style={iconText}>✎</Text></Pressable> : null}
          <Pressable testID={`schedule-hide-${wbs}`} onPress={() => onHide(task)} style={hideBtn}><Text style={iconText}>Hide</Text></Pressable>
        </View>
      ) : <View style={{ width: COLS.actions }} />}
    </View>
  );
});

function shadeBands(days: string[], holidays: Set<string>, dayWidth: number): { left: number; width: number; color: string }[] {
  const bands: { left: number; width: number; color: string }[] = [];
  let index = 0;
  while (index < days.length) {
    const holiday = holidays.has(days[index]);
    const weekend = isWeekend(days[index]);
    if (!holiday && !weekend) {
      index += 1;
      continue;
    }
    const color = holiday ? '#FDE68A' : '#F3F4F6';
    let end = index + 1;
    while (end < days.length) {
      const nextHoliday = holidays.has(days[end]);
      const nextWeekend = isWeekend(days[end]);
      const nextColor = nextHoliday ? '#FDE68A' : nextWeekend ? '#F3F4F6' : '';
      if (nextColor !== color) break;
      end += 1;
    }
    bands.push({ left: index * dayWidth, width: (end - index) * dayWidth, color });
    index = end;
  }
  return bands;
}

const TimelineBackdrop = memo(function TimelineBackdrop({
  days,
  columnDays,
  dayWidth,
  holidaySet,
  todayOffset,
  height,
}: {
  days: string[];
  columnDays: number[];
  dayWidth: number;
  holidaySet: Set<string>;
  todayOffset: number;
  height: number;
}) {
  const shades = shadeBands(days, holidaySet, dayWidth);
  const grid = columnDays.map((span, index) => columnDays.slice(0, index).reduce((sum, item) => sum + item, 0) * dayWidth);
  const todayLeft = todayOffset * dayWidth;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 0, height }}>
      {shades.map((band) => (
        <View key={`shade-${band.left}`} style={{ position: 'absolute', left: band.left, top: 0, bottom: 0, width: band.width, backgroundColor: band.color }} />
      ))}
      {grid.map((left) => (
        <View key={`grid-${left}`} style={{ position: 'absolute', left, top: 0, bottom: 0, width: 1, backgroundColor: '#E5E7EB' }} />
      ))}
      {todayLeft >= 0 ? <View style={{ position: 'absolute', left: todayLeft, top: 0, bottom: 0, width: 2, backgroundColor: theme.red }} /> : null}
    </View>
  );
});

const ScheduleBarRow = memo(function ScheduleBarRow({
  task,
  categories,
  today,
  dayWidth,
  contract,
  dayOffset,
  onHover,
  onHoverOut,
  onSelect,
}: {
  task: ScheduleTask;
  categories: ScheduleCategory[];
  today: string;
  dayWidth: number;
  contract: boolean;
  dayOffset: (iso: string) => number;
  onHover: (task: ScheduleTask) => void;
  onHoverOut: (id: string) => void;
  onSelect: (task: ScheduleTask) => void;
}) {
  const left = Math.max(0, dayOffset(task.startDate)) * dayWidth;
  const barDays = Math.max(1, dayOffset(task.endDate) - dayOffset(task.startDate) + 1);
  const bar = Math.max(dayWidth, barDays * dayWidth);
  const milestone = task.level === 2 && isMilestone(task.category, categories);
  return (
    <Pressable
      onHoverIn={() => onHover(task)}
      onHoverOut={() => onHoverOut(task.id)}
      onPress={() => task.level === 2 && onSelect(task)}
      style={{ height: ROW, borderBottomWidth: 1, borderColor: theme.line, backgroundColor: 'transparent' }}
    >
      {contract && task.contractStart ? <View style={{ position: 'absolute', left: Math.max(0, dayOffset(task.contractStart)) * dayWidth, top: 28, width: Math.max(dayWidth, (dayOffset(task.contractEnd || task.contractStart) - dayOffset(task.contractStart) + 1) * dayWidth), height: 3, backgroundColor: theme.ink }} /> : null}
      {milestone ? (
        <View style={{ position: 'absolute', left: left + dayWidth / 2 - 7, top: 10, width: 14, height: 14, backgroundColor: barColor(task, categories), transform: [{ rotate: '45deg' }] }} />
      ) : (
        <View style={{ position: 'absolute', left, top: 8, width: bar, height: 16, backgroundColor: barColor(task, categories), borderRadius: 3, borderWidth: isOverdue(task, today) ? 2 : 0, borderColor: theme.red, overflow: 'hidden' }}>
          <View style={{ width: `${task.percentDone}%`, height: 16, backgroundColor: 'rgba(255,255,255,0.35)' }} />
        </View>
      )}
      <Text style={{ position: 'absolute', left: left + bar + 6, top: 8, fontSize: 10, color: theme.ink }}>{formatDateRange(task.startDate, task.endDate)} · {task.percentDone}%</Text>
    </Pressable>
  );
});

function HeaderRows({ header, dayWidth, zoom, height, today, spanStart, holidays }: { header: ReturnType<typeof ganttHeader>; dayWidth: number; zoom: ScheduleZoom; height: number; today: string; spanStart: string; holidays: Set<string> }) {
  const todayLeft = Math.round((new Date(`${today}T00:00:00`).getTime() - new Date(`${spanStart}T00:00:00`).getTime()) / 86400000) * dayWidth;
  const row = zoom === 'day' ? 18 : 20;
  return (
    <View style={{ height, backgroundColor: '#F3F4F6', borderBottomWidth: 1, borderColor: '#D1D5DB' }}>
      <Band bands={header.top} dayWidth={dayWidth} height={row} />
      {header.mid.length ? <Band bands={header.mid} dayWidth={dayWidth} height={row} /> : null}
      <Band bands={header.bottom} dayWidth={dayWidth} height={row} holidays={holidays} days={header.days} zoom={zoom} />
      {todayLeft >= 0 ? (
        <View style={{ position: 'absolute', left: Math.max(0, todayLeft - 18), top: 0, backgroundColor: theme.red, borderRadius: 4, paddingHorizontal: 4 }}>
          <Text style={{ color: theme.white, fontSize: 10, fontWeight: '800' }}>{formatMonthDay(today)}</Text>
        </View>
      ) : null}
      {todayLeft >= 0 ? <View style={{ position: 'absolute', left: todayLeft, top: 0, bottom: 0, width: 2, backgroundColor: theme.red }} /> : null}
    </View>
  );
}

function Band({ bands, dayWidth, height, holidays, days, zoom }: { bands: { label: string; span: number }[]; dayWidth: number; height: number; holidays?: Set<string>; days?: string[]; zoom?: ScheduleZoom }) {
  let cursor = 0;
  return (
    <View style={{ flexDirection: 'row', height }}>
      {bands.map((band) => {
        const start = cursor;
        cursor += band.span;
        const day = days?.[start];
        const shaded = zoom === 'day' && day && (isWeekend(day) || holidays?.has(day));
        return (
          <View key={`${band.label}-${start}`} style={{ width: band.span * dayWidth, borderRightWidth: 1, borderColor: '#D1D5DB', justifyContent: 'center', backgroundColor: shaded ? (holidays?.has(day) ? '#FDE68A' : '#E5E7EB') : 'transparent' }}>
            <Text style={{ fontSize: 10, fontWeight: '700', textAlign: 'center' }} numberOfLines={1}>{band.label}</Text>
          </View>
        );
      })}
    </View>
  );
}

const field = { height: 40, borderWidth: 1, borderColor: theme.line, borderRadius: 8, paddingHorizontal: 10, backgroundColor: theme.white } as const;
const modalField = { height: 32, borderWidth: 1, borderColor: theme.line, borderRadius: 8, paddingHorizontal: 10, backgroundColor: theme.white } as const;
const iconBtn = { width: 22, height: 22, alignItems: 'center', justifyContent: 'center', borderRadius: 4, backgroundColor: '#EEF2FF' } as const;
const hideBtn = { height: 22, paddingHorizontal: 4, alignItems: 'center', justifyContent: 'center', borderRadius: 4, backgroundColor: '#EEF2FF' } as const;
const iconText = { fontSize: 12, fontWeight: '800' } as const;
const overlay = { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: 'rgba(15,23,42,0.45)', alignItems: 'center', justifyContent: 'center', padding: 24 } as const;
const modalCard = { width: '100%', maxWidth: 460, maxHeight: '90%', backgroundColor: theme.white, borderRadius: 16, padding: 16, gap: 8 } as const;

function EditableCell({ task, field, width, display, editValue, editable, editing, setEditing, onSave, onCancel }: {
  task: ScheduleTask;
  field: EditField;
  width: number;
  display: string;
  editValue?: string;
  editable: boolean;
  editing: { id: string; field: EditField; value: string } | null;
  setEditing: (next: { id: string; field: EditField; value: string } | null) => void;
  onSave: () => void;
  onCancel: () => void;
}) {
  const active = editing?.id === task.id && editing.field === field;
  if (active) {
    return (
      <TextInput
        testID={`schedule-cell-${task.wbs}-${field}`}
        autoFocus
        value={editing.value}
        onChangeText={(value) => setEditing({ id: task.id, field, value })}
        onBlur={onSave}
        onSubmitEditing={onSave}
        onKeyPress={(event) => {
          if (event.nativeEvent.key === 'Escape') onCancel();
        }}
        style={{ width, height: 28, borderWidth: 1, borderColor: theme.blue, borderRadius: 4, paddingHorizontal: 4, fontSize: 12, backgroundColor: theme.white }}
      />
    );
  }
  return (
    <Pressable testID={`schedule-cell-${task.wbs}-${field}`} disabled={!editable} onPress={() => editable && setEditing({ id: task.id, field, value: editValue ?? display })} style={{ width, justifyContent: 'center' }}>
      <Text style={{ fontSize: 12 }} numberOfLines={1}>{display}</Text>
    </Pressable>
  );
}

function DateCell({ task, field, width, display, value, editable, editing, setEditing, onSave, onCancel, overdue }: {
  task: ScheduleTask;
  field: 'startDate' | 'endDate';
  width: number;
  display: string;
  value: string;
  editable: boolean;
  editing: { id: string; field: EditField; value: string } | null;
  setEditing: (next: { id: string; field: EditField; value: string } | null) => void;
  onSave: () => void;
  onCancel: () => void;
  overdue?: boolean;
}) {
  const active = editing?.id === task.id && editing.field === field;
  if (active && Platform.OS === 'web') {
    return createElement('input', {
      type: 'date',
      'data-testid': `schedule-cell-${task.wbs}-${field}`,
      autoFocus: true,
      value: editing.value,
      onChange: (event: { target: { value: string } }) => {
        setEditing({ id: task.id, field, value: event.target.value });
        onSave();
      },
      onBlur: () => undefined,
      onKeyDown: (event: { key: string }) => {
        if (event.key === 'Enter') onSave();
        if (event.key === 'Escape') onCancel();
      },
      style: { width, height: 28, border: `1px solid ${theme.blue}`, borderRadius: 4, padding: '0 4px', fontSize: 12, background: theme.white },
    });
  }
  if (active) {
    return (
      <TextInput
        testID={`schedule-cell-${task.wbs}-${field}`}
        autoFocus
        value={editing.value}
        onChangeText={(next) => setEditing({ id: task.id, field, value: next })}
        onBlur={onSave}
        onSubmitEditing={onSave}
        onKeyPress={(event) => {
          if (event.nativeEvent.key === 'Escape') onCancel();
        }}
        placeholder="YYYY-MM-DD"
        placeholderTextColor={theme.muted}
        style={{ width, height: 28, borderWidth: 1, borderColor: theme.blue, borderRadius: 4, paddingHorizontal: 4, fontSize: 12, backgroundColor: theme.white }}
      />
    );
  }
  return (
    <Pressable testID={`schedule-cell-${task.wbs}-${field}`} disabled={!editable} onPress={() => editable && setEditing({ id: task.id, field, value })} style={{ width, justifyContent: 'center' }}>
      <Text style={{ fontSize: 11, color: overdue ? theme.red : theme.ink }} numberOfLines={1}>{display}</Text>
    </Pressable>
  );
}

function PmCell({ task, width, editable, onPick }: { task: ScheduleTask; width: number; editable: boolean; onPick: (task: ScheduleTask, point: { x: number; y: number }) => void }) {
  const ref = useRef<{ measureInWindow?: (cb: (x: number, y: number) => void) => void } | null>(null);
  return (
    <Pressable
      ref={ref as never}
      testID={`schedule-cell-${task.wbs}-assignedTo`}
      disabled={!editable}
      onPress={() => {
        if (ref.current?.measureInWindow) ref.current.measureInWindow((x, y) => onPick(task, { x, y: y + 28 }));
        else onPick(task, { x: 24, y: 120 });
      }}
      style={{ width, justifyContent: 'center' }}
    >
      <Text style={{ fontSize: 12 }} numberOfLines={1}>{task.assignedTo ? task.assignedTo.split(' ')[0] : '—'}</Text>
    </Pressable>
  );
}

function PmPicker({ task, names, x, y, onClose, onPick }: { task: ScheduleTask | null; names: string[]; x: number; y: number; onClose: () => void; onPick: (name: string) => void }) {
  const [draft, setDraft] = useState('');
  if (!task) return null;
  function add() {
    const name = draft.trim();
    if (!name) return;
    onPick(name);
  }
  return (
    <Modal visible transparent animationType="none" onRequestClose={onClose}>
      <Pressable testID="schedule-pm-backdrop" onPress={onClose} style={{ flex: 1 }}>
        <Pressable testID="schedule-pm-picker" onPress={() => undefined} style={{ position: 'absolute', left: Math.max(12, x), top: Math.max(12, y), width: 220, backgroundColor: theme.white, borderWidth: 1, borderColor: theme.line, borderRadius: 10, padding: 8, gap: 4 }}>
          <Text style={{ fontWeight: '800', fontSize: 12 }}>PM</Text>
          <ScrollView style={{ maxHeight: 180 }}>
            <Pressable testID="schedule-pm-option-unassigned" onPress={() => onPick('')} style={{ paddingVertical: 6 }}>
              <Text style={{ fontSize: 12 }}>(Unassigned)</Text>
            </Pressable>
            {names.map((name) => (
              <Pressable key={name} testID={`schedule-pm-option-${name}`} onPress={() => onPick(name)} style={{ paddingVertical: 6 }}>
                <Text style={{ fontSize: 12, fontWeight: task.assignedTo === name ? '800' : '600' }}>{name}</Text>
              </Pressable>
            ))}
          </ScrollView>
          <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
            <TextInput
              testID="schedule-pm-add"
              value={draft}
              onChangeText={setDraft}
              onSubmitEditing={add}
              placeholder="+ Add PM"
              placeholderTextColor={theme.muted}
              style={{ flex: 1, height: 30, borderWidth: 1, borderColor: theme.line, borderRadius: 6, paddingHorizontal: 6, fontSize: 12 }}
            />
            <Pressable testID="schedule-pm-add-btn" onPress={add} style={{ backgroundColor: theme.blue, borderRadius: 6, paddingHorizontal: 8, paddingVertical: 6 }}>
              <Text style={{ color: theme.white, fontWeight: '800', fontSize: 12 }}>Add</Text>
            </Pressable>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

function monthYear(iso: string): string {
  const date = new Date(`${iso}T00:00:00`);
  return date.toLocaleString('en-US', { month: 'short', year: 'numeric' });
}

function TimelineBar({ days, dayWidth, scrollX, viewport, maxScroll, todayOffset, onScroll }: {
  days: string[];
  dayWidth: number;
  scrollX: number;
  viewport: number;
  maxScroll: number;
  todayOffset: number;
  onScroll: (x: number) => void;
}) {
  const start = days[Math.max(0, Math.min(days.length - 1, Math.floor(scrollX / Math.max(1, dayWidth))))] ?? days[0] ?? '';
  const endIndex = Math.max(0, Math.min(days.length - 1, Math.floor((scrollX + Math.max(viewport, dayWidth)) / Math.max(1, dayWidth))));
  const end = days[endIndex] ?? days.at(-1) ?? '';
  const label = start && end ? `${monthYear(start)} – ${monthYear(end)}` : '';
  const step = Math.max(dayWidth * 7, viewport * 0.4, 80);
  return (
    <View testID="schedule-timeline-bar" style={{ position: 'sticky' as never, bottom: 0, zIndex: 4, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 8, paddingVertical: 6, borderTopWidth: 1, borderColor: theme.line, backgroundColor: theme.white }}>
      <Pressable testID="schedule-timeline-prev" onPress={() => onScroll(scrollX - step)} style={iconBtn}><Text style={iconText}>‹</Text></Pressable>
      {Platform.OS === 'web' ? createElement('input', {
        type: 'range',
        'data-testid': 'schedule-timeline-slider',
        min: 0,
        max: Math.max(0, Math.round(maxScroll)),
        value: Math.round(scrollX),
        onChange: (event: { target: { value: string } }) => onScroll(Number(event.target.value) || 0),
        style: { flex: 1, minWidth: 120 },
      }) : (
        <View testID="schedule-timeline-slider" style={{ flex: 1, height: 8, borderRadius: 4, backgroundColor: theme.line }}>
          <View style={{ width: `${maxScroll ? Math.round((scrollX / maxScroll) * 100) : 0}%`, height: 8, borderRadius: 4, backgroundColor: theme.blue }} />
        </View>
      )}
      <Pressable testID="schedule-timeline-next" onPress={() => onScroll(scrollX + step)} style={iconBtn}><Text style={iconText}>›</Text></Pressable>
      <Text testID="schedule-timeline-window" style={{ fontSize: 12, fontWeight: '700', minWidth: 120 }}>{label}</Text>
      <Pressable testID="schedule-timeline-today" onPress={() => onScroll(Math.max(0, todayOffset * dayWidth - viewport / 2))} style={{ borderWidth: 1, borderColor: theme.line, borderRadius: 6, paddingHorizontal: 8, paddingVertical: 4 }}>
        <Text style={{ fontWeight: '800', fontSize: 12 }}>Today</Text>
      </Pressable>
    </View>
  );
}

function Chip({ label, onPress, active, testID }: { label: string; onPress: () => void; active?: boolean; testID?: string }) {
  return (
    <Pressable testID={testID} onPress={onPress} style={{ borderWidth: 1, borderColor: theme.line, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 6, backgroundColor: active ? theme.blue : theme.white }}>
      <Text style={{ color: active ? theme.white : theme.ink, fontWeight: '700', fontSize: 12 }}>{label}</Text>
    </Pressable>
  );
}
