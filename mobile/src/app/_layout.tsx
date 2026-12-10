import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider } from '@/lib/auth';
import { PlansProvider } from '@/lib/plans';
import { SitesProvider } from '@/lib/sites';
import { theme } from '@/lib/theme';

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <AuthProvider>
        <SitesProvider>
          <PlansProvider>
            <StatusBar style="light" />
            <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: theme.bg } }} />
          </PlansProvider>
        </SitesProvider>
      </AuthProvider>
    </SafeAreaProvider>
  );
}
