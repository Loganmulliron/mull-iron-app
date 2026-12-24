import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { api } from '@/lib/api';
import { useCompany } from '@/lib/company';
import { useAuth } from '@/lib/auth';
import { theme, type as font } from '@/lib/theme';
import { JHA_NOTIFY_THRESHOLD } from '../../../shared/jhaNotify';

type Note = {
  id: string;
  jobNumber: string;
  threshold: number;
  title: string;
  body?: string;
  createdAt: string;
  readAt: string | null;
  subject: string;
  text: string;
  sentTo: string;
};

export function AlertBell() {
  const { token, view } = useAuth();
  const company = useCompany();
  const router = useRouter();
  const [notes, setNotes] = useState<Note[]>([]);
  const [open, setOpen] = useState(false);
  const [preview, setPreview] = useState<Note | null>(null);
  const loadedAt = useRef(0);
  const show = view === 'projectManager' || view === 'fieldSuperintendent' || view === 'foreman';

  async function loadNotes(force = false) {
    if (!token || !show) return;
    if (!force && Date.now() - loadedAt.current < 15_000) return;
    try {
      const data = await api<{ notifications: Note[] }>('/api/notifications', { token });
      setNotes(data.notifications);
      loadedAt.current = Date.now();
    } catch {
      setNotes([]);
    }
  }

  useEffect(() => {
    void loadNotes();
  }, [token, show]);

  if (!show) return null;
  const unread = notes.filter((note) => !note.readAt).length;

  async function openNote(note: Note) {
    if (note.threshold === JHA_NOTIFY_THRESHOLD) {
      if (token && !note.readAt) {
        try {
          await api(`/api/notifications/${note.id}/read`, { method: 'POST', token });
          setNotes((current) => current.map((item) => (item.id === note.id ? { ...item, readAt: new Date().toISOString() } : item)));
          loadedAt.current = 0;
        } catch {
          // Keep the inbox usable if marking read fails.
        }
      }
      setOpen(false);
      router.push({ pathname: '/jha', params: { job: note.jobNumber } });
      return;
    }
    setPreview(note);
  }

  return (
    <View style={{ gap: 8, zIndex: 40, position: 'relative' }}>
      <Pressable
        testID="alert-bell"
        onPress={() => {
          setOpen((value) => !value);
          void loadNotes(true);
        }}
        style={{ alignSelf: 'flex-start', borderWidth: 1, borderColor: theme.line, backgroundColor: theme.white, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8 }}
      >
        <Text style={{ fontWeight: '700', color: theme.ink }}>Alerts{unread ? ` ${unread}` : ''}</Text>
      </Pressable>
      {open ? (
        <View testID="alert-inbox" style={{ position: 'absolute', top: 44, right: 0, width: 320, zIndex: 50, backgroundColor: theme.white, borderWidth: 1, borderColor: theme.line, borderRadius: 14, padding: 12, gap: 8, shadowColor: '#1C2434', shadowOpacity: 0.12, shadowRadius: 12, shadowOffset: { width: 0, height: 6 } }}>
          <Text style={{ fontWeight: '800' }}>Alerts</Text>
          <ScrollView style={{ maxHeight: 280 }}>
            {notes.map((note) => {
              const jha = note.threshold === JHA_NOTIFY_THRESHOLD;
              return (
                <Pressable key={note.id} testID={jha ? `alert-jha-${note.jobNumber}` : `alert-${note.jobNumber}-${note.threshold}`} onPress={() => void openNote(note)} style={{ paddingVertical: 8, borderBottomWidth: 1, borderColor: theme.line }}>
                  <Text style={{ fontWeight: '700' }}>{jha ? note.title : `${note.threshold}% · job ${note.jobNumber}`}</Text>
                  <Text style={{ color: theme.muted, fontSize: font.label }}>{jha ? (note.body || note.text) : `Email sent to ${note.sentTo}`}</Text>
                </Pressable>
              );
            })}
            {!notes.length ? <Text style={{ color: theme.muted }}>No alerts yet.</Text> : null}
          </ScrollView>
        </View>
      ) : null}
      {preview ? (
        <View testID="email-preview" style={{ position: 'absolute', top: 44, right: 0, width: 320, zIndex: 50, backgroundColor: theme.white, borderWidth: 1, borderColor: theme.line, borderRadius: 14, overflow: 'hidden' }}>
          <View style={{ backgroundColor: theme.blue, padding: 14 }}>
            <Text style={{ color: theme.white, fontWeight: '800' }}>{(company?.shortName ?? 'Company').toUpperCase()}</Text>
          </View>
          <View style={{ padding: 14, gap: 6 }}>
            <Text style={{ fontWeight: '800' }}>{preview.subject}</Text>
            <Text>Email sent to {preview.sentTo}</Text>
            <Text style={{ color: theme.ink }}>{preview.text}</Text>
          </View>
        </View>
      ) : null}
    </View>
  );
}
