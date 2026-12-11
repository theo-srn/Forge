// Ressenti d'une série : facile, moyen ou difficile.
import type { Feel, Level } from './types';

export const FEELS: { value: Feel; label: string; level: Level }[] = [
  { value: 'easy', label: 'Facile', level: 'good' },
  { value: 'medium', label: 'Moyen', level: 'mid' },
  { value: 'hard', label: 'Difficile', level: 'bad' },
];

const BY_VALUE = new Map(FEELS.map((f) => [f.value, f]));

export const isFeel = (v: unknown): v is Feel => BY_VALUE.has(v as Feel);
export const feelLabel = (f: Feel): string => BY_VALUE.get(f)?.label ?? f;
export const feelLevel = (f: Feel): Level => BY_VALUE.get(f)?.level ?? 'mid';

/** Du plus facile au plus dur. */
export const feelRank = (f: Feel): number => FEELS.findIndex((x) => x.value === f);
