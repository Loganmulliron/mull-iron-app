import { useLocalSearchParams, useRouter } from 'expo-router';
import { ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { InfoRow } from '@/components/PhoneText';
import { RichText } from '@/components/RichText';
import { Button, DraftBanner } from '@/components/ui';
import { EMERGENCY_FIELDS, scenarioById, SCENARIOS, TBC_LABEL, type EmergencyKey } from '@/lib/guide';
import { callNumber } from '@/lib/links';
import { useSites } from '@/lib/sites';
import { theme, type as font } from '@/lib/theme';

const HIGHLIGHTS: Record<string, EmergencyKey[]> = {
  cpr: ['aed', 'kit', 'hospital', 'foreman', 'safetyMgr'],
  fall: ['hospital', 'gateGps', 'foreman', 'safetyMgr'],
  harness: ['rescue', 'hospital', 'foreman', 'safetyMgr'],
  bleeding: ['kit', 'hospital', 'foreman', 'safetyMgr'],
  crush: ['hospital', 'foreman', 'safetyMgr'],
  eye: ['eyewash', 'hospital', 'foreman'],
  heat: ['coolingShelter', 'foreman', 'safetyMgr', 'hospital'],
  cold: ['coolingShelter', 'foreman', 'safetyMgr'],
  electric: ['foreman', 'safetyMgr', 'hospital'],
};

export default function ScenarioScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ id: string }>();
  const id = Array.isArray(params.id) ? params.id[0] : params.id;
  const scenario = scenarioById(id ?? '');
  const { sites, selected, setSelectedId, offline } = useSites();

  if (!scenario) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.bg, padding: 16, paddingTop: insets.top + 16 }}>
        <Text style={{ fontSize: 22, fontWeight: '900' }}>That page is not in the guide.</Text>
        <View style={{ height: 12 }} />
        <Button label="WHAT HAPPENED" onPress={() => router.navigate('/safety')} />
      </View>
    );
  }

  const keys = HIGHLIGHTS[scenario.id] ?? ['hospital', 'aed', 'foreman', 'safetyMgr'];
  const related = scenario.seeAlso
    .map((relatedId) => SCENARIOS.find((item) => item.id === relatedId))
    .filter((item) => item != null);

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <View style={{ paddingTop: insets.top }}>
        <DraftBanner compact />
        <View style={{ flexDirection: 'row', gap: 8, padding: 10, backgroundColor: theme.ink }}>
          <Button testID="guide-home" label="HOME" flex onPress={() => router.navigate('/safety')} />
          <Button testID="notify-report" label="NOTIFY & REPORT" tone="outline" flex onPress={() => router.push('/safety/notify')} />
        </View>
        {scenario.id !== 'cpr' ? (
          <View style={{ paddingHorizontal: 10, paddingBottom: 8, backgroundColor: theme.ink }}>
            <Button label="CPR & AED" tone="outline" onPress={() => router.push({ pathname: '/safety/[id]', params: { id: 'cpr' } })} />
          </View>
        ) : null}
        <View style={{ padding: 10, backgroundColor: theme.bg }}>
          <Button testID="call-911" label="CALL 911" tone="red" size="giant" onPress={() => void callNumber('911')} />
        </View>
      </View>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 48 }}>
        <Text style={{ fontSize: 26, fontWeight: '900', color: theme.ink }}>{scenario.title}</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {sites.map((site) => {
            const active = site.id === selected.id;
            return (
              <Button
                key={site.id}
                label={`Job ${site.jobNumber}`}
                tone={active ? 'ink' : 'outline'}
                onPress={() => setSelectedId(site.id)}
              />
            );
          })}
        </View>
        <Text style={{ fontSize: font.body, fontWeight: '800' }}>{selected.name}</Text>
        {offline ? (
          <Text style={{ fontSize: font.label, fontWeight: '800' }}>
            Offline — site card saved on this phone. The steps below are in the app and do not need a signal.
          </Text>
        ) : null}
        <View style={{ backgroundColor: theme.red, borderRadius: 14, padding: 14, gap: 8 }}>
          <Text style={{ color: theme.white, fontSize: 18, fontWeight: '900' }}>CALL 911 IF YOU SEE</Text>
          <RichText text={scenario.call} style={{ color: theme.white, fontSize: font.body, lineHeight: 26, fontWeight: '700' }} />
        </View>
        <Text style={{ fontSize: 22, fontWeight: '900' }}>DO THIS</Text>
        {scenario.steps.map((step, index) => (
          <View key={index} style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start' }}>
            <View
              style={{
                width: 44,
                height: 44,
                borderRadius: 22,
                backgroundColor: theme.ink,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Text style={{ color: theme.white, fontSize: 20, fontWeight: '900' }}>{index + 1}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <RichText text={step} style={{ fontSize: font.body, lineHeight: 26, color: theme.ink, fontWeight: '700' }} />
            </View>
          </View>
        ))}
        {related.length ? (
          <View style={{ gap: 8 }}>
            <Text style={{ fontSize: 18, fontWeight: '900' }}>OPEN ANOTHER PAGE</Text>
            {related.map((item) => (
              <Button
                key={item.id}
                label={item.sub}
                tone="outline"
                onPress={() => router.push({ pathname: '/safety/[id]', params: { id: item.id } })}
              />
            ))}
          </View>
        ) : null}
        <View style={{ backgroundColor: theme.white, borderWidth: 3, borderColor: theme.red, borderRadius: 14, padding: 14, gap: 10 }}>
          <Text style={{ fontSize: 22, fontWeight: '900', color: theme.red }}>{"DON'T"}</Text>
          {scenario.donts.map((item) => (
            <View key={item} style={{ flexDirection: 'row', gap: 10 }}>
              <Text style={{ color: theme.red, fontSize: 22, fontWeight: '900' }}>X</Text>
              <View style={{ flex: 1 }}>
                <RichText text={item} style={{ fontSize: font.body, lineHeight: 26, fontWeight: '700', color: theme.ink }} />
              </View>
            </View>
          ))}
        </View>
        {scenario.flags.length ? (
          <View style={{ backgroundColor: theme.amberBg, borderWidth: 3, borderColor: '#8A5A00', borderRadius: 14, padding: 14, gap: 8 }}>
            <Text style={{ fontSize: 18, fontWeight: '900' }}>[TBC*] {TBC_LABEL}</Text>
            {scenario.flags.map((flag) => (
              <Text key={flag} style={{ fontSize: font.body, lineHeight: 26, fontWeight: '700' }}>
                • {flag}
              </Text>
            ))}
          </View>
        ) : null}
        {scenario.field ? (
          <View style={{ backgroundColor: theme.white, borderWidth: 3, borderColor: theme.ink, borderRadius: 14, padding: 14 }}>
            <InfoRow label={scenario.field.label} value={selected.rescue} />
          </View>
        ) : null}
        <View style={{ backgroundColor: theme.ink, borderRadius: 14, padding: 14 }}>
          <Text style={{ color: theme.white, fontSize: 16, fontWeight: '900' }}>AFTER</Text>
          <RichText text={scenario.after} style={{ color: theme.white, fontSize: font.body, lineHeight: 26, fontWeight: '700', marginTop: 6 }} />
        </View>
        <Text style={{ fontSize: 22, fontWeight: '900' }}>THIS SITE</Text>
        {keys.map((key) => {
          const field = EMERGENCY_FIELDS.find((item) => item.key === key);
          if (!field) return null;
          return <InfoRow key={key} label={field.label} value={selected[key]} />;
        })}
        <Button label="ALL EMERGENCY INFO" tone="outline" onPress={() => router.push('/safety/emergency')} />
        <DraftBanner />
      </ScrollView>
    </View>
  );
}
