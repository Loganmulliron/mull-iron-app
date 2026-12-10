import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useAuth } from '@/lib/auth';
import { theme, type as font } from '@/lib/theme';
import { heldRoles, viewLabel, type ViewRole } from '../../../shared/roles';

export function ViewBar() {
  const { user, view, setView } = useAuth();
  const [open, setOpen] = useState(false);
  if (!user || !view) return null;
  const held = heldRoles(user);
  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Text testID="viewing-as" style={{ color: theme.muted, fontSize: font.label, fontWeight: '700' }}>
          Viewing as: {viewLabel(view)}
        </Text>
        {held.length > 1 ? (
          <Pressable testID="switch-role" onPress={() => setOpen((value) => !value)}>
            <Text style={{ color: theme.blue, fontWeight: '700' }}>Switch role</Text>
          </Pressable>
        ) : null}
      </View>
      {open
        ? held.map((role) => (
            <Pressable
              key={role}
              testID={`switch-${role}`}
              onPress={() => {
                setView(role as ViewRole);
                setOpen(false);
              }}
            >
              <Text style={{ fontWeight: view === role ? '800' : '600', color: view === role ? theme.blue : theme.ink }}>{viewLabel(role)}</Text>
            </Pressable>
          ))
        : null}
    </View>
  );
}
