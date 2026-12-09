import { ScrollView, Text, View } from 'react-native';
import { DraftBanner, TopBar } from '@/components/ui';
import { REVIEWER, TBC_LABEL } from '@/lib/guide';
import { theme, type as font } from '@/lib/theme';

export default function ReviewersScreen() {
  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <TopBar title={REVIEWER.title} subtitle={REVIEWER.intro} />
      <DraftBanner />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 40 }}>
        {REVIEWER.paragraphs.map((paragraph) => (
          <Text key={paragraph} style={{ fontSize: font.body, lineHeight: 26, fontWeight: '700', color: theme.ink }}>
            {paragraph}
          </Text>
        ))}
        <Text style={{ fontSize: 22, fontWeight: '900' }}>[TBC*] {TBC_LABEL}</Text>
        {REVIEWER.tbcItems.map((item) => (
          <Text key={item} style={{ fontSize: font.body, lineHeight: 26, fontWeight: '700' }}>
            • {item}
          </Text>
        ))}
      </ScrollView>
    </View>
  );
}
