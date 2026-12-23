import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { Button, ErrorText, TextField } from '@/components/ui';
import { api, errorText } from '@/lib/api';
import { useCompany } from '@/lib/company';
import { useAuth } from '@/lib/auth';
import { usePermissions } from '@/lib/permissions';
import { theme } from '@/lib/theme';
import { quickPrompts, type AssistantAction, type AssistantLink } from '../../../shared/assistantEngine';

type Turn = { question: string; answer: string; links: AssistantLink[]; action: AssistantAction | null; done?: string };

export function AskPanel({ onClose }: { onClose?: () => void }) {
  const router = useRouter();
  const { token, view } = useAuth();
  const company = useCompany();
  const permissions = usePermissions();
  const label = company?.assistantName ?? 'Ask';
  const [question, setQuestion] = useState('');
  const [turns, setTurns] = useState<Turn[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const prompts = view ? quickPrompts({ view, permissions }) : [];

  useEffect(() => {
    if (!question && prompts[0]) setQuestion(prompts[0]);
  }, [prompts, question]);

  async function ask(text = question) {
    if (!token || !text.trim()) return;
    setBusy(true);
    setError('');
    try {
      const data = await api<{ answer: string; links?: AssistantLink[]; action?: AssistantAction | null }>('/api/assistant/ask', { method: 'POST', token, body: { question: text } });
      setTurns((current) => [...current, { question: text, answer: data.answer, links: data.links ?? [], action: data.action ?? null }]);
      setQuestion('');
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  async function confirm(index: number) {
    const action = turns[index]?.action;
    if (!token || !action) return;
    setBusy(true);
    setError('');
    try {
      const data = await api<{ summary: string }>('/api/assistant/confirm-action', { method: 'POST', token, body: { actionId: action.id } });
      setTurns((current) => current.map((turn, turnIndex) => (turnIndex === index ? { ...turn, action: null, done: data.summary } : turn)));
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View testID="ask-panel" style={{ position: 'absolute', top: 0, right: 0, bottom: 0, width: 380, maxWidth: '100%', borderLeftWidth: 1, borderLeftColor: theme.line, backgroundColor: theme.white, zIndex: 8 }}>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 10, paddingBottom: 28 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Text style={{ fontSize: 18, fontWeight: '800', color: theme.ink }}>{label}</Text>
          {onClose ? <Pressable testID="ask-close" onPress={onClose}><Text style={{ color: theme.blue, fontWeight: '700' }}>Close</Text></Pressable> : null}
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {prompts.map((prompt) => (
            <Pressable key={prompt} testID={`ask-chip-${prompt.slice(0, 12)}`} onPress={() => { setQuestion(prompt); void ask(prompt); }} style={{ borderWidth: 1, borderColor: theme.line, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 6 }}>
              <Text style={{ color: theme.blue, fontWeight: '700', fontSize: 12 }}>{prompt}</Text>
            </Pressable>
          ))}
        </View>
        <TextField
          label="Question"
          value={question}
          onChangeText={setQuestion}
          testID="ask-question"
          returnKeyType="send"
          onSubmitEditing={() => { if (!busy && question.trim()) void ask(); }}
          onKeyPress={(event) => {
            const key = event.nativeEvent.key;
            const shift = Boolean((event.nativeEvent as { shiftKey?: boolean }).shiftKey);
            if (key === 'Enter' && !shift) {
              event.preventDefault?.();
              if (!busy && question.trim()) void ask();
            }
          }}
        />
        <Button testID="ask-send" label={busy ? 'Looking…' : 'Ask'} disabled={busy} onPress={() => void ask()} />
        <ErrorText text={error} />
        {turns.map((turn, index) => (
          <View key={`${turn.question}-${index}`} testID={index === turns.length - 1 ? 'ask-answer' : undefined} style={{ gap: 6, borderTopWidth: 1, borderTopColor: theme.line, paddingTop: 8 }}>
            <Text style={{ fontWeight: '700' }}>{turn.question}</Text>
            <Text>{turn.answer}</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {turn.links.map((link) => (
                <Pressable key={link.href} testID={`ask-link-${link.label}`} onPress={() => router.push(link.href as never)}>
                  <Text style={{ color: theme.blue, fontWeight: '700' }}>{link.label}</Text>
                </Pressable>
              ))}
            </View>
            {turn.action ? (
              <View testID="ask-action-card" style={{ borderWidth: 1, borderColor: theme.line, borderRadius: 12, padding: 10, gap: 8, backgroundColor: '#F8FAFC' }}>
                <Text style={{ fontWeight: '800' }}>{turn.action.summary}</Text>
                <Text style={{ color: theme.muted }}>Nothing changes until you confirm.</Text>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <Button testID="ask-confirm" label="Confirm" onPress={() => void confirm(index)} />
                  <Button testID="ask-cancel" label="Cancel" tone="outline" onPress={() => setTurns((current) => current.map((item, itemIndex) => (itemIndex === index ? { ...item, action: null, done: 'Cancelled. Nothing changed.' } : item)))} />
                </View>
              </View>
            ) : null}
            {turn.done ? <Text testID="ask-action-done" style={{ fontWeight: '700' }}>{turn.done}</Text> : null}
          </View>
        ))}
      </ScrollView>
    </View>
  );
}
