// Repères de progression calculés à partir de l'historique :
// objectif du jour, tendance, régularité et repos par groupe musculaire.
import { daysAgo, fmtKg, fmtNum, plural } from './format';
import { MUSCLES, muscleLabel, musclesOf } from './muscles';
import type { ExerciseHistory, ExerciseSession } from './stats';
import type { Exercise, MuscleId, Workout } from './types';

const DAY = 86_400_000;

// ---------- Objectif du jour ----------

export interface Target {
  /** `weight` : monter la charge. `reps` : gagner une répétition. */
  kind: 'weight' | 'reps';
  text: string;
}

/** Tant qu'aucune hausse de charge n'a été observée, on vise ce nombre de reps avant de monter. */
const DEFAULT_CEILING = 12;
/** Au-delà, l'écart entre deux charges n'est pas un palier : on ne propose pas de chiffre. */
const MAX_STEP = 10;

/** Répétitions des séries « de travail » : celles à la charge la plus lourde de la séance. */
const workReps = (s: ExerciseSession): number[] => s.sets.filter((x) => x.weight === s.topWeight).map((x) => x.reps);

/** Palier habituel entre deux charges, d'après celles déjà utilisées. */
function weightStep(sessions: ExerciseSession[]): number | null {
  const tops = [...new Set(sessions.map((s) => s.topWeight).filter((w) => w > 0))].sort((a, b) => a - b);
  let step = Infinity;
  for (let i = 1; i < tops.length; i++) step = Math.min(step, tops[i] - tops[i - 1]);
  return step <= MAX_STEP ? Math.round(step * 100) / 100 : null;
}

/**
 * Objectif proposé pour la séance du jour, selon la progression classique :
 * gagner des répétitions à charge égale, puis monter la charge.
 * Le seuil de reps est celui auquel la charge a été montée la dernière fois.
 */
export function nextTarget(hist: ExerciseHistory | undefined): Target | null {
  const sessions = hist?.sessions ?? [];
  const last = sessions[sessions.length - 1];
  if (!last) return null;
  const weight = last.topWeight;
  if (weight <= 0) return { kind: 'reps', text: 'une rep de plus' };

  let ceiling = DEFAULT_CEILING;
  for (let i = sessions.length - 2; i >= 0; i--) {
    if (sessions[i].topWeight > 0 && sessions[i + 1].topWeight > sessions[i].topWeight) {
      ceiling = Math.min(...workReps(sessions[i]));
      break;
    }
  }

  if (Math.min(...workReps(last)) >= ceiling) {
    const step = weightStep(sessions);
    return { kind: 'weight', text: step ? `passer à ${fmtKg(weight + step)}` : 'monter la charge' };
  }
  return { kind: 'reps', text: `une rep de plus à ${fmtKg(weight)}` };
}

// ---------- Tendance ----------

export interface Trend {
  dir: 'up' | 'down' | 'flat';
  label: string;
}

/** Fenêtre de comparaison : un peu moins de 4 semaines, pour retenir la séance du même jour 4 semaines plus tôt. */
const TREND_WINDOW = 27 * DAY;

/**
 * Évolution de la dernière valeur par rapport à celle d'il y a environ 4 semaines
 * (ou à la première, si l'historique est plus court). `points` : dates croissantes.
 */
export function trend(points: { t: number; v: number }[]): Trend | null {
  const n = points.length;
  if (n < 3) return null;
  const last = points[n - 1];
  if (last.v <= 0) return null;

  const same = (v: number) => Math.abs(v - last.v) <= last.v * 0.005;
  let run = 1;
  while (run < n && same(points[n - 1 - run].v)) run++;
  if (run >= 3) return { dir: 'flat', label: `Stable depuis ${run} séances` };

  let ref = points[0];
  for (let i = n - 2; i >= 0; i--) {
    if (points[i].t <= last.t - TREND_WINDOW) {
      ref = points[i];
      break;
    }
  }
  if (ref.v <= 0) return null;

  const days = Math.max(1, Math.round((last.t - ref.t) / DAY));
  const span = days < 14 ? `en ${plural(days, 'jour')}` : `en ${Math.round(days / 7)} semaines`;
  const pct = ((last.v - ref.v) / ref.v) * 100;
  if (Math.abs(pct) < 1) return { dir: 'flat', label: `Stable ${span}` };
  const shown = fmtNum(Math.abs(pct), Math.abs(pct) < 10 ? 1 : 0);
  return pct > 0 ? { dir: 'up', label: `+${shown} % ${span}` } : { dir: 'down', label: `−${shown} % ${span}` };
}

// ---------- Régularité ----------

export interface WeekCount {
  /** Lundi 0 h, heure locale. */
  start: number;
  count: number;
}

/** Lundi 0 h de la semaine contenant `ts`. */
export function weekStart(ts: number): number {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d.getTime();
}

/** Nombre de séances par semaine, de la plus ancienne à la semaine en cours. */
export function weeklyCounts(workouts: Workout[], weeks = 8, now: number = Date.now()): WeekCount[] {
  const out: WeekCount[] = [];
  const d = new Date(weekStart(now));
  for (let i = 0; i < weeks; i++) {
    out.unshift({ start: d.getTime(), count: 0 });
    d.setDate(d.getDate() - 7);
  }
  for (const w of workouts) {
    for (let i = out.length - 1; i >= 0; i--) {
      if (w.startedAt >= out[i].start) {
        out[i].count += 1;
        break;
      }
    }
  }
  return out;
}

/**
 * Moyenne sur les semaines complètes affichées, sans compter celles d'avant la première séance.
 * `null` tant qu'aucune semaine complète n'est écoulée.
 */
export function weeklyAverage(weeks: WeekCount[], firstWorkoutAt: number | undefined): number | null {
  if (firstWorkoutAt === undefined) return null;
  const from = weekStart(firstWorkoutAt);
  const full = weeks.slice(0, -1).filter((w) => w.start >= from);
  if (!full.length) return null;
  return full.reduce((sum, w) => sum + w.count, 0) / full.length;
}

// ---------- Repos par groupe musculaire ----------

/** Repère courant : 48 h de repos avant de retravailler un même groupe. */
export const RECOVERY_HOURS = 48;

export interface MuscleCell {
  /** Séries validées ce jour-là pour ce groupe. */
  sets: number;
  /** Exercices concernés. */
  names: string[];
}

export interface MuscleRow {
  id: MuscleId;
  label: string;
  /** Une case par jour, du plus ancien à aujourd'hui. */
  cells: MuscleCell[];
  /** Dernière série validée pour ce groupe. */
  lastAt: number;
}

export interface MuscleTimeline {
  /** Jours affichés (0 h, heure locale), du plus ancien à aujourd'hui. */
  days: number[];
  /** Groupes déjà travaillés au moins une fois, dans l'ordre de `MUSCLES`. */
  rows: MuscleRow[];
  /** Exercices déjà réalisés dont le groupe n'a pas pu être déduit du nom. */
  unassigned: Exercise[];
}

export function muscleTimeline(
  workouts: Workout[],
  exercises: Exercise[],
  span = 14,
  now: number = Date.now(),
): MuscleTimeline {
  const days: number[] = [];
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  for (let i = 0; i < span; i++) {
    days.unshift(d.getTime());
    d.setDate(d.getDate() - 1);
  }

  const byId = new Map(exercises.map((e) => [e.id, e]));
  const rows = new Map<MuscleId, MuscleRow>();
  const unassigned = new Set<Exercise>();

  for (const w of workouts) {
    const col = span - 1 - daysAgo(w.startedAt, now);
    for (const entry of w.exercises) {
      const exercise = byId.get(entry.exerciseId);
      if (!exercise) continue;
      let sets = 0;
      let doneAt = 0;
      for (const s of entry.sets) {
        if (!s.done || !s.reps || s.reps <= 0) continue;
        sets += 1;
        doneAt = Math.max(doneAt, s.doneAt ?? 0);
      }
      if (!sets) continue;

      const muscles = musclesOf(exercise);
      if (!muscles.length && exercise.muscles === undefined) unassigned.add(exercise);
      const lastAt = doneAt || w.endedAt || w.startedAt;
      for (const id of muscles) {
        let row = rows.get(id);
        if (!row) {
          row = {
            id,
            label: muscleLabel(id),
            cells: days.map(() => ({ sets: 0, names: [] })),
            lastAt: 0,
          };
          rows.set(id, row);
        }
        row.lastAt = Math.max(row.lastAt, lastAt);
        const cell = row.cells[col];
        if (cell) {
          cell.sets += sets;
          if (!cell.names.includes(exercise.name)) cell.names.push(exercise.name);
        }
      }
    }
  }

  return {
    days,
    rows: MUSCLES.map((m) => rows.get(m.id)).filter((r) => r !== undefined),
    unassigned: [...unassigned],
  };
}

export interface Recovery {
  /** Les 48 h de repos sont écoulées. */
  ready: boolean;
  /** Repos restant ("14 h") ou temps écoulé depuis la dernière séance ("3 j"). */
  text: string;
}

export function recovery(lastAt: number, now: number = Date.now()): Recovery {
  const hours = (now - lastAt) / 3_600_000;
  if (hours < RECOVERY_HOURS) return { ready: false, text: `${Math.max(1, Math.ceil(RECOVERY_HOURS - hours))} h` };
  return { ready: true, text: `${daysAgo(lastAt, now)} j` };
}
