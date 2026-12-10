import { useCallback, useEffect, useRef, useState } from 'react';
import { beep, buzz } from './alert';
import { getState, stopRest, useStore } from './store';

/** Heure courante, rafraîchie à intervalle régulier et au retour au premier plan. */
export function useNow(intervalMs = 1000, enabled = true): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!enabled) return;
    const tick = () => setNow(Date.now());
    tick();
    const timer = setInterval(tick, intervalMs);
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [intervalMs, enabled]);
  return now;
}

/** Passé ce délai après la fin de la récup, la barre disparaît d'elle-même. */
const REST_LINGER_MS = 3 * 60_000;
/** Au-delà de ce retard (appli en arrière-plan), sonner n'a plus de sens. */
const ALERT_TOLERANCE_MS = 4000;

/** Sonne et vibre à la fin du chrono de récup. À monter une seule fois, à la racine. */
export function useRestAlarm() {
  const rest = useStore((s) => s.rest);
  useEffect(() => {
    if (!rest) return;
    const fire = () => {
      const late = Date.now() - rest.endsAt;
      if (late < 0 || late > ALERT_TOLERANCE_MS) return;
      const { sound, vibrate } = getState().settings;
      if (sound) beep();
      if (vibrate) buzz([220, 110, 220, 110, 420]);
    };
    const delay = rest.endsAt - Date.now();
    const alarm = delay > 0 ? setTimeout(fire, delay) : undefined;
    const cleanup = setTimeout(() => {
      if (getState().rest === rest) stopRest();
    }, Math.max(0, delay + REST_LINGER_MS));
    return () => {
      clearTimeout(alarm);
      clearTimeout(cleanup);
    };
  }, [rest]);
}

/** Garde l'écran allumé tant que `on` est vrai (si l'appareil le permet). */
export function useWakeLock(on: boolean) {
  useEffect(() => {
    if (!on || !('wakeLock' in navigator)) return;
    let sentinel: WakeLockSentinel | null = null;
    let cancelled = false;
    const acquire = async () => {
      if (sentinel || document.visibilityState !== 'visible') return;
      try {
        const lock = await navigator.wakeLock.request('screen');
        if (cancelled) {
          void lock.release();
          return;
        }
        sentinel = lock;
        lock.addEventListener('release', () => {
          if (sentinel === lock) sentinel = null;
        });
      } catch {
        /* refusé (batterie faible, etc.) */
      }
    };
    // Le verrou est levé quand l'appli passe en arrière-plan : on le reprend au retour.
    const onVisible = () => void acquire();
    void acquire();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisible);
      void sentinel?.release();
    };
  }, [on]);
}

const scrollPositions = new Map<string, number>();

/** Mémorise la position de défilement d'un écran pour la retrouver en y revenant. */
export function useScrollMemory(key: string | undefined) {
  return useCallback(
    (el: HTMLDivElement | null) => {
      if (!el || !key) return;
      el.scrollTop = scrollPositions.get(key) ?? 0;
      const onScroll = () => scrollPositions.set(key, el.scrollTop);
      el.addEventListener('scroll', onScroll, { passive: true });
      return () => el.removeEventListener('scroll', onScroll);
    },
    [key],
  );
}

/** Dernière valeur d'une variable, lisible depuis un rappel stable. */
export function useLatest<T>(value: T) {
  const ref = useRef(value);
  ref.current = value;
  return ref;
}
