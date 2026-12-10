import { useRouter } from 'expo-router';
import { Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { PlacePicker } from '@/components/PlacePicker';
import { Button, DraftBanner, TopBar } from '@/components/ui';
import { callNumber } from '@/lib/links';
import { GUIDE_META, SCENARIOS } from '@/lib/guide';
import { usePlans } from '@/lib/plans';
import { theme, type as font } from '@/lib/theme';

const GROUPS = ['Life-threatening', 'Serious injury', 'Medical and weather', 'Minor'];

export default function SafetyHome() {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const { ready, needsPick, selected, offline } = usePlans();
  const columns = width >= 1000 ? 3 : width >= 680 ? 2 : 1;
  const basis = columns === 1 ? '100%' : columns === 2 ? '48%' : '31.5%';

  if (!ready) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.bg }}>
        <TopBar title="Safety" />
        <Text style={{ padding: 16, fontSize: font.body, fontWeight: '800' }}>Loading site plans…</Text>
      </View>
    );
  }
  if (needsPick) return <PlacePicker onChosen={() => undefined} />;

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <TopBar title={GUIDE_META.prompt} subtitle={GUIDE_META.audience} />
      <DraftBanner />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: 40 }}>
        <Pressable
          testID="change-site"
          accessibilityRole="button"
          onPress={() => router.push('/safety/place')}
          style={{
            minHeight: 88,
            backgroundColor: theme.white,
            borderWidth: 3,
            borderColor: theme.ink,
            borderRadius: 16,
            padding: 14,
            justifyContent: 'center',
          }}
        >
          <Text style={{ fontSize: 14, fontWeight: '900', color: theme.ink }}>WHERE YOU ARE WORKING</Text>
          <Text style={{ fontSize: 24, fontWeight: '900', color: theme.ink }}>{selected?.name}</Text>
          <Text style={{ fontSize: 16, fontWeight: '800', color: '#8A5A00' }}>Tap to change site</Text>
        </Pressable>
        {offline ? (
          <Text style={{ fontSize: font.label, fontWeight: '800' }}>Offline — site plans saved on this phone.</Text>
        ) : null}
        <Button
          testID="call-911"
          label="CALL 911"
          tone="red"
          size="giant"
          onPress={() => void callNumber('911')}
        />
        <Text style={{ fontSize: font.body, fontWeight: '800', color: theme.ink }}>{GUIDE_META.kicker}</Text>
        {GROUPS.map((group) => (
          <View key={group} style={{ gap: 10 }}>
            <Text style={{ fontSize: 18, fontWeight: '900', color: theme.ink }}>{group}</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
              {SCENARIOS.filter((scenario) => scenario.group === group).map((scenario) => (
                <Pressable
                  key={scenario.id}
                  testID={`scenario-${scenario.id}`}
                  accessibilityRole="button"
                  accessibilityLabel={`${scenario.tile}. ${scenario.sub}`}
                  onPress={() => router.push({ pathname: '/safety/[id]', params: { id: scenario.id } })}
                  style={{
                    flexBasis: basis,
                    flexGrow: 1,
                    minHeight: 120,
                    backgroundColor: scenario.color,
                    borderRadius: 14,
                    borderWidth: 3,
                    borderColor: '#111',
                    padding: 14,
                    justifyContent: 'center',
                  }}
                >
                  <Text style={{ color: theme.white, fontSize: 20, fontWeight: '900' }}>{scenario.tile}</Text>
                  <Text style={{ color: theme.white, fontSize: 16, fontWeight: '700', marginTop: 4 }}>{scenario.sub}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        ))}
        <Button label="EMERGENCY INFO" onPress={() => router.push('/safety/emergency')} />
        <Button label="NOTIFY & REPORT" tone="outline" onPress={() => router.push('/safety/notify')} />
      </ScrollView>
    </View>
  );
}
