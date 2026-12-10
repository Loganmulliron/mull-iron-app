import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { Button, ErrorText, TextField, TopBar } from '@/components/ui';
import { api, errorText } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { isDemoMode } from '@/lib/demoApi';
import { theme } from '@/lib/theme';
import { canUseAssistant } from '../../../../shared/roles';

type Link = { label: string; href: string };
type Turn = { question: string; answer: string; links: Link[]; note?: string };

const EXAMPLES = [
  'How many hours are used to date on job 260149?',
  'Hours on 260149 last week',
  'Which foremen didn’t turn in timesheets yesterday?',
  'Who has CPR expiring in the next 60 days?',
  'Any jobs with high wind tomorrow?',
  'Open nonconformances on my jobs',
];

export default function AssistantScreen() {
  const router = useRouter();
  const { user, token, view } = useAuth();
  const [question, setQuestion] = useState(EXAMPLES[0]);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (!user || !view || !canUseAssistant(view)) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.bg }}>
        <TopBar title="Ask Mull Iron" />
        <Text style={{ padding: 16 }}>Ask is for the field superintendent, project manager, safety coordinator, and admin.</Text>
      </View>
    );
  }

  async function ask(text = question) {
    if (!token) return;
    setBusy(true);
    setError('');
    try {
      const data = await api<{ answer: string; links: Link[]; note?: string }>('/api/assistant', {
        method: 'POST',
        token,
        body: { question: text },
      });
      setTurns((current) => [...current, { question: text, answer: data.answer, links: data.links ?? [], note: data.note }]);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <TopBar title="Ask Mull Iron" subtitle={isDemoMode() ? 'Demo answers — full AI assistant turns on at launch' : 'Read only'} />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 10, paddingBottom: 32 }}>
        <TextField label="Question" value={question} onChangeText={setQuestion} testID="ask-question" />
        <Button testID="ask-send" label={busy ? 'Looking…' : 'Ask'} disabled={busy} onPress={() => void ask()} />
        <ErrorText text={error} />
        {EXAMPLES.map((example) => (
          <Pressable key={example} onPress={() => { setQuestion(example); void ask(example); }}>
            <Text style={{ color: theme.blue }}>{example}</Text>
          </Pressable>
        ))}
        {turns.map((turn, index) => (
          <View key={`${turn.question}-${index}`} testID={index === turns.length - 1 ? 'ask-answer' : undefined} style={{ backgroundColor: theme.white, borderWidth: 1, borderColor: theme.line, borderRadius: 14, padding: 12, gap: 6 }}>
            <Text style={{ fontWeight: '800' }}>{turn.question}</Text>
            <Text>{turn.answer}</Text>
            {turn.note ? <Text style={{ color: theme.muted }}>{turn.note}</Text> : null}
            {turn.links.map((link) => (
              <Button key={link.href} label={link.label} tone="outline" onPress={() => router.push(link.href as never)} />
            ))}
          </View>
        ))}
      </ScrollView>
    </View>
  );
}
