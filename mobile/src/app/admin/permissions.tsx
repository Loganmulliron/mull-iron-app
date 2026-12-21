import { useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { Button, ErrorText, TopBar } from '@/components/ui';
import { api, errorText } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { theme } from '@/lib/theme';
import { PERMISSION_MODULES, type PermissionOverride, type PermissionSet } from '../../../../shared/permissions';

type RoleRow = { id: string; label: string; permissions: PermissionSet; customized: boolean };
type UserRow = { id: string; name: string; overrides: PermissionOverride; overrideCount: number };

export default function PermissionsScreen() {
  const { token, view } = useAuth();
  const [roles, setRoles] = useState<RoleRow[]>([]);
  const [users, setUsers] = useState<UserRow[]>([]);
  const [people, setPeople] = useState<{ id: string; name: string }[]>([]);
  const [picked, setPicked] = useState<string | null>(null);
  const [error, setError] = useState('');

  async function reload() {
    if (!token) return;
    const data = await api<{ roles: RoleRow[]; users: UserRow[] }>('/api/admin/permissions', { token });
    const roster = await api<{ people: { id: string; name: string }[] }>('/api/people', { token });
    setRoles(data.roles);
    setPeople(roster.people);
    setUsers(roster.people.map((person) => data.users.find((item) => item.id === person.id) ?? { id: person.id, name: person.name, overrides: {}, overrideCount: 0 }));
  }

  useEffect(() => {
    if (!token || view !== 'admin') return;
    void reload().catch((err) => setError(errorText(err)));
  }, [token, view]);

  if (view !== 'admin') return <View style={{ flex: 1, padding: 16 }}><Text>Permissions are for the company admin.</Text></View>;

  const selected = users.find((item) => item.id === picked) ?? null;

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <TopBar title="Permissions" subtitle="Role defaults and per-person overrides" />
      <ScrollView testID="permissions-page" contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 40 }}>
        <ErrorText text={error} />
        <View testID="permissions-matrix" style={{ backgroundColor: theme.white, borderWidth: 1, borderColor: theme.line, borderRadius: 12, padding: 12, gap: 8 }}>
          <Text style={{ fontWeight: '800' }}>Role defaults</Text>
          {roles.map((role) => (
            <View key={role.id} style={{ gap: 4, borderBottomWidth: 1, borderColor: theme.line, paddingBottom: 8 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={{ fontWeight: '800' }}>{role.label}</Text>
                <Button label="Reset role to defaults" tone="outline" onPress={() => token && void api(`/api/admin/permissions/roles/${role.id}`, { method: 'PUT', token, body: { reset: true } }).then(() => reload())} />
              </View>
              {PERMISSION_MODULES.map((module) => (
                <View key={module.key} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                  <Text style={{ width: 90 }}>{module.label}</Text>
                  {module.levels.map((level) => (
                    <Pressable key={level} onPress={() => token && void api(`/api/admin/permissions/roles/${role.id}`, { method: 'PUT', token, body: { ...role.permissions, [module.key]: level } }).then(() => reload())} style={{ paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8, backgroundColor: role.permissions[module.key] === level ? theme.blue : theme.brandLight }}>
                      <Text style={{ color: role.permissions[module.key] === level ? theme.white : theme.ink, fontSize: 12 }}>{level}</Text>
                    </Pressable>
                  ))}
                </View>
              ))}
            </View>
          ))}
        </View>
        <View testID="permissions-users" style={{ backgroundColor: theme.white, borderWidth: 1, borderColor: theme.line, borderRadius: 12, padding: 12, gap: 8 }}>
          <Text style={{ fontWeight: '800' }}>People</Text>
          {users.map((person) => (
            <Pressable key={person.id} testID={`permission-user-${person.id}`} onPress={() => setPicked(person.id)}>
              <Text style={{ fontWeight: '700' }}>{person.name}{person.overrideCount ? ` · ${person.overrideCount} overrides` : ''}</Text>
            </Pressable>
          ))}
        </View>
        {selected ? (
          <View testID="permission-drawer" style={{ backgroundColor: theme.white, borderWidth: 1, borderColor: theme.line, borderRadius: 12, padding: 12, gap: 8 }}>
            <Text style={{ fontWeight: '800' }}>{selected.name}</Text>
            {PERMISSION_MODULES.map((module) => (
              <View key={module.key} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                <Text style={{ width: 90 }}>{module.label}</Text>
                <Pressable onPress={() => {
                  if (!token) return;
                  const next = { ...selected.overrides };
                  delete next[module.key];
                  void api(`/api/admin/permissions/users/${selected.id}`, { method: 'PUT', token, body: next }).then(() => reload());
                }}>
                  <Text style={{ color: selected.overrides[module.key] ? theme.muted : theme.blue, fontWeight: '700' }}>Inherit</Text>
                </Pressable>
                {module.levels.map((level) => (
                  <Pressable key={level} onPress={() => token && void api(`/api/admin/permissions/users/${selected.id}`, { method: 'PUT', token, body: { ...selected.overrides, [module.key]: level } }).then(() => reload())} style={{ paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8, backgroundColor: selected.overrides[module.key] === level ? theme.blue : theme.brandLight }}>
                    <Text style={{ color: selected.overrides[module.key] === level ? theme.white : theme.ink, fontSize: 12 }}>{level === 'none' ? 'Off' : level === 'view' ? 'View only' : level === 'edit' ? 'View & Edit' : level}</Text>
                  </Pressable>
                ))}
              </View>
            ))}
            <Button label="Reset to role defaults" tone="outline" onPress={() => token && void api(`/api/admin/permissions/users/${selected.id}`, { method: 'PUT', token, body: { reset: true } }).then(() => reload())} />
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}
