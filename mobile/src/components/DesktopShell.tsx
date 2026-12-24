import { usePathname, useRouter } from 'expo-router';
import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import { Pressable, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { AskPanel } from '@/components/AskPanel';
import { AlertBell } from '@/components/AlertBell';
import { Wordmark } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useCompany } from '@/lib/company';
import { theme } from '@/lib/theme';
import { DESKTOP_BREAKPOINT, desktopNav } from '../../../shared/desktop';
import { heldRoles, viewLabel, type ViewRole } from '../../../shared/roles';
import { usePermissions } from '@/lib/permissions';
import { allows } from '../../../shared/permissions';

type Filters = { job: string; search: string; setJob: (value: string) => void; setSearch: (value: string) => void };
const FiltersContext = createContext<Filters>({ job: '', search: '', setJob: () => undefined, setSearch: () => undefined });
const KioskContext = createContext<{ kiosk: boolean; setKiosk: (value: boolean) => void }>({ kiosk: false, setKiosk: () => undefined });

export function useKiosk() {
  return useContext(KioskContext);
}

export function useDesktopFilters(): Filters {
  return useContext(FiltersContext);
}

export function useDesktop(): boolean {
  return useWindowDimensions().width >= DESKTOP_BREAKPOINT;
}

export function DesktopShell({ children }: { children: ReactNode }) {
  const { user, view, setView, signOut } = useAuth();
  const company = useCompany();
  const permissions = usePermissions();
  const router = useRouter();
  const path = usePathname();
  const [job, setJob] = useState('');
  const [search, setSearch] = useState('');
  const [menu, setMenu] = useState(false);
  const [ask, setAsk] = useState(false);
  const [kiosk, setKiosk] = useState(false);
  const filters = useMemo(() => ({ job, search, setJob, setSearch }), [job, search]);
  if (!user || !view) return <>{children}</>;
  const nav = desktopNav(view).filter((item) => {
    if (item.href === '/weather' && company && !company.features.weather) return false;
    if (item.href === '/integrations' && company && !company.features.workmax) return false;
    if ((item.href === '/shipping' || item.href === '/shop') && !allows(permissions.deliveries, 'view')) return false;
    if (item.href === '/schedule' && !allows(permissions.schedule, 'view')) return false;
    if (item.href === '/hours' && !allows(permissions.job_hours, 'view')) return false;
    if (item.href === '/weather' && !allows(permissions.weather, 'view')) return false;
    if (item.href === '/certifications' && !allows(permissions.certs, 'view')) return false;
    return true;
  });
  if (view === 'admin' && !nav.some((item) => item.href === '/company')) nav.push({ id: 'company', label: 'Company', href: '/company' });
  const frame = (
    <FiltersContext.Provider value={filters}>
      <View testID={kiosk ? 'kiosk-frame' : 'desktop-shell'} style={{ flex: 1, flexDirection: 'row', backgroundColor: theme.bg }}>
        {kiosk ? null : <View style={{ width: 220, backgroundColor: theme.blue, paddingTop: 20, paddingHorizontal: 12, gap: 16 }}>
          <Wordmark light />
          <View style={{ gap: 2 }}>
            {nav.map((item) => {
              const on = path === item.href || (item.href !== '/' && path.startsWith(item.href));
              return (
                <Pressable
                  key={item.id}
                  testID={`nav-${item.id}`}
                  onPress={() => {
                    if (path === item.href) return;
                    router.replace(item.href as never);
                  }}
                  style={{ borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8, backgroundColor: on ? 'rgba(255,255,255,0.16)' : 'transparent' }}
                >
                  <Text style={{ color: theme.white, fontWeight: on ? '800' : '600' }}>{item.label}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>}
        <View style={{ flex: 1, overflow: 'visible' }}>
          {kiosk ? null : (
          <View style={{ height: 56, borderBottomWidth: 1, borderBottomColor: theme.line, backgroundColor: theme.white, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, gap: 10, overflow: 'visible', zIndex: 20 }}>
            <TextInput
              testID="desktop-job-filter"
              value={job}
              onChangeText={setJob}
              placeholder="Job number"
              placeholderTextColor={theme.muted}
              style={{ width: 140, height: 36, borderWidth: 1, borderColor: theme.line, borderRadius: 8, paddingHorizontal: 10, color: theme.ink }}
            />
            <TextInput
              testID="desktop-search"
              value={search}
              onChangeText={setSearch}
              placeholder="Search"
              placeholderTextColor={theme.muted}
              style={{ flex: 1, maxWidth: 280, height: 36, borderWidth: 1, borderColor: theme.line, borderRadius: 8, paddingHorizontal: 10, color: theme.ink }}
            />
            <View style={{ flex: 1 }} />
            {allows(permissions.assistant, 'use') && company?.assistantEnabled !== false ? (
              <Pressable testID="ask-bar" onPress={() => setAsk((value) => !value)} style={{ paddingHorizontal: 10, paddingVertical: 8 }}>
                <Text style={{ color: theme.blue, fontWeight: '700' }}>{ask ? 'Hide Ask' : company?.assistantName ?? 'Ask'}</Text>
              </Pressable>
            ) : null}
            <AlertBell />
            <Pressable testID="desktop-user" onPress={() => setMenu((value) => !value)}>
              <Text style={{ fontWeight: '700', color: theme.ink }}>{user.name}</Text>
              <Text style={{ color: theme.muted, fontSize: 12 }}>{viewLabel(view)}</Text>
            </Pressable>
          </View>
          )}
          {menu && !kiosk ? (
            <View testID="desktop-user-menu" style={{ position: 'absolute', right: 16, top: 56, zIndex: 5, backgroundColor: theme.white, borderWidth: 1, borderColor: theme.line, borderRadius: 12, padding: 12, gap: 8, minWidth: 200 }}>
              <Text testID="viewing-as" style={{ color: theme.muted, fontWeight: '700' }}>Viewing as: {viewLabel(view)}</Text>
              {heldRoles(user).map((role) => (
                <Pressable key={role} testID={`switch-${role}`} onPress={() => { setView(role as ViewRole); setMenu(false); }}>
                  <Text style={{ fontWeight: view === role ? '800' : '600', color: view === role ? theme.blue : theme.ink }}>{viewLabel(role)}</Text>
                </Pressable>
              ))}
              <Pressable onPress={() => void signOut()}><Text style={{ fontWeight: '700' }}>Sign out</Text></Pressable>
            </View>
          ) : null}
          <View style={{ flex: 1, flexDirection: 'row' }}>
            <View style={{ flex: 1 }}>{children}</View>
            {ask && allows(permissions.assistant, 'use') && company?.assistantEnabled !== false ? <AskPanel onClose={() => setAsk(false)} /> : null}
          </View>
        </View>
      </View>
    </FiltersContext.Provider>
  );
  return <KioskContext.Provider value={{ kiosk, setKiosk }}>{frame}</KioskContext.Provider>;
}
