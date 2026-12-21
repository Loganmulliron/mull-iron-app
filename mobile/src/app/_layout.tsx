import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import type { ReactNode } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppGate } from '@/components/AppGate';
import { DesktopShell, useDesktop } from '@/components/DesktopShell';
import { AccessProvider } from '@/lib/access';
import { CompanyProvider } from '@/lib/company';
import { AuthProvider, useAuth } from '@/lib/auth';
import { PermissionProvider } from '@/lib/permissions';
import { PlansProvider } from '@/lib/plans';
import { SitesProvider } from '@/lib/sites';
import { theme } from '@/lib/theme';

function Frame({ children }: { children: ReactNode }) {
  const desktop = useDesktop();
  const { user } = useAuth();
  if (!desktop || !user) return children;
  return <DesktopShell>{children}</DesktopShell>;
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <AccessProvider>
        <CompanyProvider>
        <AuthProvider>
          <PermissionProvider>
          <SitesProvider>
            <PlansProvider>
              <StatusBar style="light" />
              <AppGate>
                <Frame>
                  <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: theme.bg } }} />
                </Frame>
              </AppGate>
            </PlansProvider>
          </SitesProvider>
          </PermissionProvider>
        </AuthProvider>
        </CompanyProvider>
      </AccessProvider>
    </SafeAreaProvider>
  );
}
