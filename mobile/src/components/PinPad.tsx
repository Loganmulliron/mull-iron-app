import { useEffect, useRef } from 'react';
import { Platform, Pressable, Text, View } from 'react-native';
import { Icon } from '@/components/ui';
import { theme } from '@/lib/theme';
import { applyPinKey, typingInField } from '../../../shared/pinKeys';

function PinDots({ length }: { length: number }) {
  return (
    <View style={{ flexDirection: 'row', gap: 14, justifyContent: 'center', marginVertical: 8 }}>
      {[0, 1, 2, 3].map((index) => (
        <View
          key={index}
          style={{
            width: 14,
            height: 14,
            borderRadius: 7,
            borderWidth: 1.5,
            borderColor: theme.blue,
            backgroundColor: index < length ? theme.blue : 'transparent',
          }}
        />
      ))}
    </View>
  );
}

export function PinPad({
  value,
  onChange,
  onSubmit,
  disabled = false,
}: {
  value: string;
  onChange: (next: string) => void;
  onSubmit?: () => void;
  disabled?: boolean;
}) {
  const valueRef = useRef(value);
  const onChangeRef = useRef(onChange);
  const onSubmitRef = useRef(onSubmit);
  const disabledRef = useRef(disabled);
  valueRef.current = value;
  onChangeRef.current = onChange;
  onSubmitRef.current = onSubmit;
  disabledRef.current = disabled;

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKey = (event: KeyboardEvent) => {
      const current = valueRef.current;
      const next = applyPinKey(current, event, {
        disabled: disabledRef.current,
        typingElsewhere: typingInField(document.activeElement as HTMLElement | null),
      });
      if (!next) return;
      event.preventDefault();
      if (next.value !== current) {
        valueRef.current = next.value;
        onChangeRef.current(next.value);
      }
      if (next.submit) onSubmitRef.current?.();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'];
  return (
    <View style={{ alignItems: 'center', gap: 18 }}>
      <PinDots length={value.length} />
      <View style={{ width: 276, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center' }}>
        {keys.map((key) =>
          key === '' ? (
            <View key="gap" style={{ width: 92, height: 64 }} />
          ) : (
            <Pressable
              key={key}
              testID={`pin-${key}`}
              accessibilityLabel={key === 'del' ? 'Delete' : key}
              disabled={disabled}
              onPress={() => {
                if (disabled) return;
                onChange(key === 'del' ? value.slice(0, -1) : value.length < 4 ? value + key : value);
                if (Platform.OS === 'web' && typeof document !== 'undefined') (document.activeElement as HTMLElement | null)?.blur?.();
              }}
              style={{ width: 92, height: 64, alignItems: 'center', justifyContent: 'center' }}
            >
              {key === 'del' ? <Icon name="backspace-outline" color={theme.ink} size={26} /> : <Text style={{ fontSize: 24, fontWeight: '600', color: theme.ink }}>{key}</Text>}
            </Pressable>
          ),
        )}
      </View>
    </View>
  );
}
