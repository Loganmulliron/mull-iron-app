import { useRouter } from 'expo-router';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { Button, Icon, TopBar } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { usePlans } from '@/lib/plans';
import { theme } from '@/lib/theme';

export default function JobsScreen() {
  const { ready, user } = useAuth();
  const router = useRouter();
  const { plans } = usePlans();
  const jobs = plans.filter((plan) => plan.kind === 'job');

  if (!ready) return <View style={{ flex: 1, backgroundColor: theme.bg }} />;
  if (!user) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.bg }}>
        <TopBar title="Jobs" />
        <View style={{ padding: 16 }}>
          <Button label="Sign in" onPress={() => router.push({ pathname: '/sign-in', params: { next: '/jobs' } })} />
        </View>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <TopBar title="Jobs" subtitle="Crew, talks, JHAs, and loads for one job." />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 10 }}>
        {jobs.map((job) => (
          <Pressable
            key={job.id}
            testID={`job-open-${job.jobNumber}`}
            onPress={() => router.push({ pathname: '/jobs/[job]', params: { job: job.jobNumber } })}
            style={{ backgroundColor: theme.white, borderRadius: 16, borderWidth: 1, borderColor: theme.line, padding: 16, flexDirection: 'row', alignItems: 'center', gap: 12 }}
          >
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={{ fontSize: 13, fontWeight: '700', color: theme.blue }}>Job {job.jobNumber}</Text>
              <Text style={{ fontSize: 17, fontWeight: '700', color: theme.ink }}>{job.name}</Text>
            </View>
            <Icon name="chevron-forward" color={theme.muted} size={18} />
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}
