// Repères de progression calculés à partir de l'historique :
// objectif du jour, tendance, bilan de séance, régularité et repos par groupe musculaire.
import {
  daysAgo,
  fmtDistance,
  fmtEffort,
  fmtKg,
  fmtNum,
  fmtSeconds,
  plural,
  REPS_FORMAT,
  type SetFormat,
} from './format';
import { feelRank } from './feel';
import { kindOf } from './kind';
import { MUSCLES, muscleLabel, musclesOf } from './muscles';
import type { ExerciseHistory, ExerciseSession } from './stats';
import type { CardioUnit, Exercise, ExerciseKind, Feel, ID, MuscleId, Workout } from './types';

const DAY = 86_400_000;

// ---------- Objectif du jour ----------

export interface Target {
  /** `weight` : monter la charge. `reps` : gagner une répétition. */
  kind: 'weight' | 'reps';
  text: string;
  /** Ce qui a orienté l'objectif : le ressenti noté la dernière fois. */
  why?: string;
}

/** Tant qu'aucune hausse de charge n'a été observée, on vise ce nombre de reps avant de monter. */
const DEFAULT_CEILING = 12;
/** Au-delà, l'écart entre deux charges n'est pas un palier : on ne propose pas de chiffre. */
const MAX_STEP = 10;
/** Secondes à gagner d'une séance à l'autre sur un exercice chronométré. */
const TIMED_STEP = 5;

/** Répétitions des séries « de travail » : celles à la charge la plus lourde de la séance. */
const workReps = (s: ExerciseSession): number[] => s.sets.filter((x) => x.weight === s.topWeight).map((x) => x.reps);

/**
 * Ressenti retenu pour une séance : le plus dur de ceux notés sur les séries de travail.
 * `null` si aucune n'a été notée.
 */
function sessionFeel(s: ExerciseSession): Feel | null {
  let worst: Feel | null = null;
  for (const x of s.sets) {
    if (x.weight !== s.topWeight || !x.feel) continue;
    if (!worst || feelRank(x.feel) > feelRank(worst)) worst = x.feel;
  }
  return worst;
}

const WHY_EASY = 'facile la dernière fois';
const WHY_HARD = 'difficile la dernière fois';

/** Palier habituel entre deux charges (ou entre deux aides), d'après celles déjà utilisées. */
function weightStep(sessions: ExerciseSession[], aid: boolean): number | null {
  const tops = [...new Set(sessions.map((s) => s.topWeight).filter((w) => (aid ? w < 0 : w > 0)))].sort((a, b) => a - b);
  let step = Infinity;
  for (let i = 1; i < tops.length; i++) step = Math.min(step, tops[i] - tops[i - 1]);
  return step <= MAX_STEP ? Math.round(step * 100) / 100 : null;
}

/**
 * Objectif proposé pour la séance du jour, selon la progression classique :
 * gagner des répétitions à charge égale, puis monter la charge.
 * Le seuil de reps est celui auquel la charge a été montée la dernière fois.
 *
 * Le ressenti noté la dernière fois passe avant : des séries faciles, et on monte la charge
 * sans attendre le seuil ; des séries difficiles, et on reste à la même charge.
 *
 * Avec une aide (charge négative), « monter la charge » revient à réduire l'aide.
 * Pour un exercice chronométré, on vise 5 secondes de plus que la meilleure série.
 * En cardio, la série la plus longue de la dernière fois sert de repère à battre : plus de
 * distance dans le même temps, ou la même distance en moins de temps.
 */
export function nextTarget(
  hist: ExerciseHistory | undefined,
  kind: ExerciseKind = 'reps',
  unit: CardioUnit = 'km',
): Target | null {
  const sessions = hist?.sessions ?? [];
  const last = sessions[sessions.length - 1];
  if (!last) return null;
  const weight = last.topWeight;

  if (kind === 'cardio') {
    const ref = last.sets.reduce((a, b) => (b.distance > a.distance || (b.distance === a.distance && b.reps > a.reps) ? b : a));
    const time = fmtEffort(ref.reps);
    if (ref.distance <= 0) return { kind: 'reps', text: `refaire ${time}` };
    return { kind: 'reps', text: `battre ${fmtDistance(ref.distance, unit)} en ${time}` };
  }

  const feel = sessionFeel(last);
  const hard = feel === 'hard';
  const easy = feel === 'easy';

  if (kind === 'timed') {
    const goal = fmtSeconds(Math.max(...workReps(last)) + (hard ? 0 : TIMED_STEP));
    const text = `${hard ? 'refaire' : 'tenir'} ${goal}${weight > 0 ? ` à ${fmtKg(weight)}` : ''}`;
    return { kind: 'reps', text, ...(hard ? { why: WHY_HARD } : {}) };
  }
  if (weight === 0) {
    if (hard) return { kind: 'reps', text: 'autant de reps que la dernière fois', why: WHY_HARD };
    return { kind: 'reps', text: 'une rep de plus' };
  }

  let ceiling = DEFAULT_CEILING;
  for (let i = sessions.length - 2; i >= 0; i--) {
    if (sessions[i].topWeight !== 0 && sessions[i + 1].topWeight > sessions[i].topWeight) {
      ceiling = Math.min(...workReps(sessions[i]));
      break;
    }
  }
  const atCeiling = Math.min(...workReps(last)) >= ceiling;

  const why = easy ? { why: WHY_EASY } : {};

  if (weight < 0) {
    if (hard) return { kind: 'reps', text: `rester à ${fmtKg(-weight)} d’aide`, why: WHY_HARD };
    if (!atCeiling && !easy) return { kind: 'reps', text: `une rep de plus avec ${fmtKg(-weight)} d’aide` };
    const step = weightStep(sessions, true);
    if (!step) return { kind: 'weight', text: 'réduire l’aide', ...why };
    const next = Math.round((weight + step) * 100) / 100;
    return { kind: 'weight', text: next >= 0 ? 'essayer sans aide' : `réduire l’aide à ${fmtKg(-next)}`, ...why };
  }

  if (hard) return { kind: 'reps', text: `rester à ${fmtKg(weight)}`, why: WHY_HARD };
  if (atCeiling || easy) {
    const step = weightStep(sessions, false);
    return { kind: 'weight', text: step ? `passer à ${fmtKg(weight + step)}` : 'monter la charge', ...why };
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
 *
 * L'évolution est donnée en pourcentage. Quand une des deux valeurs n'est pas positive
 * (une aide est une charge négative), elle est donnée en écart, dans l'unité `unit`.
 */
export function trend(points: { t: number; v: number }[], unit?: string): Trend | null {
  const n = points.length;
  if (n < 3) return null;
  const last = points[n - 1];

  const same = (v: number) => Math.abs(v - last.v) <= Math.abs(last.v) * 0.005;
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

  const days = Math.max(1, Math.round((last.t - ref.t) / DAY));
  const span = days < 14 ? `en ${plural(days, 'jour')}` : `en ${Math.round(days / 7)} semaines`;

  if (last.v <= 0 || ref.v <= 0) {
    if (!unit) return null;
    const delta = last.v - ref.v;
    if (Math.abs(delta) < 0.005) return { dir: 'flat', label: `Stable ${span}` };
    const gap = `${fmtNum(Math.abs(delta), 1)} ${unit} ${span}`;
    return delta > 0 ? { dir: 'up', label: `+${gap}` } : { dir: 'down', label: `−${gap}` };
  }

  const pct = ((last.v - ref.v) / ref.v) * 100;
  if (Math.abs(pct) < 1) return { dir: 'flat', label: `Stable ${span}` };
  const shown = fmtNum(Math.abs(pct), Math.abs(pct) < 10 ? 1 : 0);
  return pct > 0 ? { dir: 'up', label: `+${shown} % ${span}` } : { dir: 'down', label: `−${shown} % ${span}` };
}

// ---------- Bilan de séance ----------

export interface Delta {
  /** `new` : l'exercice n'avait jamais été réalisé. */
  dir: 'up' | 'down' | 'flat' | 'new';
  text: string;
}

const withSign = (d: number, text: string) => `${d > 0 ? '+' : '−'}${text}`;

/**
 * Cardio : à distance égale, le temps départage (moins, c'est mieux) ; sinon c'est la distance
 * qui compte. Sans distance notée des deux côtés, on compare les durées.
 */
function cardioDelta(curr: ExerciseSession, prev: ExerciseSession, unit: CardioUnit): Delta {
  const dt = curr.totalReps - prev.totalReps;
  if (curr.distance > 0 && prev.distance > 0) {
    const dd = Math.round((curr.distance - prev.distance) * 100) / 100;
    if (dd !== 0) return { dir: dd > 0 ? 'up' : 'down', text: withSign(dd, fmtDistance(Math.abs(dd), unit)) };
    if (dt !== 0) return { dir: dt < 0 ? 'up' : 'down', text: `${fmtEffort(Math.abs(dt))} de ${dt < 0 ? 'moins' : 'plus'}` };
    return { dir: 'flat', text: 'Identique' };
  }
  if (dt !== 0) return { dir: dt > 0 ? 'up' : 'down', text: withSign(dt, fmtEffort(Math.abs(dt))) };
  return { dir: 'flat', text: 'Identique' };
}

/**
 * Compare ce qui a été fait sur un exercice à la séance précédente du même exercice :
 * d'abord la charge la plus lourde, puis la meilleure série à cette charge, puis le total.
 */
export function sessionDelta(
  curr: ExerciseSession,
  prev: ExerciseSession | undefined,
  format: SetFormat = REPS_FORMAT,
): Delta {
  if (!prev) return { dir: 'new', text: 'Première fois' };
  if (format.unit) return cardioDelta(curr, prev, format.unit);
  const timed = format.timed;

  const dw = Math.round((curr.topWeight - prev.topWeight) * 100) / 100;
  if (dw !== 0) {
    const dir = dw > 0 ? 'up' : 'down';
    // Entre deux séances sans charge positive, l'écart est une aide en moins ou en plus.
    if (curr.topWeight <= 0 && prev.topWeight <= 0) {
      if (curr.topWeight === 0) return { dir, text: 'Sans aide' };
      return { dir, text: `${fmtKg(Math.abs(dw))} d’aide en ${dw > 0 ? 'moins' : 'plus'}` };
    }
    return { dir, text: withSign(dw, fmtKg(Math.abs(dw))) };
  }

  const qty = (d: number) => withSign(d, timed ? fmtSeconds(Math.abs(d)) : plural(Math.abs(d), 'rep'));
  const best = Math.max(...workReps(curr)) - Math.max(...workReps(prev));
  if (best !== 0) return { dir: best > 0 ? 'up' : 'down', text: qty(best) };
  const total = curr.totalReps - prev.totalReps;
  if (total !== 0) return { dir: total > 0 ? 'up' : 'down', text: `${qty(total)} au total` };
  return { dir: 'flat', text: 'Identique' };
}

export interface ReviewRow {
  exerciseId: ID;
  delta: Delta;
}

/** Bilan d'une séance enregistrée : une ligne par exercice, dans l'ordre de la séance. */
export function sessionReview(
  w: Workout,
  index: Map<ID, ExerciseHistory>,
  formatFor: (exerciseId: ID) => SetFormat = () => REPS_FORMAT,
): ReviewRow[] {
  const rows: ReviewRow[] = [];
  const seen = new Set<ID>();
  for (const entry of w.exercises) {
    if (seen.has(entry.exerciseId)) continue;
    seen.add(entry.exerciseId);
    const sessions = index.get(entry.exerciseId)?.sessions ?? [];
    const i = sessions.findIndex((s) => s.workoutId === w.id);
    if (i < 0) continue;
    const delta = sessionDelta(sessions[i], sessions[i - 1], formatFor(entry.exerciseId));
    rows.push({ exerciseId: entry.exerciseId, delta });
  }
  return rows;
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
  /** Exercices déjà réalisés dont le groupe n'a pas pu être déduit du nom (hors cardio). */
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
      // Un exercice cardio n'a pas de groupe à renseigner : on ne le réclame pas.
      if (!muscles.length && exercise.muscles === undefined && kindOf(exercise) !== 'cardio') unassigned.add(exercise);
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
