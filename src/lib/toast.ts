import { useSyncExternalStore } from 'react';

export type ToastKind = 'info' | 'pr' | 'error';

/** Bouton proposé dans le message, par exemple « Annuler ». */
export interface ToastAction {
  label: string;
  run: () => void;
}

export interface Toast {
  id: number;
  message: string;
  kind: ToastKind;
  action?: ToastAction;
}

let toasts: Toast[] = [];
let seq = 0;
const listeners = new Set<() => void>();

function set(next: Toast[]) {
  toasts = next;
  listeners.forEach((fn) => fn());
}

export function dismissToast(id: number) {
  if (toasts.some((t) => t.id === id)) set(toasts.filter((t) => t.id !== id));
}

export function toast(message: string, kind: ToastKind = 'info', action?: ToastAction) {
  const id = ++seq;
  // Un seul message à la fois : le plus récent remplace le précédent.
  set([{ id, message, kind, action }]);
  // Avec un bouton, le message reste le temps de le toucher.
  setTimeout(() => dismissToast(id), action ? 5000 : kind === 'pr' ? 3500 : 2600);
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
