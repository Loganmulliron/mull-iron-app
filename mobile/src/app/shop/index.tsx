import { useRouter } from 'expo-router';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { TopBar } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { theme } from '@/lib/theme';
import { usePermissions } from '@/lib/permissions';
import { allows } from '../../../../shared/permissions';

export default function ShopHub() {
  const router = useRouter();
  const { view } = useAuth();
  const permissions = usePermissions();
  if (!view || !allows(permissions.deliveries, 'view')) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.bg }}>
        <TopBar title="Shop" />
        <Text style={{ padding: 16 }}>Shop deliveries are for the shop, the foreman, the superintendent, the project manager, and admin.</Text>
      </View>
    );
  }
  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <TopBar title="Shop" subtitle="More shop pages can be added here" />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }}>
        <Pressable testID="shop-deliveries" onPress={() => router.push('/shop/deliveries')} style={{ backgroundColor: theme.white, borderWidth: 1, borderColor: theme.line, borderRadius: 14, padding: 16, gap: 4 }}>
          <Text style={{ fontSize: 18, fontWeight: '800' }}>Deliveries</Text>
          <Text style={{ color: theme.muted }}>Loads leaving the shop, and material coming in.</Text>
        </Pressable>
        <Pressable testID="shop-live" onPress={() => router.push('/shop/live')} style={{ backgroundColor: theme.white, borderWidth: 1, borderColor: theme.line, borderRadius: 14, padding: 16, gap: 4 }}>
          <Text style={{ fontSize: 18, fontWeight: '800' }}>Live board</Text>
          <Text style={{ color: theme.muted }}>Shop TV or tablet. Drag a load when its status changes.</Text>
        </Pressable>
        <Text style={{ color: theme.muted }}>Cut list, piece status, and shop safety are not built yet. A PowerFab shipping import comes later.</Text>
      </ScrollView>
    </View>
  );
}
