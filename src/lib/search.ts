import { norm } from './format';
import type { Exercise, ID } from './types';

/** Noms courants proposés pendant la saisie, tant qu'ils ne sont pas dans la bibliothèque. */
export const SUGGESTIONS: string[] = [
  // Pectoraux
  'Développé couché',
  'Développé incliné',
  'Développé décliné',
  'Développé couché haltères',
  'Développé incliné haltères',
  'Écarté couché haltères',
  'Écarté à la poulie',
  'Pec deck',
  'Pompes',
  'Dips',
  // Dos
  'Tractions',
  'Tirage vertical',
  'Tirage horizontal',
  'Rowing barre',
  'Rowing haltère',
  'Rowing T-bar',
  'Soulevé de terre',
  'Pull-over',
  'Extensions lombaires',
  // Épaules
  'Développé militaire',
  'Développé épaules haltères',
  'Élévations latérales',
  'Élévations frontales',
  'Oiseau',
  'Face pull',
  'Rowing menton',
  'Shrugs',
  // Biceps
  'Curl barre',
  'Curl haltères',
  'Curl marteau',
  'Curl pupitre',
  'Curl incliné',
  'Curl à la poulie',
  'Curl concentré',
  // Triceps
  'Extension triceps à la poulie',
  'Barre au front',
  'Extension triceps nuque',
  'Développé couché prise serrée',
  'Kickback',
  // Jambes
  'Squat',
  'Squat avant',
  'Hack squat',
  'Goblet squat',
  'Presse à cuisses',
  'Fentes',
  'Fentes bulgares',
  'Leg extension',
  'Leg curl',
  'Soulevé de terre roumain',
  'Soulevé de terre jambes tendues',
  'Hip thrust',
  'Mollets debout',
  'Mollets assis',
  'Abducteurs',
  'Adducteurs',
  // Abdos
  'Crunch',
  'Crunch à la poulie',
  'Relevé de jambes',
  'Gainage',
  'Roue abdominale',
  'Russian twist',
  // Cardio
  'Vélo',
  'Vélo elliptique',
  'Tapis de course',
  'Marche sur tapis',
  'Marche inclinée',
  'Rameur',
  'SkiErg',
  'Machine à escalier',
];

export interface SearchResult {
  /** Exercices de la bibliothèque correspondant à la recherche. */
  matches: Exercise[];
  /** Exercice dont le nom est exactement celui saisi. */
  exact: Exercise | null;
  /** Noms courants absents de la bibliothèque. */
  suggestions: string[];
}

/** Chaque mot saisi doit apparaître dans le nom : "dev couch" trouve "Développé couché". */
function matcher(query: string): (name: string) => boolean {
  const tokens = norm(query).split(' ').filter(Boolean);
  return (name) => {
    const n = norm(name);
    return tokens.every((t) => n.includes(t));
  };
}

/**
 * `lastUsed` : date de dernière utilisation par exercice — les plus récents passent en tête.
 */
export function searchExercises(exercises: Exercise[], query: string, lastUsed: Map<ID, number>): SearchResult {
  const q = norm(query);
  const byRecency = (a: Exercise, b: Exercise) =>
    (lastUsed.get(b.id) ?? 0) - (lastUsed.get(a.id) ?? 0) || a.name.localeCompare(b.name, 'fr');

  if (!q) return { matches: [...exercises].sort(byRecency), exact: null, suggestions: [] };

  const matches = matcher(query);
  const starts = (e: Exercise) => (norm(e.name).startsWith(q) ? 0 : 1);
  const found = exercises.filter((e) => matches(e.name)).sort((a, b) => starts(a) - starts(b) || byRecency(a, b));
  const known = new Set(exercises.map((e) => norm(e.name)));
  return {
    matches: found,
    exact: exercises.find((e) => norm(e.name) === q) ?? null,
    suggestions: SUGGESTIONS.filter((s) => !known.has(norm(s)) && matches(s)).slice(0, 6),
  };
}
