import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { Button } from '@/components/ui';
import { finishStepUp, stepUpOpen, subscribeStepUp } from '@/lib/stepUp';
import { theme } from '@/lib/theme';
import { PinPad } from '@/components/PinPad';

export function StepUpPin() {
  const [open, setOpen] = useState(stepUpOpen());
  const [pin, setPin] = useState('');

  useEffect(() => subscribeStepUp(() => setOpen(stepUpOpen())), []);

  useEffect(() => {
    if (!open) setPin('');
  }, [open]);

  useEffect(() => {
    if (open && pin.length === 4) finishStepUp(pin);
  }, [open, pin]);

  if (!open) return null;
  return (
    <View testID="step-up-pin" style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: 'rgba(15,23,42,0.45)', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
      <View style={{ width: '100%', maxWidth: 420, backgroundColor: theme.white, borderRadius: 16, padding: 20, gap: 12 }}>
        <Text style={{ fontSize: 22, fontWeight: '800', color: theme.ink }}>Confirm with your PIN</Text>
        <Text style={{ color: theme.muted }}>This action needs your PIN again.</Text>
        <PinPad value={pin} onChange={setPin} onSubmit={() => pin.length === 4 && finishStepUp(pin)} />
        <Button label="Cancel" tone="outline" onPress={() => finishStepUp(null)} />
      </View>
    </View>
  );
}
