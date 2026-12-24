import { useEffect, useMemo, useState } from 'react';
import { Platform } from 'react-native';
import { Modal, Pressable, ScrollView, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { Button, ErrorText, TopBar } from '@/components/ui';
import { api, errorText } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { downloadExport } from '@/lib/exportFile';
import { localISODate } from '@/lib/domain';
import { theme } from '@/lib/theme';
import { statusLabel, type Shipment } from '../../../../shared/fieldOps';
import {
  activeDeliveryFilterCount,
  applyDeliveryColumnFilters,
  BLANK_FILTER,
  deliveryColumnKind,
  deliveriesForListView,
  deliveryNameTone,
  deliverySearchText,
  sortDeliveredNewestFirst,
  TRUCK_TYPES,
  truckTypeTone,
  uniqueDeliveryColumnValues,
  type DeliveryColumnFilters,
  type DeliveryColumnSort,
  type DeliveryFilterColumn,
  type DeliveryListView,
  type JobFill,
} from '../../../../shared/delivery';
import type { ShopReceipt } from '../../../../shared/shop';
import { usePermissions } from '@/lib/permissions';
import { allows } from '../../../../shared/permissions';

type Options = {
  statuses: string[];
  shippers: string[];
  truckTypes: string[];
  pms: { id: string; name: string }[];
  jobs: JobFill[];
  pmLabel: string;
};

const COLS: { key: string; label: string; width: number; filter?: DeliveryFilterColumn }[] = [
  { key: 'done', label: 'Done', width: 86, filter: 'done' },
  { key: 'job', label: 'Job #', width: 96, filter: 'job' },
  { key: 'project', label: 'Project Name', width: 168, filter: 'project' },
  { key: 'load', label: 'Load', width: 104, filter: 'load' },
  { key: 'trailer', label: 'Trailer #', width: 96, filter: 'trailer' },
  { key: 'status', label: 'Status', width: 160, filter: 'status' },
  { key: 'shipper', label: 'Shipper', width: 148, filter: 'shipper' },
  { key: 'truck', label: 'Truck Type', width: 136, filter: 'truck' },
  { key: 'due', label: 'Due Date', width: 112, filter: 'due' },
  { key: 'time', label: 'Delivery Time', width: 124, filter: 'time' },
  { key: 'address', label: 'Delivery Address', width: 212, filter: 'address' },
  { key: 'contact', label: 'Site Contact(s)', width: 148, filter: 'contact' },
  { key: 'phone', label: 'Site Contact Number(s)', width: 196, filter: 'phone' },
  { key: 'pm', label: 'PM', width: 140, filter: 'pm' },
  { key: 'edit', label: '', width: 36 },
];

function colWidth(key: string): number {
  return COLS.find((col) => col.key === key)?.width ?? 100;
}

function statusTone(status: string): { bg: string; fg: string } {
  if (status === 'Delivered') return { bg: '#E5E7EB', fg: '#374151' };
  if (status === 'Ready to Ship') return { bg: '#DCFCE7', fg: '#166534' };
  if (status === 'Loading') return { bg: '#FEF3C7', fg: '#92400E' };
  if (status === 'Fabrication') return { bg: '#DBEAFE', fg: '#1E40AF' };
  if (status === 'Not started') return { bg: '#F3F4F6', fg: '#4B5563' };
  return { bg: '#F3E8FF', fg: '#6B21A8' };
}

function categoryTone(column: DeliveryFilterColumn | null, value: string): { bg: string; fg: string } | null {
  if (column === 'truck') return truckTypeTone(value);
  if (column === 'status') return statusTone(value);
  if (column === 'done') return value === 'Delivered' ? statusTone('Delivered') : { bg: '#F3F4F6', fg: '#4B5563' };
  if (column === 'shipper' || column === 'pm') return deliveryNameTone(value);
  return null;
}

function TonePill({ label, tone }: { label: string; tone: { bg: string; fg: string } }) {
  return (
    <View style={{ alignSelf: 'flex-start', backgroundColor: tone.bg, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 }}>
      <Text numberOfLines={1} style={{ color: tone.fg, fontWeight: '800', fontSize: 11 }}>{label}</Text>
    </View>
  );
}

export default function DeliveriesScreen() {
  const { token, view } = useAuth();
  const width = useWindowDimensions().width;
  const desktop = width >= 1024;
  const [tab, setTab] = useState<'out' | 'in'>('out');
  const [loads, setLoads] = useState<Shipment[]>([]);
  const [receipts, setReceipts] = useState<ShopReceipt[]>([]);
  const [options, setOptions] = useState<Options | null>(null);
  const [listView, setListView] = useState<DeliveryListView>('active');
  const [undoMark, setUndoMark] = useState<{ id: string; jobNumber: string; loadNumber: string; previousStatus: string } | null>(null);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const [jobFilter, setJobFilter] = useState('');
  const [truckType, setTruckType] = useState('');
  const [columnFilters, setColumnFilters] = useState<DeliveryColumnFilters>({});
  const [columnSort, setColumnSort] = useState<DeliveryColumnSort | null>(null);
  const [openFilter, setOpenFilter] = useState<DeliveryFilterColumn | null>(null);
  const [menu, setMenu] = useState<string | null>(null);
  const [selected, setSelected] = useState<Shipment | null>(null);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState<Partial<Shipment>>({ status: 'Not started', deliveryTime: 'TBD', truckType: 'Trailer' });
  const [error, setError] = useState('');
  const today = localISODate(new Date());
  const permissions = usePermissions();
  const editable = allows(permissions.deliveries, 'edit');

  async function reload() {
    if (!token) return;
    const [loadRes, receiptRes, optionRes] = await Promise.all([
      api<{ shipments: Shipment[] }>('/api/shop/deliveries', { token }),
      api<{ receipts: ShopReceipt[] }>('/api/shop/receipts', { token }),
      api<Options>('/api/shop/delivery-options', { token }),
    ]);
    setLoads(loadRes.shipments);
    setReceipts(receiptRes.receipts);
    setOptions(optionRes);
  }

  useEffect(() => {
    if (!token || !view || !allows(permissions.deliveries, 'view')) return;
    void reload().catch((err) => setError(errorText(err)));
  }, [token, view]);

  const deliveredCount = loads.filter((load) => statusLabel(load.status) === 'Delivered').length;
  const viewRows = useMemo(() => deliveriesForListView(loads, listView), [loads, listView]);
  const baseRows = useMemo(() => viewRows.filter((load) => {
    if (status && statusLabel(load.status) !== status) return false;
    if (jobFilter && load.jobNumber !== jobFilter) return false;
    if (truckType && (load.truckType ?? '') !== truckType) return false;
    return !query || deliverySearchText(load).includes(query.trim().toLowerCase());
  }), [viewRows, status, jobFilter, truckType, query]);
  const filtered = useMemo(() => {
    const next = applyDeliveryColumnFilters(baseRows, columnFilters, columnSort);
    if (listView === 'delivered' && !columnSort) return sortDeliveredNewestFirst(next);
    return next;
  }, [baseRows, columnFilters, columnSort, listView]);
  const filterCount = activeDeliveryFilterCount(columnFilters) + (columnSort ? 1 : 0);
  const valueSource = useMemo(() => {
    if (!openFilter) return baseRows;
    const others = { ...columnFilters };
    delete others[openFilter];
    return applyDeliveryColumnFilters(baseRows, others, null);
  }, [baseRows, columnFilters, openFilter]);

  if (!view || !allows(permissions.deliveries, 'view')) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.bg }}>
        <TopBar title="Deliveries" />
        <Text style={{ padding: 16 }}>You do not have access to shop deliveries.</Text>
      </View>
    );
  }

  async function savePatch(load: Shipment, patch: Partial<Shipment>, options?: { undo?: boolean }) {
    if (!token) return;
    try {
      const data = await api<{ delivery: Shipment }>(`/api/deliveries/${load.id}`, { method: 'PATCH', token, body: patch });
      setLoads((rows) => rows.map((row) => (row.id === data.delivery.id ? data.delivery : row)));
      setSelected((current) => (current?.id === data.delivery.id ? data.delivery : current));
      setMenu(null);
      const becameDelivered = statusLabel(load.status) !== 'Delivered' && statusLabel(data.delivery.status) === 'Delivered';
      const leftDelivered = statusLabel(load.status) === 'Delivered' && statusLabel(data.delivery.status) !== 'Delivered';
      if (becameDelivered && !options?.undo) {
        setUndoMark({
          id: data.delivery.id,
          jobNumber: data.delivery.jobNumber,
          loadNumber: data.delivery.loadNumber,
          previousStatus: statusLabel(load.status),
        });
      } else if (leftDelivered && undoMark?.id === load.id) {
        setUndoMark(null);
      }
    } catch (err) {
      setError(errorText(err));
    }
  }

  async function undoDelivered() {
    if (!undoMark) return;
    const load = loads.find((row) => row.id === undoMark.id);
    if (!load) {
      setUndoMark(null);
      return;
    }
    await savePatch(load, { status: undoMark.previousStatus }, { undo: true });
    setUndoMark(null);
  }

  function showListView(next: DeliveryListView) {
    setListView(next);
    if (next === 'delivered') setColumnSort(null);
  }

  function fillFor(jobNumber: string): Partial<Shipment> {
    const fill = options?.jobs.find((job) => job.jobNumber === jobNumber);
    return {
      jobNumber,
      jobName: fill?.jobName ?? '',
      deliveryAddress: fill?.deliveryAddress ?? '',
      siteContacts: fill?.siteContacts ?? '',
      siteContactPhones: fill?.siteContactPhones ?? '',
      pmName: fill?.pmName ?? '',
    };
  }

  async function createLoad() {
    if (!token) return;
    try {
      await api('/api/deliveries', { method: 'POST', token, body: { ...draft, shipDate: draft.shipDate || today, loadNumber: draft.loadNumber || 'NEW' } });
      setAdding(false);
      await reload();
    } catch (err) {
      setError(errorText(err));
    }
  }

  async function removeLoad(load: Shipment) {
    if (!token) return;
    try {
      await api(`/api/deliveries/${load.id}`, { method: 'DELETE', token });
      setSelected(null);
      setLoads((rows) => rows.filter((row) => row.id !== load.id));
    } catch (err) {
      setError(errorText(err));
    }
  }

  async function exportSheet() {
    if (!token) return;
    const file = await api<{ filename: string; contentType: string; base64?: string }>('/api/shop/deliveries/export?format=xlsx', { token });
    downloadExport(file);
  }

  async function importSheet() {
    if (!token || typeof document === 'undefined') return;
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.csv,.xlsx';
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) return;
      void file.arrayBuffer().then(async (buffer) => {
        const bytes = new Uint8Array(buffer);
        const body = file.name.endsWith('.csv')
          ? { csv: new TextDecoder().decode(bytes) }
          : { xlsxBase64: btoa(String.fromCharCode(...bytes)) };
        await api('/api/shop/deliveries/import', { method: 'POST', token, body });
        await reload();
      }).catch((err) => setError(errorText(err)));
    };
    input.click();
  }

  const jobs = [...new Set(loads.map((load) => load.jobNumber))];
  const pmLabel = options?.pmLabel ?? 'PM';

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <TopBar title="Deliveries" subtitle="Excel-style working list" />
      <View testID="deliveries-toolbar" style={{ paddingHorizontal: 12, paddingVertical: 8, gap: 8, backgroundColor: theme.white, borderBottomWidth: 1, borderBottomColor: theme.line }}>
        <ErrorText text={error} />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
          <Pressable testID="deliveries-out" onPress={() => setTab('out')}><Text style={{ fontWeight: tab === 'out' ? '800' : '600', color: theme.blue }}>Outbound</Text></Pressable>
          <Pressable testID="deliveries-incoming" onPress={() => setTab('in')}><Text style={{ fontWeight: tab === 'in' ? '800' : '600', color: theme.muted }}>Incoming</Text></Pressable>
          <TextInput testID="deliveries-search" value={query} onChangeText={setQuery} placeholder="Search job, load, trailer, contact, address..." placeholderTextColor={theme.muted} style={{ flexGrow: 1, minWidth: 180, height: 34, borderWidth: 1, borderColor: theme.line, borderRadius: 8, paddingHorizontal: 8 }} />
          <Chip testID="deliveries-view-active" label="Active" active={listView === 'active'} onPress={() => showListView('active')} />
          <Chip testID="deliveries-view-delivered" label={`Delivered (${deliveredCount})`} active={listView === 'delivered'} onPress={() => showListView('delivered')} />
          <Chip testID="deliveries-view-all" label="All" active={listView === 'all'} onPress={() => showListView('all')} />
          <Filter testID="deliveries-filter-job" label={jobFilter || 'Job #'} values={jobs} onPick={(value) => setJobFilter(jobFilter === value ? '' : value)} />
          <Filter testID="deliveries-filter-status" label={status || 'Status'} values={options?.statuses ?? []} onPick={(value) => setStatus(status === value ? '' : value)} pill={(value) => statusTone(value)} />
          <Filter testID="deliveries-filter-truck" label={truckType || 'Truck Type'} values={[...(options?.truckTypes ?? TRUCK_TYPES)]} onPick={(value) => setTruckType(truckType === value ? '' : value)} pill={(value) => truckTypeTone(value)} />
          {editable ? <Button testID="deliveries-add" label="+ Add Load" onPress={() => { setDraft({ status: 'Not started', deliveryTime: 'TBD', truckType: 'Trailer', shipDate: today }); setAdding(true); }} /> : null}
          {editable ? <Button testID="deliveries-import" label="Import Excel" tone="outline" onPress={() => void importSheet()} /> : null}
          <Button testID="deliveries-export" label="Export Excel" tone="outline" onPress={() => void exportSheet()} />
          {filterCount ? (
            <Chip testID="deliveries-clear-filters" label={`Clear filters (${filterCount})`} active onPress={() => { setColumnFilters({}); setColumnSort(null); setOpenFilter(null); }} />
          ) : null}
          <Text testID="deliveries-showing" style={{ color: theme.muted, fontSize: 12, fontWeight: '700' }}>Showing {filtered.length} of {viewRows.length} deliveries</Text>
        </View>
        {undoMark ? (
          <View testID="deliveries-undo-banner" style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#EEF1FA', borderWidth: 1, borderColor: theme.blue, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8 }}>
            <Text style={{ flex: 1, fontWeight: '700', color: theme.ink }}>Marked {undoMark.jobNumber} / {undoMark.loadNumber} as Delivered</Text>
            <Pressable testID="deliveries-undo" onPress={() => void undoDelivered()} style={{ backgroundColor: theme.blue, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6 }}>
              <Text style={{ color: theme.white, fontWeight: '800' }}>Undo</Text>
            </Pressable>
          </View>
        ) : null}
      </View>
      {tab === 'in' ? (
        <ScrollView testID="incoming-list" contentContainerStyle={{ padding: 12, gap: 8 }}>
          {receipts.map((row) => (
            <View key={row.id} style={{ backgroundColor: theme.white, borderWidth: 1, borderColor: theme.line, borderRadius: 10, padding: 10 }}>
              <Text style={{ fontWeight: '800' }}>{row.supplier} · {row.poNumber}</Text>
              <Text>{row.description}</Text>
              <Text>Expected {row.expectedOn} · {row.status}</Text>
            </View>
          ))}
        </ScrollView>
      ) : desktop ? (
        <ScrollView testID="deliveries-page" style={{ flex: 1 }}>
          <ScrollView horizontal testID="deliveries-table">
            <View>
              <View testID="deliveries-header" style={{ flexDirection: 'row', backgroundColor: theme.blue, borderBottomWidth: 1, borderBottomColor: theme.brandDark, position: 'sticky' as never, top: 0, zIndex: 3 }}>
                {COLS.map((col) => {
                  const active = Boolean(col.filter && (columnFilters[col.filter] || columnSort?.column === col.filter));
                  return (
                    <View key={col.key} style={{ width: col.width, paddingHorizontal: 4, paddingVertical: 8, flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                      <Text numberOfLines={1} style={{ flex: 1, fontWeight: '800', fontSize: 12, color: theme.white }}>{col.key === 'pm' ? pmLabel : col.label}</Text>
                      {col.filter ? (
                        <Pressable
                          testID={`delivery-filter-${col.filter}`}
                          onPress={() => setOpenFilter(openFilter === col.filter ? null : col.filter ?? null)}
                          style={{ width: 18, height: 18, borderRadius: 4, alignItems: 'center', justifyContent: 'center', backgroundColor: active ? theme.white : 'rgba(255,255,255,0.16)' }}
                        >
                          <Text style={{ color: active ? theme.blue : theme.white, fontSize: 11, fontWeight: '800' }}>▾</Text>
                        </Pressable>
                      ) : null}
                    </View>
                  );
                })}
              </View>
              {filtered.map((load, index) => (
                <View key={load.id} testID={`delivery-${load.loadNumber}`} style={{ flexDirection: 'row', alignItems: 'center', minHeight: 34, backgroundColor: index % 2 ? '#F8FAFC' : theme.white, borderBottomWidth: 1, borderBottomColor: theme.line, zIndex: menu?.endsWith(load.id) ? 12 : 1, overflow: 'visible' }}>
                  <View style={{ width: colWidth('done'), alignItems: 'center' }}>
                    <Pressable testID={`delivery-done-${load.loadNumber}`} disabled={!editable} onPress={() => void savePatch(load, { status: statusLabel(load.status) === 'Delivered' ? 'Ready to Ship' : 'Delivered' })} style={{ width: 18, height: 18, borderWidth: 1, borderColor: theme.line, borderRadius: 4, backgroundColor: statusLabel(load.status) === 'Delivered' ? theme.blue : theme.white, alignItems: 'center', justifyContent: 'center' }}>
                      {statusLabel(load.status) === 'Delivered' ? <Text style={{ color: theme.white, fontSize: 12, fontWeight: '800' }}>✓</Text> : null}
                    </Pressable>
                  </View>
                  <MenuCell width={colWidth('job')} testID={`delivery-job-${load.loadNumber}`} value={load.jobNumber} open={menu === `job-${load.id}`} onToggle={() => setMenu(menu === `job-${load.id}` ? null : `job-${load.id}`)} options={(options?.jobs ?? []).map((job) => job.jobNumber)} optionPrefix={`delivery-job-option-${load.loadNumber}`} onPick={(jobNumber) => void savePatch(load, fillFor(jobNumber))} disabled={!editable} />
                  <Text testID={`delivery-project-${load.loadNumber}`} numberOfLines={1} style={{ width: colWidth('project'), paddingHorizontal: 6, fontSize: 12 }}>{load.jobName}</Text>
                  <InlineCell width={colWidth('load')} testID={`delivery-load-${load.loadNumber}`} value={load.loadNumber} disabled={!editable} onSave={(loadNumber) => void savePatch(load, { loadNumber })} />
                  <InlineCell width={colWidth('trailer')} testID={`delivery-trailer-${load.loadNumber}`} value={load.trailer || load.truck || ''} disabled={!editable} onSave={(trailer) => void savePatch(load, { trailer })} />
                  <StatusCell load={load} open={menu === `status-${load.id}`} statuses={options?.statuses ?? []} disabled={!editable} onToggle={() => setMenu(menu === `status-${load.id}` ? null : `status-${load.id}`)} onPick={(next) => void savePatch(load, { status: next })} />
                  <PillMenuCell width={colWidth('shipper')} testID={`delivery-shipper-${load.loadNumber}`} value={load.shipper ?? ''} open={menu === `shipper-${load.id}`} onToggle={() => setMenu(menu === `shipper-${load.id}` ? null : `shipper-${load.id}`)} options={options?.shippers ?? []} onPick={(shipper) => void savePatch(load, { shipper })} disabled={!editable} tone={deliveryNameTone} />
                  <TruckCell load={load} open={menu === `truck-${load.id}`} options={[...(options?.truckTypes ?? TRUCK_TYPES), load.truckType ?? ''].filter((value, index, rows) => value && rows.indexOf(value) === index)} disabled={!editable} onToggle={() => setMenu(menu === `truck-${load.id}` ? null : `truck-${load.id}`)} onPick={(next) => void savePatch(load, { truckType: next })} />
                  <InlineCell width={colWidth('due')} testID={`delivery-due-${load.loadNumber}`} value={load.shipDate} disabled={!editable} onSave={(shipDate) => void savePatch(load, { shipDate })} />
                  <InlineCell width={colWidth('time')} testID={`delivery-time-${load.loadNumber}`} value={load.deliveryTime || load.shipTime || ''} disabled={!editable} onSave={(deliveryTime) => void savePatch(load, { deliveryTime })} />
                  <InlineCell width={colWidth('address')} testID={`delivery-address-${load.loadNumber}`} value={load.deliveryAddress ?? ''} disabled={!editable} onSave={(deliveryAddress) => void savePatch(load, { deliveryAddress })} />
                  <InlineCell width={colWidth('contact')} testID={`delivery-contact-${load.loadNumber}`} value={load.siteContacts ?? ''} disabled={!editable} onSave={(siteContacts) => void savePatch(load, { siteContacts })} />
                  <InlineCell width={colWidth('phone')} testID={`delivery-phone-${load.loadNumber}`} value={load.siteContactPhones ?? ''} disabled={!editable} onSave={(siteContactPhones) => void savePatch(load, { siteContactPhones })} />
                  <PillInlineCell width={colWidth('pm')} testID={`delivery-pm-${load.loadNumber}`} value={load.pmName ?? ''} disabled={!editable} onSave={(pmName) => void savePatch(load, { pmName })} />
                  <Pressable testID={`delivery-edit-${load.loadNumber}`} onPress={() => setSelected(load)} style={{ width: 36, alignItems: 'center' }}><Text>✎</Text></Pressable>
                </View>
              ))}
            </View>
          </ScrollView>
        </ScrollView>
      ) : (
        <ScrollView testID="deliveries-page" contentContainerStyle={{ padding: 8, gap: 6, paddingBottom: 24 }}>
          {filtered.map((load) => (
            <View key={load.id} testID={`delivery-${load.loadNumber}`} style={{ backgroundColor: theme.white, borderWidth: 1, borderColor: theme.line, borderRadius: 10, padding: 8, gap: 4 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Pressable testID={`delivery-done-${load.loadNumber}`} disabled={!editable} onPress={() => void savePatch(load, { status: statusLabel(load.status) === 'Delivered' ? 'Ready to Ship' : 'Delivered' })} style={{ width: 18, height: 18, borderWidth: 1, borderColor: theme.line, borderRadius: 4, backgroundColor: statusLabel(load.status) === 'Delivered' ? theme.blue : theme.white, alignItems: 'center', justifyContent: 'center' }}>
                  {statusLabel(load.status) === 'Delivered' ? <Text style={{ color: theme.white, fontSize: 12, fontWeight: '800' }}>✓</Text> : null}
                </Pressable>
                <Pressable testID={`delivery-job-${load.loadNumber}`} onPress={() => editable && setMenu(menu === `job-${load.id}` ? null : `job-${load.id}`)}><Text style={{ fontWeight: '800' }}>{load.jobNumber}</Text></Pressable>
                <Text style={{ flex: 1 }} numberOfLines={1}>{load.loadNumber} · {load.jobName}</Text>
                <Pressable testID={`delivery-edit-${load.loadNumber}`} onPress={() => setSelected(load)}><Text>✎</Text></Pressable>
              </View>
              {menu === `job-${load.id}` ? (options?.jobs ?? []).map((job) => (
                <Pressable key={job.jobNumber} testID={`delivery-job-option-${load.loadNumber}-${job.jobNumber}`} onPress={() => void savePatch(load, fillFor(job.jobNumber))}><Text style={{ color: theme.blue }}>{job.jobNumber} · {job.jobName}</Text></Pressable>
              )) : null}
              <StatusCell load={load} open={menu === `status-${load.id}`} statuses={options?.statuses ?? []} disabled={!editable} onToggle={() => setMenu(menu === `status-${load.id}` ? null : `status-${load.id}`)} onPick={(next) => void savePatch(load, { status: next })} />
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <Text style={{ color: theme.muted, fontSize: 12 }}>{load.trailer || 'No trailer'}</Text>
                {load.truckType ? <TonePill label={load.truckType} tone={truckTypeTone(load.truckType)} /> : null}
                <Text style={{ color: theme.muted, fontSize: 12 }}>{load.shipDate} · {load.deliveryTime || 'TBD'}</Text>
              </View>
              <Text numberOfLines={1} style={{ fontSize: 12 }}>{load.deliveryAddress}</Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <Text numberOfLines={1} style={{ fontSize: 12 }}>{load.siteContacts} · {load.siteContactPhones}</Text>
                {load.shipper ? <TonePill label={load.shipper} tone={deliveryNameTone(load.shipper)} /> : null}
                {load.pmName ? <TonePill label={load.pmName} tone={deliveryNameTone(load.pmName)} /> : null}
              </View>
            </View>
          ))}
        </ScrollView>
      )}
      <ColumnFilterMenu
        column={openFilter}
        label={COLS.find((col) => col.filter === openFilter)?.label ?? ''}
        values={openFilter ? uniqueDeliveryColumnValues(valueSource, openFilter) : []}
        selected={openFilter ? columnFilters[openFilter] : undefined}
        sort={columnSort}
        onSort={(dir) => openFilter && setColumnSort({ column: openFilter, dir })}
        onChange={(next) => {
          if (!openFilter) return;
          setColumnFilters((current) => {
            const copy = { ...current };
            if (!next) delete copy[openFilter];
            else copy[openFilter] = next;
            return copy;
          });
        }}
        onClose={() => setOpenFilter(null)}
      />
      <Modal visible={adding || Boolean(selected)} transparent animationType="fade" onRequestClose={() => { setAdding(false); setSelected(null); }}>
        <View style={{ flex: 1, backgroundColor: 'rgba(15,23,42,0.35)', justifyContent: 'center', padding: 16 }}>
          <ScrollView testID={adding ? 'load-form' : 'delivery-detail'} style={{ maxHeight: '90%', backgroundColor: theme.white, borderRadius: 14 }} contentContainerStyle={{ padding: 14, gap: 8 }}>
            <Text style={{ fontWeight: '800', fontSize: 16 }}>{adding ? 'Add load' : `${selected?.loadNumber ?? ''} details`}</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {(options?.jobs ?? []).map((job) => (
                <Chip key={job.jobNumber} testID={`load-job-${job.jobNumber}`} label={job.jobNumber} active={(adding ? draft.jobNumber : selected?.jobNumber) === job.jobNumber} onPress={() => {
                  if (adding) setDraft((current) => ({ ...current, ...fillFor(job.jobNumber), shipper: current.shipper || options?.shippers[0] || '' }));
                  else if (selected) void savePatch(selected, fillFor(job.jobNumber));
                }} />
              ))}
            </View>
            {adding ? (
              <>
                <Field label="Load" value={draft.loadNumber ?? ''} onChange={(loadNumber) => setDraft({ ...draft, loadNumber })} />
                <Field label="Trailer #" value={draft.trailer ?? ''} onChange={(trailer) => setDraft({ ...draft, trailer })} />
                <Field label="Due Date" value={draft.shipDate ?? ''} onChange={(shipDate) => setDraft({ ...draft, shipDate })} />
                <Field label="Delivery Time" value={draft.deliveryTime ?? ''} onChange={(deliveryTime) => setDraft({ ...draft, deliveryTime })} />
                <Button testID="load-save" label="Save load" onPress={() => void createLoad()} />
              </>
            ) : selected ? (
              <>
                <Text testID="delivery-detail-project">{selected.jobName}</Text>
                <Text testID="delivery-detail-address">{selected.deliveryAddress}</Text>
                <Text testID="delivery-detail-contact">{selected.siteContacts} · {selected.siteContactPhones}</Text>
                <Text testID="delivery-detail-pm">{selected.pmName}</Text>
                {editable ? <Button testID="delivery-remove" label="Remove load" tone="outline" onPress={() => void removeLoad(selected)} /> : null}
              </>
            ) : null}
            <Button label="Close" tone="outline" onPress={() => { setAdding(false); setSelected(null); }} />
          </ScrollView>
        </View>
      </Modal>
    </View>
  );
}

function ColumnFilterMenu({
  column,
  label,
  values,
  selected,
  sort,
  onSort,
  onChange,
  onClose,
}: {
  column: DeliveryFilterColumn | null;
  label: string;
  values: string[];
  selected?: string[];
  sort: DeliveryColumnSort | null;
  onSort: (dir: 'asc' | 'desc') => void;
  onChange: (next: string[] | null) => void;
  onClose: () => void;
}) {
  const [search, setSearch] = useState('');
  useEffect(() => { setSearch(''); }, [column]);
  useEffect(() => {
    if (!column || Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [column, onClose]);
  if (!column) return null;
  const kind = deliveryColumnKind(column);
  const checked = selected ?? values;
  const visible = values.filter((value) => !search.trim() || value.toLowerCase().includes(search.trim().toLowerCase()));
  const sortAsc = kind === 'date' ? 'Oldest → Newest' : kind === 'number' ? 'Low → High' : 'Sort A → Z';
  const sortDesc = kind === 'date' ? 'Newest → Oldest' : kind === 'number' ? 'High → Low' : 'Sort Z → A';
  function toggle(value: string) {
    const next = checked.includes(value) ? checked.filter((item) => item !== value) : [...checked, value];
    onChange(next.length === values.length ? null : next);
  }
  return (
    <Modal visible transparent animationType="none" onRequestClose={onClose}>
      <Pressable testID="delivery-filter-backdrop" onPress={onClose} style={{ flex: 1, backgroundColor: 'rgba(15,23,42,0.18)', justifyContent: 'center', alignItems: 'center', padding: 16 }}>
        <Pressable testID={`delivery-filter-menu-${column}`} onPress={() => undefined} style={{ width: '100%', maxWidth: 320, maxHeight: '80%', backgroundColor: theme.white, borderWidth: 1, borderColor: theme.line, borderRadius: 12, padding: 12, gap: 8 }}>
          <Text style={{ fontWeight: '800' }}>{label || 'Filter'}</Text>
          <Pressable testID="delivery-filter-sort-asc" onPress={() => onSort('asc')}><Text style={{ color: sort?.column === column && sort.dir === 'asc' ? theme.blue : theme.ink, fontWeight: '700' }}>{sortAsc}</Text></Pressable>
          <Pressable testID="delivery-filter-sort-desc" onPress={() => onSort('desc')}><Text style={{ color: sort?.column === column && sort.dir === 'desc' ? theme.blue : theme.ink, fontWeight: '700' }}>{sortDesc}</Text></Pressable>
          <TextInput testID="delivery-filter-search" value={search} onChangeText={setSearch} placeholder="Search values" placeholderTextColor={theme.muted} style={{ height: 34, borderWidth: 1, borderColor: theme.line, borderRadius: 8, paddingHorizontal: 8 }} />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Chip testID="delivery-filter-select-all" label="Select all" onPress={() => onChange(null)} />
            <Chip testID="delivery-filter-clear" label="Clear" onPress={() => onChange([])} />
          </View>
          <ScrollView style={{ maxHeight: 220 }}>
            {visible.map((value) => {
              const on = checked.includes(value);
              return (
                <Pressable key={value} testID={`delivery-filter-value-${value}`} onPress={() => toggle(value)} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6 }}>
                  <View style={{ width: 16, height: 16, borderWidth: 1, borderColor: theme.blue, borderRadius: 3, backgroundColor: on ? theme.blue : theme.white }} />
                  {categoryTone(column, value) ? <TonePill label={value || BLANK_FILTER} tone={categoryTone(column, value)!} /> : <Text style={{ fontSize: 13 }}>{value || BLANK_FILTER}</Text>}
                </Pressable>
              );
            })}
            {!visible.length ? <Text style={{ color: theme.muted }}>No values match.</Text> : null}
          </ScrollView>
          <Pressable testID="delivery-filter-close" onPress={onClose}><Text style={{ color: theme.blue, fontWeight: '800' }}>Close</Text></Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

function Chip({ label, onPress, active, testID }: { label: string; onPress: () => void; active?: boolean; testID?: string }) {
  return (
    <Pressable testID={testID} onPress={onPress} style={{ borderWidth: 1, borderColor: theme.line, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 5, backgroundColor: active ? theme.blue : theme.white }}>
      <Text style={{ color: active ? theme.white : theme.ink, fontWeight: '700', fontSize: 12 }}>{label}</Text>
    </Pressable>
  );
}

function Filter({ label, values, onPick, testID, pill }: { label: string; values: string[]; onPick: (value: string) => void; testID: string; pill?: (value: string) => { bg: string; fg: string } }) {
  const [open, setOpen] = useState(false);
  return (
    <View>
      <Chip testID={testID} label={label} onPress={() => setOpen((value) => !value)} />
      {open ? (
        <View style={{ position: 'absolute', top: 30, left: 0, zIndex: 5, backgroundColor: theme.white, borderWidth: 1, borderColor: theme.line, borderRadius: 8, padding: 6, minWidth: 140, gap: 4 }}>
          {values.map((value) => (
            <Pressable key={value} testID={`${testID}-${value}`} onPress={() => { onPick(value); setOpen(false); }} style={{ paddingVertical: 4 }}>
              {pill ? <TonePill label={value} tone={pill(value)} /> : <Text>{value}</Text>}
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

function InlineCell({ value, onSave, width, testID, disabled }: { value: string; onSave: (value: string) => void; width: number; testID: string; disabled?: boolean }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(value);
  useEffect(() => { setText(value); }, [value]);
  if (!editing) {
    return (
      <Pressable testID={testID} disabled={disabled} onPress={() => setEditing(true)} style={{ width, paddingHorizontal: 6, paddingVertical: 6 }}>
        <Text numberOfLines={1} style={{ fontSize: 12 }}>{value || '—'}</Text>
      </Pressable>
    );
  }
  return (
    <TextInput
      testID={`${testID}-input`}
      autoFocus
      selectTextOnFocus
      value={text}
      onChangeText={setText}
      onBlur={() => { setEditing(false); if (text !== value) onSave(text); }}
      onSubmitEditing={() => { setEditing(false); if (text !== value) onSave(text); }}
      onKeyPress={(event) => {
        if (event.nativeEvent.key === 'Escape') { setText(value); setEditing(false); }
        if (event.nativeEvent.key === 'Enter') { setEditing(false); if (text !== value) onSave(text); }
      }}
      style={{ width, height: 28, borderWidth: 1, borderColor: theme.blue, paddingHorizontal: 4, fontSize: 12, backgroundColor: theme.white }}
    />
  );
}

function PillInlineCell({ value, onSave, width, testID, disabled }: { value: string; onSave: (value: string) => void; width: number; testID: string; disabled?: boolean }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(value);
  useEffect(() => { setText(value); }, [value]);
  if (!editing) {
    return (
      <Pressable testID={testID} disabled={disabled} onPress={() => setEditing(true)} style={{ width, paddingHorizontal: 6, paddingVertical: 6 }}>
        {value ? <TonePill label={value} tone={deliveryNameTone(value)} /> : <Text numberOfLines={1} style={{ fontSize: 12 }}>—</Text>}
      </Pressable>
    );
  }
  return (
    <TextInput
      testID={`${testID}-input`}
      autoFocus
      selectTextOnFocus
      value={text}
      onChangeText={setText}
      onBlur={() => { setEditing(false); if (text !== value) onSave(text); }}
      onSubmitEditing={() => { setEditing(false); if (text !== value) onSave(text); }}
      onKeyPress={(event) => {
        if (event.nativeEvent.key === 'Escape') { setText(value); setEditing(false); }
        if (event.nativeEvent.key === 'Enter') { setEditing(false); if (text !== value) onSave(text); }
      }}
      style={{ width, height: 28, borderWidth: 1, borderColor: theme.blue, paddingHorizontal: 4, fontSize: 12, backgroundColor: theme.white }}
    />
  );
}

function PillMenuCell({ value, options, onPick, width, testID, open, onToggle, disabled, tone }: { value: string; options: string[]; onPick: (value: string) => void; width: number; testID: string; open: boolean; onToggle: () => void; disabled?: boolean; tone: (value: string) => { bg: string; fg: string } }) {
  return (
    <View style={{ width, position: 'relative', zIndex: open ? 20 : 1 }}>
      <Pressable testID={testID} disabled={disabled} onPress={onToggle} style={{ paddingHorizontal: 6, paddingVertical: 6 }}>
        {value ? <TonePill label={value} tone={tone(value)} /> : <Text numberOfLines={1} style={{ fontSize: 12, fontWeight: '700' }}>—</Text>}
      </Pressable>
      {open ? (
        <View style={{ position: 'absolute', top: 28, left: 0, zIndex: 20, backgroundColor: theme.white, borderWidth: 1, borderColor: theme.line, borderRadius: 8, padding: 6, minWidth: 140, gap: 4 }}>
          {options.map((option) => (
            <Pressable key={option} testID={`${testID}-${option}`} onPress={() => onPick(option)} style={{ paddingVertical: 4, paddingHorizontal: 4 }}>
              <TonePill label={option} tone={tone(option)} />
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

function MenuCell({ value, options, onPick, width, testID, open, onToggle, optionPrefix, disabled }: { value: string; options: string[]; onPick: (value: string) => void; width: number; testID: string; open: boolean; onToggle: () => void; optionPrefix?: string; disabled?: boolean }) {
  return (
    <View style={{ width, position: 'relative', zIndex: open ? 20 : 1 }}>
      <Pressable testID={testID} disabled={disabled} onPress={onToggle} style={{ paddingHorizontal: 6, paddingVertical: 6 }}>
        <Text numberOfLines={1} style={{ fontSize: 12, fontWeight: '700' }}>{value || '—'}</Text>
      </Pressable>
      {open ? (
        <View style={{ position: 'absolute', top: 28, left: 0, zIndex: 20, backgroundColor: theme.white, borderWidth: 1, borderColor: theme.line, borderRadius: 8, padding: 4, minWidth: 120 }}>
          {options.map((option) => (
            <Pressable key={option} testID={optionPrefix ? `${optionPrefix}-${option}` : `${testID}-${option}`} onPress={() => onPick(option)} style={{ paddingVertical: 4, paddingHorizontal: 6 }}>
              <Text style={{ fontSize: 12 }}>{option}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

function TruckCell({ load, options, open, onToggle, onPick, disabled }: { load: Shipment; options: string[]; open: boolean; onToggle: () => void; onPick: (value: string) => void; disabled?: boolean }) {
  const label = load.truckType ?? '';
  return (
    <View style={{ width: colWidth('truck'), position: 'relative', zIndex: open ? 20 : 1 }}>
      <Pressable testID={`delivery-truck-${load.loadNumber}`} disabled={disabled} onPress={onToggle} style={{ alignSelf: 'flex-start', marginLeft: 4 }}>
        {label ? <TonePill label={label} tone={truckTypeTone(label)} /> : <Text style={{ fontSize: 12, fontWeight: '700' }}>—</Text>}
      </Pressable>
      <Modal visible={open} transparent animationType="none" onRequestClose={onToggle}>
        <Pressable onPress={onToggle} style={{ flex: 1, backgroundColor: 'rgba(15,23,42,0.15)', justifyContent: 'center', alignItems: 'center' }}>
          <View testID={`delivery-truck-menu-${load.loadNumber}`} style={{ backgroundColor: theme.white, borderWidth: 1, borderColor: theme.line, borderRadius: 10, padding: 8, minWidth: 220, gap: 6 }}>
            {options.map((option) => (
              <Pressable key={option} testID={`delivery-truck-option-${load.loadNumber}-${option}`} onPress={() => onPick(option)} style={{ paddingVertical: 6, paddingHorizontal: 8 }}>
                <TonePill label={option} tone={truckTypeTone(option)} />
              </Pressable>
            ))}
          </View>
        </Pressable>
      </Modal>
    </View>
  );
}

function StatusCell({ load, statuses, open, onToggle, onPick, disabled }: { load: Shipment; statuses: string[]; open: boolean; onToggle: () => void; onPick: (value: string) => void; disabled?: boolean }) {
  const label = statusLabel(load.status);
  const tone = statusTone(label);
  return (
    <View style={{ width: colWidth('status'), position: 'relative', zIndex: open ? 20 : 1 }}>
      <Pressable testID={`delivery-status-${load.loadNumber}`} disabled={disabled} onPress={onToggle} style={{ alignSelf: 'flex-start', marginLeft: 4, backgroundColor: tone.bg, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 }}>
        <Text style={{ color: tone.fg, fontWeight: '800', fontSize: 11 }}>{label}</Text>
      </Pressable>
      <Modal visible={open} transparent animationType="none" onRequestClose={onToggle}>
        <Pressable onPress={onToggle} style={{ flex: 1, backgroundColor: 'rgba(15,23,42,0.15)', justifyContent: 'center', alignItems: 'center' }}>
          <View testID={`delivery-status-menu-${load.loadNumber}`} style={{ backgroundColor: theme.white, borderWidth: 1, borderColor: theme.line, borderRadius: 10, padding: 8, minWidth: 220, gap: 2 }}>
            {statuses.map((status) => (
              <Pressable key={status} testID={`delivery-status-option-${load.loadNumber}-${status}`} onPress={() => onPick(status)} style={{ paddingVertical: 6, paddingHorizontal: 8 }}>
                <TonePill label={status} tone={statusTone(status)} />
              </Pressable>
            ))}
          </View>
        </Pressable>
      </Modal>
    </View>
  );
}

function Field({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <View style={{ gap: 4 }}>
      <Text style={{ color: theme.muted }}>{label}</Text>
      <TextInput value={value} onChangeText={onChange} style={{ height: 36, borderWidth: 1, borderColor: theme.line, borderRadius: 8, paddingHorizontal: 8 }} />
    </View>
  );
}
