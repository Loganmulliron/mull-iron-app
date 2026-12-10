import type { ComponentProps } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Icon, Wordmark } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { isDemoMode } from '@/lib/demoApi';
import { theme, type as font } from '@/lib/theme';

const SIGNED = [
  '/timesheets',
  '/nonconformances',
  '/toolbox',
  '/jha',
  '/shipping',
  '/jobs',
  '/certifications',
  '/daily',
  '/inspections',
  '/near-miss',
  '/weather',
] as const;
type ToolHref = (typeof SIGNED)[number] | '/contacts';

type Tile = {
  title: string;
  body: string;
  href?: ToolHref;
  testID?: string;
  icon: ComponentProps<typeof Ionicons>['name'];
  soon?: boolean;
};

const GROUPS: { title: string; items: Tile[] }[] = [
  {
    title: 'Safety',
    items: [
      { title: 'Certifications', body: 'Cards, expirations, renewals', href: '/certifications', testID: 'tile-certifications', icon: 'card-outline' },
      { title: 'Inspections', body: 'Harness, lift, rigging, welder', href: '/inspections', testID: 'tile-inspections', icon: 'checkmark-circle-outline' },
      { title: 'Near misses', body: 'What happened, what could have', href: '/near-miss', testID: 'tile-near-miss', icon: 'warning-outline' },
    ],
  },
  {
    title: 'Field',
    items: [
      { title: 'Timesheets', body: 'Hours by job and day', href: '/timesheets', testID: 'tile-timesheets', icon: 'time-outline' },
      { title: 'Daily report', body: 'Crew, work, delays, photos', href: '/daily', testID: 'tile-daily', icon: 'clipboard-outline' },
      { title: 'Toolbox talks', body: 'Record who was there', href: '/toolbox', testID: 'tile-toolbox', icon: 'people-outline' },
      { title: 'JHAs', body: 'Hazards, controls, and sign-off', href: '/jha', testID: 'tile-jha', icon: 'document-text-outline' },
      { title: 'Nonconformances', body: 'Log a problem on a job', href: '/nonconformances', testID: 'tile-nonconformances', icon: 'alert-circle-outline' },
      { title: 'Jobs', body: 'Crew, wind, tagged-out gear', href: '/jobs', testID: 'tile-jobs', icon: 'briefcase-outline' },
      { title: 'All jobs weather', body: 'Morning digest for the superintendent', href: '/weather', testID: 'tile-weather', icon: 'cloud-outline' },
    ],
  },
  {
    title: 'Shop',
    items: [{ title: 'Shipping', body: 'Loads and deliveries', href: '/shipping', testID: 'tile-shipping', icon: 'cube-outline' }],
  },
  {
    title: 'More',
    items: [
      { title: 'Contacts', body: 'Call, text, or email', href: '/contacts', testID: 'tile-contacts', icon: 'call-outline' },
      { title: 'Announcements', body: 'Coming soon', icon: 'megaphone-outline', soon: true },
      { title: 'Documents', body: 'Coming soon', icon: 'folder-outline', soon: true },
    ],
  },
];

export default function HomeScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const tablet = width >= 768;
  const { user, signOut } = useAuth();

  function openModule(href: ToolHref) {
    if (href !== '/contacts' && !user) {
      router.push({ pathname: '/sign-in', params: { next: href } });
      return;
    }
    router.push(href);
  }

  function tile(item: Tile) {
    return (
        <Pressable
          key={item.title}
          testID={item.testID}
          accessibilityRole="button"
          accessibilityState={{ disabled: !!item.soon }}
          disabled={!!item.soon}
          onPress={item.href ? () => openModule(item.href as ToolHref) : undefined}
          style={({ pressed }) => ({
            minHeight: 68,
            backgroundColor: theme.white,
            borderWidth: 1,
            borderColor: theme.line,
            borderRadius: 16,
            paddingHorizontal: 14,
            paddingVertical: 12,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 12,
            opacity: item.soon ? 0.45 : pressed ? 0.92 : 1,
          })}
        >
          <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: theme.brandLight, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name={item.icon} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 17, fontWeight: '700', color: theme.ink }}>{item.title}</Text>
            <Text style={{ fontSize: font.label, fontWeight: '600', color: theme.muted, marginTop: 2 }}>{item.body}</Text>
          </View>
          {item.soon ? null : <Icon name="chevron-forward" color={theme.muted} size={18} />}
        </Pressable>
    );
  }

  const tiles = (
    <View style={{ gap: 16 }}>
      {GROUPS.map((group) => (
        <View key={group.title} style={{ gap: 10 }}>
          <Text style={{ fontSize: 13, fontWeight: '800', letterSpacing: 0.6, color: theme.muted }}>{group.title.toUpperCase()}</Text>
          {group.items.map(tile)}
        </View>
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
        minHeight: 84,
        backgroundColor: theme.red,
        borderRadius: 16,
        paddingHorizontal: 16,
        paddingVertical: 14,
        justifyContent: 'center',
        opacity: pressed ? 0.92 : 1,
      })}
    >
      <Text style={{ color: 'rgba(255,255,255,0.85)', fontSize: 12, fontWeight: '700', letterSpacing: 0.4 }}>
        LIFE THREATENING? CALL 911 FIRST
      </Text>
      <Text style={{ color: theme.white, fontSize: 28, fontWeight: '700', marginTop: 2 }}>Safety</Text>
    </Pressable>
  );

  const account = (
    <View style={{ gap: 10 }}>
      <Text style={{ fontSize: font.body, fontWeight: '600', color: tablet ? theme.white : theme.ink }}>
        {user ? `${user.name} · ${user.role}` : 'Sign in for timesheets, talks, and job tools.'}
      </Text>
      {isDemoMode() && !user ? (
        <Text style={{ fontSize: font.label, fontWeight: '600', color: tablet ? 'rgba(255,255,255,0.8)' : theme.muted }}>
          Browser demo. Sample accounts are on the sign-in screen. Changes stay on this device.
        </Text>
      ) : null}
      {user ? (
        <Button label="Sign out" tone="outline" onPress={() => void signOut()} />
      ) : (
        <Button label="Sign in" onPress={() => router.push('/sign-in')} />
      )}
    </View>
  );

  if (tablet) {
    return (
      <View style={{ flex: 1, flexDirection: 'row', backgroundColor: theme.bg }}>
        <View style={{ width: 360, backgroundColor: theme.blue, paddingTop: insets.top + 20, paddingHorizontal: 20, paddingBottom: insets.bottom + 20, gap: 20 }}>
          <Wordmark light />
          {safety}
          {account}
        </View>
        <ScrollView contentContainerStyle={{ padding: 28, gap: 14, maxWidth: 720 }}>
          <Text style={{ fontSize: font.title, fontWeight: '700', color: theme.ink }}>Field tools</Text>
          {tiles}
        </ScrollView>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <View style={{ backgroundColor: theme.blue, paddingTop: insets.top + 12, paddingHorizontal: 16, paddingBottom: 16, gap: 14 }}>
        <Wordmark light />
        {safety}
      </View>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: insets.bottom + 24 }}>
        {account}
        {tiles}
      </ScrollView>
    </View>
  );
}
