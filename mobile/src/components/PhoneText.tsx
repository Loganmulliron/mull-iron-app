import { Pressable, Text, View, type TextStyle } from 'react-native';
import { callNumber, findPhones } from '@/lib/links';
import { theme, type as font } from '@/lib/theme';

const PHONE_SOURCE = /(?:\+?1[\s.-]*)?(?:\(\s*\d{3}\s*\)|\d{3})[\s.-]*\d{3}[\s.-]*\d{4}|\b911\b/g;

export function PhoneText({ text, style }: { text: string; style?: TextStyle }) {
  const parts: { text: string; phone?: string }[] = [];
  const pattern = new RegExp(PHONE_SOURCE.source, 'g');
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(text))) {
    if (match.index > last) parts.push({ text: text.slice(last, match.index) });
    parts.push({ text: match[0], phone: match[0] });
    last = match.index + match[0].length;
  }
  if (last < text.length) parts.push({ text: text.slice(last) });
  if (!parts.length) parts.push({ text });
  return (
    <Text style={style}>
      {parts.map((part, index) =>
        part.phone ? (
          <Text
            key={index}
            style={{ color: theme.blue, fontWeight: '900', textDecorationLine: 'underline' }}
            onPress={() => callNumber(part.phone!)}
            accessibilityRole="link"
          >
            {part.text}
          </Text>
        ) : (
          <Text key={index}>{part.text}</Text>
        ),
      )}
    </Text>
  );
}

export function InfoRow({ label, value }: { label: string; value: string }) {
  const phone = findPhones(value)[0];
  return (
    <View style={{ gap: 8, paddingVertical: 8, borderTopWidth: 2, borderTopColor: '#E4DDD2' }}>
      <Text style={{ fontSize: 14, fontWeight: '900', letterSpacing: 0.4 }}>{label}</Text>
      <PhoneText text={value || 'Not filled in.'} style={{ fontSize: font.body, lineHeight: 26, color: theme.ink, fontWeight: '700' }} />
      {phone ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Call ${label}`}
          onPress={() => callNumber(phone)}
          style={{
            minHeight: 56,
            borderRadius: 12,
            backgroundColor: theme.ink,
            alignItems: 'center',
            justifyContent: 'center',
            paddingHorizontal: 12,
          }}
        >
          <Text style={{ color: theme.white, fontSize: 18, fontWeight: '900' }}>Call</Text>
        </Pressable>
      ) : null}
    </View>
  );
}
