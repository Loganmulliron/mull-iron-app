import { useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { useKiosk } from '@/components/DesktopShell';
import { Button, ErrorText } from '@/components/ui';
import { api, errorText } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useCompany } from '@/lib/company';
import { theme } from '@/lib/theme';
import { MULL_COMPANY } from '../../../../shared/company';
import { DEFAULT_WIND } from '../../../../shared/compliance';
import { statusLabel, type Shipment } from '../../../../shared/fieldOps';
import { defaultDeliverySettings } from '../../../../shared/delivery';
import { usePermissions } from '@/lib/permissions';
import { allows } from '../../../../shared/permissions';
import {
  applyBoardChange,
  BOARD_COLUMNS,
  boardEditable,
  dropStatus,
  loadColumn,
  companyClock,
  isLate,
  onBoard,
  pieceCount,
  shortJobName,
  type BoardPatch,
  type BoardRange,
  type ShopReceipt,
} from '../../../../shared/shop';
import { meteoUrl, parseForecast, rainLabel, type JobForecast } from '../../../../shared/weather';

const REFRESH_MS = 20_000;

export default function LiveBoard() {
  const { token, user, view } = useAuth();
  const company = useCompany() ?? MULL_COMPANY;
  const { kiosk, setKiosk } = useKiosk();
  const width = useWindowDimensions().width;
  const [loads, setLoads] = useState<Shipment[]>([]);
  const [receipts, setReceipts] = useState<ShopReceipt[]>([]);
  const [range, setRange] = useState<BoardRange>('today');
  const [job, setJob] = useState('');
  const [display, setDisplay] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const [updated, setUpdated] = useState<Date | null>(null);
  const [offline, setOffline] = useState(false);
  const [error, setError] = useState('');
  const [undo, setUndo] = useState<{ label: string; previous: Shipment } | null>(null);
  const [weather, setWeather] = useState<JobForecast | null>(null);
  const [drag, setDrag] = useState<{ id: string; x: number; y: number; over: string | null } | null>(null);
  const [showDelivered, setShowDelivered] = useState(false);
  const settings = company.delivery ?? defaultDeliverySettings(company.shortName);
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ jobNumber: '260149', jobName: '', pieces: 'TBD', weight: '', truck: '', driver: '', shipTime: '15:00', notes: '' });
  const editing = useRef(false);
  const zone = company.timezone || 'America/New_York';
  const today = companyClock(now, zone).date;
  const permissions = usePermissions();
  const editable = allows(permissions.deliveries, 'edit') && !display;

  useEffect(() => () => setKiosk(false), [setKiosk]);

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    const down = () => setOffline(true);
    const up = () => setOffline(false);
    if (typeof navigator !== 'undefined' && navigator.onLine === false) setOffline(true);
    window.addEventListener('offline', down);
    window.addEventListener('online', up);
    return () => {
      clearInterval(timer);
      window.removeEventListener('offline', down);
      window.removeEventListener('online', up);
    };
  }, []);

  useEffect(() => {
    if (!company.features.weather || company.latitude == null || company.longitude == null) return;
    let stop = false;
    fetch(meteoUrl(company.latitude, company.longitude))
      .then((response) => response.json())
      .then((body) => {
        if (stop) return;
        setWeather(parseForecast(
          { jobNumber: 'shop', jobName: company.shortName, latitude: company.latitude as number, longitude: company.longitude as number },
          body,
          DEFAULT_WIND,
          companyClock(new Date(), zone).date,
        ));
      })
      .catch(() => setWeather(null));
    return () => {
      stop = true;
    };
  }, [company, zone]);

  useEffect(() => {
    if (!token || !view || !allows(permissions.deliveries, 'view')) return;
    let stop = false;
    async function reload() {
      if (editing.current) return;
      try {
        const [loadsRes, receiptsRes] = await Promise.all([
          api<{ shipments: Shipment[] }>('/api/shop/deliveries', { token }),
          api<{ receipts: ShopReceipt[] }>('/api/shop/receipts', { token }),
        ]);
        if (stop) return;
        setLoads(loadsRes.shipments);
        setReceipts(receiptsRes.receipts);
        setUpdated(new Date());
        setOffline(typeof navigator !== 'undefined' && navigator.onLine === false);
      } catch {
        if (!stop) setOffline(true);
      }
    }
    void reload();
    const timer = setInterval(() => void reload(), REFRESH_MS);
    const onStorage = (event: StorageEvent) => {
      if (event.key?.startsWith('fieldops-demo')) void reload();
    };
    window.addEventListener('storage', onStorage);
    return () => {
      stop = true;
      clearInterval(timer);
      window.removeEventListener('storage', onStorage);
    };
  }, [token, view]);

  const visible = useMemo(
    () => loads.filter((load) => onBoard(load, range, today) && (!job || load.jobNumber === job)),
    [loads, range, today, job],
  );
  const jobs = [...new Set(loads.map((load) => load.jobNumber))];
  const incoming = receipts.filter((row) => {
    if (range === 'tomorrow') return row.expectedOn === addDay(today);
    if (range === 'week') return row.expectedOn >= today && row.expectedOn <= addDay(today, 6);
    return row.expectedOn === today || (row.status === 'expected' && row.expectedOn < today);
  });

  if (!view || !allows(permissions.deliveries, 'view')) {
    return <View style={{ flex: 1, backgroundColor: theme.bg, padding: 24 }}><Text>You do not have access to the live board.</Text></View>;
  }

  async function save(load: Shipment, patch: BoardPatch, label: string) {
    if (!token || !user) return;
    const optimistic = applyBoardChange(load, patch, user.name, new Date().toISOString());
    if (!optimistic.ok) {
      setError(optimistic.error);
      return;
    }
    setLoads((rows) => rows.map((row) => (row.id === load.id ? optimistic.shipment : row)));
    setUndo({ label, previous: load });
    try {
      const data = await api<{ shipment: Shipment }>(`/api/shipments/${load.id}`, { method: 'PUT', token, body: { board: true, ...patch } });
      setLoads((rows) => rows.map((row) => (row.id === load.id ? data.shipment : row)));
      setError('');
    } catch (err) {
      setLoads((rows) => rows.map((row) => (row.id === load.id ? load : row)));
      setUndo(null);
      setError(errorText(err));
    }
  }

  async function undoLast() {
    if (!undo || !token) return;
    const previous = undo.previous;
    setUndo(null);
    await save(loads.find((row) => row.id === previous.id) ?? previous, {
      status: previous.status,
      truck: previous.truck,
      driver: previous.driver,
      shipTime: previous.shipTime ?? '',
      notes: previous.notes ?? '',
      pieces: previous.pieces,
      weightLb: previous.weightLb ?? null,
      shipDate: previous.shipDate,
      loadNumber: previous.loadNumber,
    }, 'Undone');
  }

  async function addLoad() {
    if (!token || !user) return;
    const shipDate = range === 'tomorrow' ? addDay(today) : today;
    const count = loads.filter((load) => load.jobNumber === form.jobNumber).length + 1;
    try {
      const data = await api<{ shipment: Shipment }>('/api/shipments', {
        method: 'POST',
        token,
        body: {
          board: true,
          jobNumber: form.jobNumber,
          jobName: form.jobName || loads.find((load) => load.jobNumber === form.jobNumber)?.jobName || '',
          loadNumber: `${form.jobNumber}-${count}`,
          pieces: form.pieces || 'TBD',
          truck: form.truck,
          driver: form.driver,
          shipDate,
          shipTime: form.shipTime || '15:00',
          weightLb: form.weight ? Number(form.weight) : undefined,
          notes: form.notes,
          status: 'Scheduled',
          deliveryTime: form.shipTime || 'TBD',
        },
      });
      setLoads((rows) => [data.shipment, ...rows]);
      setAdding(false);
      setError('');
    } catch (err) {
      setError(errorText(err));
    }
  }

  async function markReceipt(row: ShopReceipt, status: 'received' | 'issue') {
    if (!token) return;
    const previous = receipts;
    setReceipts((items) => items.map((item) => (item.id === row.id ? { ...item, status, receivedOn: status === 'received' ? today : item.receivedOn } : item)));
    try {
      const data = await api<{ receipt: ShopReceipt }>(`/api/shop/receipts/${row.id}`, { method: 'PUT', token, body: { status } });
      setReceipts((items) => items.map((item) => (item.id === row.id ? data.receipt : item)));
    } catch (err) {
      setReceipts(previous);
      setError(errorText(err));
    }
  }

  const dragged = drag ? loads.find((load) => load.id === drag.id) : null;
  const clock = new Intl.DateTimeFormat('en-US', { timeZone: zone, weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(now);

  return (
    <View testID="live-board" style={{ flex: 1, backgroundColor: theme.bg }}>
      <View style={{ backgroundColor: theme.blue, paddingHorizontal: 16, paddingVertical: 12, gap: 8 }}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 12 }}>
          <Text style={{ color: theme.white, fontSize: 28, fontWeight: '800' }}>{company.shortName}</Text>
          <Text testID="board-clock" style={{ color: theme.white, fontSize: 22, fontWeight: '700' }}>{clock}</Text>
          <View style={{ flex: 1 }} />
          {offline ? <Text testID="board-offline" style={{ color: theme.amber, fontWeight: '800', fontSize: 16 }}>Offline</Text> : null}
          {display ? <Text style={{ color: theme.white, fontWeight: '800' }}>Display only</Text> : null}
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
          {BOARD_COLUMNS.filter((column) => column.status !== 'delivered' || showDelivered).map((column) => (
            <Text key={column.status} style={{ color: theme.white, fontSize: 16, fontWeight: '700' }}>
              {column.label} {visible.filter((load) => loadColumn(load.status, settings) === column.status).length}
            </Text>
          ))}
          <Pressable testID="board-delivered" onPress={() => setShowDelivered((value) => !value)} style={{ backgroundColor: theme.white, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8 }}>
            <Text style={{ color: theme.blue, fontWeight: '800' }}>{showDelivered ? 'Hide delivered' : 'Show delivered'}</Text>
          </Pressable>
          <Text style={{ color: theme.white, fontSize: 16 }}>
            {weather ? `Wind ${weather.sustainedMph ?? '—'} mph · ${rainLabel(weather.precipChance)}` : company.features.weather ? 'Weather unavailable' : 'Weather off'}
          </Text>
          <Text style={{ color: theme.white, fontSize: 14 }}>Last updated {updated ? new Intl.DateTimeFormat('en-US', { timeZone: zone, hour: 'numeric', minute: '2-digit' }).format(updated) : '—'}</Text>
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
          {(['today', 'tomorrow', 'week'] as BoardRange[]).map((item) => (
            <Pressable key={item} testID={`board-${item}`} onPress={() => setRange(item)} style={{ backgroundColor: range === item ? theme.white : 'transparent', borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8 }}>
              <Text style={{ color: range === item ? theme.blue : theme.white, fontWeight: '800' }}>{item === 'today' ? 'Today' : item === 'tomorrow' ? 'Tomorrow' : 'This week'}</Text>
            </Pressable>
          ))}
          <Pressable onPress={() => setJob('')} style={{ paddingHorizontal: 8, paddingVertical: 8 }}>
            <Text style={{ color: job ? theme.white : theme.amber, fontWeight: '700' }}>All jobs</Text>
          </Pressable>
          {jobs.map((number) => (
            <Pressable key={number} onPress={() => setJob(number)} style={{ paddingHorizontal: 8, paddingVertical: 8 }}>
              <Text style={{ color: job === number ? theme.amber : theme.white, fontWeight: '700' }}>{number}</Text>
            </Pressable>
          ))}
          <View style={{ flex: 1 }} />
          <Pressable testID="board-kiosk" onPress={() => setKiosk(!kiosk)} style={{ backgroundColor: theme.white, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8 }}>
            <Text style={{ color: theme.blue, fontWeight: '800' }}>{kiosk ? 'Exit full screen' : 'Full screen'}</Text>
          </Pressable>
          <Pressable testID="board-display" onPress={() => { setDisplay((value) => !value); setKiosk(true); }} style={{ backgroundColor: display ? theme.amber : theme.white, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8 }}>
            <Text style={{ fontWeight: '800' }}>{display ? 'Exit display' : 'Display'}</Text>
          </Pressable>
          {editable ? (
            <Pressable testID="board-add" onPress={() => { setForm((current) => ({ ...current, jobNumber: job || jobs[0] || '260149' })); setAdding(true); }} style={{ backgroundColor: theme.white, borderRadius: 8, paddingHorizontal: 14, paddingVertical: 8 }}>
              <Text style={{ color: theme.blue, fontWeight: '800', fontSize: 18 }}>+ Load</Text>
            </Pressable>
          ) : null}
        </View>
      </View>
      <ErrorText text={error} />
      <View style={{ flex: 1, flexDirection: width >= 720 ? 'row' : 'column', gap: 8, padding: 8 }}>
        {BOARD_COLUMNS.filter((column) => column.status !== 'delivered' || showDelivered).map((column) => (
          <View key={column.status} testID={`column-${column.status}`} style={{ flex: 1, minHeight: 180, backgroundColor: drag?.over === column.status ? theme.amberBg : theme.brandLight, borderRadius: 12, padding: 8 }}>
            <Text style={{ fontSize: 20, fontWeight: '800', marginBottom: 8 }}>{column.label}</Text>
            <ScrollView contentContainerStyle={{ gap: 8 }}>
              {visible.filter((load) => loadColumn(load.status, settings) === column.status).map((load) => (
                <Card
                  key={load.id}
                  load={load}
                  late={isLate(load, now, zone)}
                  editable={editable}
                  onSave={(patch, label) => void save(load, patch, label)}
                  onEdit={(active) => { editing.current = active; }}
                  onDrag={(x, y) => beginDrag(load, x, y)}
                />
              ))}
            </ScrollView>
          </View>
        ))}
      </View>
      <View testID="board-incoming" style={{ borderTopWidth: 1, borderTopColor: theme.line, backgroundColor: theme.white, padding: 10, gap: 8 }}>
        <Text style={{ fontWeight: '800', fontSize: 16 }}>Incoming</Text>
        <ScrollView horizontal contentContainerStyle={{ gap: 8 }}>
          {incoming.map((row) => (
            <View key={row.id} style={{ width: 280, borderWidth: 1, borderColor: theme.line, borderRadius: 10, padding: 8, gap: 4 }}>
              <Text style={{ fontWeight: '800' }}>{row.supplier}</Text>
              <Text>{row.description}</Text>
              <Text style={{ color: theme.muted }}>{row.poNumber} · {row.expectedOn} · {row.status}</Text>
              {editable && row.status === 'expected' ? (
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <Pressable testID={`receipt-received-${row.id}`} onPress={() => void markReceipt(row, 'received')} style={{ backgroundColor: theme.blue, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8 }}>
                    <Text style={{ color: theme.white, fontWeight: '800' }}>Received</Text>
                  </Pressable>
                  <Pressable testID={`receipt-issue-${row.id}`} onPress={() => void markReceipt(row, 'issue')} style={{ backgroundColor: theme.red, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8 }}>
                    <Text style={{ color: theme.white, fontWeight: '800' }}>Issue</Text>
                  </Pressable>
                </View>
              ) : null}
            </View>
          ))}
          {!incoming.length ? <Text style={{ color: theme.muted }}>Nothing expected.</Text> : null}
        </ScrollView>
      </View>
      {undo && undo.label !== 'Undone' ? (
        <Pressable testID="board-undo" onPress={() => void undoLast()} style={{ position: 'absolute', bottom: 24, alignSelf: 'center', backgroundColor: theme.ink, borderRadius: 12, paddingHorizontal: 16, paddingVertical: 12 }}>
          <Text style={{ color: theme.white, fontWeight: '800', fontSize: 16 }}>{undo.label} · Undo</Text>
        </Pressable>
      ) : null}
      {dragged && drag ? (
        <View pointerEvents="none" style={{ position: 'absolute', left: drag.x + 8, top: drag.y + 8, width: 260, backgroundColor: theme.white, borderRadius: 12, padding: 12, borderWidth: 2, borderColor: theme.blue }}>
          <Text style={{ fontWeight: '800', fontSize: 18 }}>{dragged.loadNumber}</Text>
          <Text>{statusLabel(drag.over ?? dragged.status)}</Text>
        </View>
      ) : null}
      {adding ? (
        <View testID="board-add-form" style={{ position: 'absolute', left: 24, right: 24, top: 120, backgroundColor: theme.white, borderRadius: 16, padding: 16, gap: 8, borderWidth: 1, borderColor: theme.line }}>
          <Text style={{ fontSize: 22, fontWeight: '800' }}>New load</Text>
          <FieldLine label="Job" value={form.jobNumber} onChange={(jobNumber) => setForm({ ...form, jobNumber })} />
          <FieldLine label="Pieces" value={form.pieces} onChange={(pieces) => setForm({ ...form, pieces })} />
          <FieldLine label="Weight" value={form.weight} onChange={(weight) => setForm({ ...form, weight })} />
          <FieldLine label="Truck" value={form.truck} onChange={(truck) => setForm({ ...form, truck })} />
          <FieldLine label="Driver" value={form.driver} onChange={(driver) => setForm({ ...form, driver })} />
          <FieldLine label="Time" value={form.shipTime} onChange={(shipTime) => setForm({ ...form, shipTime })} />
          <FieldLine label="Notes" value={form.notes} onChange={(notes) => setForm({ ...form, notes })} />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button testID="board-add-save" label="Add load" onPress={() => void addLoad()} />
            <Button label="Cancel" tone="outline" onPress={() => setAdding(false)} />
          </View>
        </View>
      ) : null}
    </View>
  );

  function beginDrag(load: Shipment, x: number, y: number) {
    if (!editable || Platform.OS !== 'web') return;
    const startX = x;
    const startY = y;
    let moved = false;
    const move = (event: PointerEvent) => {
      if (Math.hypot(event.clientX - startX, event.clientY - startY) < 8 && !moved) return;
      moved = true;
      setDrag({ id: load.id, x: event.clientX, y: event.clientY, over: columnAt(event.clientX, event.clientY) });
    };
    const up = (event: PointerEvent) => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      const status = moved ? columnAt(event.clientX, event.clientY) : null;
      setDrag(null);
      const next = status ? dropStatus(status, load.status, settings) : null;
      if (next && next !== load.status) void save(load, { status: next }, `${load.loadNumber} → ${statusLabel(next)}`);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  }
}

function columnAt(x: number, y: number): string | null {
  let node = document.elementFromPoint(x, y) as HTMLElement | null;
  while (node) {
    const id = node.getAttribute?.('data-testid') ?? '';
    if (id.startsWith('column-')) return id.slice('column-'.length);
    node = node.parentElement;
  }
  return null;
}

function addDay(iso: string, days = 1): string {
  const [year, month, day] = iso.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  date.setDate(date.getDate() + days);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function Card({
  load,
  late,
  editable,
  onSave,
  onEdit,
  onDrag,
}: {
  load: Shipment;
  late: boolean;
  editable: boolean;
  onSave: (patch: BoardPatch, label: string) => void;
  onEdit: (active: boolean) => void;
  onDrag: (x: number, y: number) => void;
}) {
  const next = load.status === 'Scheduled' ? 'Loading' : load.status === 'Loading' ? 'Ready to Ship' : load.status === 'Ready to Ship' ? 'Delivered' : load.status === 'Delivered' ? null : 'Loading';
  return (
    <View
      testID={`board-card-${load.loadNumber}`}
      ref={(node) => {
        if (Platform.OS !== 'web' || !node) return;
        const el = node as unknown as HTMLElement;
        el.style.touchAction = 'none';
        el.onpointerdown = (event) => {
          const target = event.target as HTMLElement | null;
          const marker = target?.closest?.('[data-testid^="advance-"], [data-testid$="-input"], input, textarea');
          if (marker) return;
          onDrag(event.clientX, event.clientY);
        };
      }}
      style={{ backgroundColor: theme.white, borderRadius: 12, padding: 12, gap: 4, borderWidth: 1, borderColor: late ? theme.red : theme.line }}
    >
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
        <Text style={{ fontSize: 22, fontWeight: '800' }}>{load.jobNumber}</Text>
        {late ? <Text testID={`late-${load.loadNumber}`} style={{ color: theme.white, backgroundColor: theme.red, fontWeight: '800', paddingHorizontal: 8, paddingVertical: 2, overflow: 'hidden', borderRadius: 6 }}>LATE</Text> : null}
      </View>
      <Text style={{ fontSize: 16, color: theme.muted }}>{shortJobName(load.jobName)}</Text>
      <Text style={{ fontSize: 18, fontWeight: '700' }}>{load.loadNumber} · {pieceCount(load)} pcs · {load.weightLb != null ? `${load.weightLb.toLocaleString('en-US')} lb` : '— lb'}</Text>
      <Text style={{ fontWeight: '700' }}>{statusLabel(load.status)}</Text>
      <Inline label="Trailer #" value={load.trailer || load.truck} editable={editable} testID={`field-truck-${load.loadNumber}`} onEdit={onEdit} onSave={(trailer) => onSave({ trailer }, `${load.loadNumber} trailer`)} />
      <Inline label="Shipper" value={load.shipper ?? ''} editable={editable} testID={`field-shipper-${load.loadNumber}`} onEdit={onEdit} onSave={(shipper) => onSave({ shipper }, `${load.loadNumber} shipper`)} />
      <Inline label="Truck" value={load.truckType ?? ''} editable={editable} testID={`field-type-${load.loadNumber}`} onEdit={onEdit} onSave={(truckType) => onSave({ truckType }, `${load.loadNumber} truck`)} />
      <Inline label="Due" value={load.shipDate} editable={editable} testID={`field-date-${load.loadNumber}`} onEdit={onEdit} onSave={(shipDate) => onSave({ shipDate }, `${load.loadNumber} date`)} />
      <Inline label="Time" value={load.deliveryTime || load.shipTime || ''} editable={editable} testID={`field-time-${load.loadNumber}`} onEdit={onEdit} onSave={(deliveryTime) => onSave({ deliveryTime }, `${load.loadNumber} time`)} />
      <Inline label="Pieces" value={load.pieces} editable={editable} testID={`field-pieces-${load.loadNumber}`} onEdit={onEdit} onSave={(pieces) => onSave({ pieces }, `${load.loadNumber} pieces`)} />
      <Inline label="Weight" value={load.weightLb != null ? String(load.weightLb) : ''} editable={editable} testID={`field-weight-${load.loadNumber}`} onEdit={onEdit} onSave={(value) => onSave({ weightLb: Number(value) }, `${load.loadNumber} weight`)} />
      <Inline label="Notes" value={load.notes ?? ''} editable={editable} testID={`field-notes-${load.loadNumber}`} onEdit={onEdit} onSave={(notes) => onSave({ notes }, `${load.loadNumber} notes`)} />
      {editable && next ? (
        <Pressable testID={`advance-${load.loadNumber}`} onPress={() => onSave({ status: next }, `${load.loadNumber} → ${statusLabel(next)}`)} style={{ marginTop: 6, backgroundColor: theme.blue, borderRadius: 10, minHeight: 48, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: theme.white, fontWeight: '800', fontSize: 18 }}>Advance</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function Inline({
  label,
  value,
  editable,
  testID,
  onSave,
  onEdit,
}: {
  label: string;
  value: string;
  editable: boolean;
  testID: string;
  onSave: (value: string) => void;
  onEdit: (active: boolean) => void;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(value);
  if (!editable) return <Text style={{ fontSize: 15 }}>{label}: {value || '—'}</Text>;
  if (!open) {
    return (
      <Pressable testID={testID} onPress={() => { setDraft(value); setOpen(true); onEdit(true); }} style={{ minHeight: 28, justifyContent: 'center' }}>
        <Text style={{ fontSize: 15 }}>{label}: {value || '—'}</Text>
      </Pressable>
    );
  }
  return (
    <View>
      <TextInput
        testID={`${testID}-input`}
        autoFocus
        value={draft}
        onChangeText={setDraft}
        onBlur={() => {
          setOpen(false);
          onEdit(false);
          if (draft.trim() !== value) onSave(draft);
        }}
        style={{ height: 36, borderWidth: 1, borderColor: theme.blue, borderRadius: 8, paddingHorizontal: 8, backgroundColor: theme.white, fontSize: 16 }}
      />
    </View>
  );
}

function FieldLine({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <TextInput
      value={value}
      onChangeText={onChange}
      placeholder={label}
      placeholderTextColor={theme.muted}
      style={{ height: 40, borderWidth: 1, borderColor: theme.line, borderRadius: 8, paddingHorizontal: 10, backgroundColor: theme.white }}
    />
  );
}
