type Waiter = (pin: string | null) => void;

let waiter: Waiter | null = null;
const listeners = new Set<() => void>();

export function requestStepUpPin(): Promise<string | null> {
  return new Promise((resolve) => {
    waiter = resolve;
    listeners.forEach((listener) => listener());
  });
}

export function stepUpOpen(): boolean {
  return waiter != null;
}

export function finishStepUp(pin: string | null): void {
  const current = waiter;
  waiter = null;
  listeners.forEach((listener) => listener());
  current?.(pin);
}

export function subscribeStepUp(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
