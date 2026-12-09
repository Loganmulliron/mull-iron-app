import { useRouter } from 'expo-router';
import { View } from 'react-native';
import { Button, TopBar } from '@/components/ui';
import { theme } from '@/lib/theme';

export default function NotFound() {
  const router = useRouter();
  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <TopBar title="Page not found" />
      <View style={{ padding: 16 }}>
        <Button label="Main menu" onPress={() => router.navigate('/')} />
      </View>
    </View>
  );
}
