import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { BrandLockup, Button, ErrorText, TextField, TopBar } from '@/components/ui';
import { errorText, getApiUrl } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { isDemoMode } from '@/lib/demoApi';
import { DEMO_LOGINS, DEMO_PASSWORD, DEMO_PIN } from '@/lib/guide';
import { theme, type as font } from '@/lib/theme';

const NEXT = ['/timesheets', '/nonconformances', '/toolbox', '/jha', '/shipping', '/jobs', '/certifications', '/daily', '/inspections', '/near-miss', '/weather', '/hours', '/assistant'] as const;

function safeNext(value: string | string[] | undefined): (typeof NEXT)[number] | '/' {
  const next = Array.isArray(value) ? value[0] : value;
  return NEXT.find((item) => item === next) ?? '/';
}

export default function SignInScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ next?: string }>();
  const { signIn } = useAuth();
  const [email, setEmail] = useState(DEMO_LOGINS.foreman.email);
  const [password, setPassword] = useState(DEMO_PASSWORD);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(nextEmail = email, nextPassword = password) {
    setBusy(true);
    setError('');
    try {
      await signIn(nextEmail.trim(), nextPassword);
      router.replace(safeNext(params.next));
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <TopBar
        title="Sign in"
        subtitle={isDemoMode() ? 'Tap a sample account. Password is filled in.' : 'Demo accounts use example.com addresses.'}
      />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 32 }} keyboardShouldPersistTaps="handled">
        <View style={{ backgroundColor: theme.white, borderWidth: 1, borderColor: theme.line, borderRadius: 16, padding: 16 }}>
          <BrandLockup width={300} />
        </View>
        <ErrorText text={error} />
        {isDemoMode() ? (
          <View style={{ gap: 4 }}>
            <Text style={{ fontSize: font.body, fontWeight: '800', color: theme.ink }}>
              Browser demo. These are sample people, not real employees. Your changes stay in this browser.
            </Text>
            {(Object.keys(DEMO_LOGINS) as (keyof typeof DEMO_LOGINS)[]).map((role) => {
              const account = DEMO_LOGINS[role];
              return (
                <Text key={role} style={{ fontSize: font.label, fontWeight: '800', color: theme.ink }}>
                  {account.title}: {account.name} · {account.email}
                </Text>
              );
            })}
          </View>
        ) : null}
        {(Object.keys(DEMO_LOGINS) as (keyof typeof DEMO_LOGINS)[]).map((role) => {
          const account = DEMO_LOGINS[role];
          return (
            <Button
              key={role}
              testID={`sign-in-${role}`}
              label={`Sign in as ${account.name}`}
              tone={role === 'foreman' ? 'red' : 'ink'}
              disabled={busy}
              onPress={() => void submit(account.email, DEMO_PASSWORD)}
            />
          );
        })}
        <Text style={{ fontSize: font.label, fontWeight: '800', color: theme.ink }}>
          Password for every demo account: {DEMO_PASSWORD}. Demo PIN: {DEMO_PIN}.
        </Text>
        <TextField label="Email" value={email} onChangeText={setEmail} keyboardType="email-address" testID="sign-in-email" />
        <TextField label="Password" value={password} onChangeText={setPassword} secureTextEntry testID="sign-in-password" />
        <Button label={busy ? 'Signing in…' : 'Sign in'} disabled={busy} onPress={() => void submit()} />
        <Text style={{ fontSize: 14, fontWeight: '700', color: theme.muted }}>
          {isDemoMode() ? 'No server. Data stays in this browser.' : `Server: ${getApiUrl()}`}
        </Text>
      </ScrollView>
    </View>
  );
}
