import { useRouter } from 'expo-router';
import { Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Wordmark } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { isDemoMode } from '@/lib/demoApi';
import { theme, type as font } from '@/lib/theme';

const MODULES = [
  { title: 'TIMESHEETS', body: 'Hours by job and day', href: '/timesheets', testID: 'tile-timesheets' },
  { title: 'CONTACTS', body: 'Call, text, or email', href: '/contacts', testID: 'tile-contacts' },
  { title: 'ANNOUNCEMENTS', body: 'Coming soon', soon: true },
  { title: 'DOCUMENTS', body: 'Coming soon', soon: true },
  { title: 'JOBS', body: 'Coming soon', soon: true },
] as const;

export default function HomeScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const tablet = width >= 768;
  const { user, signOut } = useAuth();

  function openModule(href: '/timesheets' | '/contacts') {
    if (href === '/timesheets' && !user) {
      router.push({ pathname: '/sign-in', params: { next: '/timesheets' } });
      return;
    }
    router.push(href);
  }

  const tiles = (
    <View style={{ gap: 12 }}>
      {MODULES.map((item) => (
        <Pressable
          key={item.title}
          testID={'testID' in item ? item.testID : undefined}
          accessibilityRole="button"
          accessibilityState={{ disabled: 'soon' in item }}
          disabled={'soon' in item}
          onPress={'href' in item ? () => openModule(item.href) : undefined}
          style={{
            minHeight: 72,
            backgroundColor: theme.white,
            borderWidth: 3,
            borderColor: theme.ink,
            borderRadius: 14,
            paddingHorizontal: 16,
            paddingVertical: 14,
            justifyContent: 'center',
          }}
        >
          <Text style={{ fontSize: 22, fontWeight: '900', color: theme.ink }}>{item.title}</Text>
          <Text style={{ fontSize: font.label, fontWeight: '700', color: theme.ink, marginTop: 4 }}>
            {item.body}
          </Text>
        </Pressable>
      ))}
    </View>
  );

  const safety = (
    <Pressable
      testID="safety-button"
      accessibilityRole="button"
      accessibilityLabel="Safety. Open the injury response guide."
      onPress={() => router.push('/safety')}
      style={({ pressed }) => ({
        minHeight: 108,
        backgroundColor: theme.red,
        borderRadius: 16,
        borderWidth: 3,
        borderColor: '#5C0012',
        padding: 16,
        justifyContent: 'center',
        opacity: pressed ? 0.9 : 1,
      })}
    >
      <Text style={{ color: theme.white, fontSize: 15, fontWeight: '900' }}>
        LIFE THREATENING? CALL 911 FIRST
      </Text>
      <Text style={{ color: theme.white, fontSize: 42, fontWeight: '900', letterSpacing: 0.6 }}>SAFETY</Text>
      <Text style={{ color: theme.white, fontSize: 18, fontWeight: '800' }}>What happened? Tap to open</Text>
    </Pressable>
  );

  const account = (
    <View style={{ gap: 8 }}>
      <Text style={{ fontSize: font.body, fontWeight: '800', color: tablet ? theme.white : theme.ink }}>
        {user ? `${user.name} · ${user.role}` : 'Sign in for timesheets and office tools.'}
      </Text>
      {isDemoMode() && !user ? (
        <Text style={{ fontSize: font.label, fontWeight: '800', color: tablet ? theme.white : theme.ink }}>
          Browser demo. Sign in shows the sample accounts. Changes stay on this device.
        </Text>
      ) : null}
      {user ? (
        <Button label="Sign out" tone={tablet ? 'outline' : 'outline'} onPress={() => void signOut()} />
      ) : (
        <Button label="Sign in" tone={tablet ? 'red' : 'ink'} onPress={() => router.push('/sign-in')} />
      )}
    </View>
  );

  if (tablet) {
    return (
      <View style={{ flex: 1, flexDirection: 'row', backgroundColor: theme.bg }}>
        <View
          style={{
            width: 380,
            backgroundColor: theme.ink,
            paddingTop: insets.top + 20,
            paddingHorizontal: 20,
            paddingBottom: insets.bottom + 20,
            gap: 20,
          }}
        >
          <Wordmark light />
          {safety}
          {account}
        </View>
        <ScrollView contentContainerStyle={{ padding: 24, gap: 12, maxWidth: 760 }}>
          <Text style={{ fontSize: font.title, fontWeight: '900', color: theme.ink }}>Field tools</Text>
          {tiles}
        </ScrollView>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <View style={{ backgroundColor: theme.ink, paddingTop: insets.top + 12, paddingHorizontal: 16, paddingBottom: 16, gap: 12 }}>
        <Wordmark light />
        {safety}
      </View>
      <ScrollView contentContainerStyle={{ padding: 12, gap: 8, paddingBottom: insets.bottom + 12 }}>
        {account}
        {tiles}
      </ScrollView>
    </View>
  );
}
