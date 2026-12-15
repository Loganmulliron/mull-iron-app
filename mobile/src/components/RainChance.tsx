import { Text, View } from 'react-native';
import { Icon } from '@/components/ui';
import { theme } from '@/lib/theme';
import { rainLabel } from '../../../shared/weather';

export function RainChance({ chance }: { chance: number | null | undefined }) {
  return (
    <View testID="rain-chance" style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
      <Icon name="rainy-outline" color={theme.blue} size={16} />
      <Text style={{ color: theme.blue, fontWeight: '700' }}>{rainLabel(chance)}</Text>
    </View>
  );
}
