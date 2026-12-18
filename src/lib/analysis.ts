// Page « Analyse » : bilan de la semaine, tendance du poids, force rapportée au poids.
// Tout est calculé à partir de ce qui est déjà noté ; rien ici ne modifie les données.
import { addDays, fromIso, isoDate, norm } from './format';
import { cleanMeals, reachedSteps, runTotals, total } from './journal';
import { kindOf } from './kind';
import { historyIndex } from './stats';
import type { BodyWeight, DayLog, Exercise, ID, Workout } from './types';

// ---------- Semaines ----------

/** Lundi de la semaine qui contient `iso`. */
export function mondayOf(iso: string): string {
  return addDays(iso, -((fromIso(iso).getDay() + 6) % 7));
}

/** Jours écoulés entre deux dates AAAA-MM-JJ (positif si `to` est après `from`). */
export function daysBetween(from: string, to: string): number {
  return Math.round((fromIso(to).getTime() - fromIso(from).getTime()) / 86_400_000);
}

/** Nombre de jours portant chaque tag, du plus fréquent au moins fréquent. */
export function tagCounts(days: DayLog[]): { tag: string; days: number }[] {
  const counts = new Map<string, { tag: string; days: number }>();
  for (const day of days) {
    for (const tag of day.tags ?? []) {
      const key = norm(tag);
      const entry = counts.get(key);
      if (entry) entry.days += 1;
      else counts.set(key, { tag, days: 1 });
    }
  }
  return [...counts.values()].sort((a, b) => b.days - a.days || a.tag.localeCompare(b.tag, 'fr'));
}

const average = (values: number[]): number | null =>
  values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;

export interface WeekReview {
  /** Lundi et dimanche de la semaine. */
  from: string;
  to: string;
  /** Jours de la semaine déjà commencés : 7 pour une semaine passée, moins pour celle en cours. */
  elapsed: number;
  sessions: number;
  /** Jours aux deux repas propres. */
  cleanDays: number;
  /** Jours à 10 000 pas ou plus. */
  stepDays: number;
  /** Moyenne des pesées de la semaine, `null` s'il n'y en a pas. */
  weight: number | null;
  weighIns: number;
  pushups: number;
  ropeSeconds: number;
  runSeconds: number;
  runKm: number;
  tags: { tag: string; days: number }[];
}

export interface Logs {
  days: DayLog[];
  workouts: Workout[];
  bodyweights: BodyWeight[];
}

/** Ce qui s'est passé pendant la semaine commençant le lundi `monday`. */
export function weekReview({ days, workouts, bodyweights }: Logs, monday: string, today: string): WeekReview {
  const from = monday;
  const to = addDays(monday, 6);
  const within = (date: string) => date >= from && date <= to;
  const logs = days.filter((d) => within(d.date));
  const weights = bodyweights.filter((b) => within(b.date)).map((b) => b.weight);
  const runs = runTotals(logs.flatMap((d) => d.runs ?? []));
  return {
    from,
    to,
    elapsed: Math.min(7, Math.max(0, daysBetween(from, today) + 1)),
    sessions: workouts.filter((w) => within(isoDate(new Date(w.startedAt)))).length,
    cleanDays: logs.filter(cleanMeals).length,
    stepDays: logs.filter(reachedSteps).length,
    weight: average(weights),
    weighIns: weights.length,
    pushups: total(logs.flatMap((d) => d.pushups ?? [])),
    ropeSeconds: total(logs.flatMap((d) => d.rope ?? [])),
    runSeconds: runs.seconds,
    runKm: runs.km,
    tags: tagCounts(logs),
  };
}

/** Lundi de la plus ancienne semaine où quelque chose est noté, ou `null` si rien ne l'est. */
export function firstWeek({ days, workouts, bodyweights }: Logs): string | null {
  const dates = [days[0]?.date, bodyweights[0]?.date, workouts[0] && isoDate(new Date(workouts[0].startedAt))].filter(
    (d): d is string => !!d,
  );
  return dates.length ? mondayOf(dates.sort()[0]) : null;
}

// ---------- Poids ----------

/** Fenêtre de lissage : une semaine gomme les variations d'un jour à l'autre (eau, repas, sel). */
export const SMOOTH_DAYS = 7;
/** Le rythme se mesure sur les 4 dernières semaines de pesées. */
const PACE_DAYS = 28;
/** Au-delà, la dernière pesée est trop ancienne pour parler de rythme actuel. */
const STALE_DAYS = 14;
/** En dessous de 50 g par semaine, on ne parle plus d'un rythme. */
const MIN_PACE = 0.05;

/** À chaque pesée, la moyenne des pesées des 7 derniers jours (elle comprise). `entries` : dates croissantes. */
export function smoothWeights(entries: BodyWeight[]): { date: string; weight: number }[] {
  return entries.map((entry, i) => {
    const min = addDays(entry.date, -(SMOOTH_DAYS - 1));
    let sum = 0;
    let n = 0;
    for (let j = i; j >= 0 && entries[j].date >= min; j--) {
      sum += entries[j].weight;
      n += 1;
    }
    return { date: entry.date, weight: sum / n };
  });
}

export interface WeightPace {
  /** Poids lissé du moment : moyenne des pesées des 7 derniers jours. */
  current: number;
  /** Kilos par semaine, négatif quand le poids baisse. `null` : pas assez de pesées récentes. */
  perWeek: number | null;
  /** Jours couverts par le calcul du rythme. */
  spanDays: number;
}

/**
 * Rythme actuel : pente de la droite qui passe au plus près des pesées des 4 dernières semaines.
 * Il faut au moins 3 pesées étalées sur 6 jours, et une pesée de moins de 2 semaines.
 */
export function weightPace(entries: BodyWeight[], today: string): WeightPace | null {
  if (!entries.length) return null;
  const last = entries[entries.length - 1];
  const smooth = smoothWeights(entries);
  const current = smooth[smooth.length - 1].weight;

  const min = addDays(last.date, -(PACE_DAYS - 1));
  const recent = entries.filter((e) => e.date >= min);
  const spanDays = daysBetween(recent[0].date, last.date);
  if (recent.length < 3 || spanDays < 6 || daysBetween(last.date, today) > STALE_DAYS) {
    return { current, perWeek: null, spanDays };
  }

  const xs = recent.map((e) => daysBetween(recent[0].date, e.date));
  const mx = average(xs)!;
  const my = average(recent.map((e) => e.weight))!;
  let num = 0;
  let den = 0;
  recent.forEach((e, i) => {
    num += (xs[i] - mx) * (e.weight - my);
    den += (xs[i] - mx) ** 2;
  });
  return { current, perWeek: den > 0 ? (num / den) * 7 : null, spanDays };
}

export type GoalStatus =
  /** Pas assez de pesées pour estimer quoi que ce soit. */
  | { kind: 'unknown' }
  | { kind: 'reached' }
  /** Date estimée à ce rythme. */
  | { kind: 'eta'; date: string; weeks: number }
  /** Le poids évolue dans l'autre sens. */
  | { kind: 'away' }
  /** Rythme trop faible pour donner une date (plus de 2 ans). */
  | { kind: 'slow' };

/**
 * Où en est l'objectif. Le sens (perdre ou prendre) vient de la toute première pesée :
 * partir de 85 kg pour viser 78, c'est un objectif de perte, atteint à 78 ou moins.
 */
export function goalStatus(entries: BodyWeight[], pace: WeightPace | null, goal: number, today: string): GoalStatus {
  if (!pace || !entries.length) return { kind: 'unknown' };
  const losing = entries[0].weight >= goal;
  if (losing ? pace.current <= goal : pace.current >= goal) return { kind: 'reached' };
  if (pace.perWeek === null) return { kind: 'unknown' };
  if (Math.abs(pace.perWeek) < MIN_PACE) return { kind: 'slow' };
  const weeks = (goal - pace.current) / pace.perWeek;
  if (weeks < 0) return { kind: 'away' };
  if (weeks > 104) return { kind: 'slow' };
  return { kind: 'eta', date: addDays(today, Math.round(weeks * 7)), weeks };
}

// ---------- Force rapportée au poids ----------

/** Poids du corps à une date : la dernière pesée faite ce jour-là ou avant, sinon la première qui suit. */
export function weightAt(entries: BodyWeight[], date: string): number | null {
  let found: number | null = null;
  for (const e of entries) {
    if (e.date > date) return found ?? e.weight;
    found = e.weight;
  }
  return found;
}

export interface StrengthRow {
  exerciseId: ID;
  name: string;
  /** Un point par séance : 1RM estimé ÷ poids du corps à ce moment-là. */
  points: { t: number; v: number }[];
  /** Dernière séance : 1RM estimé, poids du corps retenu, et leur rapport. */
  e1rm: number;
  bodyweight: number;
  ratio: number;
}

/**
 * Les exercices avec charge les plus pratiqués, et pour chacun le 1RM estimé rapporté au poids du
 * corps, séance après séance. Tant que ce rapport tient pendant que le poids baisse, la force est gardée.
 */
export function strengthRatios(workouts: Workout[], exercises: Exercise[], bodyweights: BodyWeight[], limit = 4): StrengthRow[] {
  if (!bodyweights.length) return [];
  const index = historyIndex(workouts);
  const rows: (StrengthRow & { last: number })[] = [];
  for (const exercise of exercises) {
    if (kindOf(exercise) !== 'reps') continue;
    const sessions = (index.get(exercise.id)?.sessions ?? []).filter((s) => s.bestE1rm > 0);
    if (!sessions.length) continue;
    const points: { t: number; v: number }[] = [];
    let bodyweight = 0;
    for (const s of sessions) {
      bodyweight = weightAt(bodyweights, isoDate(new Date(s.date))) ?? bodyweight;
      if (bodyweight > 0) points.push({ t: s.date, v: s.bestE1rm / bodyweight });
    }
    if (!points.length) continue;
    const latest = sessions[sessions.length - 1];
    rows.push({
      exerciseId: exercise.id,
      name: exercise.name,
      points,
      e1rm: latest.bestE1rm,
      bodyweight,
      ratio: points[points.length - 1].v,
      last: latest.date,
    });
  }
  return rows
    .sort((a, b) => b.points.length - a.points.length || b.last - a.last)
    .slice(0, limit)
    .map(({ last: _last, ...row }) => row);
}
