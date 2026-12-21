import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Platform, ScrollView, Text, View } from 'react-native';
import { JobPicker } from '@/components/JobPicker';
import { Button, ErrorText, TextField, TopBar } from '@/components/ui';
import { api, errorText } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { localISODate } from '@/lib/domain';
import { theme } from '@/lib/theme';
import { SHIPMENT_STATUSES, statusLabel, type Shipment, type ShipmentStatus } from '../../../../shared/fieldOps';

export default function ShippingScreen() {
  const { ready, user, token } = useAuth();
  const router = useRouter();
  const [jobNumber, setJobNumber] = useState('260149');
  const [jobName, setJobName] = useState('');
  const [loads, setLoads] = useState<Shipment[]>([]);
  const [loadNumber, setLoadNumber] = useState('');
  const [pieces, setPieces] = useState('');
  const [truck, setTruck] = useState('');
  const [driver, setDriver] = useState('');
  const [shipDate, setShipDate] = useState(localISODate(new Date()));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');

  const shop = user?.role === 'shop' || user?.role === 'admin';
  const field = user?.role === 'worker' || user?.role === 'foreman' || user?.role === 'admin';

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    (async () => {
      try {
        const data = await api<{ shipments: Shipment[] }>(`/api/shipments?job=${jobNumber}`, { token });
        if (!cancelled) setLoads(data.shipments);
      } catch (err) {
        if (!cancelled) setError(errorText(err));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [token, jobNumber]);

  if (!ready) return <View style={{ flex: 1, backgroundColor: theme.bg }} />;
  if (!user || !token) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.bg }}>
        <TopBar title="Shipping" />
        <View style={{ padding: 16 }}>
          <Button label="Sign in" onPress={() => router.push({ pathname: '/sign-in', params: { next: '/shipping' } })} />
        </View>
      </View>
    );
  }

  async function create() {
    setBusy(true);
    setError('');
    try {
      const data = await api<{ shipment: Shipment }>('/api/shipments', {
        method: 'POST',
        token,
        body: { jobNumber, jobName, loadNumber, pieces: pieces || 'TBD', truck, trailer: truck, driver, shipDate, status: 'Not started' },
      });
      setLoads((current) => [data.shipment, ...current]);
      setLoadNumber('');
      setPieces('');
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  async function setStatus(load: Shipment, status: ShipmentStatus) {
    setError('');
    try {
      const data = await api<{ shipment: Shipment }>(`/api/shipments/${load.id}`, {
        method: 'PUT',
        token,
        body: { ...load, status },
      });
      setLoads((current) => current.map((item) => (item.id === load.id ? data.shipment : item)));
    } catch (err) {
      setError(errorText(err));
    }
  }

  async function deliver(load: Shipment) {
    setError('');
    try {
      const data = await api<{ shipment: Shipment }>(`/api/shipments/${load.id}/deliver`, {
        method: 'POST',
        token,
        body: { note },
      });
      setLoads((current) => current.map((item) => (item.id === load.id ? data.shipment : item)));
      setNote('');
    } catch (err) {
      setError(errorText(err));
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <TopBar title="Shipping" subtitle="Shop updates the load. The site confirms delivery." />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 40 }}>
        <Text style={{ color: theme.muted, lineHeight: 20 }}>
          Demo loads only. A later adapter can pull the same fields from Tekla PowerFab, FabSuite, or StruMIS. Each load keeps a source of demo or import.
        </Text>
        <JobPicker value={jobNumber} onChange={(number, name) => { setJobNumber(number); setJobName(name); }} testPrefix="ship-job" />
        {shop ? (
          <View style={{ backgroundColor: theme.white, borderRadius: 16, borderWidth: 1, borderColor: theme.line, padding: 16, gap: 10 }}>
            <Text style={{ fontWeight: '700' }}>New load</Text>
            <TextField label="Load number" value={loadNumber} onChangeText={setLoadNumber} />
            <TextField label="Pieces / marks" value={pieces} onChangeText={setPieces} />
            <TextField label="Truck" value={truck} onChangeText={setTruck} />
            <TextField label="Driver" value={driver} onChangeText={setDriver} />
            <TextField label="Ship date" value={shipDate} onChangeText={setShipDate} />
            <Button testID="ship-save" label={busy ? 'Saving…' : 'Add load'} disabled={busy} onPress={() => void create()} />
          </View>
        ) : null}
        <ErrorText text={error} />
        {loads.map((load) => (
          <View key={load.id} style={{ backgroundColor: theme.white, borderRadius: 16, borderWidth: 1, borderColor: theme.line, padding: 16, gap: 8 }}>
            <Text style={{ fontSize: 18, fontWeight: '700' }}>Load {load.loadNumber}</Text>
            <Text>{load.pieces}</Text>
            <Text style={{ color: theme.muted }}>{[load.trailer || load.truck, load.truckType, load.shipper, load.shipDate, load.deliveryTime || load.shipTime, load.pmName].filter(Boolean).join(' · ')}</Text>
            <Text>{load.deliveryAddress}</Text>
            <Text style={{ color: theme.blue, fontWeight: '700' }}>{statusLabel(load.status)} · {load.source}</Text>
            {shop && load.status !== 'Delivered' ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {SHIPMENT_STATUSES.filter((item) => item.id !== 'Delivered').map((item) => (
                  <Button key={item.id} label={item.label} tone={load.status === item.id ? 'ink' : 'outline'} onPress={() => void setStatus(load, item.id)} />
                ))}
              </View>
            ) : null}
            {field && load.status !== 'Delivered' ? (
              <View style={{ gap: 8 }}>
                <TextField label="Delivery note (optional)" value={note} onChangeText={setNote} />
                <Button testID={`deliver-${load.id}`} label="Confirm delivery" onPress={() => void deliver(load)} />
                {Platform.OS === 'web' ? <Text style={{ color: theme.muted, fontSize: 13 }}>A delivery photo can be added when the camera step is wired. The note is saved now.</Text> : null}
              </View>
            ) : null}
            {load.status === 'Delivered' || load.status === 'delivered' ? (
              <Text style={{ color: theme.green, fontWeight: '700' }}>Delivered by {load.deliveredBy}{load.deliveryNote ? ` · ${load.deliveryNote}` : ''}</Text>
            ) : null}
          </View>
        ))}
        {!loads.length ? <Text style={{ color: theme.muted }}>No loads for this job.</Text> : null}
      </ScrollView>
    </View>
  );
}
