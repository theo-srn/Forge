// Journal quotidien : repas, pas et activités hors séance.
// Chaque objectif se lit en niveau (vert, orange, rouge) ; un jour où tout est vert est un « jour vert ».
import { addDays, isoDate } from './format';
import type { DayLog, Level, MealRating, RunEntry, StepsLevel } from './types';

export const MEALS: { value: MealRating; label: string; level: Level }[] = [
  { value: 'clean', label: 'Propre', level: 'good' },
  { value: 'medium', label: 'Moyen', level: 'mid' },
  { value: 'cheat', label: 'Cheat', level: 'bad' },
];

export const STEPS: { value: StepsLevel; label: string; level: Level }[] = [
  { value: 5, label: '5K', level: 'mid' },
  { value: 10, label: '10K', level: 'good' },
  { value: 15, label: '15K', level: 'good' },
  { value: 20, label: '20K+', level: 'good' },
];

const MEAL_BY_VALUE = new Map(MEALS.map((m) => [m.value, m]));
const STEPS_BY_VALUE = new Map(STEPS.map((s) => [s.value, s]));

export const isMeal = (v: unknown): v is MealRating => MEAL_BY_VALUE.has(v as MealRating);
export const isSteps = (v: unknown): v is StepsLevel => STEPS_BY_VALUE.has(v as StepsLevel);

export const mealLabel = (m: MealRating): string => MEAL_BY_VALUE.get(m)?.label ?? m;
export const stepsLabel = (s: StepsLevel): string => STEPS_BY_VALUE.get(s)?.label ?? String(s);

export const mealLevel = (m: MealRating | undefined): Level | null => (m ? (MEAL_BY_VALUE.get(m)?.level ?? null) : null);

/**
 * Niveau des pas : vert à partir de 10 000, orange à 5 000. Sans palier coché, la journée est
 * rouge si elle compte (`counted`), et sans couleur sinon.
 */
export function stepsLevel(steps: StepsLevel | undefined, counted: boolean): Level | null {
  if (steps) return STEPS_BY_VALUE.get(steps)?.level ?? null;
  return counted ? 'bad' : null;
}

/** Retire ce qui est vide. Renvoie `null` quand il ne reste rien à conserver pour ce jour. */
export function cleanDay(day: DayLog): DayLog | null {
  const out: DayLog = { id: day.date, date: day.date };
  if (day.lunch) out.lunch = day.lunch;
  if (day.dinner) out.dinner = day.dinner;
  if (day.steps) out.steps = day.steps;
  if (day.pushups?.length) out.pushups = day.pushups;
  if (day.rope?.length) out.rope = day.rope;
  if (day.runs?.length) out.runs = day.runs;
  return Object.keys(out).length > 2 ? out : null;
}

/** Pompes, corde ou course notées ce jour-là. */
export const hasActivity = (day: DayLog | undefined): boolean =>
  !!day && !!(day.pushups?.length || day.rope?.length || day.runs?.length);

export const total = (values: number[] | undefined): number => (values ?? []).reduce((a, b) => a + b, 0);

export function runTotals(runs: RunEntry[] | undefined): { seconds: number; km: number } {
  let seconds = 0;
  let km = 0;
  for (const r of runs ?? []) {
    seconds += r.seconds;
    km += r.km ?? 0;
  }
  return { seconds, km: Math.round(km * 100) / 100 };
}

// ---------- Calendrier ----------

export interface DayMarks {
  lunch: Level | null;
  dinner: Level | null;
  steps: Level | null;
}

/**
 * Couleurs d'un jour dans le calendrier. Les pas non cochés comptent comme « moins de 5 000 »
 * à partir du premier jour noté dans le journal et jusqu'à la veille : la journée en cours
 * n'est pas jugée avant d'être finie.
 */
export function dayMarks(day: DayLog | undefined, date: string, firstDate: string | null, today: string): DayMarks {
  const counted = firstDate !== null && date >= firstDate && date < today;
  return { lunch: mealLevel(day?.lunch), dinner: mealLevel(day?.dinner), steps: stepsLevel(day?.steps, counted) };
}

/** "midi propre, soir non noté, 10K pas" : la lecture en clair d'une case du calendrier. */
export function describeDay(day: DayLog | undefined, marks: DayMarks): string {
  const meal = (m: MealRating | undefined) => (m ? mealLabel(m).toLowerCase() : 'non noté');
  const steps = day?.steps ? `${stepsLabel(day.steps)} pas` : marks.steps === 'bad' ? 'moins de 5K pas' : 'pas non notés';
  return `midi ${meal(day?.lunch)}, soir ${meal(day?.dinner)}, ${steps}`;
}

/** Cases d'un mois, semaine commençant le lundi : des `null` avant le 1er, puis une date par jour. */
export function monthCells(year: number, month: number): (string | null)[] {
  const first = new Date(year, month, 1, 12);
  const lead = (first.getDay() + 6) % 7;
  const count = new Date(year, month + 1, 0, 12).getDate();
  const cells: (string | null)[] = Array.from({ length: lead }, () => null);
  for (let d = 1; d <= count; d++) cells.push(isoDate(new Date(year, month, d, 12)));
  return cells;
}

// ---------- Jours verts ----------

/** Jour vert : midi et soir propres, et au moins 10 000 pas. */
export const isGreenDay = (day: DayLog | undefined): boolean =>
  !!day && day.lunch === 'clean' && day.dinner === 'clean' && (day.steps ?? 0) >= 10;

export interface Streaks {
  /** Jours verts d'affilée jusqu'à aujourd'hui (ou jusqu'à hier, tant que la journée n'est pas verte). */
  current: number;
  /** Plus longue série de jours verts. */
  best: number;
}

export function greenStreaks(days: DayLog[], today: string): Streaks {
  const green = days.filter(isGreenDay).map((d) => d.date).sort();
  const set = new Set(green);

  let best = 0;
  let run = 0;
  let prev: string | null = null;
  for (const date of green) {
    run = prev !== null && addDays(prev, 1) === date ? run + 1 : 1;
    best = Math.max(best, run);
    prev = date;
  }

  let cursor = set.has(today) ? today : addDays(today, -1);
  let current = 0;
  while (set.has(cursor)) {
    current += 1;
    cursor = addDays(cursor, -1);
  }
  return { current, best };
}

export interface MonthSummary {
  /** Jours verts du mois. */
  green: number;
  /** Jours du mois où quelque chose est noté. */
  logged: number;
}

export function monthSummary(days: DayLog[], year: number, month: number): MonthSummary {
  const prefix = `${year}-${String(month + 1).padStart(2, '0')}-`;
  const inMonth = days.filter((d) => d.date.startsWith(prefix));
  return { green: inMonth.filter(isGreenDay).length, logged: inMonth.length };
}
