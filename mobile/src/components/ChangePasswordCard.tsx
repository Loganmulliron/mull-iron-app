import { useState } from 'react';
import { Text, View } from 'react-native';
import { Button, TextField } from '@/components/ui';
import { api, errorText } from '@/lib/api';
import { theme } from '@/lib/theme';

export function ChangePasswordCard({ token }: { token: string | null }) {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [note, setNote] = useState('');

  async function save() {
    if (!token) return;
    if (newPassword.trim().length < 10) {
      setNote('Use a password of at least 10 characters.');
      return;
    }
    if (newPassword !== confirm) {
      setNote('The passwords do not match.');
      return;
    }
    try {
      await api('/api/auth/change-password', { method: 'POST', token, body: { currentPassword, newPassword: newPassword.trim() } });
      setCurrentPassword('');
      setNewPassword('');
      setConfirm('');
      setNote('Password updated.');
    } catch (err) {
      setNote(errorText(err));
    }
  }

  return (
    <View testID="change-password" style={{ gap: 8, borderWidth: 1, borderColor: theme.line, borderRadius: 12, padding: 12, backgroundColor: theme.white }}>
      <Text style={{ fontWeight: '800' }}>Change my password</Text>
      <TextField label="Current password" value={currentPassword} onChangeText={setCurrentPassword} secureTextEntry testID="change-password-current" />
      <TextField label="New password" value={newPassword} onChangeText={setNewPassword} secureTextEntry testID="change-password-new" />
      <TextField label="Confirm new password" value={confirm} onChangeText={setConfirm} secureTextEntry testID="change-password-confirm" />
      {note ? <Text testID="change-password-note" style={{ fontWeight: '700' }}>{note}</Text> : null}
      <Button testID="change-password-save" label="Save password" onPress={() => void save()} />
    </View>
  );
}
