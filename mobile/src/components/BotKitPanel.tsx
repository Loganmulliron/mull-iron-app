import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { Button, ErrorText } from '@/components/ui';
import { api, errorText } from '@/lib/api';
import { downloadExport } from '@/lib/exportFile';
import { theme } from '@/lib/theme';

type TokenRow = { id: string; name: string; prefix: string; revoked: boolean; userId?: string };

export function BotKitPanel({ token, admin }: { token: string; admin: boolean }) {
  const [tokens, setTokens] = useState<TokenRow[]>([]);
  const [fresh, setFresh] = useState('');
  const [error, setError] = useState('');

  async function reload() {
    const path = admin ? '/api/tokens' : '/api/me/tokens';
    const data = await api<{ tokens: TokenRow[] }>(path, { token });
    setTokens(data.tokens);
  }

  useEffect(() => {
    void reload().catch((err) => setError(errorText(err)));
  }, [token, admin]);

  return (
    <View testID="bot-kit" style={{ backgroundColor: theme.white, borderWidth: 1, borderColor: theme.line, borderRadius: 12, padding: 14, gap: 8 }}>
      <Text style={{ fontWeight: '800' }}>Bot kit and API tokens</Text>
      <Text style={{ color: theme.muted }}>Create a personal token for your own assistant. The token is shown once. Company admins are Avery Chen for Mull Iron and Riley Brooks for Demo Steel Co.</Text>
      <ErrorText text={error} />
      <Button testID="bot-token-create" label="Create API token" onPress={() => {
        void api<{ token: string }>('/api/me/tokens', { method: 'POST', token, body: { name: 'Bot' } })
          .then((data) => { setFresh(data.token); return reload(); })
          .catch((err) => setError(errorText(err)));
      }} />
      {fresh ? <Text testID="bot-token-value" selectable>{fresh}</Text> : null}
      {tokens.map((item) => (
        <View key={item.id} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
          <Text>{item.prefix} · {item.name}{item.revoked ? ' · revoked' : ''}</Text>
          {!item.revoked ? <Button label="Revoke" tone="outline" onPress={() => void api(`/api/me/tokens/${item.id}`, { method: 'DELETE', token }).then(() => reload())} /> : null}
        </View>
      ))}
      <Button testID="bot-kit-download" label="Download Bot Kit (.zip)" tone="outline" onPress={() => {
        void api<{ base64: string; filename: string; contentType: string }>('/api/bot-kit', { token })
          .then((file) => downloadExport(file))
          .catch((err) => setError(errorText(err)));
      }} />
    </View>
  );
}
