import { REPS_FORMAT, type SetFormat } from './format';
import type { Feel, ID, Workout, WorkoutExercise } from './types';

/** Type de record battu par une série. */
export type PRKind = 'weight' | 'e1rm' | 'reps' | 'distance';

const PR_LABEL: Record<PRKind, string> = {
  weight: 'Record de charge',
  e1rm: 'Record de 1RM estimé',
  reps: 'Record de répétitions',
  distance: 'Record de distance',
};

/** Libellé d'un record, selon la charge de la série (aide, poids du corps, charge) et le type d'exercice. */
export function prLabel(pr: PRKind, weight: number, format: SetFormat = REPS_FORMAT): string {
  if (pr === 'distance') return format.unit === 'floors' ? 'Record d’étages' : PR_LABEL.distance;
  // Chronométré ou cardio : hors record de charge, c'est toujours la durée qui progresse.
  if (format.timed && pr !== 'weight') return 'Record de durée';
  if (pr === 'weight' && weight < 0) return 'Record : aide réduite';
  if (pr === 'weight' && weight === 0) return 'Record : sans aide';
  return PR_LABEL[pr];
}

export interface SetStat {
  setId: ID;
  /** Charge signée : négative = aide, 0 = poids du corps. */
  weight: number;
  reps: number;
  /** Cardio : distance de la série, 0 si elle n'a pas été notée. */
  distance: number;
  e1rm: number;
  pr: PRKind | null;
  /** Ressenti noté sur la série, `null` s'il ne l'a pas été. */
  feel: Feel | null;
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
  /** Cardio : distance totale de la séance. */
  distance: number;
  /** Cardio : durée des séries dont la distance est notée — sert à la vitesse moyenne. */
  distanceSeconds: number;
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
  /** Cardio : plus longue distance d'une traite, 0 si aucune n'a été notée. */
  distance: number;
  distanceDate: number;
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
  distance: number;
}

/**
 * Dit si une série bat un record, puis met à jour les meilleurs en cours.
 * `hasPast` : il existe au moins une séance antérieure — sinon tout serait un record.
 *
 * Les charges sont comparées avec leur signe : passer de 20 à 15 kg d'aide (−20 → −15),
 * puis au poids du corps (0), puis à du lest, sont autant de records de charge.
 *
 * En cardio, le record est la plus longue distance d'une traite, dès qu'il y en a une à battre ;
 * à défaut, la plus longue durée (comme pour un exercice chronométré).
 */
function judge(weight: number, reps: number, distance: number, run: Running, hasPast: boolean): PRKind | null {
  const est = epley(weight, reps);
  let pr: PRKind | null = null;
  if (hasPast) {
    if (run.distance > 0 && distance > run.distance) pr = 'distance';
    else if (weight > run.weight) pr = 'weight';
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
  run.distance = Math.max(run.distance, distance);
  return pr;
}

/** Distance d'une série cardio, 0 si elle n'est pas notée. */
const distanceOf = (s: { distance?: number }): number => (s.distance && s.distance > 0 ? s.distance : 0);

const emptyBests = (): Bests => ({
  weight: -Infinity,
  weightReps: 0,
  weightDate: 0,
  e1rm: 0,
  e1rmDate: 0,
  reps: 0,
  repsDate: 0,
  distance: 0,
  distanceDate: 0,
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
        const distance = distanceOf(s);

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
            distance: 0,
            distanceSeconds: 0,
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
        if (distance > b.distance) b.distanceDate = w.startedAt;
        const pr = judge(weight, s.reps, distance, b, cur.hasPast);

        const { session } = cur;
        session.sets.push({ setId: s.id, weight, reps: s.reps, distance, e1rm: est, pr, feel: s.feel ?? null });
        session.topWeight = Math.max(session.topWeight, weight);
        session.bestE1rm = Math.max(session.bestE1rm, est);
        session.volume += Math.max(0, weight) * s.reps;
        session.totalReps += s.reps;
        session.maxReps = Math.max(session.maxReps, s.reps);
        session.distance += distance;
        if (distance > 0) session.distanceSeconds += s.reps;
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
  const { weight, weightReps, e1rm, reps, distance } = hist.bests;
  const run: Running = { weight, weightReps, e1rm, reps, distance };
  for (const s of entry.sets) {
    if (!s.done || !s.reps || s.reps <= 0) continue;
    const pr = judge(s.weight ?? 0, s.reps, distanceOf(s), run, true);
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
