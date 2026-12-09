import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, Text, TextInput, View } from 'react-native';
import { Button, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { CONTACTS, type Contact } from '@/lib/guide';
import { callNumber, emailTo, textNumber } from '@/lib/links';
import { getItem, setItem } from '@/lib/storage';
import { theme, type as font } from '@/lib/theme';

export default function ContactsScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const [contacts, setContacts] = useState<Contact[]>(CONTACTS);
  const [query, setQuery] = useState('');
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const cached = await getItem('mull_contacts');
      if (!cancelled && cached) {
        try {
          const parsed = JSON.parse(cached) as Contact[];
          if (parsed.length) setContacts(parsed);
        } catch {
          /* keep the bundled directory */
        }
      }
      try {
        const data = await api<{ contacts: Contact[] }>('/api/contacts');
        if (cancelled) return;
        setContacts(data.contacts);
        setOffline(false);
        await setItem('mull_contacts', JSON.stringify(data.contacts));
      } catch {
        if (!cancelled) setOffline(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const needle = query.trim().toLowerCase();
  const visible = contacts.filter((contact) => {
    if (!needle) return true;
    return [contact.name, contact.title, contact.department, contact.phone, contact.email]
      .join(' ')
      .toLowerCase()
      .includes(needle);
  });

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <TopBar title="CONTACTS" subtitle="Example directory. These are not real people." />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        <TextInput
          testID="contact-search"
          value={query}
          onChangeText={setQuery}
          placeholder="Search name, title, phone"
          placeholderTextColor="#5C5346"
          style={{
            minHeight: 64,
            borderWidth: 3,
            borderColor: theme.ink,
            borderRadius: 14,
            paddingHorizontal: 14,
            fontSize: 20,
            fontWeight: '700',
            backgroundColor: theme.white,
            color: theme.ink,
          }}
        />
        {offline ? (
          <Text style={{ fontSize: font.label, fontWeight: '800' }}>Showing the directory saved on this phone.</Text>
        ) : null}
        {user?.role === 'admin' ? (
          <Button label="Add contact" onPress={() => router.push('/contacts/edit')} />
        ) : null}
        {visible.map((contact) => (
          <View
            key={contact.id}
            style={{ backgroundColor: theme.white, borderWidth: 3, borderColor: theme.ink, borderRadius: 14, padding: 14, gap: 8 }}
          >
            <Text style={{ fontSize: 22, fontWeight: '900' }}>{contact.name}</Text>
            <Text style={{ fontSize: font.body, fontWeight: '700' }}>{contact.title}</Text>
            <Text style={{ fontSize: font.label, fontWeight: '800' }}>{contact.department}</Text>
            <Text style={{ fontSize: font.body, fontWeight: '700' }}>{contact.phone}</Text>
            <Text style={{ fontSize: font.body, fontWeight: '700' }}>{contact.email}</Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Button label="Call" flex onPress={() => void callNumber(contact.phone)} />
              <Button label="Text" tone="outline" flex onPress={() => void textNumber(contact.phone)} />
              <Button label="Email" tone="outline" flex onPress={() => void emailTo(contact.email)} />
            </View>
            {user?.role === 'admin' ? (
              <Button
                label="Edit"
                tone="outline"
                onPress={() => router.push({ pathname: '/contacts/edit', params: { id: contact.id } })}
              />
            ) : null}
          </View>
        ))}
        {!visible.length ? <Text style={{ fontSize: font.body, fontWeight: '800' }}>No one matches that search.</Text> : null}
      </ScrollView>
    </View>
  );
}
