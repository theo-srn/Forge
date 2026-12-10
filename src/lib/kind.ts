// Type de séries d'un exercice : reps, assisté, chronométré ou cardio.
import { cardioFormat, norm, REPS_FORMAT, type SetFormat, TIMED_FORMAT } from './format';
import { guessMuscles } from './muscles';
import type { CardioUnit, Exercise, ExerciseKind } from './types';

export const KINDS: { value: ExerciseKind; label: string }[] = [
  { value: 'reps', label: 'Reps' },
  { value: 'assisted', label: 'Assisté' },
  { value: 'timed', label: 'Durée' },
  { value: 'cardio', label: 'Cardio' },
];

export const KIND_HINT: Record<ExerciseKind, string> = {
  reps: 'Charge × répétitions. Sans charge : poids du corps.',
  assisted: 'La charge saisie est une aide : moins il y en a, mieux c’est.',
  timed: 'Durée tenue en secondes, avec un chrono par série.',
  // Espaces insécables : « 30 s » ne se coupe pas en fin de ligne.
  cardio: 'Durée en minutes et distance, avec un chrono. Pour 7\u00a0min\u00a030\u00a0s, tape 7,30.',
};

export const UNITS: { value: CardioUnit; label: string }[] = [
  { value: 'km', label: 'km' },
  { value: 'm', label: 'm' },
  { value: 'floors', label: 'Étages' },
];

const KIND_VALUES = new Set<unknown>(KINDS.map((k) => k.value));
const UNIT_VALUES = new Set<unknown>(UNITS.map((u) => u.value));

export const isKind = (v: unknown): v is ExerciseKind => KIND_VALUES.has(v);
export const isUnit = (v: unknown): v is CardioUnit => UNIT_VALUES.has(v);

const CARDIO =
  /\bvelo\b|\bbike\b|biking|spinning|elliptique|\btapis\b|\bmarche\b|\bcourse\b|footing|jogging|running|\brameur\b|\brower\b|ski ?erg|escalier|stair|stepper|\bcardio\b/;

/** Type proposé d'après le nom : « Tractions assistées », « Gainage », « Vélo », « Rameur »… */
export function guessKind(name: string): ExerciseKind {
  const n = norm(name);
  if (/assist/.test(n)) return 'assisted';
  if (/gainage|planche|plank|isometr|dead hang/.test(n)) return 'timed';
  // Un nom qui désigne aussi un muscle (« Crunch au tapis ») ou un porté (« Marche du fermier ») reste en reps.
  if (CARDIO.test(n) && !/fermier|farmer/.test(n) && guessMuscles(name).length === 0) return 'cardio';
  return 'reps';
}

/** Unité proposée d'après le nom : des étages pour un escalier, des mètres pour un rameur, des km sinon. */
export function guessUnit(name: string): CardioUnit {
  const n = norm(name);
  if (/escalier|stair|stepper/.test(n)) return 'floors';
  if (/rameur|rower|rowing|ski ?erg/.test(n)) return 'm';
  return 'km';
}

/**
 * Type d'un exercice : celui qui est enregistré, sinon celui que le nom laisse deviner.
 * Seuls la durée et le cardio se devinent ainsi après coup : un exercice déjà pratiqué ne devient
 * jamais « assisté » tout seul, car ses charges changeraient de sens. Le type assisté est posé
 * à la création (d'après le nom) ou choisi à la main.
 */
export function kindOf(e: Exercise | undefined): ExerciseKind {
  if (!e) return 'reps';
  if (e.kind) return e.kind;
  const guess = guessKind(e.name);
  return guess === 'timed' || guess === 'cardio' ? guess : 'reps';
}

/** Unité de distance d'un exercice cardio : celle choisie à la main, sinon celle que le nom laisse deviner. */
export const unitOf = (e: Exercise): CardioUnit => e.unit ?? guessUnit(e.name);

/** Façon de lire les séries d'un exercice, d'après son type. */
export function formatOf(e: Exercise | undefined): SetFormat {
  const kind = kindOf(e);
  if (e && kind === 'cardio') return cardioFormat(unitOf(e));
  return kind === 'timed' ? TIMED_FORMAT : REPS_FORMAT;
}
