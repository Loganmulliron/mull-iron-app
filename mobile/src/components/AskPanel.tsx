import { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { Button, ErrorText, TextField } from '@/components/ui';
import { api, errorText } from '@/lib/api';
import { useCompany } from '@/lib/company';
import { useAuth } from '@/lib/auth';
import { downloadExport, emailExport } from '@/lib/exportFile';
import { theme } from '@/lib/theme';
import { exportAllowed, type ReportFormat, type ReportQuery } from '../../../shared/reports';

type Turn = { question: string; answer: string; report: ReportQuery | null };

export function AskPanel() {
  const { token, view } = useAuth();
  const company = useCompany();
  const [question, setQuestion] = useState('How many hours are used to date on job 260149?');
  const [turns, setTurns] = useState<Turn[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function ask() {
    if (!token || !question.trim()) return;
    setBusy(true);
    setError('');
    try {
      const data = await api<{ answer: string; report?: ReportQuery | null }>('/api/assistant', { method: 'POST', token, body: { question } });
      setTurns((current) => [{ question, answer: data.answer, report: data.report ?? null }, ...current].slice(0, 6));
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  async function send(report: ReportQuery, format: ReportFormat) {
    if (!token) return;
    setBusy(true);
    try {
      const file = await emailExport(token, report.kind, format);
      if (file.base64) downloadExport(file);
      setError('');
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View testID="ask-panel" style={{ width: 340, borderLeftWidth: 1, borderLeftColor: theme.line, backgroundColor: theme.white }}>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 10 }}>
        <Text style={{ fontSize: 16, fontWeight: '800', color: theme.ink }}>{company?.assistantName ?? 'Ask'}</Text>
        <TextField label="Question" value={question} onChangeText={setQuestion} testID="ask-question" />
        <Button testID="ask-send" label={busy ? 'Looking…' : 'Ask'} disabled={busy} onPress={() => void ask()} />
        <ErrorText text={error} />
        {turns.map((turn) => (
          <View key={turn.question} testID="ask-answer" style={{ gap: 6, borderTopWidth: 1, borderTopColor: theme.line, paddingTop: 8 }}>
            <Text style={{ fontWeight: '700' }}>{turn.question}</Text>
            <Text>{turn.answer}</Text>
            {turn.report && view && exportAllowed(view, turn.report.kind) ? (
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Pressable onPress={() => void send(turn.report as ReportQuery, 'pdf')}><Text style={{ color: theme.blue, fontWeight: '700' }}>PDF</Text></Pressable>
                <Pressable onPress={() => void send(turn.report as ReportQuery, 'xlsx')}><Text style={{ color: theme.blue, fontWeight: '700' }}>Excel</Text></Pressable>
              </View>
            ) : null}
          </View>
        ))}
      </ScrollView>
    </View>
  );
}
