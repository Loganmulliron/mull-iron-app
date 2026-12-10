import { useRouter } from 'expo-router';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { Button, DraftBanner, TopBar } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { usePlans } from '@/lib/plans';
import { theme, type as font } from '@/lib/theme';

const KIND_LABEL = { job: 'Job site', shop: 'Shop', standard: 'Company plan' } as const;

export function PlacePicker({ onChosen }: { onChosen: () => void }) {
  const router = useRouter();
  const { user } = useAuth();
  const { plans, selected, choose } = usePlans();
  const ordered = [...plans].sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <TopBar title="Where are you working?" subtitle="Pick the site. The injury steps follow that call order." />
      <DraftBanner />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 40 }}>
        {ordered.map((plan) => {
          const current = plan.id === selected?.id;
          return (
            <Pressable
              key={plan.id}
              testID={`place-${plan.id}`}
              accessibilityRole="button"
              accessibilityLabel={`${plan.name}. ${plan.exampleLabel}`}
              onPress={() => {
                choose(plan.id);
                onChosen();
              }}
              style={{
                minHeight: 104,
                backgroundColor: current ? theme.ink : theme.white,
                borderWidth: 3,
                borderColor: theme.ink,
                borderRadius: 16,
                padding: 16,
                justifyContent: 'center',
                gap: 4,
              }}
            >
              <Text style={{ color: current ? theme.white : theme.ink, fontSize: 14, fontWeight: '900' }}>
                {KIND_LABEL[plan.kind]}
                {plan.jobNumber ? ` · Job ${plan.jobNumber}` : ''}
              </Text>
              <Text style={{ color: current ? theme.white : theme.ink, fontSize: 24, fontWeight: '900' }}>{plan.name}</Text>
              {plan.exampleLabel ? (
                <Text style={{ color: current ? theme.amber : '#8A5A00', fontSize: 16, fontWeight: '800' }}>{plan.exampleLabel}</Text>
              ) : null}
            </Pressable>
          );
        })}
        {user?.role === 'admin' ? (
          <Button label="Add a job plan" onPress={() => router.push('/safety/plan-edit')} />
        ) : null}
        {user?.role === 'admin'
          ? ordered.map((plan) => (
              <Button
                key={`edit-${plan.id}`}
                label={`Edit ${plan.name}`}
                tone="outline"
                onPress={() => router.push({ pathname: '/safety/plan-edit', params: { id: plan.id } })}
              />
            ))
          : null}
      </ScrollView>
    </View>
  );
}
