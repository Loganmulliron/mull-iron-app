import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Button, ErrorText, TextField, TopBar } from '@/components/ui';
import { api, errorText } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import type { Contact } from '@/lib/guide';
import { theme } from '@/lib/theme';

const EMPTY = { name: '', title: '', department: '', phone: '', email: '' };

export default function EditContactScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string }>();
  const id = Array.isArray(params.id) ? params.id[0] : params.id;
  const { user, token } = useAuth();
  const [form, setForm] = useState(EMPTY);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    (async () => {
      try {
        const data = await api<{ contacts: Contact[] }>('/api/contacts', { token });
        const found = data.contacts.find((contact) => contact.id === id);
        if (!cancelled && found) {
          setForm({
            name: found.name,
            title: found.title,
            department: found.department,
            phone: found.phone,
            email: found.email,
          });
        }
      } catch (err) {
        if (!cancelled) setError(errorText(err));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id, token]);

  function set<K extends keyof typeof EMPTY>(key: K, value: string) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function save() {
    setBusy(true);
    setError('');
    try {
      if (id) {
        await api(`/api/contacts/${id}`, { method: 'PUT', token, body: form });
      } else {
        await api('/api/contacts', { method: 'POST', token, body: form });
      }
      router.back();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!id) return;
    setBusy(true);
    setError('');
    try {
      await api(`/api/contacts/${id}`, { method: 'DELETE', token });
      router.back();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  if (user && user.role !== 'admin') {
    return (
      <View style={{ flex: 1, backgroundColor: theme.bg }}>
        <TopBar title="Contacts" />
        <View style={{ padding: 16 }}>
          <ErrorText text="Only an admin can change the directory." />
        </View>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <TopBar title={id ? 'Edit contact' : 'Add contact'} />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        <ErrorText text={error} />
        <TextField label="Name" value={form.name} onChangeText={(value) => set('name', value)} />
        <TextField label="Title" value={form.title} onChangeText={(value) => set('title', value)} />
        <TextField label="Department" value={form.department} onChangeText={(value) => set('department', value)} />
        <TextField label="Phone" value={form.phone} onChangeText={(value) => set('phone', value)} keyboardType="phone-pad" />
        <TextField label="Email" value={form.email} onChangeText={(value) => set('email', value)} keyboardType="email-address" />
        <Button label={busy ? 'Saving…' : 'Save contact'} disabled={busy} onPress={() => void save()} />
        {id ? <Button label="Remove from directory" tone="outline" disabled={busy} onPress={() => void remove()} /> : null}
      </ScrollView>
    </View>
  );
}
