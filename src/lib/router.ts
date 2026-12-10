// Navigation par hash (#/exercices/123) et pile de panneaux (« sheets »).
//
// Chaque panneau ouvert ajoute une entrée dans l'historique du navigateur :
// le geste retour d'Android ou d'iOS ferme donc le panneau au lieu de quitter l'écran.
// Fermer un panneau revient à reculer dans l'historique ; c'est l'événement
// `popstate` qui met réellement à jour l'interface.
import { useCallback, useEffect, useId, useMemo, useSyncExternalStore } from 'react';

interface HState {
  /** Profondeur de navigation dans l'appli (0 = écran d'arrivée). */
  idx: number;
  /** Jetons des panneaux ouverts à cette entrée. */
  sheets: string[];
}

function hstate(): HState {
  const s = history.state as Partial<HState> | null;
  return {
    idx: typeof s?.idx === 'number' ? s.idx : 0,
    sheets: Array.isArray(s?.sheets) ? s.sheets : [],
  };
}

const routeListeners = new Set<() => void>();
const sheetListeners = new Set<() => void>();
const emit = (set: Set<() => void>) => set.forEach((fn) => fn());

let stack: { id: string; token: string }[] = [];
let seq = 0;
/** Reculs demandés à l'historique dont le `popstate` n'est pas encore arrivé. */
let pendingBack = 0;
/** Actions à exécuter une fois l'historique stabilisé. */
let queued: (() => void)[] = [];
let watchdog: ReturnType<typeof setTimeout> | undefined;

function settle() {
  const live = hstate().sheets;
  let keep = 0;
  while (keep < stack.length && stack[keep].token === live[keep]) keep++;
  if (keep < stack.length) {
    pendingBack = Math.max(0, pendingBack - (stack.length - keep));
    stack = stack.slice(0, keep);
    emit(sheetListeners);
  }
  if (stack.length === 0) pendingBack = 0;
  if (pendingBack === 0 && queued.length) {
    const run = queued;
    queued = [];
    run.forEach((fn) => fn());
  }
  emit(routeListeners);
}

function requestBack(n: number) {
  if (n <= 0) return;
  pendingBack += n;
  history.go(-n);
  // Filet de sécurité si le navigateur n'émet pas `popstate`.
  clearTimeout(watchdog);
  watchdog = setTimeout(() => {
    if (pendingBack > 0) {
      pendingBack = 0;
      settle();
    }
  }, 600);
}

function afterSettled(fn: () => void) {
  if (pendingBack > 0) queued.push(fn);
  else fn();
}

if (typeof window !== 'undefined') {
  window.addEventListener('popstate', settle);
  window.addEventListener('hashchange', () => emit(routeListeners));
  // Après un rechargement, l'entrée courante peut référencer des panneaux qui n'existent plus.
  if (hstate().sheets.length) history.replaceState({ idx: hstate().idx, sheets: [] }, '');
}

// ---------- Routes ----------

function currentPath(): string {
  const h = location.hash.replace(/^#/, '');
  return h.startsWith('/') ? h : '/' + h;
}

function subscribeRoute(fn: () => void) {
  routeListeners.add(fn);
  return () => {
    routeListeners.delete(fn);
  };
}

/** Segments de la route courante : "#/exercices/42" → ["exercices", "42"]. */
export function useRoute(): string[] {
  const path = useSyncExternalStore(subscribeRoute, currentPath);
  return useMemo(() => path.split('/').filter(Boolean).map(decodeURIComponent), [path]);
}

function go(path: string, replace: boolean) {
  if (currentPath() === path) return;
  const { idx } = hstate();
  if (replace) history.replaceState({ idx, sheets: [] }, '', '#' + path);
  else history.pushState({ idx: idx + 1, sheets: [] }, '', '#' + path);
  emit(routeListeners);
}

/** Change d'écran. Les panneaux ouverts sont d'abord fermés. */
export function navigate(path: string, opts: { replace?: boolean } = {}) {
  requestBack(stack.length - pendingBack);
  afterSettled(() => go(path, !!opts.replace));
}

/** Revient à l'écran précédent, ou à `fallback` si l'appli a été ouverte directement ici. */
export function goBack(fallback: string) {
  requestBack(stack.length - pendingBack);
  afterSettled(() => {
    if (hstate().idx > 0) history.back();
    else go(fallback, true);
  });
}

// ---------- Panneaux ----------

function subscribeSheets(fn: () => void) {
  sheetListeners.add(fn);
  return () => {
    sheetListeners.delete(fn);
  };
}

function openSheet(id: string) {
  if (stack.some((s) => s.id === id)) return;
  stack = [...stack, { id, token: `${id}#${++seq}` }];
  history.pushState({ idx: hstate().idx, sheets: stack.map((s) => s.token) }, '');
  emit(sheetListeners);
}

function closeSheet(id: string) {
  const i = stack.findIndex((s) => s.id === id);
  if (i < 0) return;
  requestBack(stack.length - i - pendingBack);
}

export interface SheetHandle {
  isOpen: boolean;
  open: () => void;
  close: () => void;
}

export function useSheet(): SheetHandle {
  const id = useId();
  const isOpen = useSyncExternalStore(subscribeSheets, () => stack.some((s) => s.id === id));
  const open = useCallback(() => afterSettled(() => openSheet(id)), [id]);
  const close = useCallback(() => closeSheet(id), [id]);
  // Si le composant disparaît panneau ouvert, on retire aussi son entrée d'historique.
  useEffect(() => () => closeSheet(id), [id]);
  return useMemo(() => ({ isOpen, open, close }), [isOpen, open, close]);
}
