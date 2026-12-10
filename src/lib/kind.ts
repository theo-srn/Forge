// Type de séries d'un exercice : reps, assisté ou chronométré.
import { norm } from './format';
import type { Exercise, ExerciseKind } from './types';

export const KINDS: { value: ExerciseKind; label: string }[] = [
  { value: 'reps', label: 'Reps' },
  { value: 'assisted', label: 'Assisté' },
  { value: 'timed', label: 'Durée' },
];

export const KIND_HINT: Record<ExerciseKind, string> = {
  reps: 'Charge × répétitions. Sans charge : poids du corps.',
  assisted: 'La charge saisie est une aide : moins il y en a, mieux c’est.',
  timed: 'Durée tenue en secondes, avec un chrono par série.',
};

export const isKind = (v: unknown): v is ExerciseKind => v === 'reps' || v === 'assisted' || v === 'timed';

/** Type proposé d'après le nom : « Tractions assistées », « Gainage », « Planche »… */
export function guessKind(name: string): ExerciseKind {
  const n = norm(name);
  if (/assist/.test(n)) return 'assisted';
  if (/gainage|planche|plank|isometr|dead hang/.test(n)) return 'timed';
  return 'reps';
}

/**
 * Type d'un exercice : celui qui est enregistré, sinon celui que le nom laisse deviner.
 * Seule la durée se devine ainsi après coup : un exercice déjà pratiqué ne devient jamais
 * « assisté » tout seul, car ses charges changeraient de sens. Le type assisté est posé
 * à la création (d'après le nom) ou choisi à la main.
 */
export function kindOf(e: Exercise | undefined): ExerciseKind {
  if (!e) return 'reps';
  return e.kind ?? (guessKind(e.name) === 'timed' ? 'timed' : 'reps');
}
