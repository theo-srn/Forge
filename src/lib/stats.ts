import type { ID, Workout, WorkoutExercise } from './types';

/** Type de record battu par une série. */
export type PRKind = 'weight' | 'e1rm' | 'reps';

const PR_LABEL: Record<PRKind, string> = {
  weight: 'Record de charge',
  e1rm: 'Record de 1RM estimé',
  reps: 'Record de répétitions',
};

/** Libellé d'un record, selon la charge de la série (aide, poids du corps, charge) et le type d'exercice. */
export function prLabel(pr: PRKind, weight: number, timed = false): string {
  // Chronométré : hors record de charge, c'est toujours la durée tenue qui progresse.
  if (timed && pr !== 'weight') return 'Record de durée';
  if (pr === 'weight' && weight < 0) return 'Record : aide réduite';
  if (pr === 'weight' && weight === 0) return 'Record : sans aide';
  return PR_LABEL[pr];
}

export interface SetStat {
  setId: ID;
  /** Charge signée : négative = aide, 0 = poids du corps. */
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
  /** Charge la plus élevée de la séance (signée : −10 vaut mieux que −20). */
  topWeight: number;
  bestE1rm: number;
  /** Charge × reps, sur les charges positives uniquement. */
  volume: number;
  totalReps: number;
  maxReps: number;
}

export interface Bests {
  /** Charge record, signée : la moins négative pour un exercice assisté, 0 au poids du corps. */
  weight: number;
  /** Meilleur nombre de répétitions à la charge record. */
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
  weightReps: number;
  e1rm: number;
  reps: number;
}

/**
 * Dit si une série bat un record, puis met à jour les meilleurs en cours.
 * `hasPast` : il existe au moins une séance antérieure — sinon tout serait un record.
 *
 * Les charges sont comparées avec leur signe : passer de 20 à 15 kg d'aide (−20 → −15),
 * puis au poids du corps (0), puis à du lest, sont autant de records de charge.
 */
function judge(weight: number, reps: number, run: Running, hasPast: boolean): PRKind | null {
  const est = epley(weight, reps);
  let pr: PRKind | null = null;
  if (hasPast) {
    if (weight > run.weight) pr = 'weight';
    else if (weight > 0 && est > run.e1rm + 1e-6) pr = 'e1rm';
    // Sans charge positive, pas de 1RM : on compte les reps à la meilleure charge atteinte.
    else if (weight <= 0 && weight === run.weight && reps > run.weightReps) pr = 'reps';
  }
  if (weight > run.weight) {
    run.weight = weight;
    run.weightReps = reps;
  } else if (weight === run.weight) {
    run.weightReps = Math.max(run.weightReps, reps);
  }
  run.e1rm = Math.max(run.e1rm, est);
  run.reps = Math.max(run.reps, reps);
  return pr;
}

const emptyBests = (): Bests => ({
  weight: -Infinity,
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
        const weight = s.weight ?? 0;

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
            topWeight: -Infinity,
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
        // Dates des records, relevées avant que `judge` ne mette à jour les valeurs.
        if (weight > b.weight || (weight === b.weight && s.reps > b.weightReps)) b.weightDate = w.startedAt;
        if (est > b.e1rm) b.e1rmDate = w.startedAt;
        if (s.reps > b.reps) b.repsDate = w.startedAt;
        const pr = judge(weight, s.reps, b, cur.hasPast);

        const { session } = cur;
        session.sets.push({ setId: s.id, weight, reps: s.reps, e1rm: est, pr });
        session.topWeight = Math.max(session.topWeight, weight);
        session.bestE1rm = Math.max(session.bestE1rm, est);
        session.volume += Math.max(0, weight) * s.reps;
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
  const { weight, weightReps, e1rm, reps } = hist.bests;
  const run: Running = { weight, weightReps, e1rm, reps };
  for (const s of entry.sets) {
    if (!s.done || !s.reps || s.reps <= 0) continue;
    const pr = judge(s.weight ?? 0, s.reps, run, true);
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
      out.volume += Math.max(0, s.weight ?? 0) * s.reps;
    }
    if (any) out.exercises += 1;
  }
  return out;
}
