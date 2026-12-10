import type { ID, Workout, WorkoutExercise } from './types';

/** Type de record battu par une série. */
export type PRKind = 'weight' | 'e1rm' | 'reps';

export const PR_LABEL: Record<PRKind, string> = {
  weight: 'Record de charge',
  e1rm: 'Record de 1RM estimé',
  reps: 'Record de répétitions',
};

export interface SetStat {
  setId: ID;
  weight: number;
  reps: number;
  e1rm: number;
  pr: PRKind | null;
}

/** Ce qui a été fait sur un exercice au cours d'une séance. */
export interface ExerciseSession {
  workoutId: ID;
  date: number;
  sets: SetStat[];
  topWeight: number;
  bestE1rm: number;
  volume: number;
  totalReps: number;
  maxReps: number;
}

export interface Bests {
  weight: number;
  /** Répétitions réalisées à la charge record. */
  weightReps: number;
  weightDate: number;
  e1rm: number;
  e1rmDate: number;
  reps: number;
  repsDate: number;
}

export interface ExerciseHistory {
  /** De la plus ancienne à la plus récente. */
  sessions: ExerciseSession[];
  bests: Bests;
}

/** 1RM estimé (formule d'Epley). */
export function epley(weight: number, reps: number): number {
  if (weight <= 0 || reps <= 0) return 0;
  return reps === 1 ? weight : weight * (1 + reps / 30);
}

interface Running {
  weight: number;
  e1rm: number;
  reps: number;
}

/**
 * Dit si une série bat un record, puis met à jour les meilleurs en cours.
 * `hasPast` : il existe au moins une séance antérieure — sinon tout serait un record.
 */
function judge(weight: number, reps: number, run: Running, hasPast: boolean): PRKind | null {
  const est = epley(weight, reps);
  let pr: PRKind | null = null;
  if (hasPast) {
    if (weight > 0) {
      if (weight > run.weight) pr = 'weight';
      else if (est > run.e1rm + 1e-6) pr = 'e1rm';
    } else if (run.weight === 0 && reps > run.reps) {
      pr = 'reps';
    }
  }
  run.weight = Math.max(run.weight, weight);
  run.e1rm = Math.max(run.e1rm, est);
  run.reps = Math.max(run.reps, reps);
  return pr;
}

const emptyBests = (): Bests => ({
  weight: 0,
  weightReps: 0,
  weightDate: 0,
  e1rm: 0,
  e1rmDate: 0,
  reps: 0,
  repsDate: 0,
});

const cache = new WeakMap<Workout[], Map<ID, ExerciseHistory>>();

/**
 * Historique de chaque exercice, calculé une fois par version de la liste des séances.
 * `workouts` doit être trié par date croissante.
 */
export function historyIndex(workouts: Workout[]): Map<ID, ExerciseHistory> {
  const cached = cache.get(workouts);
  if (cached) return cached;

  const index = new Map<ID, ExerciseHistory>();
  for (const w of workouts) {
    const inThisWorkout = new Map<ID, { session: ExerciseSession; hasPast: boolean }>();
    for (const entry of w.exercises) {
      for (const s of entry.sets) {
        if (!s.done || !s.reps || s.reps <= 0) continue;
        const weight = s.weight && s.weight > 0 ? s.weight : 0;

        let hist = index.get(entry.exerciseId);
        if (!hist) {
          hist = { sessions: [], bests: emptyBests() };
          index.set(entry.exerciseId, hist);
        }
        let cur = inThisWorkout.get(entry.exerciseId);
        if (!cur) {
          const session: ExerciseSession = {
            workoutId: w.id,
            date: w.startedAt,
            sets: [],
            topWeight: 0,
            bestE1rm: 0,
            volume: 0,
            totalReps: 0,
            maxReps: 0,
          };
          cur = { session, hasPast: hist.sessions.length > 0 };
          hist.sessions.push(session);
          inThisWorkout.set(entry.exerciseId, cur);
        }

        const b = hist.bests;
        const est = epley(weight, s.reps);
        // Dates et reps associées aux records, relevées avant que `judge` ne mette à jour les valeurs.
        if (weight > 0 && (weight > b.weight || (weight === b.weight && s.reps > b.weightReps))) {
          b.weightReps = s.reps;
          b.weightDate = w.startedAt;
        }
        if (est > b.e1rm) b.e1rmDate = w.startedAt;
        if (s.reps > b.reps) b.repsDate = w.startedAt;
        const pr = judge(weight, s.reps, b, cur.hasPast);

        const { session } = cur;
        session.sets.push({ setId: s.id, weight, reps: s.reps, e1rm: est, pr });
        session.topWeight = Math.max(session.topWeight, weight);
        session.bestE1rm = Math.max(session.bestE1rm, est);
        session.volume += weight * s.reps;
        session.totalReps += s.reps;
        session.maxReps = Math.max(session.maxReps, s.reps);
      }
    }
  }
  cache.set(workouts, index);
  return index;
}

/** Records battus par les séries validées de la séance en cours. */
export function liveFlags(entry: WorkoutExercise, hist: ExerciseHistory | undefined): Map<ID, PRKind> {
  const flags = new Map<ID, PRKind>();
  if (!hist || hist.sessions.length === 0) return flags;
  const run: Running = { weight: hist.bests.weight, e1rm: hist.bests.e1rm, reps: hist.bests.reps };
  for (const s of entry.sets) {
    if (!s.done || !s.reps || s.reps <= 0) continue;
    const pr = judge(s.weight && s.weight > 0 ? s.weight : 0, s.reps, run, true);
    if (pr) flags.set(s.id, pr);
  }
  return flags;
}

/** Records d'une séance terminée, par identifiant de série. */
export function workoutFlags(w: Workout, index: Map<ID, ExerciseHistory>): Map<ID, PRKind> {
  const flags = new Map<ID, PRKind>();
  const seen = new Set<ID>();
  for (const entry of w.exercises) {
    if (seen.has(entry.exerciseId)) continue;
    seen.add(entry.exerciseId);
    const session = index.get(entry.exerciseId)?.sessions.find((s) => s.workoutId === w.id);
    if (!session) continue;
    for (const s of session.sets) if (s.pr) flags.set(s.setId, s.pr);
  }
  return flags;
}

export interface WorkoutSummary {
  exercises: number;
  sets: number;
  reps: number;
  volume: number;
}

/** Totaux d'une séance, sur les séries validées uniquement. */
export function summarize(w: Workout): WorkoutSummary {
  const out: WorkoutSummary = { exercises: 0, sets: 0, reps: 0, volume: 0 };
  for (const entry of w.exercises) {
    let any = false;
    for (const s of entry.sets) {
      if (!s.done || !s.reps || s.reps <= 0) continue;
      any = true;
      out.sets += 1;
      out.reps += s.reps;
      out.volume += (s.weight ?? 0) * s.reps;
    }
    if (any) out.exercises += 1;
  }
  return out;
}
