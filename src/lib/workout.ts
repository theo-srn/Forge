// Opérations pures sur une séance : utilisées pour la séance en cours
// comme pour la modification d'une séance passée.
import { uid } from './format';
import type { ExerciseHistory } from './stats';
import type { ID, Workout, WorkoutExercise, WorkoutSet } from './types';

export function newSet(weight: number | null = null, reps: number | null = null): WorkoutSet {
  return { id: uid(), weight, reps, done: false };
}

/** Nouvel exercice dans une séance, pré-rempli avec les séries de la dernière fois. */
export function buildEntry(exerciseId: ID, hist?: ExerciseHistory): WorkoutExercise {
  const last = hist?.sessions[hist.sessions.length - 1];
  const sets = last?.sets.length
    ? last.sets.map((s) => newSet(s.weight > 0 ? s.weight : null, s.reps))
    : [newSet()];
  return { id: uid(), exerciseId, sets };
}

function mapEntry(w: Workout, entryId: ID, fn: (e: WorkoutExercise) => WorkoutExercise): Workout {
  return { ...w, exercises: w.exercises.map((e) => (e.id === entryId ? fn(e) : e)) };
}

/** Ajoute une série qui reprend la charge et les reps de la précédente. */
export function addSet(w: Workout, entryId: ID): Workout {
  return mapEntry(w, entryId, (e) => {
    const last = e.sets[e.sets.length - 1];
    return { ...e, sets: [...e.sets, newSet(last?.weight ?? null, last?.reps ?? null)] };
  });
}

/**
 * Modifie une série. Un changement de charge sur une série non validée se propage
 * aux séries suivantes non validées qui avaient la même charge : passer de 60 à 62,5 kg
 * sur la première série met à jour toute la suite d'un coup.
 */
export function patchSet(w: Workout, entryId: ID, setId: ID, patch: Partial<WorkoutSet>): Workout {
  return mapEntry(w, entryId, (e) => {
    const i = e.sets.findIndex((s) => s.id === setId);
    if (i < 0) return e;
    const old = e.sets[i];
    const cascade = 'weight' in patch && !old.done && patch.weight !== old.weight;
    const sets = e.sets.map((s, j) => {
      if (j === i) return { ...s, ...patch };
      if (cascade && j > i && !s.done && s.weight === old.weight) return { ...s, weight: patch.weight ?? null };
      return s;
    });
    return { ...e, sets };
  });
}

export function removeSet(w: Workout, entryId: ID, setId: ID): Workout {
  return mapEntry(w, entryId, (e) => ({ ...e, sets: e.sets.filter((s) => s.id !== setId) }));
}

export function removeEntry(w: Workout, entryId: ID): Workout {
  return { ...w, exercises: w.exercises.filter((e) => e.id !== entryId) };
}

export function moveEntry(w: Workout, entryId: ID, dir: -1 | 1): Workout {
  const i = w.exercises.findIndex((e) => e.id === entryId);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= w.exercises.length) return w;
  const exercises = [...w.exercises];
  [exercises[i], exercises[j]] = [exercises[j], exercises[i]];
  return { ...w, exercises };
}

const hasReps = (s: WorkoutSet) => !!s.reps && s.reps > 0;

/** Séries renseignées mais pas encore cochées. */
export function pendingSets(w: Workout): number {
  let n = 0;
  for (const e of w.exercises) for (const s of e.sets) if (!s.done && hasReps(s)) n += 1;
  return n;
}

/** Au-delà de ce délai sans série validée, on considère que la séance a été oubliée ouverte. */
const FORGOTTEN_AFTER_MS = 30 * 60_000;

/**
 * Heure de fin retenue pour une séance en cours. Si la dernière série validée
 * date de plus de 30 min, la séance s'arrête juste après cette série.
 */
export function resolveEnd(w: Workout, now: number): number {
  let lastDone = 0;
  for (const e of w.exercises) for (const s of e.sets) if (s.done && s.doneAt) lastDone = Math.max(lastDone, s.doneAt);
  if (lastDone > 0 && now - lastDone > FORGOTTEN_AFTER_MS) return lastDone + 60_000;
  return now;
}

/**
 * Prépare une séance pour l'enregistrement : ne garde que les séries validées
 * (et, si `includeUnchecked`, celles qui sont renseignées), retire les exercices vides.
 * Renvoie `null` s'il ne reste rien.
 */
export function finalize(w: Workout, includeUnchecked: boolean, now: number): Workout | null {
  const exercises: WorkoutExercise[] = [];
  for (const e of w.exercises) {
    const sets = e.sets
      .filter((s) => hasReps(s) && (s.done || includeUnchecked))
      .map((s) => ({ ...s, weight: s.weight && s.weight > 0 ? s.weight : null, done: true }));
    if (sets.length) exercises.push({ ...e, sets });
  }
  if (!exercises.length) return null;
  return { ...w, exercises, endedAt: w.endedAt ?? resolveEnd(w, now) };
}
