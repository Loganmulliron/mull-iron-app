import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { Button, ErrorText, TopBar } from '@/components/ui';
import { api, errorText } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { downloadExport } from '@/lib/exportFile';
import { localISODate } from '@/lib/domain';
import { theme } from '@/lib/theme';
import {
  barColor,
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
  type ScheduleCategory,
  type ScheduleHoliday,
  type ScheduleTask,
  type ScheduleZoom,
} from '../../../../shared/schedule';
import { usePermissions } from '@/lib/permissions';
import { allows } from '../../../../shared/permissions';

const ROW = 36;
const LEFT = 560;

export default function ScheduleScreen() {
  const { token, view } = useAuth();
  const width = useWindowDimensions().width;
  const desktop = width >= 1024;
  const today = localISODate(new Date());
  const [tasks, setTasks] = useState<ScheduleTask[]>([]);
  const [holidays, setHolidays] = useState<ScheduleHoliday[]>([]);
  const [categories, setCategories] = useState<ScheduleCategory[]>([]);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [zoom, setZoom] = useState<ScheduleZoom>('week');
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [contract, setContract] = useState(false);
  const [pm, setPm] = useState('');
  const [job, setJob] = useState('');
  const [category, setCategory] = useState('');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<ScheduleTask | null>(null);
  const [picker, setPicker] = useState<string | null>(null);
  const [hover, setHover] = useState<ScheduleTask | null>(null);
  const [holidayOpen, setHolidayOpen] = useState(false);
  const [holidayDraft, setHolidayDraft] = useState('');
  const [preview, setPreview] = useState('');
  const [pendingFile, setPendingFile] = useState('');
  const [error, setError] = useState('');
  const permissions = usePermissions();
  const editable = allows(permissions.schedule, 'edit');
  const holidaySet = useMemo(() => new Set(holidays.map((item) => item.date)), [holidays]);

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

  const visible = useMemo(() => {
    const matched = new Set(tasks.filter((task) => {
      if (task.level !== 2) return false;
      if (job && task.jobNumber !== job) return false;
      if (pm && task.assignedTo !== pm) return false;
      if (category && canonicalCategory(task.category, categories) !== category) return false;
      if (query && !`${task.task} ${task.jobNumber} ${task.assignedTo}`.toLowerCase().includes(query.trim().toLowerCase())) return false;
      if (overdueOnly && !isOverdue(task, today)) return false;
      return true;
    }).map((task) => task.jobNumber));
    return tasks.filter((task) => {
      if (job && task.jobNumber !== job) return false;
      if (pm && task.level === 2 && task.assignedTo !== pm) return false;
      if (task.level === 1) return matched.has(task.jobNumber) || (!category && !overdueOnly && !query && !pm);
      if (category && canonicalCategory(task.category, categories) !== category) return false;
      if (query && !`${task.task} ${task.jobNumber} ${task.assignedTo}`.toLowerCase().includes(query.trim().toLowerCase())) return false;
      if (overdueOnly && !isOverdue(task, today)) return false;
      if (collapsed[task.jobNumber]) return false;
      return true;
    });
  }, [tasks, job, pm, category, query, overdueOnly, collapsed, today, categories]);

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
    try {
      const data = await api<{ tasks: ScheduleTask[] }>(`/api/schedule/tasks/${task.id}`, { method: 'PATCH', token, body });
      setTasks(data.tasks);
      setSelected(data.tasks.find((item) => item.id === task.id) ?? null);
      setPicker(null);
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
  const dayWidth = zoom === 'day' ? 32 : zoom === 'week' ? 18 : zoom === 'month' ? 8 : 4;
  const header = ganttHeader(span.start, span.end, zoom);
  const chartWidth = Math.max(1, header.days.length) * dayWidth;
  const headerHeight = zoom === 'day' ? 58 : 40;
  const legend = categories.filter((item) => item.code !== 'X');
  const counts = Object.fromEntries(categories.map((item) => [item.label, tasks.filter((task) => task.level === 2 && canonicalCategory(task.category, categories) === item.label).length]));

  function dayOffset(iso: string): number {
    if (!iso) return 0;
    return Math.round((new Date(`${iso}T00:00:00`).getTime() - new Date(`${span.start}T00:00:00`).getTime()) / 86400000);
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
          <View testID="schedule-gantt" style={{ borderWidth: 1, borderColor: theme.line, backgroundColor: theme.white }}>
            <ScrollView style={{ maxHeight: 620 }}>
              <View style={{ flexDirection: 'row' }}>
                <View style={{ width: LEFT }}>
                  <View style={{ height: headerHeight, flexDirection: 'row', alignItems: 'flex-end', backgroundColor: '#F3F4F6', borderBottomWidth: 1, borderColor: theme.line, paddingBottom: 4 }}>
                    {[['WBS', 44], ['Task', 148], ['Color', 58], ['Tons', 40], ['PM', 52], ['Start', 62], ['Days', 40], ['End', 62], ['%', 36]].map(([label, size]) => (
                      <Text key={String(label)} style={{ width: Number(size), fontWeight: '800', fontSize: 11, paddingLeft: 4 }}>{label}</Text>
                    ))}
                  </View>
                  {visible.map((task) => (
                    <View key={task.id} style={{ height: ROW, flexDirection: 'row', alignItems: 'center', backgroundColor: task.level === 1 ? '#F3F4F6' : theme.white, borderBottomWidth: 1, borderColor: theme.line }}>
                      <Pressable testID={`schedule-row-${task.wbs}`} onPress={() => task.level === 1 ? setCollapsed((current) => ({ ...current, [task.jobNumber]: !current[task.jobNumber] })) : setSelected(task)} style={{ flexDirection: 'row', alignItems: 'center', flex: 1 }}>
                        <Text style={{ width: 44, paddingLeft: 4, fontWeight: task.level === 1 ? '800' : '600', fontSize: 12 }}>{task.wbs}</Text>
                        <Text style={{ width: 148, fontSize: 12 }} numberOfLines={1}>{task.task}</Text>
                      </Pressable>
                      <Pressable testID={`schedule-color-${task.wbs}`} disabled={!editable || task.level === 1} onPress={() => setPicker(picker === task.id ? null : task.id)} style={{ width: 58, flexDirection: 'row', alignItems: 'center', gap: 4, paddingLeft: 4 }}>
                        <View style={{ width: 14, height: 14, borderRadius: 3, backgroundColor: barColor(task, categories) }} />
                        <Text style={{ fontWeight: '800', fontSize: 12 }}>{task.level === 1 ? 'K' : categoryCode(task.category, categories)}</Text>
                      </Pressable>
                      <Text style={{ width: 40, fontSize: 12 }}>{task.tons ?? ''}</Text>
                      <Text style={{ width: 52, fontSize: 12 }} numberOfLines={1}>{task.assignedTo.split(' ')[0]}</Text>
                      <Text style={{ width: 62, fontSize: 11 }}>{formatShortDate(task.startDate)}</Text>
                      <Text style={{ width: 40, fontSize: 12 }}>{task.workDays}</Text>
                      <Text style={{ width: 62, fontSize: 11, color: isOverdue(task, today) ? theme.red : theme.ink }}>{formatShortDate(task.endDate)}</Text>
                      <Text style={{ width: 36, fontSize: 12 }}>{task.percentDone}</Text>
                    </View>
                  ))}
                </View>
                <ScrollView horizontal style={{ flex: 1 }}>
                  <View style={{ width: chartWidth }}>
                    <HeaderRows header={header} dayWidth={dayWidth} zoom={zoom} height={headerHeight} today={today} spanStart={span.start} holidays={holidaySet} />
                    {visible.map((task) => {
                      const left = Math.max(0, dayOffset(task.startDate)) * dayWidth;
                      const barDays = Math.max(1, dayOffset(task.endDate) - dayOffset(task.startDate) + 1);
                      const bar = Math.max(dayWidth, barDays * dayWidth);
                      const todayLeft = dayOffset(today) * dayWidth;
                      const milestone = task.level === 2 && isMilestone(task.category, categories);
                      return (
                        <Pressable
                          key={task.id}
                          onHoverIn={() => setHover(task)}
                          onHoverOut={() => setHover((current) => current?.id === task.id ? null : current)}
                          onPress={() => task.level === 2 && setSelected(task)}
                          style={{ height: ROW, borderBottomWidth: 1, borderColor: theme.line }}
                        >
                          {header.days.map((day, index) => (
                            (isWeekend(day) || holidaySet.has(day)) ? <View key={day} style={{ position: 'absolute', left: index * dayWidth, top: 0, bottom: 0, width: dayWidth, backgroundColor: holidaySet.has(day) ? '#FDE68A' : '#F3F4F6' }} /> : null
                          ))}
                          {header.columnDays.map((spanDays, index) => {
                            const leftEdge = header.columnDays.slice(0, index).reduce((sum, item) => sum + item, 0) * dayWidth;
                            return <View key={`grid-${leftEdge}`} style={{ position: 'absolute', left: leftEdge, top: 0, bottom: 0, width: 1, backgroundColor: '#E5E7EB' }} />;
                          })}
                          {todayLeft >= 0 ? <View style={{ position: 'absolute', left: todayLeft, top: 0, bottom: 0, width: 2, backgroundColor: theme.red }} /> : null}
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
                    })}
                  </View>
                </ScrollView>
              </View>
            </ScrollView>
            {hover ? (
              <View testID="schedule-tooltip" style={{ position: 'absolute', right: 12, top: headerHeight + 8, width: 260, backgroundColor: theme.white, borderWidth: 1, borderColor: theme.line, borderRadius: 8, padding: 8, gap: 2 }}>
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
        {picker && editable ? (
          <View testID="schedule-color-picker" style={{ backgroundColor: theme.white, borderWidth: 1, borderColor: theme.line, borderRadius: 10, padding: 10, gap: 6 }}>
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
          </View>
        ) : null}
        {selected && editable ? (
          <View testID="schedule-edit" style={{ backgroundColor: theme.white, padding: 12, borderRadius: 12, gap: 6 }}>
            <Text style={{ fontWeight: '800' }}>{selected.task}</Text>
            <TextInput defaultValue={String(selected.percentDone)} keyboardType="number-pad" onEndEditing={(event) => void patch(selected, { percentDone: Number(event.nativeEvent.text) })} style={field} />
            <TextInput defaultValue={selected.startDate} onEndEditing={(event) => void patch(selected, { startDate: event.nativeEvent.text })} style={field} />
            <TextInput defaultValue={String(selected.workDays)} keyboardType="number-pad" onEndEditing={(event) => void patch(selected, { workDays: Number(event.nativeEvent.text) })} style={field} />
            <TextInput defaultValue={selected.predecessors} onEndEditing={(event) => void patch(selected, { predecessors: event.nativeEvent.text })} style={field} />
            <TextInput defaultValue={selected.assignedTo} onEndEditing={(event) => void patch(selected, { assignedTo: event.nativeEvent.text })} style={field} />
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {categories.map((item) => (
                <Pressable key={item.id} testID={`schedule-edit-color-${item.code}`} onPress={() => void patch(selected, { category: item.label })} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, borderWidth: 1, borderColor: selected.category === item.label ? theme.blue : theme.line, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 6 }}>
                  <View style={{ width: 12, height: 12, borderRadius: 2, backgroundColor: item.color }} />
                  <Text style={{ fontWeight: '800', fontSize: 12 }}>{item.code}</Text>
                  <Text style={{ fontSize: 12 }}>{item.label}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}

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

function Chip({ label, onPress, active, testID }: { label: string; onPress: () => void; active?: boolean; testID?: string }) {
  return (
    <Pressable testID={testID} onPress={onPress} style={{ borderWidth: 1, borderColor: theme.line, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 6, backgroundColor: active ? theme.blue : theme.white }}>
      <Text style={{ color: active ? theme.white : theme.ink, fontWeight: '700', fontSize: 12 }}>{label}</Text>
    </Pressable>
  );
}
