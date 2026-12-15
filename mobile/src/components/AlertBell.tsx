import { useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { api } from '@/lib/api';
import { useCompany } from '@/lib/company';
import { useAuth } from '@/lib/auth';
import { theme, type as font } from '@/lib/theme';

type Note = {
  id: string;
  jobNumber: string;
  threshold: number;
  title: string;
  createdAt: string;
  readAt: string | null;
  subject: string;
  text: string;
  sentTo: string;
};

export function AlertBell() {
  const { token, view } = useAuth();
  const company = useCompany();
  const [notes, setNotes] = useState<Note[]>([]);
  const [open, setOpen] = useState(false);
  const [preview, setPreview] = useState<Note | null>(null);
  const show = view === 'projectManager' || view === 'fieldSuperintendent';

  useEffect(() => {
    if (!token || !show) return;
    void api<{ notifications: Note[] }>('/api/notifications', { token }).then((data) => setNotes(data.notifications)).catch(() => setNotes([]));
  }, [token, show]);

  if (!show) return null;
  const unread = notes.filter((note) => !note.readAt).length;

  return (
    <View style={{ gap: 8 }}>
      <Pressable testID="alert-bell" onPress={() => setOpen((value) => !value)} style={{ alignSelf: 'flex-start', borderWidth: 1, borderColor: theme.line, backgroundColor: theme.white, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8 }}>
        <Text style={{ fontWeight: '700', color: theme.ink }}>Alerts{unread ? ` ${unread}` : ''}</Text>
      </Pressable>
      {open ? (
        <View testID="alert-inbox" style={{ backgroundColor: theme.white, borderWidth: 1, borderColor: theme.line, borderRadius: 14, padding: 12, gap: 8 }}>
          <Text style={{ fontWeight: '800' }}>Hour alerts</Text>
          <ScrollView style={{ maxHeight: 280 }}>
            {notes.map((note) => (
              <Pressable key={note.id} testID={`alert-${note.jobNumber}-${note.threshold}`} onPress={() => setPreview(note)} style={{ paddingVertical: 8, borderBottomWidth: 1, borderColor: theme.line }}>
                <Text style={{ fontWeight: '700' }}>{note.threshold}% · job {note.jobNumber}</Text>
                <Text style={{ color: theme.muted, fontSize: font.label }}>Email sent to {note.sentTo}</Text>
              </Pressable>
            ))}
            {!notes.length ? <Text style={{ color: theme.muted }}>No hour alerts yet.</Text> : null}
          </ScrollView>
        </View>
      ) : null}
      {preview ? (
        <View testID="email-preview" style={{ backgroundColor: theme.white, borderWidth: 1, borderColor: theme.line, borderRadius: 14, overflow: 'hidden' }}>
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
