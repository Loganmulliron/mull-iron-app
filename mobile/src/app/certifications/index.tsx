import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useDesktop } from '@/components/DesktopShell';
import { Button, ErrorText, TextField, TopBar } from '@/components/ui';
import { downloadExport, emailExport } from '@/lib/exportFile';
import { api, errorText } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { localISODate } from '@/lib/domain';
import { pickPhoto } from '@/lib/photo';
import { theme, type as font } from '@/lib/theme';
import { canSeeOnboarding } from '../../../../shared/workmax';
import {
  CERT_TYPES,
  certLabel,
  daysUntil,
  groupByPerson,
  isSafetyCoordinator,
  type Certification,
  type CertType,
} from '../../../../shared/compliance';

type Person = {
  id: string;
  name: string;
  role: string;
  title: string;
  safetyCoordinator: boolean;
  fieldSuperintendent: boolean;
  projectManager: boolean;
};

export default function CertificationsScreen() {
  const router = useRouter();
  const desktop = useDesktop();
  const { ready, user, token, view } = useAuth();
  if (!ready) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.bg }}>
        <TopBar title="Certifications" />
      </View>
    );
  }
  if (!user || !token) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.bg }}>
        <TopBar title="Certifications" />
        <View style={{ padding: 16 }}>
          <Button label="Sign in" onPress={() => router.push({ pathname: '/sign-in', params: { next: '/certifications' } })} />
        </View>
      </View>
    );
  }
  return <Book token={token} userId={user.id} coordinator={isSafetyCoordinator(user) && (view === 'admin' || view === 'safetyCoordinator')} admin={user.role === 'admin' && view === 'admin'} showOnboarding={canSeeOnboarding(view ?? '')} desktop={desktop && (view === 'admin' || view === 'safetyCoordinator')} />;
}

function Book({ token, userId, coordinator, admin, showOnboarding, desktop }: { token: string; userId: string; coordinator: boolean; admin: boolean; showOnboarding: boolean; desktop: boolean }) {
  const today = localISODate(new Date());
  const [certs, setCerts] = useState<Certification[]>([]);
  const [windowDays, setWindowDays] = useState(30);
  const [people, setPeople] = useState<Person[]>([]);
  const [personId, setPersonId] = useState('');
  const [type, setType] = useState<CertType>('cpr');
  const [otherLabel, setOtherLabel] = useState('');
  const [issuedOn, setIssuedOn] = useState(today);
  const [expiresOn, setExpiresOn] = useState('');
  const [photo, setPhoto] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [onboarding, setOnboarding] = useState<{ workmaxId: string; name: string; onboardingStatus: string | null }[]>([]);

  async function reload() {
    const [data, directory, synced] = await Promise.all([
      api<{ certifications: Certification[] }>('/api/certifications', { token }),
      coordinator ? api<{ people: Person[] }>('/api/people', { token }) : Promise.resolve(null),
      showOnboarding ? api<{ employees: { workmaxId: string; name: string; onboardingStatus: string | null }[] }>('/api/integrations/workmax/employees', { token }) : Promise.resolve(null),
    ]);
    setCerts(data.certifications);
    if (directory) {
      setPeople(directory.people);
      setPersonId((current) => current || directory.people[0]?.id || '');
    }
    if (synced) setOnboarding(synced.employees.filter((person) => person.onboardingStatus === 'incomplete'));
  }

  useEffect(() => {
    void reload().catch((err) => setError(errorText(err)));
  }, [token]);

  const expiring = certs.filter((cert) => daysUntil(cert.expiresOn, today) <= windowDays);
  const groups = groupByPerson(expiring);
  const mine = certs.filter((cert) => cert.userId === userId);

  async function save() {
    setError('');
    const person = people.find((item) => item.id === personId);
    try {
      await api('/api/certifications', {
        method: 'POST',
        token,
        body: {
          userId: person?.id,
          personName: person?.name,
          type,
          otherLabel,
          issuedOn,
          expiresOn,
          photoDataUrl: photo,
        },
      });
      setPhoto(null);
      setExpiresOn('');
      setMessage('Saved.');
      await reload();
    } catch (err) {
      setError(errorText(err));
    }
  }

  async function mark(id: string) {
    setError('');
    try {
      await api(`/api/certifications/${id}/renewal`, { method: 'POST', token, body: {} });
      await reload();
    } catch (err) {
      setError(errorText(err));
    }
  }

  async function toggle(person: Person, key: 'safetyCoordinator' | 'fieldSuperintendent' | 'projectManager') {
    const next = { ...person, [key]: !person[key] };
    try {
      await api(`/api/people/${person.id}/permissions`, {
        method: 'PUT',
        token,
        body: { safetyCoordinator: next.safetyCoordinator, fieldSuperintendent: next.fieldSuperintendent, projectManager: next.projectManager },
      });
      setPeople((current) => current.map((item) => (item.id === person.id ? next : item)));
    } catch (err) {
      setError(errorText(err));
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <TopBar title="Certifications" subtitle={coordinator ? 'Safety coordinator' : 'Your cards'} />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 48 }}>
        <ErrorText text={error} />
        {desktop ? <CertTable token={token} certs={[...certs].sort((a, b) => a.personName.localeCompare(b.personName) || a.expiresOn.localeCompare(b.expiresOn))} /> : null}
        {showOnboarding ? (
          <View testID="onboarding-flag">
            <Text style={{ fontSize: 22, fontWeight: '800', color: theme.ink }}>Onboarding</Text>
            {onboarding.map((person) => (
              <Text key={person.workmaxId} style={{ color: theme.red, fontWeight: '700' }}>{person.name} · onboarding incomplete</Text>
            ))}
            {!onboarding.length ? <Text style={{ color: theme.muted }}>No incomplete WorkMax onboarding.</Text> : null}
          </View>
        ) : null}
        {coordinator ? (
          <>
            <Text testID="expiring-title" style={{ fontSize: 22, fontWeight: '800', color: theme.ink }}>
              Expiring
            </Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {[30, 60, 90].map((days) => (
                <Pressable
                  key={days}
                  testID={`expiring-${days}`}
                  onPress={() => setWindowDays(days)}
                  style={{
                    minHeight: 44,
                    paddingHorizontal: 14,
                    borderRadius: 12,
                    borderWidth: 1,
                    borderColor: windowDays === days ? theme.blue : theme.line,
                    backgroundColor: windowDays === days ? theme.blue : theme.white,
                    justifyContent: 'center',
                  }}
                >
                  <Text style={{ color: windowDays === days ? theme.white : theme.ink, fontWeight: '700' }}>{days} days</Text>
                </Pressable>
              ))}
            </View>
            {groups.map((group) => (
              <View key={group.personName} style={{ backgroundColor: theme.white, borderRadius: 16, borderWidth: 1, borderColor: theme.line, padding: 14, gap: 8 }}>
                <Text style={{ fontSize: 17, fontWeight: '800' }}>{group.personName}</Text>
                {group.certs.map((cert) => {
                  const left = daysUntil(cert.expiresOn, today);
                  return (
                    <View key={cert.id} style={{ gap: 6 }}>
                      <Text>
                        {certLabel(cert.type, cert.otherLabel)} · expires {cert.expiresOn} · {left < 0 ? 'expired' : `${left} days`}
                      </Text>
                      {cert.renewalScheduled ? (
                        <Text style={{ color: theme.green, fontWeight: '700' }}>Renewal scheduled</Text>
                      ) : (
                        <Button label="Mark renewal scheduled" tone="outline" onPress={() => void mark(cert.id)} />
                      )}
                    </View>
                  );
                })}
              </View>
            ))}
            {!groups.length ? <Text style={{ color: theme.muted }}>Nothing in this window.</Text> : null}
            <Text style={{ fontSize: 22, fontWeight: '800' }}>Add a card</Text>
            {people.map((person) => (
              <Pressable key={person.id} onPress={() => setPersonId(person.id)} style={{ minHeight: 44, justifyContent: 'center' }}>
                <Text style={{ fontWeight: person.id === personId ? '800' : '600', color: person.id === personId ? theme.blue : theme.ink }}>
                  {person.name} · {person.title || person.role}
                </Text>
              </Pressable>
            ))}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {CERT_TYPES.map((item) => (
                <Pressable key={item.id} onPress={() => setType(item.id)} style={{ paddingHorizontal: 10, paddingVertical: 8, borderRadius: 10, backgroundColor: type === item.id ? theme.blue : theme.white, borderWidth: 1, borderColor: theme.line }}>
                  <Text style={{ color: type === item.id ? theme.white : theme.ink, fontWeight: '700' }}>{item.label}</Text>
                </Pressable>
              ))}
            </View>
            {type === 'other' ? <TextField label="Other name" value={otherLabel} onChangeText={setOtherLabel} /> : null}
            <TextField label="Issued (YYYY-MM-DD)" value={issuedOn} onChangeText={setIssuedOn} />
            <TextField label="Expires (YYYY-MM-DD)" value={expiresOn} onChangeText={setExpiresOn} testID="cert-expires" />
            <Button label={photo ? 'Photo added' : 'Add a photo (optional)'} tone="outline" onPress={() => pickPhoto(setPhoto, setError)} />
            <Button testID="cert-save" label="Save certification" onPress={() => void save()} />
            {message ? <Text style={{ color: theme.green, fontWeight: '700' }}>{message}</Text> : null}
          </>
        ) : (
          <>
            <Text style={{ fontSize: 18, fontWeight: '800' }}>Your certifications</Text>
            {mine.map((cert) => (
              <Text key={cert.id}>
                {certLabel(cert.type, cert.otherLabel)} · issued {cert.issuedOn} · expires {cert.expiresOn}
              </Text>
            ))}
            {!mine.length ? <Text style={{ color: theme.muted }}>None on file.</Text> : null}
          </>
        )}
        {admin ? (
          <View testID="permission-list" style={{ gap: 10, marginTop: 8 }}>
            <Text style={{ fontSize: 22, fontWeight: '800' }}>Permissions</Text>
            <Text style={{ color: theme.muted }}>Admin assigns Safety Coordinator and Field Superintendent. Avery already has both as admin.</Text>
            {people.map((person) => (
              <View key={person.id} style={{ backgroundColor: theme.white, borderRadius: 14, borderWidth: 1, borderColor: theme.line, padding: 12, gap: 8 }}>
                <Text style={{ fontWeight: '800' }}>{person.name}</Text>
                <Pressable testID={`perm-safety-${person.id}`} onPress={() => void toggle(person, 'safetyCoordinator')}>
                  <Text>{person.safetyCoordinator ? 'Safety coordinator: on' : 'Safety coordinator: off'}</Text>
                </Pressable>
                <Pressable testID={`perm-field-${person.id}`} onPress={() => void toggle(person, 'fieldSuperintendent')}>
                  <Text>{person.fieldSuperintendent ? 'Field superintendent: on' : 'Field superintendent: off'}</Text>
                </Pressable>
                <Pressable testID={`perm-pm-${person.id}`} onPress={() => void toggle(person, 'projectManager')}>
                  <Text>{person.projectManager ? 'Project manager: on' : 'Project manager: off'}</Text>
                </Pressable>
              </View>
            ))}
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}

function CertTable({ token, certs }: { token: string; certs: Certification[] }) {
  const [note, setNote] = useState('');
  async function exp(format: 'pdf' | 'xlsx') {
    const file = await emailExport(token, 'expiring-certs', format);
    if (file.base64) downloadExport(file);
    setNote(file.message ?? `Sent to ${file.sentTo ?? 'you'}`);
  }
  return (
    <View testID="cert-table" style={{ gap: 8 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text style={{ fontSize: 22, fontWeight: '800' }}>Certifications</Text>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Button label="Export PDF" tone="outline" onPress={() => void exp('pdf')} />
          <Button label="Export Excel" tone="outline" onPress={() => void exp('xlsx')} />
        </View>
      </View>
      {note ? <Text style={{ color: theme.muted }}>{note}</Text> : null}
      <View style={{ flexDirection: 'row' }}>
        <Text style={{ width: 180, fontWeight: '800', color: theme.muted }}>Person</Text>
        <Text style={{ width: 160, fontWeight: '800', color: theme.muted }}>Card</Text>
        <Text style={{ width: 120, fontWeight: '800', color: theme.muted }}>Expires</Text>
      </View>
      {certs.map((cert) => (
        <View key={cert.id} style={{ flexDirection: 'row', paddingVertical: 6, borderBottomWidth: 1, borderColor: theme.line }}>
          <Text style={{ width: 180 }}>{cert.personName}</Text>
          <Text style={{ width: 160 }}>{certLabel(cert.type, cert.otherLabel)}</Text>
          <Text style={{ width: 120 }}>{cert.expiresOn}</Text>
        </View>
      ))}
    </View>
  );
}
