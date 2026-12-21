import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { Button, ErrorText, TopBar } from '@/components/ui';
import { api, errorText } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { downloadExport } from '@/lib/exportFile';
import { callNumber } from '@/lib/links';
import { localISODate } from '@/lib/domain';
import { theme } from '@/lib/theme';
import { statusLabel, type Shipment } from '../../../../shared/fieldOps';
import { deliverySearchText, hideDelivered, type JobFill } from '../../../../shared/delivery';
import { deliverySection, type DeliverySection, type ShopReceipt } from '../../../../shared/shop';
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

const SECTIONS: { id: DeliverySection | ''; label: string }[] = [
  { id: '', label: 'Any date' },
  { id: 'today', label: 'Today' },
  { id: 'week', label: 'This week' },
  { id: 'later', label: 'Later' },
  { id: 'past', label: 'Past' },
];

export default function DeliveriesScreen() {
  const { token, view } = useAuth();
  const width = useWindowDimensions().width;
  const desktop = width >= 1024;
  const [tab, setTab] = useState<'out' | 'in'>('out');
  const [loads, setLoads] = useState<Shipment[]>([]);
  const [receipts, setReceipts] = useState<ShopReceipt[]>([]);
  const [options, setOptions] = useState<Options | null>(null);
  const [grouped, setGrouped] = useState(false);
  const [hideDone, setHideDone] = useState(true);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const [shipper, setShipper] = useState('');
  const [truckType, setTruckType] = useState('');
  const [pm, setPm] = useState('');
  const [bucket, setBucket] = useState<DeliverySection | ''>('');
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

  const filtered = useMemo(() => hideDelivered(loads, hideDone).filter((load) => {
    if (status && statusLabel(load.status) !== status) return false;
    if (shipper && (load.shipper ?? '') !== shipper) return false;
    if (truckType && (load.truckType ?? '') !== truckType) return false;
    if (pm && (load.pmName ?? '') !== pm) return false;
    if (bucket && deliverySection(load.shipDate, today) !== bucket) return false;
    return !query || deliverySearchText(load).includes(query.trim().toLowerCase());
  }), [loads, hideDone, status, shipper, truckType, pm, bucket, query, today]);

  if (!view || !allows(permissions.deliveries, 'view')) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.bg }}>
        <TopBar title="Deliveries" />
        <Text style={{ padding: 16 }}>You do not have access to shop deliveries.</Text>
      </View>
    );
  }

  async function savePatch(load: Shipment, patch: Partial<Shipment>) {
    if (!token) return;
    const data = await api<{ delivery: Shipment }>(`/api/deliveries/${load.id}`, { method: 'PATCH', token, body: patch });
    setLoads((rows) => rows.map((row) => (row.id === data.delivery.id ? data.delivery : row)));
    setSelected(data.delivery);
  }

  function pickJob(jobNumber: string) {
    const fill = options?.jobs.find((job) => job.jobNumber === jobNumber);
    setDraft((current) => ({
      ...current,
      jobNumber,
      jobName: fill?.jobName ?? current.jobName,
      deliveryAddress: fill?.deliveryAddress ?? '',
      siteContacts: fill?.siteContacts ?? '',
      siteContactPhones: fill?.siteContactPhones ?? '',
      pmName: fill?.pmName ?? '',
      shipper: current.shipper || options?.shippers[0] || '',
    }));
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

  async function exportSheet(format: 'csv' | 'xlsx') {
    if (!token) return;
    const file = await api<{ filename: string; contentType: string; text?: string; base64?: string }>(`/api/shop/deliveries/export?format=${format}`, { token });
    if (file.text) downloadExport({ filename: file.filename, contentType: file.contentType, base64: btoa(file.text) });
    else downloadExport(file);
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

  const jobs = [...new Set(filtered.map((load) => load.jobNumber))];
  const pmLabel = options?.pmLabel ?? 'PM';

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <TopBar title="Deliveries" subtitle={editable ? 'Delivery schedule' : 'Read only'} />
      <ScrollView testID="deliveries-page" contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 40 }}>
        <ErrorText text={error} />
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Pressable testID="deliveries-out" onPress={() => setTab('out')} style={{ padding: 8, borderRadius: 8, backgroundColor: tab === 'out' ? theme.blue : theme.white }}>
            <Text style={{ color: tab === 'out' ? theme.white : theme.ink, fontWeight: '700' }}>Outbound</Text>
          </Pressable>
          <Pressable testID="deliveries-incoming" onPress={() => setTab('in')} style={{ padding: 8, borderRadius: 8, backgroundColor: tab === 'in' ? theme.blue : theme.white }}>
            <Text style={{ color: tab === 'in' ? theme.white : theme.ink, fontWeight: '700' }}>Incoming</Text>
          </Pressable>
        </View>
        {tab === 'out' ? (
          <>
            <TextInput testID="deliveries-search" value={query} onChangeText={setQuery} placeholder="Search job, load, trailer, contact, PM" placeholderTextColor={theme.muted} style={inputStyle} />
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              <Chip label={hideDone ? 'Hide Delivered: on' : 'Hide Delivered: off'} testID="deliveries-hide-delivered" onPress={() => setHideDone((value) => !value)} />
              <Chip label={grouped ? 'One list' : 'By job'} testID="deliveries-group" onPress={() => setGrouped((value) => !value)} />
              {(options?.statuses ?? []).map((item) => <Chip key={item} label={item} onPress={() => setStatus(status === item ? '' : item)} active={status === item} />)}
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {(options?.shippers ?? []).map((item) => <Chip key={item} label={item} onPress={() => setShipper(shipper === item ? '' : item)} active={shipper === item} />)}
              {(options?.truckTypes ?? []).map((item) => <Chip key={item} label={item} onPress={() => setTruckType(truckType === item ? '' : item)} active={truckType === item} />)}
              {(options?.pms ?? []).map((item) => <Chip key={item.id} label={item.name} onPress={() => setPm(pm === item.name ? '' : item.name)} active={pm === item.name} />)}
              {SECTIONS.map((item) => <Chip key={item.label} label={item.label} onPress={() => setBucket(item.id)} active={bucket === item.id} />)}
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              <Button label="Export CSV" tone="outline" onPress={() => void exportSheet('csv')} />
              <Button label="Export Excel" tone="outline" onPress={() => void exportSheet('xlsx')} />
              {editable ? <Button testID="deliveries-import" label="Import from Excel/CSV" tone="outline" onPress={() => void importSheet()} /> : null}
              {editable ? <Button testID="deliveries-add" label="+ Load" onPress={() => { setDraft({ status: 'Not started', deliveryTime: 'TBD', truckType: 'Trailer', shipDate: today }); setAdding(true); }} /> : null}
            </View>
            {adding ? (
              <View testID="load-form" style={{ backgroundColor: theme.white, borderWidth: 1, borderColor: theme.line, borderRadius: 12, padding: 12, gap: 8 }}>
                <Text style={{ fontWeight: '800' }}>New load</Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                  {(options?.jobs ?? []).map((job) => <Chip key={job.jobNumber} testID={`load-job-${job.jobNumber}`} label={job.jobNumber} active={draft.jobNumber === job.jobNumber} onPress={() => pickJob(job.jobNumber)} />)}
                </View>
                <Field label="Project Name" value={draft.jobName ?? ''} onChange={(jobName) => setDraft({ ...draft, jobName })} />
                <Field label="Load" value={draft.loadNumber ?? ''} onChange={(loadNumber) => setDraft({ ...draft, loadNumber })} />
                <Field label="Trailer #" value={draft.trailer ?? ''} onChange={(trailer) => setDraft({ ...draft, trailer })} />
                <Choice label="Status" testID="load-status" values={options?.statuses ?? []} value={draft.status ?? 'Not started'} onChange={(next) => setDraft({ ...draft, status: next })} />
                <Choice label="Shipper" testID="load-shipper" values={options?.shippers ?? []} value={draft.shipper ?? ''} onChange={(next) => setDraft({ ...draft, shipper: next })} />
                <Choice label="Truck Type" testID="load-truck-type" values={options?.truckTypes ?? []} value={draft.truckType ?? ''} onChange={(next) => setDraft({ ...draft, truckType: next })} />
                <Field label="Due Date" value={draft.shipDate ?? ''} onChange={(shipDate) => setDraft({ ...draft, shipDate })} />
                <Field label="Delivery Time" value={draft.deliveryTime ?? ''} onChange={(deliveryTime) => setDraft({ ...draft, deliveryTime })} />
                <Field label="Delivery Address" value={draft.deliveryAddress ?? ''} onChange={(deliveryAddress) => setDraft({ ...draft, deliveryAddress })} />
                <Field label="Site Contact(s)" value={draft.siteContacts ?? ''} onChange={(siteContacts) => setDraft({ ...draft, siteContacts })} />
                <Field label="Site Contact Number(s)" value={draft.siteContactPhones ?? ''} onChange={(siteContactPhones) => setDraft({ ...draft, siteContactPhones })} />
                <Choice label={pmLabel} values={(options?.pms ?? []).map((item) => item.name)} value={draft.pmName ?? ''} onChange={(pmName) => setDraft({ ...draft, pmName })} />
                <Button testID="load-save" label="Save load" onPress={() => void createLoad()} />
              </View>
            ) : null}
            {desktop ? (
              <ScrollView horizontal testID="deliveries-table">
                <View>
                  <View style={{ flexDirection: 'row', backgroundColor: theme.brandLight, paddingVertical: 8 }}>
                    {['Job #', 'Project', 'Load', 'Trailer #', 'Status', 'Shipper', 'Truck', 'Due', 'Time', pmLabel].map((label) => (
                      <Text key={label} style={{ width: 120, fontWeight: '800', paddingHorizontal: 6 }}>{label}</Text>
                    ))}
                  </View>
                  {(grouped ? jobs.flatMap((number) => filtered.filter((load) => load.jobNumber === number)) : filtered).map((load) => (
                    <Pressable key={load.id} testID={`delivery-${load.loadNumber}`} onPress={() => setSelected(load)} style={{ flexDirection: 'row', borderBottomWidth: 1, borderColor: theme.line, backgroundColor: theme.white, paddingVertical: 8 }}>
                      <Text style={cell}>{load.jobNumber}</Text>
                      <Text style={cell}>{load.jobName}</Text>
                      <Text style={cell}>{load.loadNumber}</Text>
                      <Text style={cell}>{load.trailer || load.truck}</Text>
                      <Text style={cell}>{statusLabel(load.status)}</Text>
                      <Text style={cell}>{load.shipper}</Text>
                      <Text style={cell}>{load.truckType}</Text>
                      <Text style={cell}>{load.shipDate}</Text>
                      <Text style={cell}>{load.deliveryTime || load.shipTime}</Text>
                      <Text style={cell}>{load.pmName}</Text>
                    </Pressable>
                  ))}
                </View>
              </ScrollView>
            ) : filtered.map((load) => (
              <Pressable key={load.id} testID={`delivery-${load.loadNumber}`} onPress={() => setSelected(load)} style={{ backgroundColor: theme.white, borderWidth: 1, borderColor: theme.line, borderRadius: 12, padding: 12, gap: 2 }}>
                <Text style={{ fontWeight: '800' }}>{load.jobNumber} · {load.loadNumber}</Text>
                <Text>{load.jobName} · {statusLabel(load.status)}</Text>
                <Text style={{ color: theme.muted }}>{load.trailer || load.truck} · {load.truckType} · {load.shipDate} · {load.deliveryTime || 'TBD'}</Text>
                <Text>{load.deliveryAddress}</Text>
                {load.siteContactPhones ? <Pressable onPress={() => void callNumber(load.siteContactPhones ?? '')}><Text style={{ color: theme.blue }}>{load.siteContacts} · {load.siteContactPhones}</Text></Pressable> : null}
              </Pressable>
            ))}
            {selected ? (
              <View testID="delivery-detail" style={{ backgroundColor: theme.white, borderWidth: 1, borderColor: theme.line, borderRadius: 12, padding: 12, gap: 6 }}>
                <Text style={{ fontWeight: '800' }}>{selected.loadNumber} · {statusLabel(selected.status)}</Text>
                <Text>{selected.deliveryAddress}</Text>
                <Text>{selected.siteContacts} · {selected.siteContactPhones}</Text>
                {editable ? (
                  <>
                    <Choice label="Status" values={options?.statuses ?? []} value={statusLabel(selected.status)} onChange={(next) => void savePatch(selected, { status: next })} />
                    <Choice label="Shipper" values={options?.shippers ?? []} value={selected.shipper ?? ''} onChange={(next) => void savePatch(selected, { shipper: next })} />
                    <Choice label="Truck Type" values={options?.truckTypes ?? []} value={selected.truckType ?? ''} onChange={(next) => void savePatch(selected, { truckType: next })} />
                    <Field label="Trailer #" value={selected.trailer || selected.truck} onChange={(trailer) => void savePatch(selected, { trailer })} />
                    <Field label="Due Date" value={selected.shipDate} onChange={(shipDate) => void savePatch(selected, { shipDate })} />
                    <Field label="Delivery Time" value={selected.deliveryTime || selected.shipTime || ''} onChange={(deliveryTime) => void savePatch(selected, { deliveryTime })} />
                    <Field label="Delivery Address" value={selected.deliveryAddress ?? ''} onChange={(deliveryAddress) => void savePatch(selected, { deliveryAddress })} />
                  </>
                ) : <Text style={{ color: theme.muted }}>Read only.</Text>}
              </View>
            ) : null}
          </>
        ) : (
          <View testID="incoming-list" style={{ gap: 8 }}>
            {receipts.map((row) => (
              <View key={row.id} style={{ backgroundColor: theme.white, borderWidth: 1, borderColor: theme.line, borderRadius: 12, padding: 12, gap: 4 }}>
                <Text style={{ fontWeight: '800' }}>{row.supplier} · {row.poNumber}</Text>
                <Text>{row.description}</Text>
                <Text>Expected {row.expectedOn} · {row.status}</Text>
              </View>
            ))}
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const inputStyle = { height: 40, borderWidth: 1, borderColor: theme.line, borderRadius: 8, paddingHorizontal: 10, backgroundColor: theme.white } as const;
const cell = { width: 120, paddingHorizontal: 6 } as const;

function Chip({ label, onPress, active, testID }: { label: string; onPress: () => void; active?: boolean; testID?: string }) {
  return (
    <Pressable testID={testID} onPress={onPress} style={{ borderWidth: 1, borderColor: theme.line, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 6, backgroundColor: active ? theme.blue : theme.white }}>
      <Text style={{ color: active ? theme.white : theme.ink, fontWeight: '700' }}>{label}</Text>
    </Pressable>
  );
}

function Field({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <View style={{ gap: 4 }}>
      <Text style={{ color: theme.muted }}>{label}</Text>
      <TextInput value={value} onChangeText={onChange} style={inputStyle} />
    </View>
  );
}

function Choice({ label, values, value, onChange, testID }: { label: string; values: string[]; value: string; onChange: (value: string) => void; testID?: string }) {
  return (
    <View testID={testID} style={{ gap: 4 }}>
      <Text style={{ color: theme.muted }}>{label}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {values.map((item) => <Chip key={item} label={item} active={item === value} onPress={() => onChange(item)} />)}
      </View>
    </View>
  );
}
