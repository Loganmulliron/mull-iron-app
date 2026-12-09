import { useEffect, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { RichText } from '@/components/RichText';
import { Button, DraftBanner, TextField, TopBar } from '@/components/ui';
import { EMERGENCY_FIELDS, GUIDE_LINKS, HOTLINES, NOTIFY, TBC_LABEL } from '@/lib/guide';
import { callNumber, openWeb } from '@/lib/links';
import { useSites } from '@/lib/sites';
import { getItem, setItem } from '@/lib/storage';
import { theme, type as font } from '@/lib/theme';

const CALLOUTS = ['foreman', 'safetyMgr', 'steward', 'gcContact', 'firstAiders', 'companyOffice'] as const;

export default function NotifyScreen() {
  const { selected } = useSites();
  const [notes, setNotes] = useState<Record<string, string>>({});

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const raw = await getItem(`mull_witness_${selected.id}`);
      if (cancelled || !raw) return;
      try {
        setNotes(JSON.parse(raw) as Record<string, string>);
      } catch {
        /* ignore a bad local note */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [selected.id]);

  async function update(key: string, value: string) {
    const next = { ...notes, [key]: value };
    setNotes(next);
    await setItem(`mull_witness_${selected.id}`, JSON.stringify(next));
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <TopBar title={NOTIFY.title} subtitle={selected.name} />
      <DraftBanner />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        <Button label="CALL 911" tone="red" size="giant" onPress={() => void callNumber('911')} />
        {NOTIFY.sections.map((section) => (
          <View key={section.heading} style={{ backgroundColor: theme.white, borderWidth: 3, borderColor: theme.ink, borderRadius: 14, padding: 14, gap: 8 }}>
            <Text style={{ fontSize: 20, fontWeight: '900' }}>{section.heading}</Text>
            {section.bullets.map((bullet) => (
              <RichText key={bullet} text={`• ${bullet}`} style={{ fontSize: font.body, lineHeight: 26, fontWeight: '700', color: theme.ink }} />
            ))}
          </View>
        ))}
        <Text style={{ fontSize: 22, fontWeight: '900' }}>CALL FROM THIS SITE</Text>
        {CALLOUTS.map((key) => {
          const field = EMERGENCY_FIELDS.find((item) => item.key === key);
          const value = selected[key];
          const phone = value.match(/(?:\(\s*\d{3}\s*\)|\d{3})[\s.-]*\d{3}[\s.-]*\d{4}/)?.[0];
          return (
            <View key={key} style={{ gap: 6 }}>
              <Text style={{ fontSize: 16, fontWeight: '900' }}>{field?.label}</Text>
              <Text style={{ fontSize: font.body, fontWeight: '700' }}>{value}</Text>
              {phone ? <Button label={`Call ${phone}`} onPress={() => void callNumber(phone)} /> : null}
            </View>
          );
        })}
        {HOTLINES.filter((line) => line.dial !== '911').map((line) => (
          <Button key={line.dial} label={`${line.label}: ${line.display}`} tone="outline" onPress={() => void callNumber(line.dial)} />
        ))}
        {GUIDE_LINKS.map((link) => (
          <Button key={link.url} label={link.label} tone="outline" onPress={() => void openWeb(link.url)} />
        ))}
        <View style={{ backgroundColor: theme.amberBg, borderWidth: 3, borderColor: '#8A5A00', borderRadius: 14, padding: 14, gap: 8 }}>
          <Text style={{ fontSize: 18, fontWeight: '900' }}>[TBC*] {TBC_LABEL}</Text>
          {NOTIFY.flags.map((flag) => (
            <Text key={flag} style={{ fontSize: font.body, fontWeight: '700', lineHeight: 26 }}>
              • {flag}
            </Text>
          ))}
        </View>
        <Text style={{ fontSize: 22, fontWeight: '900' }}>WITNESSES AND TIME OF INJURY</Text>
        <Text style={{ fontSize: font.label, fontWeight: '800' }}>
          Notes on this phone only. They are not sent to the office yet.
        </Text>
        {NOTIFY.witnesses.map((field) => (
          <TextField
            key={field.key}
            label={field.label}
            value={notes[field.key] ?? ''}
            onChangeText={(value) => void update(field.key, value)}
          />
        ))}
      </ScrollView>
    </View>
  );
}
