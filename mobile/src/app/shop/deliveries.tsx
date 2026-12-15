import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { Button, ErrorText, TopBar } from '@/components/ui';
import { api, errorText } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { downloadExport, emailExport } from '@/lib/exportFile';
import { localISODate } from '@/lib/domain';
import { theme } from '@/lib/theme';
import { statusLabel, type Shipment } from '../../../../shared/fieldOps';
import { canEditDeliveries, canSeeDeliveries, deliverySection, type DeliverySection, type ShopReceipt } from '../../../../shared/shop';

const SECTIONS: { id: DeliverySection; label: string }[] = [
  { id: 'today', label: 'Today' },
  { id: 'week', label: 'This week' },
  { id: 'later', label: 'Later' },
  { id: 'past', label: 'Past' },
];

export default function DeliveriesScreen() {
  const { token, view } = useAuth();
  const [tab, setTab] = useState<'out' | 'in'>('out');
  const [loads, setLoads] = useState<Shipment[]>([]);
  const [receipts, setReceipts] = useState<ShopReceipt[]>([]);
  const [grouped, setGrouped] = useState(false);
  const [pastOpen, setPastOpen] = useState(false);
  const [job, setJob] = useState('');
  const [status, setStatus] = useState('');
  const [query, setQuery] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [selected, setSelected] = useState<Shipment | null>(null);
  const [error, setError] = useState('');
  const today = localISODate(new Date());
  const editable = view ? canEditDeliveries(view) : false;

  useEffect(() => {
    if (!token || !view || !canSeeDeliveries(view)) return;
    void api<{ shipments: Shipment[] }>('/api/shop/deliveries', { token }).then((data) => setLoads(data.shipments)).catch((err) => setError(errorText(err)));
    void api<{ receipts: ShopReceipt[] }>('/api/shop/receipts', { token }).then((data) => setReceipts(data.receipts)).catch(() => setReceipts([]));
  }, [token, view]);

  const filtered = useMemo(() => loads.filter((load) => {
    if (job && load.jobNumber !== job) return false;
    if (status && load.status !== status) return false;
    if (from && load.shipDate < from) return false;
    if (to && load.shipDate > to) return false;
    const hay = `${load.jobNumber} ${load.jobName} ${load.loadNumber} ${load.pieces} ${load.truck} ${load.driver} ${load.notes ?? ''}`.toLowerCase();
    return !query || hay.includes(query.trim().toLowerCase());
  }), [loads, job, status, query, from, to]);

  if (!view || !canSeeDeliveries(view)) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.bg }}>
        <TopBar title="Deliveries" />
        <Text style={{ padding: 16 }}>You do not have access to shop deliveries.</Text>
      </View>
    );
  }

  async function advance(load: Shipment) {
    if (!token) return;
    const order = ['scheduled', 'loaded', 'in_transit', 'delivered'] as const;
    const next = order[order.indexOf(load.status) + 1];
    if (!next) return;
    const data = await api<{ shipment: Shipment }>(`/api/shipments/${load.id}`, { method: 'PUT', token, body: { ...load, status: next } });
    setLoads((rows) => rows.map((row) => (row.id === data.shipment.id ? data.shipment : row)));
    setSelected(data.shipment);
  }

  async function exp(format: 'pdf' | 'xlsx') {
    if (!token) return;
    const file = await emailExport(token, 'shipping', format);
    if (file.base64) downloadExport(file);
  }

  const jobs = [...new Set(filtered.map((load) => load.jobNumber))];

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <TopBar title="Deliveries" subtitle={editable ? 'Add and update loads' : 'Read only'} />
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
            <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
              <TextInput testID="deliveries-search" value={query} onChangeText={setQuery} placeholder="Search" placeholderTextColor={theme.muted} style={{ flex: 1, minWidth: 140, height: 40, borderWidth: 1, borderColor: theme.line, borderRadius: 8, paddingHorizontal: 10, backgroundColor: theme.white }} />
              <TextInput value={job} onChangeText={setJob} placeholder="Job" placeholderTextColor={theme.muted} style={{ width: 100, height: 40, borderWidth: 1, borderColor: theme.line, borderRadius: 8, paddingHorizontal: 10, backgroundColor: theme.white }} />
              <TextInput value={status} onChangeText={setStatus} placeholder="Status" placeholderTextColor={theme.muted} style={{ width: 110, height: 40, borderWidth: 1, borderColor: theme.line, borderRadius: 8, paddingHorizontal: 10, backgroundColor: theme.white }} />
              <TextInput value={from} onChangeText={setFrom} placeholder="From" placeholderTextColor={theme.muted} style={{ width: 120, height: 40, borderWidth: 1, borderColor: theme.line, borderRadius: 8, paddingHorizontal: 10, backgroundColor: theme.white }} />
              <TextInput value={to} onChangeText={setTo} placeholder="To" placeholderTextColor={theme.muted} style={{ width: 120, height: 40, borderWidth: 1, borderColor: theme.line, borderRadius: 8, paddingHorizontal: 10, backgroundColor: theme.white }} />
              <Pressable testID="deliveries-group" onPress={() => setGrouped((value) => !value)} style={{ justifyContent: 'center' }}>
                <Text style={{ color: theme.blue, fontWeight: '700' }}>{grouped ? 'One list' : 'By job'}</Text>
              </Pressable>
            </View>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Button label="Export PDF" tone="outline" onPress={() => void exp('pdf')} />
              <Button label="Export Excel" tone="outline" onPress={() => void exp('xlsx')} />
            </View>
            {grouped ? jobs.map((number) => (
              <View key={number} testID={`delivery-job-${number}`}>
                <Text style={{ fontWeight: '800', marginBottom: 6 }}>Job {number}</Text>
                {filtered.filter((load) => load.jobNumber === number).map((load) => <Row key={load.id} load={load} onPress={() => setSelected(load)} />)}
              </View>
            )) : SECTIONS.filter((section) => section.id !== 'past' || pastOpen || true).map((section) => {
              const rows = filtered.filter((load) => deliverySection(load.shipDate, today) === section.id);
              if (section.id === 'past') {
                return (
                  <View key="past">
                    <Pressable testID="deliveries-past" onPress={() => setPastOpen((value) => !value)}>
                      <Text style={{ fontWeight: '800', color: theme.muted }}>{pastOpen ? 'Hide past' : `Past (${rows.length})`}</Text>
                    </Pressable>
                    {pastOpen ? rows.map((load) => <Row key={load.id} load={load} onPress={() => setSelected(load)} />) : null}
                  </View>
                );
              }
              return (
                <View key={section.id} testID={`deliveries-${section.id}`}>
                  <Text style={{ fontWeight: '800', marginBottom: 6 }}>{section.label}</Text>
                  {rows.map((load) => <Row key={load.id} load={load} onPress={() => setSelected(load)} />)}
                  {!rows.length ? <Text style={{ color: theme.muted }}>None.</Text> : null}
                </View>
              );
            })}
            {selected ? (
              <View testID="delivery-detail" style={{ backgroundColor: theme.white, borderWidth: 1, borderColor: theme.line, borderRadius: 12, padding: 12, gap: 6 }}>
                <Text style={{ fontWeight: '800' }}>{selected.loadNumber} · {statusLabel(selected.status)}</Text>
                <Text>Job {selected.jobNumber} {selected.jobName}</Text>
                <Text>{selected.pieces} · {selected.weightLb ?? '—'} lb · {selected.truck || 'No truck'} · {selected.driver || 'No driver'}</Text>
                <Text>{selected.notes || selected.deliveryNote || 'No notes.'}</Text>
                <Text style={{ fontWeight: '700' }}>Pieces</Text>
                {(selected.pieceList ?? []).map((piece) => <Text key={piece.mark}>{piece.mark} · {piece.qty} · {piece.weightLb} lb</Text>)}
                <Text style={{ fontWeight: '700' }}>History</Text>
                {(selected.history ?? []).map((event, index) => <Text key={`${event.at}-${index}`}>{event.at.slice(0, 10)} · {statusLabel(event.status)} · {event.by}</Text>)}
                {editable ? <Button label="Advance status" onPress={() => void advance(selected)} /> : <Text style={{ color: theme.muted }}>Read only.</Text>}
              </View>
            ) : null}
          </>
        ) : (
          <View testID="incoming-list" style={{ gap: 8 }}>
            {receipts.map((row) => (
              <View key={row.id} style={{ backgroundColor: theme.white, borderWidth: 1, borderColor: theme.line, borderRadius: 12, padding: 12, gap: 4 }}>
                <Text style={{ fontWeight: '800' }}>{row.supplier} · {row.poNumber}</Text>
                <Text>{row.description}</Text>
                <Text>Expected {row.expectedOn} · Received {row.receivedOn ?? '—'} · {row.status}</Text>
                <Text style={{ color: theme.muted }}>{row.notes}</Text>
              </View>
            ))}
            {!receipts.length ? <Text style={{ color: theme.muted }}>No incoming deliveries.</Text> : null}
          </View>
        )}
      </ScrollView>
    </View>
  );
}

function Row({ load, onPress }: { load: Shipment; onPress: () => void }) {
  return (
    <Pressable testID={`delivery-${load.loadNumber}`} onPress={onPress} style={{ backgroundColor: theme.white, borderWidth: 1, borderColor: theme.line, borderRadius: 12, padding: 12, marginBottom: 8, gap: 2 }}>
      <Text style={{ fontWeight: '800' }}>{load.jobNumber} · {load.jobName}</Text>
      <Text>{load.loadNumber} · {load.pieces} · {load.weightLb ?? '—'} lb · {statusLabel(load.status)}</Text>
      <Text style={{ color: theme.muted }}>{load.shipDate} · {load.truck || 'No truck'} · {load.driver || 'No driver'}</Text>
      {load.notes ? <Text>{load.notes}</Text> : null}
    </Pressable>
  );
}
