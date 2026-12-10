import { describe, expect, it } from 'vitest';
import { parseBackup } from './backup';
import { fmtClock, fmtDuration, norm, parseNum } from './format';
import { searchExercises } from './search';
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

  it('refuse un fichier qui n’est pas une sauvegarde', () => {
    expect(() => parseBackup('pas du json')).toThrow();
    expect(() => parseBackup('{"app":"autre"}')).toThrow();
  });
});
