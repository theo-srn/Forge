import { describe, expect, it } from 'vitest';
import { backupReminder, parseBackup } from './backup';
import { builtinId, CATALOG, groupExercises, groupOf, isBuiltin, missingBuiltins, withBuiltins } from './catalog';
import {
  daysBetween,
  firstWeek,
  goalStatus,
  mondayOf,
  smoothWeights,
  strengthRatios,
  tagCounts,
  weekReview,
  weightAt,
  weightPace,
} from './analysis';
import {
  addDays,
  cardioFormat,
  describeSet,
  fmtClock,
  fmtDelta,
  fmtDistance,
  fmtDuration,
  fmtDurationInput,
  fmtEffort,
  fmtLoad,
  fmtSeconds,
  fmtSigned,
  fmtSpeed,
  fromIso,
  norm,
  parseDuration,
  parseNum,
  REPS_FORMAT,
  type SetFormat,
  shortSet,
  speedOf,
  TIMED_FORMAT,
} from './format';
import {
  muscleTimeline,
  nextTarget,
  recovery,
  sessionDelta,
  sessionReview,
  trend,
  weeklyAverage,
  weeklyCounts,
  weekStart,
} from './insights';
import {
  cleanDay,
  cleanTag,
  cleanTags,
  dayMarks,
  describeDay,
  describeSteps,
  hasActivity,
  mealStreaks,
  monthCells,
  monthSummary,
  runTotals,
  stepsLevel,
  stepStreaks,
  tagChoices,
  TAG_PRESETS,
} from './journal';
import { formatOf, guessKind, guessUnit, kindOf } from './kind';
import { guessMuscles, musclesOf } from './muscles';
import { recentExercises, searchExercises } from './search';
import { epley, historyIndex, liveFlags, prLabel, summarize, workoutFlags } from './stats';
import { decodeMirror, encodeMirror, looksEmpty, mirrorWeight } from './mirror';
import type { AppState, BodyWeight, DayLog, Exercise, ExerciseKind, Feel, Workout, WorkoutSet } from './types';
import {
  addSet,
  buildEntry,
  countLoadedSets,
  finalize,
  GOAL_GRACE,
  insertSet,
  patchSet,
  pendingSets,
  removeSet,
  resolveEnd,
  retypePending,
  timerResult,
  weightsAsAid,
} from './workout';

let n = 0;
const set = (weight: number | null, reps: number | null, done = true, doneAt?: number): WorkoutSet => ({
  id: `s${++n}`,
  weight,
  reps,
  done,
  ...(doneAt ? { doneAt } : {}),
});

/** Série validée dont le ressenti a été noté. */
const felt = (weight: number | null, reps: number, feel: Feel): WorkoutSet => ({ ...set(weight, reps), feel });

/** Série cardio : une durée en secondes et, si elle est notée, une distance. */
const cardio = (distance: number | null, seconds: number, done = true): WorkoutSet => ({
  ...set(null, seconds, done),
  ...(distance ? { distance } : {}),
});

const DAY = 86_400_000;
const workout = (day: number, exerciseId: string, sets: WorkoutSet[]): Workout => ({
  id: `w${day}`,
  name: '',
  startedAt: day * DAY,
  endedAt: day * DAY + 3_600_000,
  exercises: [{ id: `e${day}`, exerciseId, sets }],
});

describe('format', () => {
  it('lit la virgule comme le point', () => {
    expect(parseNum('62,5')).toBe(62.5);
    expect(parseNum('62.5')).toBe(62.5);
    expect(parseNum('62,')).toBe(62);
    expect(parseNum('')).toBeNull();
    expect(parseNum(',')).toBeNull();
  });

  it('formate les chronos et les durées', () => {
    expect(fmtClock(95)).toBe('1:35');
    expect(fmtClock(3725)).toBe('1:02:05');
    expect(fmtClock(-4)).toBe('0:00');
    expect(fmtDuration(42 * 60_000)).toBe('42 min');
    expect(fmtDuration(65 * 60_000)).toBe('1 h 05');
  });

  it('normalise les noms sans accents ni casse', () => {
    expect(norm('  Développé   Couché ')).toBe('developpe couche');
  });

  it('écrit une aide comme une charge négative', () => {
    expect(fmtSigned(-20)).toBe('−20');
    expect(fmtSigned(20)).toBe('20');
    expect(fmtLoad(-12.5)).toBe('−12,5 kg');
  });

  it('décrit une série selon sa charge et son type', () => {
    expect(describeSet(60, 10)).toBe('60 kg × 10');
    expect(describeSet(-20, 8)).toBe('−20 kg × 8');
    expect(describeSet(null, 12)).toBe('12 reps');
    expect(describeSet(null, 45, TIMED_FORMAT)).toBe('45 s');
    expect(describeSet(10, 90, TIMED_FORMAT)).toBe('10 kg × 1:30');
    expect(shortSet(-20, 8)).toBe('−20 × 8');
    expect(shortSet(0, 10)).toBe('10 reps');
    expect(shortSet(0, 45, TIMED_FORMAT)).toBe('45 s');
    expect(fmtSeconds(59)).toBe('59 s');
    expect(fmtSeconds(60)).toBe('1:00');
  });

  it('écrit les durées, distances et vitesses du cardio', () => {
    expect(fmtEffort(45)).toBe('45 s');
    expect(fmtEffort(600)).toBe('10 min');
    expect(fmtEffort(462)).toBe('7:42');
    expect(fmtEffort(3900)).toBe('1 h 05');
    expect(fmtEffort(3912)).toBe('1:05:12');
    expect(fmtDistance(2.8, 'km')).toBe('2,8 km');
    expect(fmtDistance(2000, 'm')).toMatch(/^2\s000 m$/);
    expect(fmtDistance(1, 'floors')).toBe('1 étage');
    expect(fmtDistance(45, 'floors')).toBe('45 étages');
    expect(fmtSpeed(speedOf(2.8, 600, 'km'), 'km')).toBe('16,8 km/h');
    expect(fmtSpeed(speedOf(2000, 480, 'm'), 'm')).toBe('15 km/h');
    expect(fmtSpeed(speedOf(45, 600, 'floors'), 'floors')).toBe('4,5 étages/min');
    expect(fmtSpeed(4.5, 'floors', true)).toBe('4,5 ét./min');
    expect(speedOf(3, 0, 'km')).toBe(0);
    expect(describeSet(null, 600, cardioFormat('km'), 2.8)).toBe('2,8 km en 10 min');
    expect(describeSet(null, 600, cardioFormat('km'))).toBe('10 min');
    expect(shortSet(0, 462, cardioFormat('floors'), 30)).toBe('30 étages · 7:42');
  });

  it('lit une durée saisie en minutes, avec ou sans secondes', () => {
    expect(parseDuration('10')).toBe(600);
    expect(parseDuration('7:42')).toBe(462);
    expect(parseDuration('7,42')).toBe(462);
    expect(parseDuration('7.5')).toBe(425);
    expect(parseDuration('7:')).toBe(420);
    expect(parseDuration(':30')).toBe(30);
    expect(parseDuration('')).toBeNull();
    expect(parseDuration('0')).toBeNull();
    expect(parseDuration('abc')).toBeNull();
    expect(fmtDurationInput(600)).toBe('10');
    expect(fmtDurationInput(462)).toBe('7:42');
    expect(fmtDurationInput(425)).toBe('7:05');
    expect(fmtDurationInput(null)).toBe('');
  });
});

describe('records', () => {
  it('estime le 1RM (Epley)', () => {
    expect(epley(100, 1)).toBe(100);
    expect(epley(60, 10)).toBeCloseTo(80);
    expect(epley(0, 10)).toBe(0);
  });

  it('ne signale aucun record lors de la toute première séance', () => {
    const index = historyIndex([workout(1, 'bench', [set(40, 10), set(50, 8), set(60, 6)])]);
    expect(index.get('bench')!.sessions[0].sets.every((s) => s.pr === null)).toBe(true);
  });

  it('distingue record de charge et record de 1RM estimé', () => {
    const workouts = [
      workout(1, 'bench', [set(60, 8)]),
      workout(2, 'bench', [set(60, 10), set(62.5, 8), set(62.5, 8)]),
    ];
    const hist = historyIndex(workouts).get('bench')!;
    expect(hist.sessions[1].sets.map((s) => s.pr)).toEqual(['e1rm', 'weight', null]);
    expect(hist.bests.weight).toBe(62.5);
    expect(hist.bests.weightReps).toBe(8);
    expect(hist.bests.weightDate).toBe(2 * DAY);
    expect(workoutFlags(workouts[1], historyIndex(workouts)).size).toBe(2);
  });

  it('suit les répétitions pour un exercice au poids du corps', () => {
    const workouts = [workout(1, 'pullup', [set(null, 8)]), workout(2, 'pullup', [set(null, 10), set(null, 9)])];
    const hist = historyIndex(workouts).get('pullup')!;
    expect(hist.sessions[1].sets.map((s) => s.pr)).toEqual(['reps', null]);
    expect(hist.bests.reps).toBe(10);
    expect(hist.bests.weight).toBe(0);
  });

  it('ignore les séries non validées ou sans répétitions', () => {
    const w = workout(1, 'bench', [set(60, 10), set(60, 10, false), set(60, null)]);
    expect(historyIndex([w]).get('bench')!.sessions[0].sets).toHaveLength(1);
    expect(summarize(w)).toEqual({ exercises: 1, sets: 1, reps: 10, volume: 600 });
  });

  it('signale les records de la séance en cours par rapport à l’historique', () => {
    const past = [workout(1, 'bench', [set(60, 8)])];
    const hist = historyIndex(past).get('bench');
    const entry = { id: 'live', exerciseId: 'bench', sets: [set(60, 8), set(65, 5), set(70, 3, false)] };
    const flags = liveFlags(entry, hist);
    expect(flags.get(entry.sets[0].id)).toBeUndefined();
    expect(flags.get(entry.sets[1].id)).toBe('weight');
    expect(flags.has(entry.sets[2].id)).toBe(false);
    expect(liveFlags(entry, undefined).size).toBe(0);
  });

  it('compte une aide réduite, puis le poids du corps, puis le lest comme des records de charge', () => {
    const workouts = [
      workout(1, 'pullup', [set(-20, 8)]),
      workout(2, 'pullup', [set(-20, 9), set(-15, 6), set(-20, 9)]),
      workout(3, 'pullup', [set(null, 3)]),
      workout(4, 'pullup', [set(5, 3)]),
    ];
    const hist = historyIndex(workouts).get('pullup')!;
    expect(hist.sessions[1].sets.map((s) => s.pr)).toEqual(['reps', 'weight', null]);
    expect(hist.sessions[1].topWeight).toBe(-15);
    expect(hist.sessions[2].sets.map((s) => s.pr)).toEqual(['weight']);
    expect(hist.sessions[3].sets.map((s) => s.pr)).toEqual(['weight']);
    expect(hist.bests.weight).toBe(5);
    expect(hist.bests.weightDate).toBe(4 * DAY);
  });

  it('retient l’aide la plus faible et ses répétitions', () => {
    const workouts = [workout(1, 'dips', [set(-30, 10), set(-25, 6)]), workout(2, 'dips', [set(-25, 8), set(-30, 12)])];
    const { bests, sessions } = historyIndex(workouts).get('dips')!;
    expect(bests.weight).toBe(-25);
    expect(bests.weightReps).toBe(8);
    expect(bests.e1rm).toBe(0);
    expect(sessions[1].sets.map((s) => s.pr)).toEqual(['reps', null]);
  });

  it('ne compte pas l’aide dans le volume', () => {
    const w = workout(1, 'pullup', [set(-20, 8), set(10, 5)]);
    expect(summarize(w).volume).toBe(50);
    expect(historyIndex([w]).get('pullup')!.sessions[0].volume).toBe(50);
  });

  it('suit la durée d’un exercice chronométré', () => {
    const workouts = [workout(1, 'plank', [set(null, 45)]), workout(2, 'plank', [set(null, 50), set(null, 40)])];
    const live = { id: 'live', exerciseId: 'plank', sets: [set(null, 50), set(null, 55)] };
    expect(historyIndex(workouts).get('plank')!.sessions[1].sets.map((s) => s.pr)).toEqual(['reps', null]);
    expect([...liveFlags(live, historyIndex(workouts).get('plank')).values()]).toEqual(['reps']);
  });

  it('nomme le record selon la charge et le type', () => {
    expect(prLabel('weight', 62.5)).toBe('Record de charge');
    expect(prLabel('weight', -15)).toBe('Record : aide réduite');
    expect(prLabel('weight', 0)).toBe('Record : sans aide');
    expect(prLabel('reps', -20)).toBe('Record de répétitions');
    expect(prLabel('e1rm', 60)).toBe('Record de 1RM estimé');
    expect(prLabel('reps', 0, TIMED_FORMAT)).toBe('Record de durée');
    expect(prLabel('e1rm', 10, TIMED_FORMAT)).toBe('Record de durée');
    expect(prLabel('distance', 0, cardioFormat('km'))).toBe('Record de distance');
    expect(prLabel('distance', 0, cardioFormat('floors'))).toBe('Record d’étages');
    expect(prLabel('reps', 0, cardioFormat('km'))).toBe('Record de durée');
  });

  it('suit la distance et la durée d’un exercice cardio', () => {
    const workouts = [
      workout(1, 'bike', [cardio(2.8, 600)]),
      workout(2, 'bike', [cardio(3, 600), cardio(2.5, 900)]),
      workout(3, 'bike', [cardio(null, 1200)]),
    ];
    const hist = historyIndex(workouts).get('bike')!;
    expect(hist.sessions[1].sets.map((s) => s.pr)).toEqual(['distance', 'reps']);
    expect(hist.sessions[1].distance).toBe(5.5);
    expect(hist.sessions[1].distanceSeconds).toBe(1500);
    expect(hist.sessions[2].sets.map((s) => s.pr)).toEqual(['reps']);
    expect(hist.sessions[2].distance).toBe(0);
    expect(hist.bests.distance).toBe(3);
    expect(hist.bests.distanceDate).toBe(2 * DAY);
    expect(hist.bests.reps).toBe(1200);
    expect(summarize(workouts[1]).volume).toBe(0);

    const live = { id: 'live', exerciseId: 'bike', sets: [cardio(3.2, 600), cardio(3.1, 600)] };
    expect([...liveFlags(live, hist).values()]).toEqual(['distance']);
  });

  it('ne compte pas comme un record la première distance notée', () => {
    const workouts = [workout(1, 'bike', [cardio(null, 600)]), workout(2, 'bike', [cardio(2.8, 600)])];
    expect(historyIndex(workouts).get('bike')!.sessions[1].sets[0].pr).toBeNull();
  });
});

describe('type de séries', () => {
  const ex = (name: string, kind?: ExerciseKind): Exercise => ({ id: 'a', name, createdAt: 0, ...(kind ? { kind } : {}) });

  it('propose un type d’après le nom', () => {
    expect(guessKind('Tractions assistées')).toBe('assisted');
    expect(guessKind('Dips ASSISTÉS')).toBe('assisted');
    expect(guessKind('Gainage latéral')).toBe('timed');
    expect(guessKind('Planche')).toBe('timed');
    expect(guessKind('Squat')).toBe('reps');
    expect(guessKind('Relevé de jambes en suspension')).toBe('reps');
  });

  it('ne rend jamais assisté un exercice existant sans choix explicite', () => {
    expect(kindOf(ex('Tractions assistées'))).toBe('reps');
    expect(kindOf(ex('Tractions assistées', 'assisted'))).toBe('assisted');
    expect(kindOf(ex('Gainage'))).toBe('timed');
    expect(kindOf(ex('Gainage', 'reps'))).toBe('reps');
    expect(kindOf(undefined)).toBe('reps');
  });

  it('reconnaît les machines de cardio et ce qu’elles comptent', () => {
    for (const name of ['Vélo', 'Vélo elliptique', 'Tapis de course', 'Marche inclinée', 'Rameur', 'SkiErg', 'Machine à escalier', 'Assault bike']) {
      expect(guessKind(name), name).toBe('cardio');
    }
    // Un nom qui désigne un muscle ou un porté reste en reps.
    for (const name of ['Crunch au tapis', 'Marche du fermier', 'Fentes marchées', 'Rowing barre']) {
      expect(guessKind(name), name).toBe('reps');
    }
    expect(guessUnit('Machine à escalier')).toBe('floors');
    expect(guessUnit('Rameur')).toBe('m');
    expect(guessUnit('SkiErg')).toBe('m');
    expect(guessUnit('Tapis de course')).toBe('km');
  });

  it('lit les séries selon le type et l’unité de l’exercice', () => {
    expect(kindOf(ex('Vélo'))).toBe('cardio');
    expect(kindOf(ex('Vélo', 'reps'))).toBe('reps');
    expect(formatOf(ex('Vélo'))).toEqual({ timed: true, unit: 'km' });
    expect(formatOf({ ...ex('Vélo'), unit: 'floors' })).toEqual({ timed: true, unit: 'floors' });
    expect(formatOf(ex('Circuit', 'cardio'))).toEqual({ timed: true, unit: 'km' });
    expect(formatOf(ex('Gainage'))).toEqual(TIMED_FORMAT);
    expect(formatOf(ex('Squat'))).toEqual(REPS_FORMAT);
    expect(formatOf(undefined)).toEqual(REPS_FORMAT);
  });
});

describe('séance', () => {
  it('pré-remplit un exercice avec les séries de la dernière fois', () => {
    const workouts = [workout(1, 'bench', [set(50, 10)]), workout(2, 'bench', [set(60, 10), set(60, 8)])];
    const entry = buildEntry('bench', historyIndex(workouts).get('bench'));
    expect(entry.sets.map((s) => [s.weight, s.reps, s.done])).toEqual([
      [60, 10, false],
      [60, 8, false],
    ]);
  });

  it('démarre avec une série vide pour un exercice jamais réalisé', () => {
    const entry = buildEntry('new', undefined);
    expect(entry.sets).toHaveLength(1);
    expect(entry.sets[0]).toMatchObject({ weight: null, reps: null, done: false });
  });

  it('propage un changement de charge aux séries suivantes identiques et non validées', () => {
    const sets = [set(60, 10, false), set(60, 10, false), set(50, 12, false), set(60, 8, true)];
    const w = workout(1, 'bench', sets);
    const next = patchSet(w, 'e1', sets[0].id, { weight: 62.5 });
    expect(next.exercises[0].sets.map((s) => s.weight)).toEqual([62.5, 62.5, 50, 60]);
  });

  it('ne propage pas la correction d’une série déjà validée', () => {
    const sets = [set(60, 10, true), set(60, 10, false)];
    const w = workout(1, 'bench', sets);
    const next = patchSet(w, 'e1', sets[0].id, { weight: 65 });
    expect(next.exercises[0].sets.map((s) => s.weight)).toEqual([65, 60]);
  });

  it('ajoute une série qui reprend la précédente', () => {
    const w = addSet(workout(1, 'bench', [set(60, 10)]), 'e1');
    expect(w.exercises[0].sets[1]).toMatchObject({ weight: 60, reps: 10, done: false });
  });

  it('n’enregistre que les séries validées, sauf demande contraire', () => {
    const w: Workout = { ...workout(1, 'bench', [set(60, 10), set(60, 8, false), set(60, null, false)]), endedAt: null };
    expect(pendingSets(w)).toBe(1);
    expect(finalize(w, false, DAY + 1000)!.exercises[0].sets).toHaveLength(1);
    const all = finalize(w, true, DAY + 1000)!;
    expect(all.exercises[0].sets).toHaveLength(2);
    expect(all.exercises[0].sets.every((s) => s.done)).toBe(true);
    expect(all.endedAt).toBe(DAY + 1000);
  });

  it('renvoie null quand rien n’a été fait', () => {
    const w: Workout = { ...workout(1, 'bench', [set(60, 10, false)]), endedAt: null };
    expect(finalize(w, false, DAY)).toBeNull();
  });

  it('ne reprend que les aides pour un exercice assisté, que les charges sinon', () => {
    const assisted = historyIndex([workout(1, 'pullup', [set(-20, 8), set(-20, 6)])]).get('pullup');
    expect(buildEntry('pullup', assisted, 'assisted').sets.map((s) => [s.weight, s.reps])).toEqual([
      [-20, 8],
      [-20, 6],
    ]);
    expect(buildEntry('pullup', assisted, 'reps').sets.map((s) => [s.weight, s.reps])).toEqual([
      [null, 8],
      [null, 6],
    ]);
    const loaded = historyIndex([workout(1, 'bench', [set(60, 10)])]).get('bench');
    expect(buildEntry('bench', loaded, 'assisted').sets[0].weight).toBeNull();
    expect(buildEntry('bench', loaded).sets[0].weight).toBe(60);
  });

  it('enregistre les aides et retire les chronos de série', () => {
    const running: WorkoutSet = { ...set(-20, 8), timerAt: 123 };
    const w: Workout = { ...workout(1, 'pullup', [running, set(0, 5)]), endedAt: null };
    const saved = finalize(w, false, DAY + 1000)!.exercises[0].sets;
    expect(saved[0].weight).toBe(-20);
    expect('timerAt' in saved[0]).toBe(false);
    expect(saved[1].weight).toBeNull();
  });

  it('compte comme une aide les charges déjà saisies d’un exercice', () => {
    const w: Workout = {
      ...workout(1, 'pullup', [set(20, 8), set(null, 5), set(-10, 6)]),
      exercises: [
        { id: 'a', exerciseId: 'pullup', sets: [set(20, 8), set(null, 5), set(-10, 6)] },
        { id: 'b', exerciseId: 'bench', sets: [set(60, 10)] },
      ],
    };
    expect(countLoadedSets([w], 'pullup')).toBe(1);
    const next = weightsAsAid(w, 'pullup');
    expect(next.exercises[0].sets.map((s) => s.weight)).toEqual([-20, null, -10]);
    expect(next.exercises[1]).toBe(w.exercises[1]);
    expect(countLoadedSets([next], 'pullup')).toBe(0);
    // Rien à convertir : la séance est renvoyée telle quelle.
    expect(weightsAsAid(next, 'pullup')).toBe(next);
  });

  it('pré-remplit un exercice cardio avec la durée et la distance, sans charge', () => {
    const hist = historyIndex([workout(1, 'bike', [cardio(2.8, 600), cardio(null, 300)])]).get('bike');
    const entry = buildEntry('bike', hist, 'cardio');
    expect(entry.sets.map((s) => [s.weight, s.reps, s.distance])).toEqual([
      [null, 600, 2.8],
      [null, 300, undefined],
    ]);
    expect('distance' in entry.sets[1]).toBe(false);
    // Hors cardio, la distance n'est pas reprise.
    expect('distance' in buildEntry('bike', hist, 'timed').sets[0]).toBe(false);

    const more = addSet(workout(2, 'bike', [cardio(2.8, 600, false)]), 'e2');
    expect(more.exercises[0].sets[1]).toMatchObject({ reps: 600, distance: 2.8, done: false });
  });

  it('enregistre la distance d’une série cardio quand elle est notée', () => {
    const w: Workout = { ...workout(1, 'bike', [cardio(2.8, 600), { ...set(null, 300), distance: undefined }]), endedAt: null };
    const saved = finalize(w, false, DAY + 1000)!.exercises[0].sets;
    expect(saved[0].distance).toBe(2.8);
    expect('distance' in saved[1]).toBe(false);
  });

  it('retire le pré-remplissage qui n’a plus de sens quand un exercice change de type', () => {
    const w = workout(1, 'x', [set(-20, 8, true), set(-20, 8, false), set(10, 8, false)]);
    const values = (next: Workout) => next.exercises[0].sets.map((s) => [s.weight, s.reps]);
    // Quitter « assisté » : l'aide en attente disparaît, pas celle des séries validées.
    expect(values(retypePending(w, 'x', 'assisted', 'reps'))).toEqual([
      [-20, 8],
      [null, 8],
      [10, 8],
    ]);
    // Passer en cardio : plus de charge, et les répétitions ne deviennent pas des secondes.
    expect(values(retypePending(w, 'x', 'reps', 'cardio'))).toEqual([
      [-20, 8],
      [null, null],
      [null, null],
    ]);
    // Quitter le cardio : la distance et le chrono en attente disparaissent.
    const bike = workout(1, 'x', [cardio(2.8, 600), { ...cardio(2.8, 600, false), timerAt: 5 }]);
    const back = retypePending(bike, 'x', 'cardio', 'reps').exercises[0].sets;
    expect(back[0]).toBe(bike.exercises[0].sets[0]);
    expect(back[1]).toMatchObject({ weight: null, reps: null, done: false });
    expect('distance' in back[1]).toBe(false);
    expect('timerAt' in back[1]).toBe(false);
    // De « durée » à « cardio », des secondes restent des secondes : rien ne change.
    const plank = workout(1, 'x', [set(null, 45, false)]);
    expect(retypePending(plank, 'x', 'timed', 'cardio')).toBe(plank);
    expect(retypePending(w, 'autre', 'reps', 'cardio')).toBe(w);
  });

  it('supprime une série, et la remet à sa place si on annule', () => {
    const w = workout(1, 'a', [set(60, 10), set(60, 9), set(60, 8)]);
    const [, second] = w.exercises[0].sets;
    const without = removeSet(w, 'e1', second.id);
    expect(without.exercises[0].sets.map((s) => s.reps)).toEqual([10, 8]);
    const back = insertSet(without, 'e1', second, 1);
    expect(back.exercises[0].sets.map((s) => s.reps)).toEqual([10, 9, 8]);
    expect(back.exercises[0].sets[1]).toBe(second);
    // Remise deux fois, ou dans une séance plus courte : ni doublon ni trou.
    expect(insertSet(back, 'e1', second, 1)).toEqual(back);
    expect(insertSet(removeSet(without, 'e1', without.exercises[0].sets[1].id), 'e1', second, 5).exercises[0].sets).toHaveLength(2);
  });

  it('garde le ressenti d’une série à l’enregistrement, sans le reprendre la fois suivante', () => {
    const w = workout(1, 'a', [felt(60, 10, 'hard'), set(60, 8)]);
    const saved = finalize(w, false, 0);
    expect(saved?.exercises[0].sets.map((s) => s.feel)).toEqual(['hard', undefined]);
    const hist = historyIndex([w]).get('a');
    expect(hist?.sessions[0].sets.map((s) => s.feel)).toEqual(['hard', null]);
    expect(buildEntry('a', hist).sets.every((s) => !('feel' in s))).toBe(true);
  });

  it('retient la durée visée quand le chrono d’un cardio est arrêté juste après', () => {
    expect(timerResult(604, 600, true)).toBe(600);
    expect(timerResult(600 + GOAL_GRACE + 1, 600, true)).toBe(600 + GOAL_GRACE + 1);
    expect(timerResult(598, 600, true)).toBe(598);
    // Une durée visée avec des secondes est un temps à battre : elle n'est pas arrondie.
    expect(timerResult(1512, 1508, true)).toBe(1512);
    // Hors cardio, chaque seconde tenue compte.
    expect(timerResult(62, 60, false)).toBe(62);
    expect(timerResult(0.2, null, true)).toBe(1);
  });

  it('arrête une séance oubliée à sa dernière série validée', () => {
    const start = DAY;
    const lastDone = start + 50 * 60_000;
    const w: Workout = { ...workout(1, 'bench', [set(60, 10, true, lastDone)]), endedAt: null };
    expect(resolveEnd(w, lastDone + 5 * 60_000)).toBe(lastDone + 5 * 60_000);
    expect(resolveEnd(w, lastDone + 20 * 3_600_000)).toBe(lastDone + 60_000);
  });
});

describe('recherche', () => {
  const ex = (id: string, name: string): Exercise => ({ id, name, createdAt: 0 });
  const library = [ex('1', 'Développé couché'), ex('2', 'Squat'), ex('3', 'Développé incliné')];

  it('trouve sans accents et par morceaux de mots', () => {
    const res = searchExercises(library, 'dev couch', new Map());
    expect(res.matches.map((e) => e.id)).toEqual(['1']);
    expect(res.exact).toBeNull();
  });

  it('reconnaît un nom exact quelle que soit la casse', () => {
    expect(searchExercises(library, 'SQUAT', new Map()).exact?.id).toBe('2');
  });

  it('classe les exercices récents en premier quand rien n’est saisi', () => {
    const res = searchExercises(library, '', new Map([['2', 500], ['3', 900]]));
    expect(res.matches.map((e) => e.id)).toEqual(['3', '2', '1']);
  });

  it('donne les derniers exercices réalisés, du plus récent au plus ancien', () => {
    const used = new Map([['2', 500], ['3', 900]]);
    expect(recentExercises(library, used).map((e) => e.id)).toEqual(['3', '2']);
    expect(recentExercises(library, used, 1).map((e) => e.id)).toEqual(['3']);
    expect(recentExercises(library, new Map())).toEqual([]);
  });
});

describe('liste de base', () => {
  const ex = (id: string, name: string, more: Partial<Exercise> = {}): Exercise => ({ id, name, createdAt: 0, ...more });
  const names = CATALOG.flatMap((g) => g.names);

  it('ne contient aucun doublon, accents et casse mis à part', () => {
    expect(new Set(names.map(norm)).size).toBe(names.length);
  });

  it('reconnaît un exercice de base à son nom', () => {
    expect(isBuiltin('Développé couché')).toBe(true);
    expect(isBuiltin('  developpe   COUCHE ')).toBe(true);
    expect(isBuiltin('Machine à escalier')).toBe(true);
    expect(isBuiltin('Machine convergente')).toBe(false);
  });

  it('ajoute à la bibliothèque les exercices de base qui manquent, avec leur type', () => {
    const library = [ex('a', 'squat'), ex('b', 'Machine convergente')];
    const added = missingBuiltins(library, 42);
    expect(added).toHaveLength(names.length - 1);
    expect(added.some((e) => norm(e.name) === 'squat')).toBe(false);
    expect(new Set(added.map((e) => e.id)).size).toBe(added.length);
    expect(added.every((e) => e.createdAt === 42)).toBe(true);
    const kind = (name: string) => added.find((e) => e.name === name)?.kind;
    expect(kind('Tractions assistées')).toBe('assisted');
    expect(kind('Gainage')).toBe('timed');
    expect(kind('Rameur')).toBe('cardio');
    expect(kind('Leg curl')).toBeUndefined();
  });

  it('ne touche pas une bibliothèque déjà complète', () => {
    const full = withBuiltins([ex('b', 'Machine convergente')]);
    expect(full).toHaveLength(names.length + 1);
    expect(full[0].id).toBe('b');
    expect(withBuiltins(full)).toBe(full);
  });

  it('range chaque exercice dans un groupe', () => {
    expect(groupOf(ex('a', 'Soulevé de terre'))).toBe('Dos');
    expect(groupOf(ex('a', 'Vélo'))).toBe('Cardio');
    // Exercices créés à la main : le premier muscle, le cardio, sinon « Autres ».
    expect(groupOf(ex('a', 'Développé machine convergente'))).toBe('Pectoraux');
    expect(groupOf(ex('a', 'Presse horizontale'))).toBe('Jambes');
    expect(groupOf(ex('a', 'Machine convergente', { muscles: ['dos'] }))).toBe('Dos');
    expect(groupOf(ex('a', 'Air bike'))).toBe('Cardio');
    expect(groupOf(ex('a', 'Machine convergente'))).toBe('Autres');
  });

  it('présente la bibliothèque par groupe, dans l’ordre de la liste, puis par nom', () => {
    const groups = groupExercises([ex('1', 'Vélo'), ex('2', 'Squat'), ex('3', 'Machin'), ex('4', 'Leg curl'), ex('5', 'Dips')]);
    expect(groups.map((g) => g.label)).toEqual(['Pectoraux', 'Jambes', 'Cardio', 'Autres']);
    expect(groups[1].items.map((e) => e.name)).toEqual(['Leg curl', 'Squat']);
    expect(groupExercises(withBuiltins([])).map((g) => g.label)).toEqual(CATALOG.map((g) => g.label));
  });
});

describe('sauvegarde', () => {
  it('relit une sauvegarde et écarte les entrées invalides', () => {
    const backup = parseBackup(
      JSON.stringify({
        app: 'forge',
        version: 1,
        exportedAt: 123,
        exercises: [{ id: 'a', name: 'Squat', createdAt: 1 }, { name: 'sans id' }],
        workouts: [workout(1, 'a', [set(100, 5)])],
        bodyweights: [{ date: '2026-12-10', weight: 78.4 }, { date: 'hier', weight: 80 }],
        templates: [{ id: 't', name: 'Jambes', exerciseIds: ['a', 42] }],
        settings: { restSeconds: 120, theme: 'rose' },
      }),
    );
    expect(backup.exercises).toHaveLength(1);
    expect(backup.workouts[0].exercises[0].sets[0]).toMatchObject({ weight: 100, reps: 5, done: true });
    expect(backup.bodyweights).toEqual([{ id: '2026-12-10', date: '2026-12-10', weight: 78.4 }]);
    expect(backup.templates[0].exerciseIds).toEqual(['a']);
    expect(backup.settings).toEqual({ restSeconds: 120 });
  });

  it('conserve les groupes musculaires choisis et écarte les inconnus', () => {
    const backup = parseBackup(
      JSON.stringify({
        app: 'forge',
        version: 1,
        exercises: [
          { id: 'a', name: 'Machine', muscles: ['dos', 'orteils'] },
          { id: 'b', name: 'Squat' },
        ],
      }),
    );
    expect(backup.exercises[0].muscles).toEqual(['dos']);
    expect('muscles' in backup.exercises[1]).toBe(false);
  });

  it('refuse un fichier qui n’est pas une sauvegarde', () => {
    expect(() => parseBackup('pas du json')).toThrow();
    expect(() => parseBackup('{"app":"autre"}')).toThrow();
  });

  it('conserve le type de séries et la note d’un exercice', () => {
    const backup = parseBackup(
      JSON.stringify({
        app: 'forge',
        version: 1,
        exercises: [
          { id: 'a', name: 'Tractions', kind: 'assisted', note: '  dossier 4, genoux 2  ' },
          { id: 'b', name: 'Leg curl', kind: 'inconnu', note: '   ' },
        ],
        workouts: [workout(1, 'a', [set(-20, 8)])],
      }),
    );
    expect(backup.exercises[0]).toMatchObject({ kind: 'assisted', note: 'dossier 4, genoux 2' });
    expect('kind' in backup.exercises[1]).toBe(false);
    expect('note' in backup.exercises[1]).toBe(false);
    expect(backup.workouts[0].exercises[0].sets[0].weight).toBe(-20);
  });

  it('conserve l’unité et les distances du cardio', () => {
    const backup = parseBackup(
      JSON.stringify({
        app: 'forge',
        version: 1,
        exercises: [
          { id: 'a', name: 'Escalier', kind: 'cardio', unit: 'floors' },
          { id: 'b', name: 'Vélo', kind: 'cardio', unit: 'lieues' },
        ],
        workouts: [workout(1, 'a', [cardio(45, 600), { ...set(null, 300), distance: -3 }])],
      }),
    );
    expect(backup.exercises[0]).toMatchObject({ kind: 'cardio', unit: 'floors' });
    expect(backup.exercises[1].kind).toBe('cardio');
    expect('unit' in backup.exercises[1]).toBe(false);
    const sets = backup.workouts[0].exercises[0].sets;
    expect(sets[0]).toMatchObject({ reps: 600, distance: 45 });
    expect('distance' in sets[1]).toBe(false);
  });

  it('conserve le ressenti des séries et le journal quotidien', () => {
    const day = {
      date: '2026-12-10',
      lunch: 'clean',
      dinner: 'pizza',
      steps: 10,
      tags: ['  malade ', 'Malade', 42, 'Voyage'],
      note: '  Lisbonne,   jour 2 ',
      pushups: [25, 25.4, -3, 'x'],
      rope: [300],
      runs: [{ seconds: 1920, km: 5.2 }, { seconds: 600 }, { km: 3 }],
    };
    const backup = parseBackup(
      JSON.stringify({
        app: 'forge',
        version: 1,
        workouts: [workout(1, 'a', [felt(60, 8, 'easy'), { ...set(60, 8), feel: 'bof' as Feel }])],
        days: [day, { date: '2026-12-11', steps: 7 }, { date: 'demain', lunch: 'clean' }, { date: '2026-12-12', steps: 0 }],
      }),
    );
    const sets = backup.workouts[0].exercises[0].sets;
    expect(sets[0].feel).toBe('easy');
    expect('feel' in sets[1]).toBe(false);
    // Les valeurs inconnues sont écartées, comme les jours vides ou sans date valable.
    expect(backup.days).toEqual([
      {
        id: '2026-12-10',
        date: '2026-12-10',
        lunch: 'clean',
        steps: 10,
        tags: ['Malade', 'Voyage'],
        note: 'Lisbonne, jour 2',
        pushups: [25, 25],
        rope: [300],
        runs: [{ seconds: 1920, km: 5.2 }, { seconds: 600 }],
      },
      // « Moins de 5K » est un palier comme un autre : le zéro se conserve.
      { id: '2026-12-12', date: '2026-12-12', steps: 0 },
    ]);

    // Un seul journal par jour : le dernier lu l'emporte.
    const twice = parseBackup(
      JSON.stringify({ app: 'forge', version: 1, days: [day, { date: '2026-12-10', dinner: 'cheat' }] }),
    );
    expect(twice.days).toEqual([{ id: '2026-12-10', date: '2026-12-10', dinner: 'cheat' }]);
    // Une sauvegarde d'avant le journal reste lisible.
    expect(parseBackup(JSON.stringify({ app: 'forge', version: 1 })).days).toEqual([]);
  });

  it('rappelle de sauvegarder quand des séances ne sont dans aucune sauvegarde', () => {
    const now = 100 * DAY;
    const some = (...days: number[]) => days.map((d) => workout(d, 'a', [set(60, 10)]));
    const never = { lastExportAt: null, backupSnoozedUntil: null };
    expect(backupReminder(never, [], now)).toBeNull();
    // Dès la première séance : elle n'existe que sur le téléphone.
    expect(backupReminder(never, some(99), now)).toEqual({ days: null, unsaved: 1 });
    expect(backupReminder(never, some(90, 95, 99), now)).toEqual({ days: null, unsaved: 3 });
    expect(backupReminder({ ...never, backupSnoozedUntil: now + DAY }, some(90, 95, 99), now)).toBeNull();
    expect(backupReminder({ ...never, backupSnoozedUntil: now - DAY }, some(90, 95, 99), now)).not.toBeNull();

    // Sauvegarde de moins d'une semaine : on laisse tranquille.
    const recent = { lastExportAt: 95 * DAY, backupSnoozedUntil: null };
    expect(backupReminder(recent, some(70, 85, 97), now)).toBeNull();
    const week = { lastExportAt: 92 * DAY, backupSnoozedUntil: null };
    expect(backupReminder(week, some(70, 85, 97), now)).toEqual({ days: 8, unsaved: 1 });
    const old = { lastExportAt: 60 * DAY, backupSnoozedUntil: null };
    expect(backupReminder(old, some(50, 70, 95), now)).toEqual({ days: 40, unsaved: 2 });
    // Rien de nouveau depuis la dernière sauvegarde : inutile de relancer.
    expect(backupReminder(old, some(40, 50, 55), now)).toBeNull();
  });
});

describe('groupes musculaires', () => {
  it('reconnaît tous les exercices de la liste de base, par leurs muscles ou comme cardio', () => {
    const names = CATALOG.flatMap((g) => g.names);
    const cardioNames = names.filter((name) => guessKind(name) === 'cardio');
    // Le cardio, tout le cardio, rien que le cardio.
    expect(cardioNames).toEqual(CATALOG.find((g) => g.label === 'Cardio')?.names);
    expect(names.filter((name) => guessMuscles(name).length === 0 && !cardioNames.includes(name))).toEqual([]);
  });

  it('déduit les groupes du nom, sans accents ni casse', () => {
    expect(guessMuscles('Développé couché')).toEqual(['pectoraux', 'triceps']);
    expect(guessMuscles('DEVELOPPE MILITAIRE')).toEqual(['epaules', 'triceps']);
    expect(guessMuscles('Rowing menton')).toEqual(['epaules']);
    expect(guessMuscles('Rowing barre')).toEqual(['dos', 'biceps']);
    expect(guessMuscles('Leg curl')).toEqual(['ischios']);
    expect(guessMuscles('Curl marteau')).toEqual(['biceps']);
    expect(guessMuscles('Écarté couché haltères')).toEqual(['pectoraux']);
    expect(guessMuscles('Développé couché prise serrée')).toEqual(['triceps', 'pectoraux']);
    expect(guessMuscles('Tirage vertical prise serrée')).toEqual(['dos', 'biceps']);
    expect(guessMuscles('Soulevé de terre roumain')).toEqual(['ischios', 'fessiers']);
    expect(guessMuscles('Presse à cuisses')).toEqual(['quadriceps', 'fessiers']);
    expect(guessMuscles('Abducteurs')).toEqual(['fessiers']);
    expect(guessMuscles('Adducteurs')).toEqual(['adducteurs']);
    expect(guessMuscles('Gainage latéral')).toEqual(['abdos']);
    expect(guessMuscles('Machine convergente')).toEqual([]);
  });

  it('donne la priorité au choix fait à la main', () => {
    expect(musclesOf({ id: 'a', name: 'Squat', createdAt: 0 })).toEqual(['quadriceps', 'fessiers']);
    expect(musclesOf({ id: 'a', name: 'Squat', createdAt: 0, muscles: ['fessiers'] })).toEqual(['fessiers']);
    expect(musclesOf({ id: 'a', name: 'Squat', createdAt: 0, muscles: [] })).toEqual([]);
  });
});

describe('objectif du jour', () => {
  const target = (workouts: Workout[]) => nextTarget(historyIndex(workouts).get('x'));

  it('ne propose rien sans historique', () => {
    expect(nextTarget(undefined)).toBeNull();
  });

  it('propose une rep de plus tant que le seuil n’est pas atteint', () => {
    expect(target([workout(1, 'x', [set(60, 10), set(60, 9), set(60, 8)])])).toEqual({
      kind: 'reps',
      text: 'une rep de plus à 60 kg',
    });
  });

  it('propose de monter la charge au seuil par défaut, sans chiffre si le palier est inconnu', () => {
    expect(target([workout(1, 'x', [set(60, 12), set(60, 12)])])).toEqual({ kind: 'weight', text: 'monter la charge' });
  });

  it('retient le seuil et le palier de la dernière hausse de charge', () => {
    const workouts = [
      workout(1, 'x', [set(60, 8), set(60, 8), set(60, 8)]),
      workout(2, 'x', [set(62.5, 8), set(62.5, 7), set(62.5, 6)]),
    ];
    expect(target(workouts)?.text).toBe('une rep de plus à 62,5 kg');
    // Nouveau tableau : l'historique est mis en cache par liste de séances.
    const next = [...workouts, workout(3, 'x', [set(62.5, 8), set(62.5, 8), set(62.5, 8)])];
    expect(target(next)).toEqual({ kind: 'weight', text: 'passer à 65 kg' });
  });

  it('ne regarde que les séries à la charge la plus lourde', () => {
    const workouts = [
      workout(1, 'x', [set(50, 5)]),
      workout(2, 'x', [set(40, 12), set(50, 10), set(60, 5)]),
    ];
    expect(target(workouts)).toEqual({ kind: 'weight', text: 'passer à 70 kg' });
  });

  it('vise une rep de plus au poids du corps', () => {
    expect(target([workout(1, 'x', [set(null, 10), set(null, 8)])])).toEqual({ kind: 'reps', text: 'une rep de plus' });
  });

  it('vise une rep de plus avec la même aide, puis moins d’aide', () => {
    expect(target([workout(1, 'x', [set(-20, 10), set(-20, 8)])])).toEqual({
      kind: 'reps',
      text: 'une rep de plus avec 20 kg d’aide',
    });
    expect(target([workout(1, 'x', [set(-20, 12), set(-20, 12)])])).toEqual({ kind: 'weight', text: 'réduire l’aide' });
  });

  it('reprend le palier d’aide déjà utilisé, jusqu’à proposer de s’en passer', () => {
    const workouts = [workout(1, 'x', [set(-25, 8), set(-25, 8)]), workout(2, 'x', [set(-20, 8), set(-20, 8)])];
    expect(target(workouts)).toEqual({ kind: 'weight', text: 'réduire l’aide à 15 kg' });
    const close = [workout(1, 'x', [set(-10, 8)]), workout(2, 'x', [set(-5, 8)])];
    expect(target(close)).toEqual({ kind: 'weight', text: 'essayer sans aide' });
  });

  it('vise cinq secondes de plus sur un exercice chronométré', () => {
    const hist = historyIndex([workout(1, 'x', [set(null, 45), set(null, 40)])]).get('x');
    expect(nextTarget(hist, 'timed')).toEqual({ kind: 'reps', text: 'tenir 50 s' });
    const long = historyIndex([workout(1, 'x', [set(10, 58)])]).get('x');
    expect(nextTarget(long, 'timed')).toEqual({ kind: 'reps', text: 'tenir 1:03 à 10 kg' });
  });

  it('monte la charge sans attendre le seuil quand les séries étaient faciles', () => {
    const easy = [workout(1, 'x', [set(57.5, 8)]), workout(2, 'x', [felt(60, 8, 'easy'), felt(60, 8, 'easy')])];
    expect(target(easy)).toEqual({ kind: 'weight', text: 'passer à 62,5 kg', why: 'facile la dernière fois' });
    // Palier inconnu : pas de chiffre.
    expect(target([workout(1, 'x', [felt(60, 8, 'easy')])])).toEqual({
      kind: 'weight',
      text: 'monter la charge',
      why: 'facile la dernière fois',
    });
  });

  it('reste à la même charge quand une série de travail était difficile', () => {
    // Même au seuil de reps : la série la plus dure décide.
    const hard = [workout(1, 'x', [felt(60, 12, 'easy'), felt(60, 12, 'hard')])];
    expect(target(hard)).toEqual({ kind: 'reps', text: 'rester à 60 kg', why: 'difficile la dernière fois' });
    // Un ressenti moyen, ou noté sur une série plus légère, ne change rien.
    expect(target([workout(1, 'x', [felt(40, 12, 'hard'), felt(60, 9, 'medium')])])?.text).toBe('une rep de plus à 60 kg');
  });

  it('tient compte du ressenti avec une aide, au poids du corps et en durée', () => {
    const aid = [workout(1, 'x', [set(-25, 8)]), workout(2, 'x', [felt(-20, 8, 'easy')])];
    expect(target(aid)).toEqual({ kind: 'weight', text: 'réduire l’aide à 15 kg', why: 'facile la dernière fois' });
    expect(target([workout(1, 'x', [felt(-20, 12, 'hard')])])).toEqual({
      kind: 'reps',
      text: 'rester à 20 kg d’aide',
      why: 'difficile la dernière fois',
    });
    expect(target([workout(1, 'x', [felt(null, 10, 'hard')])])?.text).toBe('autant de reps que la dernière fois');
    expect(target([workout(1, 'x', [felt(null, 10, 'easy')])])).toEqual({ kind: 'reps', text: 'une rep de plus' });
    const plank = historyIndex([workout(1, 'x', [felt(null, 45, 'hard')])]).get('x');
    expect(nextTarget(plank, 'timed')).toEqual({ kind: 'reps', text: 'refaire 45 s', why: 'difficile la dernière fois' });
  });

  it('donne en cardio la meilleure série de la dernière fois à battre', () => {
    const hist = historyIndex([workout(1, 'x', [cardio(2.8, 600), cardio(1, 300)])]).get('x');
    expect(nextTarget(hist, 'cardio', 'km')).toEqual({ kind: 'reps', text: 'battre 2,8 km en 10 min' });
    const stairs = historyIndex([workout(1, 'x', [cardio(45, 462)])]).get('x');
    expect(nextTarget(stairs, 'cardio', 'floors')).toEqual({ kind: 'reps', text: 'battre 45 étages en 7:42' });
    // Sans distance notée : la plus longue durée, à refaire.
    const free = historyIndex([workout(1, 'x', [cardio(null, 300), cardio(null, 900)])]).get('x');
    expect(nextTarget(free, 'cardio')).toEqual({ kind: 'reps', text: 'refaire 15 min' });
  });
});

describe('copie de secours', () => {
  const base = (): AppState => ({
    ready: true,
    persistent: true,
    loadError: false,
    saveError: false,
    protected: null,
    recovery: null,
    exercises: [{ id: 'a', name: 'Développé couché', createdAt: 0 }],
    workouts: [],
    active: null,
    bodyweights: [],
    days: [],
    templates: [],
    settings: {
      restSeconds: 90,
      sound: true,
      vibrate: true,
      keepAwake: true,
      theme: 'dark',
      lastExportAt: null,
      backupSnoozedUntil: null,
      goalWeight: null,
    },
    rest: null,
  });

  it('donne à la liste de base des identifiants fixes : la compléter deux fois ne crée pas de doublon', () => {
    const first = missingBuiltins([], 1);
    const second = missingBuiltins([], 2);
    expect(second.map((e) => e.id)).toEqual(first.map((e) => e.id));
    expect(new Set(first.map((e) => e.id)).size).toBe(first.length);
    expect(builtinId('Élévations latérales à la poulie')).toBe('base-elevations-laterales-a-la-poulie');
  });

  it('reconnaît une appli sans rien d’irremplaçable', () => {
    expect(looksEmpty(base())).toBe(true);
    expect(looksEmpty({ ...base(), bodyweights: [{ id: '2026-12-01', date: '2026-12-01', weight: 80 }] })).toBe(false);
    expect(looksEmpty({ ...base(), active: workout(1, 'a', [set(60, 8)]) })).toBe(false);
  });

  it('relit une copie avec ses séances, son journal et la séance en cours', () => {
    const active = { ...workout(3, 'a', [{ ...set(60, 8), feel: 'easy' as Feel }, { ...set(60, null), done: false }]), endedAt: null };
    const state: AppState = {
      ...base(),
      workouts: [workout(1, 'a', [set(60, 8)]), workout(2, 'a', [set(62.5, 8)])],
      bodyweights: [{ id: '2026-12-01', date: '2026-12-01', weight: 80.5 }],
      days: [{ id: '2026-12-10', date: '2026-12-10', lunch: 'clean', steps: 10 }],
      active,
    };
    const copy = decodeMirror(encodeMirror(state));
    expect(copy).not.toBeNull();
    expect(copy!.backup.workouts).toHaveLength(2);
    expect(copy!.backup.days).toEqual(state.days);
    expect(copy!.active?.endedAt).toBeNull();
    expect(copy!.active?.exercises[0].sets.map((x) => [x.reps, x.done, x.feel])).toEqual([
      [8, true, 'easy'],
      [null, false, undefined],
    ]);
    expect(mirrorWeight(copy!)).toBe(5);
    // Une appli neuve ne pèse rien : sa copie ne déclenche aucune proposition de restauration.
    expect(mirrorWeight(decodeMirror(encodeMirror(base()))!)).toBe(0);
    expect(decodeMirror('pas du JSON')).toBeNull();
    expect(decodeMirror('{"app":"autre"}')).toBeNull();
  });
});

describe('journal', () => {
  const log = (date: string, more: Partial<DayLog> = {}): DayLog => ({ id: date, date, ...more });
  const green = (date: string) => log(date, { lunch: 'clean', dinner: 'clean', steps: 10 });

  it('décale une date en passant les fins de mois et d’année', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(addDays('2026-12-10', 0)).toBe('2026-12-10');
  });

  it('ne conserve que ce qui est noté', () => {
    expect(cleanDay(log('2026-12-10', { lunch: undefined, pushups: [], rope: [], runs: [] }))).toBeNull();
    expect(cleanDay(log('2026-12-10', { lunch: 'cheat', pushups: [] }))).toEqual(log('2026-12-10', { lunch: 'cheat' }));
    expect(cleanDay({ ...log('2026-12-10', { pushups: [25] }), id: 'autre' })?.id).toBe('2026-12-10');
  });

  it('colore les pas : vert dès 10K, orange à 5K, rouge en dessous, rien si rien n’est coché', () => {
    expect(stepsLevel(20)).toBe('good');
    expect(stepsLevel(10)).toBe('good');
    expect(stepsLevel(5)).toBe('mid');
    expect(stepsLevel(0)).toBe('bad');
    expect(stepsLevel(undefined)).toBeNull();
  });

  it('garde « moins de 5K » comme une journée notée, et laisse sans couleur ce qui ne l’est pas', () => {
    expect(cleanDay(log('2026-12-10', { steps: 0 }))).toEqual(log('2026-12-10', { steps: 0 }));
    expect(dayMarks(log('2026-12-10', { steps: 0 }))).toEqual({ lunch: null, dinner: null, steps: 'bad' });
    expect(dayMarks(log('2026-12-10', { steps: 5, lunch: 'medium', dinner: 'cheat' }))).toEqual({
      lunch: 'mid',
      dinner: 'bad',
      steps: 'mid',
    });
    // Un jour sans palier n'est plus compté comme raté.
    expect(dayMarks(log('2026-12-10', { lunch: 'clean' })).steps).toBeNull();
    expect(dayMarks(undefined)).toEqual({ lunch: null, dinner: null, steps: null });
  });

  it('décrit un jour en clair', () => {
    expect(describeDay(log('2026-12-09', { lunch: 'clean', steps: 15 }))).toBe('midi propre, soir non noté, 15K pas');
    expect(describeDay(log('2026-12-09', { steps: 0 }))).toBe('midi non noté, soir non noté, moins de 5K pas');
    expect(describeDay(undefined)).toBe('midi non noté, soir non noté, pas non notés');
    expect(describeSteps(20)).toBe('20K+ pas');
  });

  it('nettoie les tags et la note du jour', () => {
    expect(cleanTag('  mauvaise   nuit ')).toBe('Mauvaise nuit');
    expect(cleanTag('   ')).toBe('');
    expect(cleanTag('x'.repeat(40))).toHaveLength(24);
    // Sans doublon, ni à la casse ni aux accents près ; le premier écrit l'emporte.
    expect(cleanTags(['Déplacement', 'deplacement', '', 'Voyage'])).toEqual(['Déplacement', 'Voyage']);
    expect(cleanTags(Array.from({ length: 12 }, (_, i) => `Tag ${i}`))).toHaveLength(8);
    expect(cleanDay(log('2026-12-10', { tags: [' malade '], note: '  grippe  ' }))).toEqual(
      log('2026-12-10', { tags: ['Malade'], note: 'grippe' }),
    );
    // Un jour dont il ne reste qu'un tag vide ou une note blanche n'est pas conservé.
    expect(cleanDay(log('2026-12-10', { tags: [' '], note: '   ' }))).toBeNull();
  });

  it('propose les tags de la veille d’abord, puis les plus utilisés, puis ceux d’office', () => {
    const days = [
      log('2026-12-01', { tags: ['Séminaire'] }),
      log('2026-12-05', { tags: ['Voyage', 'Alcool'] }),
      log('2026-12-06', { tags: ['Voyage'] }),
      log('2026-12-09', { tags: ['Malade'] }),
      // Le jour affiché : ce qui y est coché ne change pas l'ordre.
      log('2026-12-10', { tags: ['Alcool', 'Nouveau'] }),
    ];
    const choices = tagChoices(days, '2026-12-10');
    expect(choices.slice(0, 4)).toEqual(['Malade', 'Voyage', 'Alcool', 'Séminaire']);
    expect(choices[choices.length - 1]).toBe('Nouveau');
    // Chaque tag une seule fois, et tous ceux d'office y sont.
    expect(new Set(choices.map(norm)).size).toBe(choices.length);
    expect(TAG_PRESETS.every((t) => choices.includes(t))).toBe(true);
    expect(tagChoices(days, '2026-12-10')).toEqual(tagChoices([...days.slice(0, 4), log('2026-12-10', { tags: ['Nouveau'] })], '2026-12-10'));
    expect(tagChoices([], '2026-12-10')).toEqual(TAG_PRESETS);
  });

  it('compte séparément les repas propres et les jours à 10K pas d’affilée', () => {
    const days = [
      green('2026-12-01'),
      green('2026-12-02'),
      green('2026-12-03'),
      // Bien mangé sans les pas : la série des repas continue, celle des pas s'arrête.
      log('2026-12-04', { lunch: 'clean', dinner: 'clean' }),
      // Les pas sans les repas : l'inverse.
      log('2026-12-09', { lunch: 'clean', dinner: 'medium', steps: 15 }),
      green('2026-12-10'),
    ];
    // Aujourd'hui rien de noté : les séries en cours s'arrêtent à hier.
    expect(mealStreaks(days, '2026-12-11')).toEqual({ current: 1, best: 4 });
    expect(stepStreaks(days, '2026-12-11')).toEqual({ current: 2, best: 3 });
    expect(mealStreaks([...days, green('2026-12-11')], '2026-12-11')).toEqual({ current: 2, best: 4 });
    expect(stepStreaks([...days, green('2026-12-11')], '2026-12-11')).toEqual({ current: 3, best: 3 });
    // Un jour sauté, et les séries repartent de zéro.
    expect(mealStreaks(days, '2026-12-12')).toEqual({ current: 0, best: 4 });
    expect(stepStreaks(days, '2026-12-12')).toEqual({ current: 0, best: 3 });
    expect(mealStreaks([], '2026-12-11')).toEqual({ current: 0, best: 0 });
  });

  it('ne casse une série le jour même que si la journée est déjà perdue', () => {
    const days = [green('2026-12-09'), green('2026-12-10')];
    const today = (more: Partial<DayLog>) => [...days, log('2026-12-11', more)];
    // Midi propre, soir pas encore noté : en attente.
    expect(mealStreaks(today({ lunch: 'clean' }), '2026-12-11').current).toBe(2);
    // Un repas moyen ou un cheat : la série des repas tombe tout de suite.
    expect(mealStreaks(today({ lunch: 'clean', dinner: 'cheat' }), '2026-12-11').current).toBe(0);
    expect(mealStreaks(today({ lunch: 'medium' }), '2026-12-11').current).toBe(0);
    // Les pas du jour peuvent encore monter : 5K à midi ne casse rien.
    expect(stepStreaks(today({ steps: 5 }), '2026-12-11').current).toBe(2);
    expect(stepStreaks(today({ steps: 10 }), '2026-12-11').current).toBe(3);
    // Le lendemain, la journée à 5K a bien cassé la série.
    expect(stepStreaks(today({ steps: 5 }), '2026-12-12').current).toBe(0);
  });

  it('dispose le mois en semaines commençant le lundi', () => {
    // Le 1er décembre 2026 est un mardi ; le 1er février 2027, un lundi.
    const december = monthCells(2026, 11);
    expect(december.slice(0, 3)).toEqual([null, '2026-12-01', '2026-12-02']);
    expect(december).toHaveLength(32);
    const february = monthCells(2027, 1);
    expect(february[0]).toBe('2027-02-01');
    expect(february).toHaveLength(28);
  });

  it('résume un mois : repas propres, jours à 10K pas et jours notés', () => {
    const days = [
      green('2026-11-30'),
      green('2026-12-01'),
      log('2026-12-02', { steps: 5 }),
      log('2026-12-03', { lunch: 'clean', dinner: 'clean' }),
      log('2026-12-04', { lunch: 'cheat', steps: 20 }),
    ];
    expect(monthSummary(days, 2026, 11)).toEqual({ meals: 2, steps: 2, logged: 4 });
    expect(monthSummary(days, 2026, 9)).toEqual({ meals: 0, steps: 0, logged: 0 });
  });

  it('additionne les activités du jour', () => {
    expect(runTotals([{ seconds: 1920, km: 5.2 }, { seconds: 600 }, { seconds: 300, km: 0.85 }])).toEqual({
      seconds: 2820,
      km: 6.05,
    });
    expect(runTotals(undefined)).toEqual({ seconds: 0, km: 0 });
    expect(hasActivity(log('2026-12-10', { lunch: 'clean' }))).toBe(false);
    expect(hasActivity(log('2026-12-10', { rope: [300] }))).toBe(true);
    expect(hasActivity(undefined)).toBe(false);
  });
});

describe('tendance', () => {
  const pts = (...values: [number, number][]) => values.map(([day, v]) => ({ t: day * DAY, v }));

  it('demande au moins trois séances', () => {
    expect(trend(pts([1, 60], [8, 62.5]))).toBeNull();
  });

  it('compare à la séance d’il y a environ quatre semaines', () => {
    expect(trend(pts([1, 50], [8, 60], [15, 61], [22, 62], [29, 64], [36, 66]))).toEqual({
      dir: 'up',
      label: '+10 % en 4 semaines',
    });
  });

  it('se rabat sur la première séance quand l’historique est court', () => {
    expect(trend(pts([1, 80], [4, 78], [8, 76]))).toEqual({ dir: 'down', label: '−5 % en 7 jours' });
  });

  it('signale un plateau', () => {
    expect(trend(pts([1, 55], [8, 60], [15, 60], [22, 60]))).toEqual({ dir: 'flat', label: 'Stable depuis 3 séances' });
  });

  it('donne un écart plutôt qu’un pourcentage quand la charge est une aide', () => {
    const aid = pts([1, -25], [8, -20], [15, -15]);
    expect(trend(aid, 'kg')).toEqual({ dir: 'up', label: '+10 kg en 2 semaines' });
    expect(trend(pts([1, -10], [4, -15], [8, -20]), 'kg')).toEqual({ dir: 'down', label: '−10 kg en 7 jours' });
    expect(trend(pts([1, -20], [8, -10], [15, 0]), 'kg')).toEqual({ dir: 'up', label: '+20 kg en 2 semaines' });
    expect(trend(aid)).toBeNull();
  });
});

describe('bilan de séance', () => {
  const delta = (before: WorkoutSet[] | null, after: WorkoutSet[], format: SetFormat = REPS_FORMAT) => {
    const workouts = [...(before ? [workout(1, 'x', before)] : []), workout(2, 'x', after)];
    const { sessions } = historyIndex(workouts).get('x')!;
    return sessionDelta(sessions[sessions.length - 1], sessions[sessions.length - 2], format);
  };

  it('signale un exercice réalisé pour la première fois', () => {
    expect(delta(null, [set(60, 10)])).toEqual({ dir: 'new', text: 'Première fois' });
  });

  it('compare d’abord la charge la plus lourde', () => {
    expect(delta([set(60, 10)], [set(62.5, 6)])).toEqual({ dir: 'up', text: '+2,5 kg' });
    expect(delta([set(60, 10)], [set(55, 12)])).toEqual({ dir: 'down', text: '−5 kg' });
  });

  it('parle d’aide en moins ou en plus pour un exercice assisté', () => {
    expect(delta([set(-20, 8)], [set(-15, 6)])).toEqual({ dir: 'up', text: '5 kg d’aide en moins' });
    expect(delta([set(-15, 6)], [set(-20, 9)])).toEqual({ dir: 'down', text: '5 kg d’aide en plus' });
    expect(delta([set(-5, 8)], [set(null, 4)])).toEqual({ dir: 'up', text: 'Sans aide' });
    expect(delta([set(null, 8)], [set(5, 4)])).toEqual({ dir: 'up', text: '+5 kg' });
  });

  it('compare ensuite la meilleure série, puis le total', () => {
    expect(delta([set(60, 10), set(60, 8)], [set(60, 11), set(60, 8)])).toEqual({ dir: 'up', text: '+1 rep' });
    expect(delta([set(60, 10), set(60, 8)], [set(60, 8), set(60, 8)])).toEqual({ dir: 'down', text: '−2 reps' });
    expect(delta([set(60, 10), set(60, 8)], [set(60, 10), set(60, 9)])).toEqual({ dir: 'up', text: '+1 rep au total' });
    expect(delta([set(60, 10), set(60, 8)], [set(60, 10), set(60, 8)])).toEqual({ dir: 'flat', text: 'Identique' });
  });

  it('compte en secondes pour un exercice chronométré', () => {
    expect(delta([set(null, 45)], [set(null, 50)], TIMED_FORMAT)).toEqual({ dir: 'up', text: '+5 s' });
  });

  it('compare en cardio la distance, puis le temps à distance égale', () => {
    const km = cardioFormat('km');
    expect(delta([cardio(2.8, 600)], [cardio(3, 600)], km)).toEqual({ dir: 'up', text: '+0,2 km' });
    expect(delta([cardio(3, 600)], [cardio(2.8, 600)], km)).toEqual({ dir: 'down', text: '−0,2 km' });
    // Même distance : moins de temps, c'est mieux.
    expect(delta([cardio(10, 1500)], [cardio(10, 1450)], km)).toEqual({ dir: 'up', text: '50 s de moins' });
    expect(delta([cardio(10, 1500)], [cardio(10, 1620)], km)).toEqual({ dir: 'down', text: '2 min de plus' });
    expect(delta([cardio(2.8, 600)], [cardio(2.8, 600)], km)).toEqual({ dir: 'flat', text: 'Identique' });
    // Sans distance notée : on compare les durées.
    expect(delta([cardio(null, 600)], [cardio(null, 720)], km)).toEqual({ dir: 'up', text: '+2 min' });
    expect(delta([cardio(40, 600)], [cardio(45, 600)], cardioFormat('floors'))).toEqual({ dir: 'up', text: '+5 étages' });
  });

  it('dresse le bilan d’une séance, exercice par exercice', () => {
    const first: Workout = {
      ...workout(1, 'bench', []),
      exercises: [
        { id: 'a', exerciseId: 'bench', sets: [set(60, 10)] },
        { id: 'b', exerciseId: 'plank', sets: [set(null, 45)] },
      ],
    };
    const second: Workout = {
      ...workout(2, 'bench', []),
      exercises: [
        { id: 'c', exerciseId: 'bench', sets: [set(62.5, 8)] },
        { id: 'd', exerciseId: 'plank', sets: [set(null, 40)] },
        { id: 'e', exerciseId: 'curl', sets: [set(12, 10)] },
        { id: 'f', exerciseId: 'skipped', sets: [set(20, 10, false)] },
      ],
    };
    const workouts = [first, second];
    const rows = sessionReview(second, historyIndex(workouts), (id) => (id === 'plank' ? TIMED_FORMAT : REPS_FORMAT));
    expect(rows).toEqual([
      { exerciseId: 'bench', delta: { dir: 'up', text: '+2,5 kg' } },
      { exerciseId: 'plank', delta: { dir: 'down', text: '−5 s' } },
      { exerciseId: 'curl', delta: { dir: 'new', text: 'Première fois' } },
    ]);
  });
});

describe('régularité', () => {
  // Jeudi 10 décembre 2026, midi : la semaine commence le lundi 7.
  const now = new Date(2026, 11, 10, 12).getTime();
  const at = (y: number, m: number, d: number, h = 18): Workout => ({
    id: `r${y}${m}${d}${h}`,
    name: '',
    startedAt: new Date(y, m - 1, d, h).getTime(),
    endedAt: new Date(y, m - 1, d, h + 1).getTime(),
    exercises: [],
  });

  it('fait commencer la semaine le lundi', () => {
    expect(weekStart(now)).toBe(new Date(2026, 11, 7).getTime());
    expect(weekStart(new Date(2026, 11, 13, 23).getTime())).toBe(new Date(2026, 11, 7).getTime());
  });

  it('compte les séances par semaine et ignore les plus anciennes', () => {
    const workouts = [at(2026, 9, 1), at(2026, 11, 30, 7), at(2026, 12, 2), at(2026, 12, 6, 23), at(2026, 12, 7, 0), at(2026, 12, 9)];
    const weeks = weeklyCounts(workouts, 4, now);
    expect(weeks.map((w) => w.count)).toEqual([0, 0, 3, 2]);
    expect(weeks[3].start).toBe(new Date(2026, 11, 7).getTime());
  });

  it('calcule la moyenne sur les semaines complètes depuis la première séance', () => {
    const workouts = [at(2026, 11, 25), at(2026, 12, 2), at(2026, 12, 3), at(2026, 12, 9)];
    const weeks = weeklyCounts(workouts, 8, now);
    expect(weeklyAverage(weeks, workouts[0].startedAt)).toBe(1.5);
    expect(weeklyAverage(weeklyCounts([at(2026, 12, 9)], 8, now), now)).toBeNull();
  });
});

describe('repos par groupe musculaire', () => {
  const now = new Date(2026, 11, 10, 12).getTime();
  const ex = (id: string, name: string, extra: Partial<Exercise> = {}): Exercise => ({ id, name, createdAt: 0, ...extra });
  const session = (daysBack: number, hour: number, exerciseId: string, sets: WorkoutSet[]): Workout => {
    const start = new Date(2026, 11, 10 - daysBack, hour).getTime();
    return { id: `m${daysBack}${exerciseId}`, name: '', startedAt: start, endedAt: start + 3_600_000, exercises: [{ id: 'e', exerciseId, sets }] };
  };

  it('place les séries de chaque groupe sur le bon jour', () => {
    const exercises = [
      ex('bench', 'Développé couché'),
      ex('squat', 'Squat'),
      ex('odd', 'Machine convergente'),
      ex('none', 'Étirements', { muscles: [] }),
      ex('row', 'Rameur'),
    ];
    const workouts = [
      session(20, 18, 'squat', [set(100, 5)]),
      session(3, 18, 'bench', [set(60, 8), set(60, 8), set(60, 8, false)]),
      session(1, 19, 'bench', [set(60, 8)]),
      session(1, 20, 'odd', [set(40, 10)]),
      session(1, 21, 'none', [set(null, 20)]),
      session(1, 22, 'row', [cardio(2000, 480)]),
    ];
    const tl = muscleTimeline(workouts, exercises, 14, now);
    expect(tl.days).toHaveLength(14);
    expect(tl.days[13]).toBe(new Date(2026, 11, 10).getTime());
    expect(tl.rows.map((r) => r.id)).toEqual(['pectoraux', 'triceps', 'quadriceps', 'fessiers']);

    const pecs = tl.rows[0];
    expect(pecs.cells.map((c) => c.sets)).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 0, 1, 0]);
    expect(pecs.cells[12].names).toEqual(['Développé couché']);
    expect(pecs.lastAt).toBe(workouts[2].endedAt);
    // Travaillé il y a 20 jours : hors du calendrier, mais la date reste connue.
    expect(tl.rows[2].cells.every((c) => c.sets === 0)).toBe(true);
    expect(tl.rows[2].lastAt).toBe(workouts[0].endedAt);
    // Seul l'exercice jamais classé est signalé : ni celui marqué « aucun groupe », ni le cardio.
    expect(tl.unassigned.map((e) => e.id)).toEqual(['odd']);
  });

  it('indique le repos restant, puis les jours écoulés', () => {
    expect(recovery(now - 10 * 3_600_000, now)).toEqual({ ready: false, text: '38 h' });
    expect(recovery(now - 47.5 * 3_600_000, now)).toEqual({ ready: false, text: '1 h' });
    expect(recovery(now - 3 * DAY, now)).toEqual({ ready: true, text: '3 j' });
  });
});

describe('analyse', () => {
  const log = (date: string, more: Partial<DayLog> = {}): DayLog => ({ id: date, date, ...more });
  const weigh = (date: string, weight: number): BodyWeight => ({ id: date, date, weight });
  /** Séance d'un exercice à une date donnée (à midi, heure locale). */
  const on = (date: string, exerciseId: string, sets: WorkoutSet[], name = ''): Workout => ({
    id: `w-${date}-${exerciseId}`,
    name,
    startedAt: fromIso(date).getTime(),
    endedAt: fromIso(date).getTime() + 3_600_000,
    exercises: [{ id: `e-${date}-${exerciseId}`, exerciseId, sets }],
  });

  it('retrouve le lundi d’une semaine et compte les jours entre deux dates', () => {
    // Le 14 décembre 2026 est un lundi.
    expect(mondayOf('2026-12-14')).toBe('2026-12-14');
    expect(mondayOf('2026-12-18')).toBe('2026-12-14');
    expect(mondayOf('2026-12-20')).toBe('2026-12-14');
    expect(mondayOf('2027-01-01')).toBe('2026-12-28');
    expect(daysBetween('2026-12-28', '2027-01-03')).toBe(6);
    expect(daysBetween('2026-12-18', '2026-12-14')).toBe(-4);
  });

  it('fait le bilan d’une semaine : séances, repas, pas, poids moyen, activités et tags', () => {
    const logs = {
      days: [
        log('2026-12-13', { lunch: 'clean', dinner: 'clean', steps: 10 }),
        log('2026-12-14', { lunch: 'clean', dinner: 'clean', steps: 10, pushups: [25, 25], tags: ['Malade'] }),
        log('2026-12-15', { lunch: 'clean', dinner: 'medium', steps: 15, rope: [300], tags: ['Malade', 'Voyage'] }),
        log('2026-12-16', { lunch: 'clean', dinner: 'clean', steps: 0, runs: [{ seconds: 1800, km: 5 }, { seconds: 600 }] }),
      ],
      workouts: [on('2026-12-13', 'a', [set(60, 8)]), on('2026-12-14', 'a', [set(60, 8)]), on('2026-12-17', 'a', [set(60, 8)])],
      bodyweights: [weigh('2026-12-12', 82), weigh('2026-12-14', 81), weigh('2026-12-17', 80)],
    };
    const week = weekReview(logs, '2026-12-14', '2026-12-18');
    expect(week).toMatchObject({
      from: '2026-12-14',
      to: '2026-12-20',
      elapsed: 5,
      sessions: 2,
      cleanDays: 2,
      stepDays: 2,
      weight: 80.5,
      weighIns: 2,
      pushups: 50,
      ropeSeconds: 300,
      runSeconds: 2400,
      runKm: 5,
    });
    expect(week.tags).toEqual([
      { tag: 'Malade', days: 2 },
      { tag: 'Voyage', days: 1 },
    ]);
    // Une semaine passée est entière ; une semaine sans rien reste lisible.
    const before = weekReview(logs, '2026-12-07', '2026-12-18');
    expect(before).toMatchObject({ elapsed: 7, sessions: 1, cleanDays: 1, stepDays: 1, weight: 82, weighIns: 1 });
    expect(weekReview(logs, '2026-11-30', '2026-12-18')).toMatchObject({ sessions: 0, weight: null, tags: [] });
    expect(firstWeek(logs)).toBe('2026-12-07');
    expect(firstWeek({ days: [], workouts: [], bodyweights: [] })).toBeNull();
    expect(tagCounts([])).toEqual([]);
  });

  it('lisse le poids sur les 7 derniers jours', () => {
    const entries = [weigh('2026-12-01', 82), weigh('2026-12-03', 81), weigh('2026-12-07', 80), weigh('2026-12-08', 79)];
    const smooth = smoothWeights(entries).map((p) => p.weight);
    expect(smooth[0]).toBe(82);
    expect(smooth[1]).toBe(81.5);
    expect(smooth[2]).toBe(81);
    // Le 8, la pesée du 1er est sortie de la fenêtre.
    expect(smooth[3]).toBe(80);
    expect(smoothWeights([])).toEqual([]);
  });

  it('mesure le rythme en kilos par semaine sur les pesées récentes', () => {
    // Une baisse régulière de 100 g par jour : −0,7 kg par semaine.
    const steady = Array.from({ length: 15 }, (_, i) => weigh(addDays('2026-12-01', i), 82 - i * 0.1));
    const pace = weightPace(steady, '2026-12-15')!;
    expect(pace.perWeek).toBeCloseTo(-0.7, 5);
    expect(pace.spanDays).toBe(14);
    expect(pace.current).toBeCloseTo(80.9, 5);
    // Trop peu de pesées, ou trop rapprochées : un poids lissé, mais pas de rythme.
    expect(weightPace(steady.slice(0, 2), '2026-12-02')).toMatchObject({ current: 81.95, perWeek: null });
    expect(weightPace(steady.slice(0, 5), '2026-12-05')!.perWeek).toBeNull();
    // Dernière pesée trop ancienne : le rythme n'est plus d'actualité.
    expect(weightPace(steady, '2027-01-15')!.perWeek).toBeNull();
    expect(weightPace([], '2026-12-15')).toBeNull();
    expect(fmtDelta(-0.7, 2)).toBe('−0,7 kg');
    expect(fmtDelta(0.04)).toBe('=');
    expect(fmtDelta(0.84)).toBe('+0,8 kg');
  });

  it('estime la date de l’objectif, ou dit pourquoi elle ne peut pas l’être', () => {
    const steady = Array.from({ length: 15 }, (_, i) => weigh(addDays('2026-12-01', i), 82 - i * 0.1));
    const today = '2026-12-15';
    const pace = weightPace(steady, today)!;
    // De 80,9 à 78 kg à −0,7 kg par semaine : un peu plus de 4 semaines.
    const eta = goalStatus(steady, pace, 78, today);
    expect(eta.kind).toBe('eta');
    expect(eta).toMatchObject({ date: '2027-01-13' });
    expect(goalStatus(steady, pace, 81, today)).toEqual({ kind: 'reached' });
    // Viser plus lourd que le départ alors que le poids baisse : on s'en éloigne.
    expect(goalStatus(steady, pace, 90, today)).toEqual({ kind: 'away' });
    expect(goalStatus(steady, { ...pace, perWeek: -0.01 }, 78, today)).toEqual({ kind: 'slow' });
    expect(goalStatus(steady, { ...pace, perWeek: null }, 78, today)).toEqual({ kind: 'unknown' });
    expect(goalStatus([], null, 78, today)).toEqual({ kind: 'unknown' });
  });

  it('rapporte le 1RM estimé au poids du corps du moment', () => {
    const weights = [weigh('2026-12-05', 80), weigh('2026-12-12', 78)];
    expect(weightAt(weights, '2026-12-01')).toBe(80);
    expect(weightAt(weights, '2026-12-05')).toBe(80);
    expect(weightAt(weights, '2026-12-11')).toBe(80);
    expect(weightAt(weights, '2026-12-20')).toBe(78);
    expect(weightAt([], '2026-12-20')).toBeNull();

    const exercises: Exercise[] = [
      { id: 'dc', name: 'Développé couché', createdAt: 0 },
      { id: 'sq', name: 'Squat', createdAt: 0 },
      { id: 'tr', name: 'Tractions', createdAt: 0 },
      { id: 'ta', name: 'Tractions assistées', createdAt: 0, kind: 'assisted' },
      { id: 'ga', name: 'Gainage', createdAt: 0 },
    ];
    const workouts = [
      on('2026-12-06', 'dc', [set(80, 1)]),
      on('2026-12-07', 'sq', [set(100, 1)]),
      on('2026-12-08', 'tr', [set(null, 10)]),
      on('2026-12-09', 'ta', [set(-20, 8)]),
      on('2026-12-10', 'ga', [set(null, 60)]),
      on('2026-12-13', 'dc', [set(78, 1)]),
    ];
    const rows = strengthRatios(workouts, exercises, weights);
    // Seuls les exercices avec une charge comptent ; le plus pratiqué vient d'abord.
    expect(rows.map((r) => r.exerciseId)).toEqual(['dc', 'sq']);
    expect(rows[0].points.map((p) => p.v)).toEqual([1, 1]);
    expect(rows[0]).toMatchObject({ e1rm: 78, bodyweight: 78, ratio: 1 });
    expect(rows[1].ratio).toBe(1.25);
    expect(strengthRatios(workouts, exercises, weights, 1)).toHaveLength(1);
    // Sans pesée, pas de rapport.
    expect(strengthRatios(workouts, exercises, [])).toEqual([]);
  });
});
