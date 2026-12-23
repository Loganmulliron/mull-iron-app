import type { ComponentProps, ReactNode } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { Image, Pressable, StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DISCLAIMER, DRAFT_BANNER } from '@/lib/guide';
import { useCompany } from '@/lib/company';
import { theme, type as font } from '@/lib/theme';
import { MULL_LOCKUP, MULL_MARK } from '../../../shared/company';
import { PRODUCT_NAME } from '../../../shared/product';

function markSource(value: string | undefined) {
  if (!value || value === MULL_MARK) return value === MULL_MARK ? require('../../assets/brand/head-bw.png') : null;
  return { uri: value };
}

export function BrandMark({ size = 72 }: { size?: number }) {
  const company = useCompany();
  const source = markSource(company?.logoMark);
  const label = company?.shortName ?? PRODUCT_NAME;
  return (
    <View
      accessibilityLabel={label}
      style={{
        width: size,
        height: size,
        borderRadius: Math.round(size * 0.22),
        backgroundColor: theme.white,
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
      }}
    >
      {source ? (
        <Image source={source} style={{ width: size * 0.86, height: size * 0.86 }} resizeMode="contain" accessibilityLabel={label} />
      ) : (
        <Text style={{ color: theme.blue, fontWeight: '800', fontSize: size * 0.28 }}>{label.slice(0, 2).toUpperCase()}</Text>
      )}
    </View>
  );
}

/** Head plus the Mull Iron wordmark, for the sign-in screen and other large spots. */
export function BrandLockup({ width = 320 }: { width?: number }) {
  const company = useCompany();
  const height = Math.round(width * (485 / 961));
  if (company && company.logoFull !== MULL_LOCKUP) {
    return <Image source={{ uri: company.logoFull }} style={{ width: height, height, alignSelf: 'center' }} resizeMode="contain" accessibilityLabel={company.shortName} />;
  }
  if (!company) return <BrandMark size={height} />;
  return (
    <Image
      source={require('../../assets/brand/lockup-bw.png')}
      style={{ width, height, alignSelf: 'center' }}
      resizeMode="contain"
      accessibilityLabel={company.shortName}
    />
  );
}

export function Icon({
  name,
  color = theme.blue,
  size = 22,
}: {
  name: ComponentProps<typeof Ionicons>['name'];
  color?: string;
  size?: number;
}) {
  return <Ionicons name={name} size={size} color={color} />;
}

export function LogoSlot({ size = 72 }: { size?: number }) {
  return <BrandMark size={size} />;
}

export function Wordmark({ light = false }: { light?: boolean }) {
  const company = useCompany();
  const color = light ? theme.white : theme.ink;
  const name = (company?.shortName ?? PRODUCT_NAME).toUpperCase();
  const tagline = company?.tagline ?? 'Field operations';
  return (
    <View style={styles.brand}>
      <BrandMark size={64} />
      <View style={{ flex: 1 }}>
        <Text style={[styles.wordmark, { color }]}>{name}</Text>
        <Text style={[styles.tagline, { color }]}>{tagline}</Text>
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
    ink: { bg: theme.blue, fg: theme.white, border: theme.blue },
    red: { bg: theme.red, fg: theme.white, border: theme.red },
    outline: { bg: theme.white, fg: theme.ink, border: theme.line },
    green: { bg: theme.green, fg: theme.white, border: theme.green },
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
          minHeight: size === 'giant' ? 76 : 48,
          paddingHorizontal: 16,
          paddingVertical: 10,
          backgroundColor: palette.bg,
          borderColor: palette.border,
          borderWidth: 1,
          borderRadius: 12,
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
          fontSize: size === 'giant' ? 22 : font.button,
          fontWeight: '700',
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
  onKeyPress,
  onSubmitEditing,
  returnKeyType,
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  multiline?: boolean;
  placeholder?: string;
  keyboardType?: TextInputProps['keyboardType'];
  secureTextEntry?: boolean;
  testID?: string;
  onKeyPress?: TextInputProps['onKeyPress'];
  onSubmitEditing?: TextInputProps['onSubmitEditing'];
  returnKeyType?: TextInputProps['returnKeyType'];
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
        placeholderTextColor="#8B95A8"
        keyboardType={keyboardType}
        secureTextEntry={secureTextEntry}
        onKeyPress={onKeyPress}
        onSubmitEditing={onSubmitEditing}
        returnKeyType={returnKeyType}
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
  const company = useCompany();
  return (
    <View style={[styles.topBar, { paddingTop: insets.top + 8, backgroundColor: theme.blue }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Main menu"
        onPress={() => router.navigate('/')}
        style={styles.menuLink}
      >
        <Text style={styles.menuText}>← {(company?.shortName ?? PRODUCT_NAME).toUpperCase()}</Text>
      </Pressable>
      <Text style={styles.topTitle}>{title}</Text>
      {subtitle ? <Text style={styles.topSub}>{subtitle}</Text> : null}
    </View>
  );
}

export function DraftBanner({ compact = false }: { compact?: boolean }) {
  const router = useRouter();
  const company = useCompany();
  const disclaimer = DISCLAIMER.replaceAll('Mull Iron', company?.shortName ?? PRODUCT_NAME);
  return (
    <Pressable
      testID="draft-banner"
      accessibilityRole="button"
      accessibilityLabel={DRAFT_BANNER}
      onPress={() => router.push('/safety/reviewers')}
      style={[styles.banner, { backgroundColor: theme.brandDark }]}
    >
      <Text style={styles.bannerTitle}>{DRAFT_BANNER}</Text>
      {compact ? null : <Text style={styles.bannerBody}>{disclaimer}</Text>}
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
  wordmark: { fontSize: 22, fontWeight: '700', letterSpacing: 0.6 },
  tagline: { fontSize: 13, fontWeight: '600', marginTop: 2, opacity: 0.85 },
  fieldLabel: { fontSize: font.label, fontWeight: '700', color: theme.muted, letterSpacing: 0.2 },
  input: {
    minHeight: 48,
    borderWidth: 1,
    borderColor: theme.line,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: font.body,
    color: theme.ink,
    backgroundColor: theme.white,
  },
  topBar: {
    paddingHorizontal: 16,
    paddingBottom: 12,
    gap: 4,
  },
  menuLink: { minHeight: 44, justifyContent: 'center' },
  menuText: { color: theme.white, fontSize: 14, fontWeight: '700' },
  topTitle: { color: theme.white, fontSize: font.title, fontWeight: '700' },
  topSub: { color: 'rgba(255,255,255,0.82)', fontSize: font.label, fontWeight: '600' },
  banner: {
    backgroundColor: theme.brandDark,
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
    borderWidth: 1,
    borderColor: theme.line,
    borderRadius: 16,
    padding: 16,
    gap: 8,
    shadowColor: '#1C2434',
    shadowOpacity: 0.05,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 1,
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
