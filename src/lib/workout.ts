// Opérations pures sur une séance : utilisées pour la séance en cours
// comme pour la modification d'une séance passée.
import { uid } from './format';
import type { ExerciseHistory } from './stats';
import type { ExerciseKind, ID, Workout, WorkoutExercise, WorkoutSet } from './types';

export function newSet(weight: number | null = null, reps: number | null = null, distance = 0): WorkoutSet {
  return { id: uid(), weight, reps, done: false, ...(distance > 0 ? { distance } : {}) };
}

/**
 * Nouvel exercice dans une séance, pré-rempli avec les séries de la dernière fois.
 * Un exercice assisté ne reprend que les aides, les autres que les charges :
 * après un changement de type, on repart au poids du corps.
 * Un exercice cardio reprend la durée et la distance, jamais de charge.
 */
export function buildEntry(exerciseId: ID, hist?: ExerciseHistory, kind: ExerciseKind = 'reps'): WorkoutExercise {
  const last = hist?.sessions[hist.sessions.length - 1];
  const keep = (weight: number) => (kind === 'cardio' ? false : kind === 'assisted' ? weight < 0 : weight > 0);
  const sets = last?.sets.length
    ? last.sets.map((s) => newSet(keep(s.weight) ? s.weight : null, s.reps, kind === 'cardio' ? s.distance : 0))
    : [newSet()];
  return { id: uid(), exerciseId, sets };
}

/** Nombre de séries d'un exercice saisies avec une charge positive. */
export function countLoadedSets(workouts: Workout[], exerciseId: ID): number {
  let n = 0;
  for (const w of workouts) {
    for (const e of w.exercises) {
      if (e.exerciseId !== exerciseId) continue;
      for (const s of e.sets) if ((s.weight ?? 0) > 0) n += 1;
    }
  }
  return n;
}

/**
 * Compte comme une aide (charge négative) les charges positives d'un exercice.
 * Renvoie la séance telle quelle si rien ne change.
 */
export function weightsAsAid(w: Workout, exerciseId: ID): Workout {
  let changed = false;
  const exercises = w.exercises.map((e) => {
    if (e.exerciseId !== exerciseId || !e.sets.some((s) => (s.weight ?? 0) > 0)) return e;
    changed = true;
    return { ...e, sets: e.sets.map((s) => (s.weight && s.weight > 0 ? { ...s, weight: -s.weight } : s)) };
  });
  return changed ? { ...w, exercises } : w;
}

function mapEntry(w: Workout, entryId: ID, fn: (e: WorkoutExercise) => WorkoutExercise): Workout {
  return { ...w, exercises: w.exercises.map((e) => (e.id === entryId ? fn(e) : e)) };
}

/** Ajoute une série qui reprend la charge et les reps (ou la durée et la distance) de la précédente. */
export function addSet(w: Workout, entryId: ID): Workout {
  return mapEntry(w, entryId, (e) => {
    const last = e.sets[e.sets.length - 1];
    return { ...e, sets: [...e.sets, newSet(last?.weight ?? null, last?.reps ?? null, last?.distance ?? 0)] };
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

/** Remet une série supprimée à sa place (annulation). */
export function insertSet(w: Workout, entryId: ID, set: WorkoutSet, index: number): Workout {
  return mapEntry(w, entryId, (e) => {
    if (e.sets.some((s) => s.id === set.id)) return e;
    const sets = [...e.sets];
    sets.splice(Math.max(0, Math.min(index, sets.length)), 0, set);
    return { ...e, sets };
  });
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

const inSeconds = (kind: ExerciseKind) => kind === 'timed' || kind === 'cardio';

/**
 * Adapte les séries pas encore validées d'un exercice qui change de type : ce qui avait été
 * pré-rempli et n'a plus de sens est retiré. L'aide disparaît hors du type « assisté », la charge
 * et la distance quand leur champ n'existe plus, et une durée n'est pas relue comme des
 * répétitions (ni l'inverse). Renvoie la séance telle quelle si rien ne change.
 */
export function retypePending(w: Workout, exerciseId: ID, from: ExerciseKind, to: ExerciseKind): Workout {
  const fix = (s: WorkoutSet): WorkoutSet => {
    if (s.done) return s;
    const weight = s.weight ?? 0;
    const dropWeight = weight !== 0 && (to === 'cardio' || (weight < 0 && to !== 'assisted'));
    const dropDistance = s.distance !== undefined && to !== 'cardio';
    const dropReps = s.reps !== null && inSeconds(from) !== inSeconds(to);
    const dropTimer = s.timerAt !== undefined && !inSeconds(to);
    if (!dropWeight && !dropDistance && !dropReps && !dropTimer) return s;
    const { distance, timerAt, ...rest } = s;
    return {
      ...rest,
      weight: dropWeight ? null : s.weight,
      reps: dropReps ? null : s.reps,
      ...(distance !== undefined && !dropDistance ? { distance } : {}),
      ...(timerAt !== undefined && !dropTimer ? { timerAt } : {}),
    };
  };
  let changed = false;
  const exercises = w.exercises.map((e) => {
    if (e.exerciseId !== exerciseId) return e;
    const sets = e.sets.map(fix);
    if (sets.every((s, i) => s === e.sets[i])) return e;
    changed = true;
    return { ...e, sets };
  });
  return changed ? { ...w, exercises } : w;
}

/** Après la durée visée, arrêter le chrono dans ce délai (en secondes) retient la durée visée. */
export const GOAL_GRACE = 15;

/**
 * Durée retenue à l'arrêt du chrono d'une série, en secondes.
 * En cardio, quand la durée visée est un nombre rond de minutes et vient d'être atteinte, c'est elle
 * qui est retenue : « 10 min » ne devient pas « 10:04 » le temps d'attraper le téléphone.
 */
export function timerResult(elapsedSeconds: number, goal: number | null, cardio: boolean): number {
  const s = Math.max(1, Math.round(elapsedSeconds));
  if (cardio && goal && goal % 60 === 0 && s >= goal && s - goal <= GOAL_GRACE) return goal;
  return s;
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
      .map(({ timerAt: _timer, distance, ...s }) => ({
        ...s,
        weight: s.weight ? s.weight : null,
        done: true,
        ...(distance && distance > 0 ? { distance } : {}),
      }));
    if (sets.length) exercises.push({ ...e, sets });
  }
  if (!exercises.length) return null;
  return { ...w, exercises, endedAt: w.endedAt ?? resolveEnd(w, now) };
}
