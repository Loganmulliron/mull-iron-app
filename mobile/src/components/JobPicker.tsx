import { Pressable, Text, View } from 'react-native';
import { usePlans } from '@/lib/plans';
import { theme } from '@/lib/theme';

export function JobPicker({
  value,
  onChange,
  testPrefix,
}: {
  value: string;
  onChange: (jobNumber: string, jobName: string) => void;
  testPrefix: string;
}) {
  const { plans } = usePlans();
  const jobs = plans.filter((plan) => plan.kind === 'job');
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {jobs.map((job) => {
        const active = job.jobNumber === value;
        return (
          <Pressable
            key={job.id}
            testID={`${testPrefix}-${job.jobNumber}`}
            accessibilityRole="button"
            onPress={() => onChange(job.jobNumber, job.name)}
            style={{
              minHeight: 44,
              paddingHorizontal: 14,
              borderRadius: 999,
              borderWidth: 1,
              borderColor: active ? theme.blue : theme.line,
              backgroundColor: active ? theme.blue : theme.white,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Text style={{ color: active ? theme.white : theme.ink, fontWeight: '700' }}>Job {job.jobNumber}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}
