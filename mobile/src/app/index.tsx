import type { ComponentProps } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AlertBell } from '@/components/AlertBell';
import { useDesktop } from '@/components/DesktopShell';
import { OfficeHome } from '@/components/OfficeHome';
import { RoleStart } from '@/components/RoleStart';
import { Button, Icon, Wordmark } from '@/components/ui';
import { ViewBar } from '@/components/ViewBar';
import { api } from '@/lib/api';
import { useCompany } from '@/lib/company';
import { useAuth } from '@/lib/auth';
import { theme, type as font } from '@/lib/theme';
import { isOfficeView } from '../../../shared/desktop';
import { canUseAssistant, type ViewRole } from '../../../shared/roles';

type Tile = {
  title: string;
  body: string;
  href: string;
  testID: string;
  icon: ComponentProps<typeof Ionicons>['name'];
};

const SAFETY: Tile = { title: 'Safety', body: 'Injury steps for your site', href: '/safety', testID: 'tile-safety-link', icon: 'medkit-outline' };

function tilesFor(view: ViewRole): { title: string; items: Tile[] }[] {
  const own: Tile[] = [
    SAFETY,
    { title: 'Timesheets', body: 'Your hours', href: '/timesheets', testID: 'tile-timesheets', icon: 'time-outline' },
    { title: 'Toolbox talks', body: 'Sign that you were there', href: '/toolbox', testID: 'tile-toolbox', icon: 'people-outline' },
    { title: 'JHAs', body: 'Read and acknowledge', href: '/jha', testID: 'tile-jha', icon: 'document-text-outline' },
    { title: 'Near miss', body: 'What happened, what could have', href: '/near-miss', testID: 'tile-near-miss', icon: 'warning-outline' },
    { title: 'Nonconformance', body: 'Log a problem on a job', href: '/nonconformances', testID: 'tile-nonconformances', icon: 'alert-circle-outline' },
    { title: 'Certifications', body: 'Your cards', href: '/certifications', testID: 'tile-certifications', icon: 'card-outline' },
    { title: 'Contacts', body: 'Call, text, or email', href: '/contacts', testID: 'tile-contacts', icon: 'call-outline' },
  ];
  if (view === 'worker') return [{ title: 'Field', items: own }];
  if (view === 'shop') {
    return [{ title: 'Shop', items: [{ title: 'Shop', body: 'Deliveries leaving and coming in', href: '/shop', testID: 'tile-shop', icon: 'cube-outline' }, ...own, { title: 'Shipping', body: 'Loads you are moving', href: '/shipping', testID: 'tile-shipping', icon: 'cube-outline' }] }];
  }
  if (view === 'foreman') {
    return [
      {
        title: 'Crew',
        items: [
          SAFETY,
          { title: 'Timesheets', body: 'Your crew’s hours', href: '/timesheets', testID: 'tile-timesheets', icon: 'time-outline' },
          { title: 'Job hours', body: 'Used and remaining on your jobs', href: '/hours', testID: 'tile-hours', icon: 'bar-chart-outline' },
          { title: 'Toolbox talks', body: 'Record who was there', href: '/toolbox', testID: 'tile-toolbox', icon: 'people-outline' },
          { title: 'Daily report', body: 'Crew, work, delays, photos', href: '/daily', testID: 'tile-daily', icon: 'clipboard-outline' },
          { title: 'Inspections', body: 'Harness, lift, rigging, welder', href: '/inspections', testID: 'tile-inspections', icon: 'checkmark-circle-outline' },
          { title: 'JHAs', body: 'Hazards and sign-off', href: '/jha', testID: 'tile-jha', icon: 'document-text-outline' },
          { title: 'Near miss', body: 'File one from the field', href: '/near-miss', testID: 'tile-near-miss', icon: 'warning-outline' },
          { title: 'Nonconformance', body: 'Log a problem on a job', href: '/nonconformances', testID: 'tile-nonconformances', icon: 'alert-circle-outline' },
          { title: 'Shop', body: 'Deliveries for your jobs', href: '/shop', testID: 'tile-shop', icon: 'cube-outline' },
          { title: 'Schedule', body: 'Your jobs, read only', href: '/schedule', testID: 'tile-schedule', icon: 'calendar-outline' },
          { title: 'Contacts', body: 'Call, text, or email', href: '/contacts', testID: 'tile-contacts', icon: 'call-outline' },
        ],
      },
    ];
  }
  if (view === 'projectManager') {
    return [
      {
        title: 'Your jobs',
        items: [
          { title: 'Schedule', body: 'Gantt for your jobs', href: '/schedule', testID: 'tile-schedule', icon: 'calendar-outline' },
          { title: 'Job hours', body: 'Budget, used, and a date range', href: '/hours', testID: 'tile-hours', icon: 'bar-chart-outline' },
          { title: 'Nonconformances', body: 'Open items on your jobs', href: '/nonconformances', testID: 'tile-nonconformances', icon: 'alert-circle-outline' },
          { title: 'Shop', body: 'Deliveries for your jobs', href: '/shop', testID: 'tile-shop', icon: 'cube-outline' },
          { title: 'Shipping', body: 'Loads and deliveries', href: '/shipping', testID: 'tile-shipping', icon: 'cube-outline' },
          { title: 'Daily reports', body: 'What the crew logged', href: '/daily', testID: 'tile-daily', icon: 'clipboard-outline' },
          { title: 'JHAs', body: 'Hazards and sign-off', href: '/jha', testID: 'tile-jha', icon: 'document-text-outline' },
          { title: 'Contacts', body: 'Call, text, or email', href: '/contacts', testID: 'tile-contacts', icon: 'call-outline' },
        ],
      },
    ];
  }
  if (view === 'safetyCoordinator') {
    return [
      {
        title: 'Safety',
        items: [
          SAFETY,
          { title: 'Certifications', body: 'Expiring cards by person', href: '/certifications', testID: 'tile-certifications', icon: 'card-outline' },
          { title: 'Near misses', body: 'Reports from the field', href: '/near-miss', testID: 'tile-near-miss', icon: 'warning-outline' },
          { title: 'Inspections', body: 'Including tagged-out gear', href: '/inspections', testID: 'tile-inspections', icon: 'checkmark-circle-outline' },
          { title: 'JHAs', body: 'All jobs', href: '/jha', testID: 'tile-jha', icon: 'document-text-outline' },
          { title: 'Toolbox talks', body: 'Records across jobs', href: '/toolbox', testID: 'tile-toolbox', icon: 'people-outline' },
        ],
      },
    ];
  }
  if (view === 'fieldSuperintendent') return [];
  return [
    {
      title: 'Office',
      items: [
        SAFETY,
        { title: 'Schedule', body: 'Company Gantt', href: '/schedule', testID: 'tile-schedule', icon: 'calendar-outline' },
        { title: 'Import', body: 'Excel or CSV schedules and deliveries', href: '/import', testID: 'tile-import', icon: 'cloud-upload-outline' },
        { title: 'Job hours', body: 'Every job', href: '/hours', testID: 'tile-hours', icon: 'bar-chart-outline' },
        { title: 'People and roles', body: 'Assign roles. A tile never grants one.', href: '/certifications', testID: 'tile-certifications', icon: 'person-outline' },
        { title: 'Operations', body: 'Hour alerts, wind, digest', href: '/settings', testID: 'tile-settings', icon: 'options-outline' },
        { title: 'Integrations', body: 'WorkMax sync', href: '/integrations', testID: 'tile-integrations', icon: 'swap-horizontal-outline' },
        { title: 'Timesheets', body: 'Review the week', href: '/timesheets', testID: 'tile-timesheets', icon: 'time-outline' },
        { title: 'All jobs weather', body: 'Morning digest', href: '/weather', testID: 'tile-weather', icon: 'cloud-outline' },
        { title: 'Daily reports', body: 'Foreman logs', href: '/daily', testID: 'tile-daily', icon: 'clipboard-outline' },
        { title: 'Inspections', body: 'Tagged-out gear', href: '/inspections', testID: 'tile-inspections', icon: 'checkmark-circle-outline' },
        { title: 'Near misses', body: 'All reports', href: '/near-miss', testID: 'tile-near-miss', icon: 'warning-outline' },
        { title: 'Nonconformances', body: 'All jobs', href: '/nonconformances', testID: 'tile-nonconformances', icon: 'alert-circle-outline' },
        { title: 'Toolbox talks', body: 'All jobs', href: '/toolbox', testID: 'tile-toolbox', icon: 'people-outline' },
        { title: 'JHAs', body: 'All jobs', href: '/jha', testID: 'tile-jha', icon: 'document-text-outline' },
        { title: 'Shop', body: 'Deliveries and live board', href: '/shop', testID: 'tile-shop', icon: 'cube-outline' },
        { title: 'Shipping', body: 'Loads and deliveries', href: '/shipping', testID: 'tile-shipping', icon: 'cube-outline' },
        { title: 'Contacts', body: 'Directory', href: '/contacts', testID: 'tile-contacts', icon: 'call-outline' },
      ],
    },
  ];
}

type JobRow = { jobNumber: string; jobName: string; allotted: number; used: number; remaining: number; percent: number; level: string };

export default function HomeScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const desktop = useDesktop();
  const tablet = width >= 768 && !desktop;
  const { user, token, view, signOut } = useAuth();
  const company = useCompany();
  const [jobs, setJobs] = useState<JobRow[]>([]);

  useEffect(() => {
    if (!token || view !== 'fieldSuperintendent') return;
    void api<{ jobs: JobRow[] }>('/api/job-hours', { token }).then((data) => setJobs(data.jobs)).catch(() => setJobs([]));
  }, [token, view]);

  if (!user || !view) return <RoleStart />;
  if (desktop && isOfficeView(view)) return <OfficeHome />;

  const groups = tilesFor(view);
  const ask = canUseAssistant(view) && company?.assistantEnabled !== false ? (
    <Pressable
      testID="ask-bar"
      onPress={() => router.push('/assistant')}
      style={{ borderWidth: 1, borderColor: theme.line, borderRadius: 12, backgroundColor: theme.white, paddingHorizontal: 14, paddingVertical: 12 }}
    >
      <Text style={{ color: theme.muted, fontWeight: '600' }}>{company?.assistantName ?? 'Ask'}</Text>
    </Pressable>
  ) : null;

  const body = (
    <View style={{ gap: 14 }}>
      <ViewBar />
      <AlertBell />
      {ask}
      <Text style={{ fontWeight: '700', color: theme.ink }}>{user.name}</Text>
      {view === 'fieldSuperintendent' ? <SuperJobs jobs={jobs} onOpen={(job) => router.push({ pathname: '/hours/[job]', params: { job } })} /> : null}
      {view === 'fieldSuperintendent' ? (
        <View style={{ gap: 8 }}>
          <Button testID="tile-schedule" label="Schedule" tone="outline" onPress={() => router.push('/schedule')} />
          <Button testID="tile-shop" label="Shop" tone="outline" onPress={() => router.push('/shop')} />
          <Button testID="tile-weather" label="All jobs weather" tone="outline" onPress={() => router.push('/weather')} />
          <Button testID="tile-hours" label="Hours and date range" tone="outline" onPress={() => router.push('/hours')} />
          <Button testID="tile-inspections" label="Tagged-out equipment" tone="outline" onPress={() => router.push('/inspections')} />
          <Button testID="tile-near-miss" label="Near misses" tone="outline" onPress={() => router.push('/near-miss')} />
        </View>
      ) : null}
      {groups.map((group) => (
        <View key={group.title} style={{ gap: 8 }}>
          <Text style={{ fontSize: 13, fontWeight: '800', letterSpacing: 0.6, color: theme.muted }}>{group.title.toUpperCase()}</Text>
          {group.items.map((item) => (
            <Pressable
              key={item.testID + item.title}
              testID={item.testID}
              onPress={() => router.push(item.href as never)}
              style={{ minHeight: 64, backgroundColor: theme.white, borderWidth: 1, borderColor: theme.line, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', gap: 12 }}
            >
              <Icon name={item.icon} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 17, fontWeight: '700', color: theme.ink }}>{item.title}</Text>
                <Text style={{ color: theme.muted, fontSize: font.label }}>{item.body}</Text>
              </View>
            </Pressable>
          ))}
        </View>
      ))}
      <Button label="Sign out" tone="outline" onPress={() => void signOut()} />
    </View>
  );

  if (desktop) {
    return <ScrollView contentContainerStyle={{ padding: 24, paddingBottom: 40 }}>{body}</ScrollView>;
  }

  if (tablet) {
    return (
      <View style={{ flex: 1, flexDirection: 'row', backgroundColor: theme.bg }}>
        <View style={{ width: 280, backgroundColor: theme.blue, paddingTop: insets.top + 20, paddingHorizontal: 16 }}>
          <Wordmark light />
        </View>
        <ScrollView contentContainerStyle={{ padding: 24, gap: 12 }}>{body}</ScrollView>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <View style={{ backgroundColor: theme.blue, paddingTop: insets.top + 12, paddingHorizontal: 16, paddingBottom: 14, gap: 12 }}>
        <Wordmark light />
        <Pressable testID="safety-button" onPress={() => router.push('/safety')} style={{ backgroundColor: theme.red, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12 }}>
          <Text style={{ color: 'rgba(255,255,255,0.85)', fontSize: 11, fontWeight: '700' }}>LIFE THREATENING? CALL 911 FIRST</Text>
          <Text style={{ color: theme.white, fontSize: 22, fontWeight: '700' }}>Safety</Text>
        </Pressable>
      </View>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 24 }}>{body}</ScrollView>
    </View>
  );
}

function SuperJobs({ jobs, onOpen }: { jobs: JobRow[]; onOpen: (job: string) => void }) {
  return (
    <View testID="super-dashboard" style={{ gap: 8 }}>
      <Text style={{ fontSize: 18, fontWeight: '800' }}>Every active job</Text>
      {jobs.map((job) => (
        <Pressable key={job.jobNumber} testID={`super-job-${job.jobNumber}`} onPress={() => onOpen(job.jobNumber)} style={{ backgroundColor: theme.white, borderWidth: 1, borderColor: theme.line, borderRadius: 14, padding: 12, gap: 6 }}>
          <Text style={{ fontWeight: '800' }}>Job {job.jobNumber}</Text>
          <Text>{job.jobName}</Text>
          <Text>
            {job.used} used · {job.remaining} left · {job.allotted} allotted · {job.percent}%
          </Text>
          <View style={{ height: 6, borderRadius: 3, backgroundColor: theme.line }}>
            <View style={{ width: `${Math.min(job.percent, 100)}%`, height: 6, borderRadius: 3, backgroundColor: job.level === 'red' ? theme.red : job.level === 'amber' ? '#C48A00' : theme.blue }} />
          </View>
        </Pressable>
      ))}
    </View>
  );
}
