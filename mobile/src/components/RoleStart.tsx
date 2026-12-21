import { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { applyPinKey, typingInField } from '../../../shared/pinKeys';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, ErrorText, TextField, Wordmark } from '@/components/ui';
import { api, errorText } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { isDemoMode } from '@/lib/demoApi';
import { DEMO_LOGINS, DEMO_PASSWORD, DEMO_PIN } from '@/lib/guide';
import { savePin } from '@/lib/pin';
import { readSecret } from '@/lib/storage';
import { theme, type as font } from '@/lib/theme';
import { viewLabel, type ViewRole } from '../../../shared/roles';

type Person = { id: string; name: string };
type RoleCard = { id: ViewRole; label: string; hint: string; people: Person[] };

export function RoleStart() {
  const insets = useSafeAreaInsets();
  const { signIn, signInWithPin } = useAuth();
  const [roles, setRoles] = useState<RoleCard[]>([]);
  const [role, setRole] = useState<RoleCard | null>(null);
  const [query, setQuery] = useState('');
  const [person, setPerson] = useState<Person | null>(null);
  const [pin, setPin] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState(DEMO_PASSWORD);
  const [fullLogin, setFullLogin] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const pinRef = useRef(pin);
  const busyRef = useRef(busy);
  const enterPinRef = useRef<(next: string) => Promise<void>>(async () => undefined);
  pinRef.current = pin;
  busyRef.current = busy;

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const code = (await readSecret('mull_company_code')) || (isDemoMode() ? '1717' : '');
      try {
        const data = await api<{ roles: RoleCard[] }>('/api/auth/role-directory', { method: 'POST', body: { code } });
        if (!cancelled) setRoles(data.roles);
      } catch (err) {
        if (!cancelled) setError(errorText(err));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  async function enterPin(next: string) {
    setPin(next);
    if (next.length < 4 || !person || !role) return;
    setBusy(true);
    setError('');
    try {
      await signInWithPin(person.id, next, role.id);
      await savePin(next);
    } catch (err) {
      setPin('');
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }
  enterPinRef.current = enterPin;

  async function emailSignIn(nextEmail = email, nextPassword = password) {
    setBusy(true);
    setError('');
    try {
      await signIn(nextEmail.trim(), nextPassword);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (!person || Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKey = (event: KeyboardEvent) => {
      const active = document.activeElement as HTMLElement | null;
      const onPinField = active?.getAttribute('data-testid') === 'role-pin' || Boolean(active?.closest?.('[data-testid="role-pin"]'));
      const current = pinRef.current;
      const next = applyPinKey(current, event, {
        disabled: busyRef.current,
        typingElsewhere: !onPinField && typingInField(active),
      });
      if (!next) return;
      event.preventDefault();
      if (next.submit) void enterPinRef.current(current);
      else if (next.value !== current) {
        pinRef.current = next.value;
        void enterPinRef.current(next.value);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [person]);

  const names = (role?.people ?? []).filter((item) => item.name.toLowerCase().includes(query.trim().toLowerCase()));

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <View style={{ backgroundColor: theme.blue, paddingTop: insets.top + 16, paddingHorizontal: 16, paddingBottom: 16 }}>
        <Wordmark light />
      </View>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 10, paddingBottom: insets.bottom + 24 }}>
        <ErrorText text={error} />
        {!role ? (
          <>
            <Text testID="role-tiles-title" style={{ fontSize: font.title, fontWeight: '700', color: theme.ink }}>
              Who is signing in?
            </Text>
            <Text style={{ color: theme.muted, fontSize: font.label }}>
              Pick your role, then your name. A role tile does not grant that role.
            </Text>
            {isDemoMode() ? (
              <Text testID="demo-pin-hint" style={{ color: theme.muted, fontSize: font.label }}>
                Demo PIN for every sample person: {DEMO_PIN}
              </Text>
            ) : null}
            {roles.map((item) => (
              <Pressable
                key={item.id}
                testID={`role-${item.id}`}
                onPress={() => {
                  setRole(item);
                  setQuery('');
                  setPerson(null);
                  setError('');
                }}
                style={{ backgroundColor: theme.white, borderWidth: 1, borderColor: theme.line, borderRadius: 14, padding: 14 }}
              >
                <Text style={{ fontSize: 17, fontWeight: '700', color: theme.ink }}>{item.label}</Text>
                <Text style={{ color: theme.muted, marginTop: 2 }}>{item.hint}</Text>
              </Pressable>
            ))}
            <Button label="First time on this device" tone="outline" onPress={() => setFullLogin(true)} />
            {fullLogin ? (
              <View style={{ gap: 8 }}>
                <Text style={{ fontWeight: '700' }}>Sign in once with your email, then set a PIN.</Text>
                {isDemoMode()
                  ? (Object.keys(DEMO_LOGINS) as (keyof typeof DEMO_LOGINS)[])
                      .filter((key, index, list) => list.findIndex((item) => DEMO_LOGINS[item].id === DEMO_LOGINS[key].id) === index)
                      .map((key) => {
                        const account = DEMO_LOGINS[key];
                        return (
                          <Text key={key} style={{ color: theme.ink, fontSize: font.label }}>
                            {key === 'admin' ? 'Office / Admin' : key === 'safety' ? 'Safety Coordinator' : key === 'superintendent' ? 'Field Superintendent' : key === 'pm' ? 'Project Manager' : key === 'worker' ? 'Field' : account.title}: {account.name} · {account.email}
                          </Text>
                        );
                      })
                  : null}
                <TextField label="Email" value={email} onChangeText={setEmail} keyboardType="email-address" testID="role-email" />
                <TextField label="Password" value={password} onChangeText={setPassword} secureTextEntry />
                <Button label={busy ? 'Signing in…' : 'Sign in'} disabled={busy} onPress={() => void emailSignIn()} />
              </View>
            ) : null}
          </>
        ) : !person ? (
          <>
            <Button label="All roles" tone="outline" onPress={() => setRole(null)} />
            <Text testID="role-names-title" style={{ fontSize: font.title, fontWeight: '700' }}>
              {role.label}
            </Text>
            <TextField label="Search names" value={query} onChangeText={setQuery} testID="role-search" />
            {names.map((item) => (
              <Pressable
                key={item.id}
                testID={`person-${item.id}`}
                onPress={() => {
                  setPerson(item);
                  setPin('');
                  setError('');
                }}
                style={{ minHeight: 48, justifyContent: 'center', borderBottomWidth: 1, borderColor: theme.line }}
              >
                <Text style={{ fontSize: 17, fontWeight: '600' }}>{item.name}</Text>
              </Pressable>
            ))}
            {!names.length ? <Text style={{ color: theme.muted }}>No one holds this role.</Text> : null}
          </>
        ) : (
          <>
            <Button
              label="Back to names"
              tone="outline"
              onPress={() => {
                setPerson(null);
                setPin('');
              }}
            />
            <Text testID="pin-entry-title" style={{ fontSize: font.title, fontWeight: '700' }}>
              {person.name}
            </Text>
            <Text style={{ color: theme.muted }}>Enter the PIN for {viewLabel(role.id)}.</Text>
            {isDemoMode() ? <Text style={{ color: theme.muted }}>Demo PIN: {DEMO_PIN}</Text> : null}
            <TextField label="4-digit PIN" value={pin} onChangeText={(value) => void enterPin(value.replace(/\D/g, '').slice(0, 4))} keyboardType="number-pad" secureTextEntry testID="role-pin" />
            <Text style={{ color: theme.muted }}>{busy ? 'Checking…' : ' '}</Text>
          </>
        )}
      </ScrollView>
    </View>
  );
}
