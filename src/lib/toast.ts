import { useSyncExternalStore } from 'react';

export type ToastKind = 'info' | 'pr' | 'error';

export interface Toast {
  id: number;
  message: string;
  kind: ToastKind;
}

let toasts: Toast[] = [];
let seq = 0;
const listeners = new Set<() => void>();

function set(next: Toast[]) {
  toasts = next;
  listeners.forEach((fn) => fn());
}

export function toast(message: string, kind: ToastKind = 'info') {
  const id = ++seq;
  // Un seul message à la fois : le plus récent remplace le précédent.
  set([{ id, message, kind }]);
  setTimeout(() => set(toasts.filter((t) => t.id !== id)), kind === 'pr' ? 3500 : 2600);
}

export function useToasts(): Toast[] {
  return useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    () => toasts,
  );
}
