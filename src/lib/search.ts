import { norm } from './format';
import type { Exercise, ID } from './types';

export interface SearchResult {
  /** Exercices de la bibliothèque correspondant à la recherche. */
  matches: Exercise[];
  /** Exercice dont le nom est exactement celui saisi. */
  exact: Exercise | null;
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

  if (!q) return { matches: [...exercises].sort(byRecency), exact: null };

  const matches = matcher(query);
  const starts = (e: Exercise) => (norm(e.name).startsWith(q) ? 0 : 1);
  return {
    matches: exercises.filter((e) => matches(e.name)).sort((a, b) => starts(a) - starts(b) || byRecency(a, b)),
    exact: exercises.find((e) => norm(e.name) === q) ?? null,
  };
}

/** Les exercices réalisés le plus récemment, à proposer en premier. */
export function recentExercises(exercises: Exercise[], lastUsed: Map<ID, number>, max = 6): Exercise[] {
  return exercises
    .filter((e) => lastUsed.has(e.id))
    .sort((a, b) => (lastUsed.get(b.id) ?? 0) - (lastUsed.get(a.id) ?? 0))
    .slice(0, max);
}
