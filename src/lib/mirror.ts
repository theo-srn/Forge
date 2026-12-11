// Copie de secours : une image complète des données, rangée ailleurs que la base principale
// (dans le cache du navigateur). Si la base est vidée ou illisible alors que ce cache a survécu,
// l'appli propose de tout restaurer. Elle ne remplace pas l'export : effacer les données du site
// ou désinstaller l'appli emporte les deux.
import { type Backup, makeBackup, parseBackup } from './backup';
import type { AppState, Workout } from './types';

const CACHE = 'forge-secours';
const KEY = 'secours.json';

export interface Mirror {
  backup: Backup;
  /** Séance qui était en cours au moment de la copie. */
  active: Workout | null;
}

const available = () => typeof caches !== 'undefined';
const request = () => new Request(new URL(KEY, location.href).href);

/** Ce qu'une copie contient d'irremplaçable : la liste de base et les réglages ne comptent pas. */
export function mirrorWeight(m: Mirror): number {
  const b = m.backup;
  return b.workouts.length + b.bodyweights.length + b.days.length + b.templates.length + (m.active ? 1 : 0);
}

/** Vrai si l'appli n'a encore rien d'irremplaçable en mémoire : état neuf, ou base vidée. */
export const looksEmpty = (s: Pick<AppState, 'workouts' | 'bodyweights' | 'days' | 'templates' | 'active'>): boolean =>
  s.workouts.length === 0 && s.bodyweights.length === 0 && s.days.length === 0 && s.templates.length === 0 && !s.active;

export function encodeMirror(state: AppState): string {
  return JSON.stringify({ ...makeBackup(state), active: state.active });
}

/** Lit une copie. Renvoie `null` si le texte n'en est pas une. */
export function decodeMirror(text: string): Mirror | null {
  try {
    const backup = parseBackup(text);
    const raw = JSON.parse(text) as { active?: unknown };
    // La séance en cours passe par le même contrôle que les séances terminées.
    const active = raw.active ? parseBackup(JSON.stringify({ app: 'forge', version: 1, workouts: [raw.active] })).workouts[0] : null;
    return { backup, active: active ? { ...active, endedAt: null } : null };
  } catch {
    return null;
  }
}

export async function saveMirror(state: AppState): Promise<void> {
  if (!available()) return;
  const cache = await caches.open(CACHE);
  await cache.put(request(), new Response(encodeMirror(state), { headers: { 'content-type': 'application/json' } }));
}

export async function loadMirror(): Promise<Mirror | null> {
  if (!available()) return null;
  try {
    const hit = await (await caches.open(CACHE)).match(request());
    return hit ? decodeMirror(await hit.text()) : null;
  } catch {
    return null;
  }
}

export async function clearMirror(): Promise<void> {
  if (!available()) return;
  try {
    await caches.delete(CACHE);
  } catch {
    /* rien à effacer */
  }
}
