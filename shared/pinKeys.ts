export type PinKeyEvent = {
  key: string;
  code: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
};

export function pinDigit(event: PinKeyEvent): string | null {
  if (/^[0-9]$/.test(event.key)) return event.key;
  const pad = /^Numpad([0-9])$/.exec(event.code);
  return pad ? pad[1] : null;
}

export function typingInField(target: { tagName?: string; isContentEditable?: boolean } | null): boolean {
  if (!target) return false;
  const tag = (target.tagName ?? '').toUpperCase();
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable === true;
}

/** Returns the next PIN, or null when the key should be ignored. */
export function applyPinKey(
  value: string,
  event: PinKeyEvent,
  options: { disabled?: boolean; typingElsewhere?: boolean } = {},
): { value: string; submit: boolean } | null {
  if (options.disabled || options.typingElsewhere) return null;
  if (event.ctrlKey || event.metaKey || event.altKey) return null;
  const digit = pinDigit(event);
  if (digit) return { value: value.length < 4 ? `${value}${digit}` : value, submit: false };
  if (event.key === 'Backspace' || event.key === 'Delete') return { value: value.slice(0, -1), submit: false };
  if (event.key === 'Escape') return { value: '', submit: false };
  if (event.key === 'Enter') return { value, submit: value.length === 4 };
  return null;
}
