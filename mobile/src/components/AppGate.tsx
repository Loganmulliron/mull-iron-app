import { useEffect, useRef, useState } from 'react';
import { AppState, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BrandMark, Button, ErrorText, Icon, TextField } from '@/components/ui';
import { useAccess, DEMO_ACCESS_CODE } from '@/lib/access';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { biometricsAvailable, promptBiometrics } from '@/lib/biometrics';
import { isDemoMode } from '@/lib/demoApi';
import { SCENARIOS } from '@/lib/guide';
import { callNumber } from '@/lib/links';
import { biometricsEnabled, clearPin, hasPin, pinMatches, savePin, setBiometricsEnabled } from '@/lib/pin';
import { useCompany } from '@/lib/company';
import { theme, type as font } from '@/lib/theme';
import { PRODUCT_NAME } from '../../../shared/product';

const LOCK_AFTER_MS = 5 * 60 * 1000;
const GROUPS = ['Life-threatening', 'Serious injury', 'Medical and weather', 'Minor'];

export function AppGate({ children }: { children: React.ReactNode }) {
  const { ready, companyOk } = useAccess();
  const { ready: authReady, user, token, fresh, signOut, lockAgain } = useAuth();
  const [pinReady, setPinReady] = useState(false);
  const [pinSet, setPinSet] = useState(false);
  const [locked, setLocked] = useState(true);
  const [emergency, setEmergency] = useState(false);
  const [bioOn, setBioOn] = useState(false);
  const backgroundAt = useRef<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    setPinReady(false);
    (async () => {
      const [stored, bio] = await Promise.all([hasPin(), biometricsEnabled()]);
      if (cancelled) return;
      setPinSet(stored);
      setBioOn(bio);
      setPinReady(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [user?.id]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'background' || state === 'inactive') backgroundAt.current = Date.now();
      if (state === 'active' && backgroundAt.current && Date.now() - backgroundAt.current >= LOCK_AFTER_MS) {
        setLocked(true);
        setEmergency(false);
        lockAgain();
      }
    });
    return () => sub.remove();
  }, []);

  if (!ready || !authReady || !pinReady) {
    return <View style={{ flex: 1, backgroundColor: theme.blue }} />;
  }
  if (!companyOk) return <AccessCodeScreen />;
  if (user && !pinSet) {
    return (
      <PinSetupScreen
        token={token}
        onDone={async (useBio) => {
          setPinSet(true);
          setBioOn(useBio);
          setLocked(false);
        }}
      />
    );
  }
  if (user && pinSet && locked && !fresh) {
    if (emergency) return <EmergencyGuide onBack={() => setEmergency(false)} />;
    return (
      <LockScreen
        bioOn={bioOn}
        onUnlock={() => setLocked(false)}
        onEmergency={() => setEmergency(true)}
        onForgot={async () => {
          await clearPin();
          await signOut();
          setPinSet(false);
          setLocked(false);
        }}
        onTooMany={async () => {
          await clearPin();
          await signOut();
          setPinSet(false);
          setLocked(false);
        }}
      />
    );
  }
  return children;
}

function Screen({ title, subtitle, children, mark = true }: { title: string; subtitle: string; children: React.ReactNode; mark?: boolean }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <View style={{ backgroundColor: theme.blue, paddingTop: insets.top + 28, paddingHorizontal: 24, paddingBottom: 28, gap: 16 }}>
        {mark ? <BrandMark size={56} /> : null}
        <Text style={{ color: theme.white, fontSize: 28, fontWeight: '700' }}>{title}</Text>
        <Text style={{ color: 'rgba(255,255,255,0.85)', fontSize: 15, lineHeight: 22 }}>{subtitle}</Text>
      </View>
      <ScrollView contentContainerStyle={{ padding: 24, gap: 16 }} keyboardShouldPersistTaps="handled">
        {children}
      </ScrollView>
    </View>
  );
}

function AccessCodeScreen() {
  const { unlockCompany } = useAccess();
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit() {
    setBusy(true);
    setError('');
    try {
      await unlockCompany(code);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'That access code is not right.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen title={PRODUCT_NAME} subtitle="Enter your company code." mark={false}>
      <TextField testID="access-code" label="Access code" value={code} onChangeText={setCode} secureTextEntry />
      <ErrorText text={error} />
      <Button testID="access-continue" label={busy ? 'Checking…' : 'Continue'} disabled={busy} onPress={() => void submit()} />
      {isDemoMode() ? (
        <Text style={{ color: theme.muted, fontSize: font.label }}>Example code {DEMO_ACCESS_CODE}. Demo Steel Co. is 2020.</Text>
      ) : null}
    </Screen>
  );
}

function PinDots({ length }: { length: number }) {
  return (
    <View style={{ flexDirection: 'row', gap: 14, justifyContent: 'center', marginVertical: 8 }}>
      {[0, 1, 2, 3].map((index) => (
        <View
          key={index}
          style={{
            width: 14,
            height: 14,
            borderRadius: 7,
            borderWidth: 1.5,
            borderColor: theme.blue,
            backgroundColor: index < length ? theme.blue : 'transparent',
          }}
        />
      ))}
    </View>
  );
}

function PinPad({ value, onChange }: { value: string; onChange: (next: string) => void }) {
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'];
  return (
    <View style={{ alignItems: 'center', gap: 18 }}>
      <PinDots length={value.length} />
      <View style={{ width: 276, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center' }}>
        {keys.map((key) =>
          key === '' ? (
            <View key="gap" style={{ width: 92, height: 64 }} />
          ) : (
            <Pressable
              key={key}
              testID={`pin-${key}`}
              accessibilityLabel={key === 'del' ? 'Delete' : key}
              onPress={() => onChange(key === 'del' ? value.slice(0, -1) : value.length < 4 ? value + key : value)}
              style={{ width: 92, height: 64, alignItems: 'center', justifyContent: 'center' }}
            >
              {key === 'del' ? <Icon name="backspace-outline" color={theme.ink} size={26} /> : <Text style={{ fontSize: 24, fontWeight: '600', color: theme.ink }}>{key}</Text>}
            </Pressable>
          ),
        )}
      </View>
    </View>
  );
}

function PinSetupScreen({ token, onDone }: { token: string | null; onDone: (useBio: boolean) => void }) {
  const [first, setFirst] = useState('');
  const [second, setSecond] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState('');
  const [offerBio, setOfferBio] = useState(false);
  const finished = useRef(false);

  useEffect(() => {
    if (finished.current) return;
    if (!confirming && first.length === 4) setConfirming(true);
    if (confirming && second.length === 4) {
      if (second !== first) {
        setError('Those PINs did not match. Start again.');
        setFirst('');
        setSecond('');
        setConfirming(false);
        return;
      }
      finished.current = true;
      void (async () => {
        await savePin(second);
        if (token) {
          await api('/api/me/pin', { method: 'POST', token, body: { pin: second } }).catch(() => undefined);
        }
        const available = await biometricsAvailable();
        if (available) setOfferBio(true);
        else onDone(false);
      })();
    }
  }, [first, second, confirming, onDone]);

  if (offerBio) {
    return (
      <Screen title="Unlock faster" subtitle="You can use Face ID, Touch ID, or fingerprint. The PIN still works.">
        <Button
          label="Use biometrics"
          onPress={() => {
            void setBiometricsEnabled(true).then(() => onDone(true));
          }}
        />
        <Button label="PIN only" tone="outline" onPress={() => onDone(false)} />
      </Screen>
    );
  }

  return (
    <Screen title={confirming ? 'Confirm PIN' : 'Create a PIN'} subtitle="Four digits. You will need this each time the app opens.">
      <PinPad value={confirming ? second : first} onChange={confirming ? setSecond : setFirst} />
      <ErrorText text={error} />
    </Screen>
  );
}

function LockScreen({
  bioOn,
  onUnlock,
  onEmergency,
  onForgot,
  onTooMany,
}: {
  bioOn: boolean;
  onUnlock: () => void;
  onEmergency: () => void;
  onForgot: () => Promise<void>;
  onTooMany: () => Promise<void>;
}) {
  const { wipeCachedData } = useAccess();
  const [pin, setPin] = useState('');
  const [tries, setTries] = useState(0);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const unlockRef = useRef(onUnlock);
  unlockRef.current = onUnlock;

  useEffect(() => {
    if (!bioOn) return;
    let cancelled = false;
    void promptBiometrics().then((ok) => {
      if (!cancelled && ok) unlockRef.current();
    });
    return () => {
      cancelled = true;
    };
  }, [bioOn]);

  useEffect(() => {
    if (pin.length < 4 || busy) return;
    setBusy(true);
    void (async () => {
      const ok = await pinMatches(pin);
      if (ok) {
        onUnlock();
        return;
      }
      const next = tries + 1;
      setPin('');
      setBusy(false);
      if (next >= 5) {
        await wipeCachedData();
        await onTooMany();
        return;
      }
      setTries(next);
      setError(`${5 - next} tries left.`);
    })();
  }, [pin, busy, tries, onUnlock, onTooMany, wipeCachedData]);

  return (
    <Screen title="Locked" subtitle={`Enter your PIN to open ${useCompany()?.shortName ?? PRODUCT_NAME}.`}>
      <PinPad value={pin} onChange={setPin} />
      <ErrorText text={error} />
      {bioOn ? <Button label="Use Face ID / fingerprint" tone="outline" onPress={() => void promptBiometrics().then((ok) => ok && onUnlock())} /> : null}
      <Button label="Forgot PIN" tone="outline" onPress={() => void onForgot()} />
      <Button testID="lock-emergency" label="Emergency — Call 911" tone="red" onPress={onEmergency} />
    </Screen>
  );
}

function EmergencyGuide({ onBack }: { onBack: () => void }) {
  const insets = useSafeAreaInsets();
  const [openId, setOpenId] = useState<string | null>(null);
  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <View style={{ backgroundColor: theme.blue, paddingTop: insets.top + 16, paddingHorizontal: 20, paddingBottom: 16, gap: 8 }}>
        <Text style={{ color: theme.white, fontSize: 22, fontWeight: '700' }}>Emergency</Text>
        <Text style={{ color: 'rgba(255,255,255,0.85)', fontSize: 14, lineHeight: 20 }}>
          Job contacts, addresses, and who to notify stay locked. These are the general steps only.
        </Text>
      </View>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 32 }}>
        <Button testID="emergency-911" label="Call 911" tone="red" size="giant" onPress={() => void callNumber('911')} />
        {GROUPS.map((group) => (
          <View key={group} style={{ gap: 8 }}>
            <Text style={{ color: theme.muted, fontWeight: '700', fontSize: 13 }}>{group}</Text>
            {SCENARIOS.filter((scenario) => scenario.group === group).map((scenario) => (
              <Pressable
                key={scenario.id}
                onPress={() => setOpenId((current) => (current === scenario.id ? null : scenario.id))}
                style={{ backgroundColor: theme.white, borderRadius: 14, borderWidth: 1, borderColor: theme.line, padding: 14, gap: 8 }}
              >
                <Text style={{ fontWeight: '700', fontSize: 16 }}>{scenario.tile}</Text>
                {openId === scenario.id
                  ? scenario.steps.map((step, index) => (
                      <Text key={index} style={{ color: theme.ink, lineHeight: 22 }}>
                        {index + 1}. {step.replace(/<[^>]+>/g, '')}
                      </Text>
                    ))
                  : null}
              </Pressable>
            ))}
          </View>
        ))}
        <Button label="Back to lock" tone="outline" onPress={onBack} />
      </ScrollView>
    </View>
  );
}
