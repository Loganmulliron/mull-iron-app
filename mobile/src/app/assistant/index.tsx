import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { Button, ErrorText, TextField, TopBar } from '@/components/ui';
import { api, errorText } from '@/lib/api';
import { useCompany } from '@/lib/company';
import { useAuth } from '@/lib/auth';
import { isDemoMode } from '@/lib/demoApi';
import { theme } from '@/lib/theme';
import { canUseAssistant, type ViewRole } from '../../../../shared/roles';
import { exportAllowed, type ReportFormat, type ReportQuery } from '../../../../shared/reports';

type Link = { label: string; href: string };
type Mailed = { sentTo: string; filename: string; subject: string; text: string; message?: string; base64?: string; contentType?: string };
type Turn = { question: string; answer: string; links: Link[]; note?: string; report: ReportQuery | null; mailed?: Mailed | null; action?: { id: string; summary: string } | null; done?: string };

const EXAMPLES = [
  'How many hours are used to date on job 260149?',
  'Email me an Excel report of hours on job 260149',
  'Which foremen didn’t turn in timesheets yesterday?',
  'Who has CPR expiring in the next 60 days?',
  'Any jobs with high wind tomorrow?',
];

export default function AssistantScreen() {
  const router = useRouter();
  const { user, token, view } = useAuth();
  const company = useCompany();
  const assistantName = company?.assistantName ?? 'Ask';
  const [question, setQuestion] = useState(EXAMPLES[0]);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (!user || !view || !canUseAssistant(view)) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.bg }}>
        <TopBar title={assistantName} />
        <Text style={{ padding: 16 }}>{assistantName} is for the field superintendent, project manager, safety coordinator, and admin.</Text>
      </View>
    );
  }

  async function deliver(report: ReportQuery, format: ReportFormat): Promise<Mailed> {
    return api<Mailed>('/api/assistant/export', {
      method: 'POST',
      token,
      body: { ...report, format },
    });
  }

  async function ask(text = question) {
    if (!token) return;
    setBusy(true);
    setError('');
    try {
      const data = await api<{ answer: string; links: Link[]; note?: string; report?: ReportQuery | null; emailed?: Mailed | null; action?: { id: string; summary: string } | null }>('/api/assistant/ask', {
        method: 'POST',
        token,
        body: { question: text },
      });
      let mailed = data.emailed ?? null;
      if (!mailed && data.report?.format) mailed = await deliver(data.report, data.report.format);
      setTurns((current) => [...current, { question: text, answer: data.answer, links: data.links ?? [], note: data.note, report: data.report ?? null, mailed, action: data.action ?? null }]);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  async function resend(index: number, format: ReportFormat) {
    const turn = turns[index];
    if (!turn?.report) return;
    setBusy(true);
    setError('');
    try {
      const mailed = await deliver(turn.report, format);
      setTurns((current) => current.map((item, itemIndex) => (itemIndex === index ? { ...item, mailed } : item)));
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <TopBar title={assistantName} subtitle={isDemoMode() ? 'Demo answers — full AI assistant turns on at launch' : 'Reports can be emailed to you'} />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 10, paddingBottom: 32 }}>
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
        {EXAMPLES.map((example) => (
          <Pressable key={example} onPress={() => { setQuestion(example); void ask(example); }}>
            <Text style={{ color: theme.blue }}>{example}</Text>
          </Pressable>
        ))}
        {turns.map((turn, index) => (
          <View key={`${turn.question}-${index}`} testID={index === turns.length - 1 ? 'ask-answer' : undefined} style={{ backgroundColor: theme.white, borderWidth: 1, borderColor: theme.line, borderRadius: 14, padding: 12, gap: 8 }}>
            <Text style={{ fontWeight: '800' }}>{turn.question}</Text>
            <Text>{turn.answer}</Text>
            {turn.action ? (
              <View testID="ask-action-card" style={{ gap: 8 }}>
                <Text style={{ fontWeight: '800' }}>{turn.action.summary}</Text>
                <Button testID="ask-confirm" label="Confirm" onPress={() => {
                  if (!token || !turn.action) return;
                  void api<{ summary: string }>('/api/assistant/confirm-action', { method: 'POST', token, body: { actionId: turn.action.id } }).then((data) => {
                    setTurns((current) => current.map((item, itemIndex) => (itemIndex === index ? { ...item, action: null, done: data.summary } : item)));
                  }).catch((err) => setError(errorText(err)));
                }} />
                <Button testID="ask-cancel" label="Cancel" tone="outline" onPress={() => setTurns((current) => current.map((item, itemIndex) => (itemIndex === index ? { ...item, action: null, done: 'Cancelled. Nothing changed.' } : item)))} />
              </View>
            ) : null}
            {turn.done ? <Text testID="ask-action-done">{turn.done}</Text> : null}
            {turn.note ? <Text style={{ color: theme.muted }}>{turn.note}</Text> : null}
            {turn.report && exportAllowed(view as ViewRole, turn.report.kind) ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                <Button testID="email-pdf" label="Email PDF" tone="outline" onPress={() => void resend(index, 'pdf')} />
                <Button testID="email-excel" label="Email Excel (.xlsx)" tone="outline" onPress={() => void resend(index, 'xlsx')} />
                {turn.mailed?.base64 ? <Button testID="download-report" label={`Download ${turn.mailed.filename.endsWith('.xlsx') ? 'Excel' : 'PDF'}`} tone="outline" onPress={() => downloadFile(turn.mailed as Mailed)} /> : null}
              </View>
            ) : null}
            {turn.mailed ? (
              <View testID="email-preview" style={{ borderWidth: 1, borderColor: theme.line, borderRadius: 12, overflow: 'hidden' }}>
                <View style={{ backgroundColor: theme.blue, padding: 10 }}>
                  <Text style={{ color: theme.white, fontWeight: '800' }}>{(company?.shortName ?? 'Company').toUpperCase()}</Text>
                </View>
                <View style={{ padding: 10, gap: 4 }}>
                  <Text testID="email-sent" style={{ fontWeight: '700' }}>{turn.mailed.message ?? `Email sent to ${turn.mailed.sentTo} with ${turn.mailed.filename}`}</Text>
                  <Text style={{ fontWeight: '700' }}>{turn.mailed.subject}</Text>
                  <Text>{turn.mailed.text}</Text>
                </View>
              </View>
            ) : null}
            {turn.links.map((link) => (
              <Button key={link.href} label={link.label} tone="outline" onPress={() => router.push(link.href as never)} />
            ))}
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

function downloadFile(file: Mailed) {
  if (Platform.OS !== 'web' || !file.base64 || !('document' in globalThis)) return;
  const binary = globalThis.atob(file.base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  const blob = new Blob([bytes], { type: file.contentType || 'application/octet-stream' });
  const url = URL.createObjectURL(blob);
  const anchor = globalThis.document.createElement('a');
  anchor.href = url;
  anchor.download = file.filename;
  anchor.click();
  URL.revokeObjectURL(url);
}
