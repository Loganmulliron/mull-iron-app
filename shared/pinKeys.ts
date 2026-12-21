export type PinKeyEvent = {
  key: string;
  code: string;
  keyCode?: number;
  which?: number;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
};

export function pinDigit(event: PinKeyEvent): string | null {
  if (/^[0-9]$/.test(event.key)) return event.key;
  const pad = /^Numpad([0-9])$/.exec(event.code ?? '');
  if (pad) return pad[1];
  const code = event.keyCode ?? event.which;
  if (typeof code === 'number' && code >= 96 && code <= 105) return String(code - 96);
  return null;
}

export function isEnterKey(event: PinKeyEvent): boolean {
  return event.key === 'Enter' || event.code === 'Enter' || event.code === 'NumpadEnter' || event.keyCode === 13 || event.which === 13;
}

type FieldTarget = {
  tagName?: string;
  isContentEditable?: boolean;
  type?: string;
  readOnly?: boolean;
  disabled?: boolean;
} | null;

export function typingInField(target: FieldTarget): boolean {
  if (!target) return false;
  if (target.isContentEditable === true) return true;
  if (target.readOnly || target.disabled) return false;
  const tag = (target.tagName ?? '').toUpperCase();
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (tag !== 'INPUT') return false;
  const type = (target.type ?? 'text').toLowerCase();
  return !['button', 'submit', 'reset', 'checkbox', 'radio', 'file', 'hidden', 'image', 'range', 'color'].includes(type);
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
  if (event.key === 'Backspace' || event.code === 'Backspace') return { value: value.slice(0, -1), submit: false };
  if (event.key === 'Delete' || event.code === 'Delete') return { value: value.slice(0, -1), submit: false };
  if (event.key === 'Escape' || event.code === 'Escape') return { value: '', submit: false };
  if (isEnterKey(event)) return { value, submit: value.length === 4 };
  return null;
}
