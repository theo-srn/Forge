import { describe, expect, it } from 'vitest';
import { parseBackup } from './backup';
import { fmtClock, fmtDuration, norm, parseNum } from './format';
import { muscleTimeline, nextTarget, recovery, trend, weeklyAverage, weeklyCounts, weekStart } from './insights';
import { guessMuscles, musclesOf } from './muscles';
import { searchExercises, SUGGESTIONS } from './search';
import { epley, historyIndex, liveFlags, summarize, workoutFlags } from './stats';
import type { Exercise, Workout, WorkoutSet } from './types';
import { addSet, buildEntry, finalize, patchSet, pendingSets, resolveEnd } from './workout';

let n = 0;
const set = (weight: number | null, reps: number | null, done = true, doneAt?: number): WorkoutSet => ({
  id: `s${++n}`,
  weight,
  reps,
  done,
  ...(doneAt ? { doneAt } : {}),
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

  it('ne suggère pas un exercice déjà dans la bibliothèque', () => {
    const res = searchExercises(library, 'squat', new Map());
    expect(res.suggestions).not.toContain('Squat');
    expect(res.suggestions).toContain('Squat avant');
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
});

describe('groupes musculaires', () => {
  it('reconnaît tous les exercices proposés', () => {
    expect(SUGGESTIONS.filter((name) => guessMuscles(name).length === 0)).toEqual([]);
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
    const exercises = [ex('bench', 'Développé couché'), ex('squat', 'Squat'), ex('odd', 'Machine convergente'), ex('none', 'Vélo', { muscles: [] })];
    const workouts = [
      session(20, 18, 'squat', [set(100, 5)]),
      session(3, 18, 'bench', [set(60, 8), set(60, 8), set(60, 8, false)]),
      session(1, 19, 'bench', [set(60, 8)]),
      session(1, 20, 'odd', [set(40, 10)]),
      session(1, 21, 'none', [set(null, 20)]),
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
    // Seul l'exercice jamais classé est signalé, pas celui marqué « aucun groupe ».
    expect(tl.unassigned.map((e) => e.id)).toEqual(['odd']);
  });

  it('indique le repos restant, puis les jours écoulés', () => {
    expect(recovery(now - 10 * 3_600_000, now)).toEqual({ ready: false, text: '38 h' });
    expect(recovery(now - 47.5 * 3_600_000, now)).toEqual({ ready: false, text: '1 h' });
    expect(recovery(now - 3 * DAY, now)).toEqual({ ready: true, text: '3 j' });
  });
});
