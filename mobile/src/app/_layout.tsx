import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppGate } from '@/components/AppGate';
import { AccessProvider } from '@/lib/access';
import { AuthProvider } from '@/lib/auth';
import { PlansProvider } from '@/lib/plans';
import { SitesProvider } from '@/lib/sites';
import { theme } from '@/lib/theme';

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <AccessProvider>
        <AuthProvider>
          <SitesProvider>
            <PlansProvider>
              <StatusBar style="light" />
              <AppGate>
                <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: theme.bg } }} />
              </AppGate>
            </PlansProvider>
          </SitesProvider>
        </AuthProvider>
      </AccessProvider>
    </SafeAreaProvider>
  );
}
