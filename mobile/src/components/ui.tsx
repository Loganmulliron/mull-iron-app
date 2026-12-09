import type { ReactNode } from 'react';
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DISCLAIMER, DRAFT_BANNER } from '@/lib/guide';
import { theme, type as font } from '@/lib/theme';

export function LogoSlot({ size = 72 }: { size?: number }) {
  const flange = Math.max(8, Math.round(size * 0.14));
  const web = Math.max(8, Math.round(size * 0.12));
  const span = Math.round(size * 0.62);
  const stem = Math.round(size * 0.34);
  return (
    <View
      accessibilityLabel="Mull Iron logo placeholder"
      style={{
        width: size,
        height: size,
        borderRadius: 12,
        backgroundColor: theme.red,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <View style={{ width: span, height: flange, backgroundColor: theme.white, borderRadius: 1 }} />
      <View style={{ width: web, height: stem, backgroundColor: theme.white }} />
      <View style={{ width: span, height: flange, backgroundColor: theme.white, borderRadius: 1 }} />
    </View>
  );
}

export function Wordmark({ light = false }: { light?: boolean }) {
  const color = light ? theme.white : theme.ink;
  return (
    <View style={styles.brand}>
      <LogoSlot />
      <View style={{ flex: 1 }}>
        <Text style={[styles.wordmark, { color }]}>MULL IRON</Text>
        <Text style={[styles.tagline, { color }]}>Structural steel · Local 17 · Cleveland</Text>
      </View>
    </View>
  );
}

export function Button({
  label,
  onPress,
  tone = 'ink',
  size = 'normal',
  disabled,
  flex,
  testID,
  accessibilityLabel,
}: {
  label: string;
  onPress: () => void;
  tone?: 'ink' | 'red' | 'outline' | 'green';
  size?: 'normal' | 'giant';
  disabled?: boolean;
  flex?: boolean;
  testID?: string;
  accessibilityLabel?: string;
}) {
  const palette = {
    ink: { bg: theme.ink, fg: theme.white, border: theme.ink },
    red: { bg: theme.red, fg: theme.white, border: '#5C0012' },
    outline: { bg: theme.white, fg: theme.ink, border: theme.ink },
    green: { bg: theme.green, fg: theme.white, border: '#0D3314' },
  }[tone];
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        {
          minHeight: size === 'giant' ? 92 : 64,
          paddingHorizontal: 14,
          paddingVertical: 12,
          backgroundColor: palette.bg,
          borderColor: palette.border,
          borderWidth: 3,
          borderRadius: 14,
          alignItems: 'center',
          justifyContent: 'center',
          opacity: disabled ? 0.45 : pressed ? 0.86 : 1,
          flex: flex ? 1 : undefined,
        },
      ]}
    >
      <Text
        style={{
          color: palette.fg,
          fontSize: size === 'giant' ? 30 : font.button,
          fontWeight: '900',
          textAlign: 'center',
          letterSpacing: size === 'giant' ? 0.5 : 0,
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export function TextField({
  label,
  value,
  onChangeText,
  multiline,
  placeholder,
  keyboardType,
  secureTextEntry,
  testID,
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  multiline?: boolean;
  placeholder?: string;
  keyboardType?: TextInputProps['keyboardType'];
  secureTextEntry?: boolean;
  testID?: string;
}) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        testID={testID}
        value={value}
        onChangeText={onChangeText}
        multiline={multiline}
        placeholder={placeholder}
        placeholderTextColor="#5C5346"
        keyboardType={keyboardType}
        secureTextEntry={secureTextEntry}
        autoCapitalize={keyboardType === 'email-address' ? 'none' : 'sentences'}
        autoCorrect={keyboardType !== 'email-address'}
        style={[styles.input, multiline && { minHeight: 110, textAlignVertical: 'top' }]}
      />
    </View>
  );
}

export function TopBar({ title, subtitle }: { title: string; subtitle?: string }) {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  return (
    <View style={[styles.topBar, { paddingTop: insets.top + 8 }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Main menu"
        onPress={() => router.navigate('/')}
        style={styles.menuLink}
      >
        <Text style={styles.menuText}>← MULL IRON</Text>
      </Pressable>
      <Text style={styles.topTitle}>{title}</Text>
      {subtitle ? <Text style={styles.topSub}>{subtitle}</Text> : null}
    </View>
  );
}

export function DraftBanner({ compact = false }: { compact?: boolean }) {
  const router = useRouter();
  return (
    <Pressable
      testID="draft-banner"
      accessibilityRole="button"
      accessibilityLabel={DRAFT_BANNER}
      onPress={() => router.push('/safety/reviewers')}
      style={styles.banner}
    >
      <Text style={styles.bannerTitle}>{DRAFT_BANNER}</Text>
      {compact ? null : <Text style={styles.bannerBody}>{DISCLAIMER}</Text>}
      {compact ? null : <Text style={styles.bannerLink}>Tap for review notes</Text>}
    </Pressable>
  );
}

export function Card({ children }: { children: ReactNode }) {
  return <View style={styles.card}>{children}</View>;
}

export function ErrorText({ text }: { text: string }) {
  if (!text) return null;
  return (
    <View style={styles.errorBox}>
      <Text style={styles.errorText}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  brand: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  wordmark: { fontSize: 28, fontWeight: '900', letterSpacing: 0.8 },
  tagline: { fontSize: 14, fontWeight: '700', marginTop: 2 },
  fieldLabel: { fontSize: font.label, fontWeight: '800', color: theme.ink },
  input: {
    minHeight: 56,
    borderWidth: 2,
    borderColor: theme.ink,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: font.body,
    color: theme.ink,
    backgroundColor: theme.white,
  },
  topBar: {
    backgroundColor: theme.ink,
    paddingHorizontal: 16,
    paddingBottom: 12,
    gap: 4,
  },
  menuLink: { minHeight: 44, justifyContent: 'center' },
  menuText: { color: theme.white, fontSize: 16, fontWeight: '800' },
  topTitle: { color: theme.white, fontSize: font.title, fontWeight: '900' },
  topSub: { color: theme.white, fontSize: font.label, fontWeight: '700' },
  banner: {
    backgroundColor: '#1A1400',
    borderBottomWidth: 4,
    borderBottomColor: theme.amber,
    paddingHorizontal: 16,
    paddingVertical: 10,
    gap: 4,
  },
  bannerTitle: { color: theme.amber, fontSize: 18, fontWeight: '900' },
  bannerBody: { color: theme.white, fontSize: 15, fontWeight: '700', lineHeight: 20 },
  bannerLink: { color: theme.amber, fontSize: 15, fontWeight: '800', textDecorationLine: 'underline' },
  card: {
    backgroundColor: theme.card,
    borderWidth: 3,
    borderColor: theme.ink,
    borderRadius: 14,
    padding: 14,
    gap: 8,
  },
  errorBox: {
    backgroundColor: '#FFF1F2',
    borderWidth: 3,
    borderColor: theme.red,
    borderRadius: 12,
    padding: 12,
  },
  errorText: { color: theme.red, fontSize: font.body, fontWeight: '800', lineHeight: 24 },
});
