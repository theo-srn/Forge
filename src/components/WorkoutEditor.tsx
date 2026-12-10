// Liste des exercices d'une séance et de leurs séries.
// Sert à la séance en cours (`live`) comme à la modification d'une séance passée.
import { memo, useCallback, useMemo, useRef, useState } from 'react';
import { buzz, primeAudio } from '../lib/alert';
import { cx, fmtClock, fmtKg, fmtNum, fmtRelative } from '../lib/format';
import { useLatest } from '../lib/hooks';
import { nextTarget } from '../lib/insights';
import { navigate, useSheet } from '../lib/router';
import { type ExerciseHistory, historyIndex, liveFlags, PR_LABEL, type PRKind } from '../lib/stats';
import { getState, setExerciseRest, startRest, useStore } from '../lib/store';
import { toast } from '../lib/toast';
import type { Exercise, ID, Workout, WorkoutExercise, WorkoutSet } from '../lib/types';
import { addSet, moveEntry, patchSet, removeEntry, removeSet } from '../lib/workout';
import { Icon } from './Icon';
import { IconButton, NumberField, Sheet, SheetAction, Stepper } from './ui';

/** "60 kg × 10", ou "10 reps" sans charge. */
export function describeSet(weight: number | null, reps: number | null): string {
  const r = reps ?? 0;
  return weight && weight > 0 ? `${fmtKg(weight)} × ${r}` : `${r} reps`;
}

/** Forme courte pour la colonne « Précédent » : "60 × 10". */
const shortSet = (weight: number, reps: number) => (weight > 0 ? `${fmtNum(weight)} × ${reps}` : `${reps} reps`);

interface Handlers {
  patch: (entryId: ID, setId: ID, patch: Partial<WorkoutSet>) => void;
  /** Renvoie `false` si la série ne peut pas être validée (répétitions manquantes). */
  toggle: (entryId: ID, setId: ID) => boolean;
  add: (entryId: ID) => void;
  entryMenu: (entryId: ID) => void;
  setMenu: (entryId: ID, setId: ID) => void;
}

function SetRow({
  entryId,
  set,
  index,
  prev,
  pr,
  live,
  handlers,
}: {
  entryId: ID;
  set: WorkoutSet;
  index: number;
  prev: string | null;
  pr: PRKind | undefined;
  live: boolean;
  handlers: Handlers;
}) {
  const repsRef = useRef<HTMLInputElement>(null);
  return (
    <div className={cx('set-row', live && set.done && 'is-done', !live && 'is-edit')}>
      <button
        className={cx('set-num', pr && 'is-pr')}
        onClick={() => handlers.setMenu(entryId, set.id)}
        aria-label={`Série ${index + 1}${pr ? `, ${PR_LABEL[pr]}` : ''} : options`}
      >
        {pr ? <Icon name="trophy" size={16} /> : index + 1}
      </button>
      {live && <div className="set-prev">{prev ?? '—'}</div>}
      <NumberField
        className="set-input"
        decimal
        value={set.weight}
        onChange={(weight) => handlers.patch(entryId, set.id, { weight })}
        placeholder="—"
        ariaLabel={`Série ${index + 1}, charge en kg`}
      />
      <NumberField
        ref={repsRef}
        className="set-input"
        value={set.reps}
        onChange={(reps) => handlers.patch(entryId, set.id, { reps })}
        placeholder="—"
        ariaLabel={`Série ${index + 1}, répétitions`}
      />
      {live && (
        <button
          className="set-check"
          aria-pressed={set.done}
          aria-label={set.done ? `Série ${index + 1} validée` : `Valider la série ${index + 1}`}
          onClick={() => {
            if (!handlers.toggle(entryId, set.id)) repsRef.current?.focus();
          }}
        >
          <Icon name="check" size={22} />
        </button>
      )}
    </div>
  );
}

const ExerciseCard = memo(function ExerciseCard({
  entry,
  exercise,
  hist,
  live,
  handlers,
}: {
  entry: WorkoutExercise;
  exercise: Exercise | undefined;
  hist: ExerciseHistory | undefined;
  live: boolean;
  handlers: Handlers;
}) {
  const flags = useMemo(() => (live ? liveFlags(entry, hist) : new Map<ID, PRKind>()), [live, entry, hist]);
  const target = useMemo(() => (live ? nextTarget(hist) : null), [live, hist]);
  const last = hist?.sessions[hist.sessions.length - 1];
  const bests = hist?.bests;

  let meta: string;
  if (!last) meta = 'Première fois : aucune perf enregistrée';
  else {
    const record =
      bests && bests.weight > 0
        ? ` · Record ${fmtKg(bests.weight)} × ${bests.weightReps}`
        : bests && bests.reps > 0
          ? ` · Record ${bests.reps} reps`
          : '';
    meta = `Dernière fois ${fmtRelative(last.date)}${record}`;
  }

  return (
    <article className="card ex-card">
      <header className="ex-head">
        <button
          className="ex-name"
          onClick={() => exercise && navigate(`/exercices/${exercise.id}`)}
          disabled={!exercise}
        >
          <span>{exercise?.name ?? 'Exercice supprimé'}</span>
          {exercise && <Icon name="chevronRight" size={18} />}
        </button>
        <IconButton icon="more" label="Options de l'exercice" onClick={() => handlers.entryMenu(entry.id)} />
      </header>
      {live && (
        <div className="ex-info">
          <p className="ex-meta">{meta}</p>
          {target && (
            <p className="ex-target">
              <Icon name="target" size={16} />
              Objectif : {target.text}
            </p>
          )}
        </div>
      )}

      <div className={cx('set-row set-header', !live && 'is-edit')} aria-hidden="true">
        <span>Série</span>
        {live && <span className="set-prev">Précédent</span>}
        <span>kg</span>
        <span>Reps</span>
        {live && <span />}
      </div>
      {entry.sets.map((set, i) => {
        const p = last?.sets[i];
        return (
          <SetRow
            key={set.id}
            entryId={entry.id}
            set={set}
            index={i}
            prev={p ? shortSet(p.weight, p.reps) : null}
            pr={flags.get(set.id)}
            live={live}
            handlers={handlers}
          />
        );
      })}
      <button className="ex-add-set" onClick={() => handlers.add(entry.id)}>
        <Icon name="plus" size={18} />
        Ajouter une série
      </button>
    </article>
  );
});

export function WorkoutEditor({
  workout,
  onChange,
  live,
}: {
  workout: Workout;
  onChange: (next: Workout) => void;
  /** Séance en cours : validation des séries, chrono de récup et records. */
  live: boolean;
}) {
  const exercises = useStore((s) => s.exercises);
  const workouts = useStore((s) => s.workouts);
  const defaultRest = useStore((s) => s.settings.restSeconds);
  const index = historyIndex(workouts);
  const byId = useMemo(() => new Map(exercises.map((e) => [e.id, e])), [exercises]);

  const latest = useLatest({ workout, onChange, live });
  const entrySheet = useSheet();
  const setSheet = useSheet();
  const [target, setTarget] = useState<{ entryId: ID; setId?: ID } | null>(null);

  const handlers = useMemo<Handlers>(
    () => ({
      patch: (entryId, setId, patch) => {
        const { workout, onChange } = latest.current;
        onChange(patchSet(workout, entryId, setId, patch));
      },
      toggle: (entryId, setId) => {
        const { workout, onChange, live } = latest.current;
        const entry = workout.exercises.find((e) => e.id === entryId);
        const set = entry?.sets.find((s) => s.id === setId);
        if (!entry || !set) return true;
        if (set.done) {
          onChange(patchSet(workout, entryId, setId, { done: false, doneAt: undefined }));
          return true;
        }
        if (!set.reps || set.reps <= 0) return false;

        const next = patchSet(workout, entryId, setId, { done: true, doneAt: Date.now() });
        onChange(next);
        if (live) {
          const state = getState();
          const exercise = state.exercises.find((e) => e.id === entry.exerciseId);
          if (state.settings.sound) primeAudio();
          if (state.settings.vibrate) buzz(12);
          startRest(exercise?.restSeconds ?? state.settings.restSeconds, exercise?.name ?? '');
          const hist = historyIndex(state.workouts).get(entry.exerciseId);
          const updated = next.exercises.find((e) => e.id === entryId);
          const pr = updated && liveFlags(updated, hist).get(setId);
          if (pr) toast(`${PR_LABEL[pr]} · ${describeSet(set.weight, set.reps)}`, 'pr');
        }
        return true;
      },
      add: (entryId) => {
        const { workout, onChange } = latest.current;
        onChange(addSet(workout, entryId));
      },
      entryMenu: (entryId) => {
        setTarget({ entryId });
        entrySheet.open();
      },
      setMenu: (entryId, setId) => {
        setTarget({ entryId, setId });
        setSheet.open();
      },
    }),
    [latest, entrySheet, setSheet],
  );

  const apply = useCallback(
    (fn: (w: Workout) => Workout) => {
      const { workout, onChange } = latest.current;
      onChange(fn(workout));
    },
    [latest],
  );

  const targetIndex = target ? workout.exercises.findIndex((e) => e.id === target.entryId) : -1;
  const targetEntry = targetIndex >= 0 ? workout.exercises[targetIndex] : undefined;
  const targetExercise = targetEntry ? byId.get(targetEntry.exerciseId) : undefined;
  const targetSetIndex = targetEntry && target?.setId ? targetEntry.sets.findIndex((s) => s.id === target.setId) : -1;
  const targetSet = targetSetIndex >= 0 ? targetEntry?.sets[targetSetIndex] : undefined;
  const targetPr =
    live && targetEntry && targetSet ? liveFlags(targetEntry, index.get(targetEntry.exerciseId)).get(targetSet.id) : undefined;
  const targetRest = targetExercise?.restSeconds ?? defaultRest;

  return (
    <>
      {workout.exercises.map((entry) => (
        <ExerciseCard
          key={entry.id}
          entry={entry}
          exercise={byId.get(entry.exerciseId)}
          hist={index.get(entry.exerciseId)}
          live={live}
          handlers={handlers}
        />
      ))}

      <Sheet sheet={entrySheet} title={targetExercise?.name ?? 'Exercice'}>
        <div className="sheet-body">
          {targetExercise && (
            <SheetAction icon="history" onClick={() => navigate(`/exercices/${targetExercise.id}`)}>
              Voir l'historique et les records
            </SheetAction>
          )}
          {live && targetExercise && (
            <div className="row">
              <span className="row-text">
                <strong>Temps de récup</strong>
                <small>
                  {targetExercise.restSeconds === undefined ? 'Réglage par défaut' : 'Propre à cet exercice'}
                </small>
              </span>
              <Stepper
                display={fmtClock(targetRest)}
                onMinus={() => setExerciseRest(targetExercise.id, Math.max(15, targetRest - 15))}
                onPlus={() => setExerciseRest(targetExercise.id, Math.min(600, targetRest + 15))}
                minusLabel="Réduire la récup de 15 secondes"
                plusLabel="Allonger la récup de 15 secondes"
              />
            </div>
          )}
          <SheetAction
            icon="arrowUp"
            disabled={targetIndex <= 0}
            onClick={() => {
              if (target) apply((w) => moveEntry(w, target.entryId, -1));
              entrySheet.close();
            }}
          >
            Monter dans la séance
          </SheetAction>
          <SheetAction
            icon="arrowDown"
            disabled={targetIndex < 0 || targetIndex >= workout.exercises.length - 1}
            onClick={() => {
              if (target) apply((w) => moveEntry(w, target.entryId, 1));
              entrySheet.close();
            }}
          >
            Descendre dans la séance
          </SheetAction>
          <SheetAction
            icon="trash"
            danger
            onClick={() => {
              if (target) apply((w) => removeEntry(w, target.entryId));
              entrySheet.close();
            }}
          >
            Retirer de la séance
          </SheetAction>
        </div>
      </Sheet>

      <Sheet sheet={setSheet} title={targetSet ? `Série ${targetSetIndex + 1}` : 'Série'}>
        <div className="sheet-body">
          {targetSet && (
            <p className="sheet-note">
              {targetPr && <Icon name="trophy" size={18} className="gold" />}
              {targetSet.reps ? describeSet(targetSet.weight, targetSet.reps) : 'Série non renseignée'}
              {targetPr && ` — ${PR_LABEL[targetPr]}`}
            </p>
          )}
          <SheetAction
            icon="trash"
            danger
            onClick={() => {
              if (target?.setId) apply((w) => removeSet(w, target.entryId, target.setId!));
              setSheet.close();
            }}
          >
            Supprimer la série
          </SheetAction>
        </div>
      </Sheet>
    </>
  );
}
