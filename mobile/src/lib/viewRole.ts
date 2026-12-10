let current: string | null = null;

export function setActiveView(view: string | null) {
  current = view;
}

export function getActiveView(): string | null {
  return current;
}
