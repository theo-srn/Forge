// Liste des exercices d'une séance et de leurs séries.
// Sert à la séance en cours (`live`) comme à la modification d'une séance passée.
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { beep, buzz, primeAudio } from '../lib/alert';
import { cx, describeSet, fmtClock, fmtLoad, fmtRelative, fmtSeconds, shortSet } from '../lib/format';
import { useLatest, useNow } from '../lib/hooks';
import { nextTarget } from '../lib/insights';
import { kindOf } from '../lib/kind';
import { navigate, useSheet } from '../lib/router';
import { type ExerciseHistory, historyIndex, liveFlags, prLabel, type PRKind } from '../lib/stats';
import { getState, setExerciseRest, startRest, stopRest, useStore } from '../lib/store';
import { toast } from '../lib/toast';
import type { Exercise, ID, Workout, WorkoutExercise, WorkoutSet } from '../lib/types';
import { addSet, moveEntry, patchSet, removeEntry, removeSet } from '../lib/workout';
import { KindRow, NoteSheet } from './ExerciseOptions';
import { Icon } from './Icon';
import { IconButton, NumberField, Sheet, SheetAction, Stepper } from './ui';

interface Handlers {
  patch: (entryId: ID, setId: ID, patch: Partial<WorkoutSet>) => void;
  /** Valide ou dévalide une série. Renvoie `false` si elle ne peut pas être validée (répétitions manquantes). */
  toggle: (entryId: ID, setId: ID) => boolean;
  /** Lance le chrono d'une série chronométrée. */
  startTimer: (entryId: ID, setId: ID) => void;
  add: (entryId: ID) => void;
  entryMenu: (entryId: ID) => void;
  setMenu: (entryId: ID, setId: ID) => void;
  note: (entryId: ID) => void;
}

/** Secondes écoulées depuis le départ du chrono d'une série (au moins 1). */
const timerSeconds = (startedAt: number) => Math.max(1, Math.round((Date.now() - startedAt) / 1000));

/**
 * Chrono d'une série chronométrée. Il compte à partir de zéro et signale la durée visée
 * (celle du champ, reprise de la dernière fois) ; l'arrêter enregistre la durée tenue.
 */
function SetTimer({
  set,
  index,
  onStart,
  onStop,
}: {
  set: WorkoutSet;
  index: number;
  onStart: () => void;
  onStop: () => void;
}) {
  const startedAt = set.timerAt;
  const running = startedAt !== undefined;
  const goal = set.reps && set.reps > 0 ? set.reps : null;
  const now = useNow(250, running);

  useEffect(() => {
    if (startedAt === undefined || !goal) return;
    const delay = startedAt + goal * 1000 - Date.now();
    if (delay <= 0) return;
    const timer = setTimeout(() => {
      const { sound, vibrate } = getState().settings;
      if (sound) beep();
      if (vibrate) buzz([160, 90, 160]);
    }, delay);
    return () => clearTimeout(timer);
  }, [startedAt, goal]);

  const elapsed = running ? Math.max(0, (now - startedAt) / 1000) : 0;
  const reached = running && goal !== null && elapsed >= goal;
  return (
    <button
      className={cx('set-timer', running && 'is-on', reached && 'is-reached')}
      onClick={running ? onStop : onStart}
      aria-label={
        running ? `Arrêter le chrono de la série ${index + 1}` : `Lancer le chrono de la série ${index + 1}`
      }
    >
      <Icon name={running ? 'stop' : 'play'} size={16} />
      <span>{running ? fmtClock(elapsed) : goal ? fmtSeconds(goal) : 'Départ'}</span>
    </button>
  );
}

function SetRow({
  entryId,
  set,
  index,
  prev,
  pr,
  live,
  assist,
  timed,
  handlers,
}: {
  entryId: ID;
  set: WorkoutSet;
  index: number;
  prev: string | null;
  pr: string | undefined;
  live: boolean;
  /** La charge saisie est une aide : affichée en positif, enregistrée en négatif. */
  assist: boolean;
  /** La seconde valeur est une durée en secondes. */
  timed: boolean;
  handlers: Handlers;
}) {
  const repsRef = useRef<HTMLInputElement>(null);
  const toggle = () => {
    if (!handlers.toggle(entryId, set.id)) repsRef.current?.focus();
  };
  return (
    <div className={cx('set-row', live && set.done && 'is-done', !live && 'is-edit')}>
      <button
        className={cx('set-num', pr && 'is-pr')}
        onClick={() => handlers.setMenu(entryId, set.id)}
        aria-label={`Série ${index + 1}${pr ? `, ${pr}` : ''} : options`}
      >
        {pr ? <Icon name="trophy" size={16} /> : index + 1}
      </button>
      {live &&
        (timed && !set.done ? (
          <SetTimer set={set} index={index} onStart={() => handlers.startTimer(entryId, set.id)} onStop={toggle} />
        ) : (
          <div className="set-prev">{prev ?? '—'}</div>
        ))}
      <NumberField
        className="set-input"
        decimal
        value={assist && set.weight !== null ? Math.abs(set.weight) : set.weight}
        onChange={(v) => handlers.patch(entryId, set.id, { weight: assist && v ? -v : v })}
        placeholder="—"
        ariaLabel={`Série ${index + 1}, ${assist ? 'aide' : 'charge'} en kg`}
      />
      <NumberField
        ref={repsRef}
        className="set-input"
        value={set.reps}
        onChange={(reps) => handlers.patch(entryId, set.id, { reps })}
        placeholder="—"
        ariaLabel={`Série ${index + 1}, ${timed ? 'durée en secondes' : 'répétitions'}`}
      />
      {live && (
        <button
          className="set-check"
          aria-pressed={set.done}
          aria-label={set.done ? `Série ${index + 1} validée` : `Valider la série ${index + 1}`}
          onClick={toggle}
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
  const kind = kindOf(exercise);
  const timed = kind === 'timed';
  // Une séance passée garde ses aides même si l'exercice ne se fait plus assisté.
  const assist = kind === 'assisted' || entry.sets.some((s) => (s.weight ?? 0) < 0);

  const flags = useMemo(() => (live ? liveFlags(entry, hist) : new Map<ID, PRKind>()), [live, entry, hist]);
  const target = useMemo(() => (live ? nextTarget(hist, kind) : null), [live, hist, kind]);
  const last = hist?.sessions[hist.sessions.length - 1];
  const bests = hist?.bests;

  let meta = 'Première fois : aucune perf enregistrée';
  if (last && bests) {
    const record = timed
      ? fmtSeconds(bests.reps)
      : bests.weight !== 0
        ? `${fmtLoad(bests.weight)} × ${bests.weightReps}`
        : `${bests.weightReps} reps`;
    meta = `Dernière fois ${fmtRelative(last.date)} · Record ${record}`;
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
          {exercise?.note && (
            <button className="ex-note" onClick={() => handlers.note(entry.id)} aria-label={`Note : ${exercise.note}`}>
              <Icon name="note" size={16} />
              <span>{exercise.note}</span>
            </button>
          )}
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
        {live && <span className="set-prev">{timed ? 'Chrono' : 'Précédent'}</span>}
        <span>{assist ? 'Aide' : 'kg'}</span>
        <span>{timed ? 'Sec.' : 'Reps'}</span>
        {live && <span />}
      </div>
      {entry.sets.map((set, i) => {
        const p = last?.sets[i];
        const pr = flags.get(set.id);
        return (
          <SetRow
            key={set.id}
            entryId={entry.id}
            set={set}
            index={i}
            prev={p ? shortSet(p.weight, p.reps, timed) : null}
            pr={pr && prLabel(pr, set.weight ?? 0, timed)}
            live={live}
            assist={assist}
            timed={timed}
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
  /** Séance en cours : validation des séries, chronos et records. */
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
  const noteSheet = useSheet();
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

        const patch: Partial<WorkoutSet> = { done: true, doneAt: Date.now() };
        // Chrono en cours : l'arrêter fixe la durée de la série.
        if (set.timerAt !== undefined) {
          patch.reps = timerSeconds(set.timerAt);
          patch.timerAt = undefined;
        }
        const reps = patch.reps ?? set.reps;
        if (!reps || reps <= 0) return false;

        const next = patchSet(workout, entryId, setId, patch);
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
          if (pr) {
            const timed = kindOf(exercise) === 'timed';
            toast(`${prLabel(pr, set.weight ?? 0, timed)} · ${describeSet(set.weight, reps, timed)}`, 'pr');
          }
        }
        return true;
      },
      startTimer: (entryId, setId) => {
        const { workout, onChange } = latest.current;
        const { settings } = getState();
        // Le son n'est autorisé qu'après un geste : on le prépare pour le signal de durée atteinte.
        if (settings.sound) primeAudio();
        if (settings.vibrate) buzz(12);
        // La récup en cours s'arrête là : son bip tomberait au milieu de la série.
        stopRest();
        onChange(patchSet(workout, entryId, setId, { timerAt: Date.now() }));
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
      note: (entryId) => {
        setTarget({ entryId });
        noteSheet.open();
      },
    }),
    [latest, entrySheet, setSheet, noteSheet],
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
  const targetTimed = kindOf(targetExercise) === 'timed';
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
            <>
              <SheetAction icon="history" onClick={() => navigate(`/exercices/${targetExercise.id}`)}>
                Voir l'historique et les records
              </SheetAction>
              <SheetAction
                icon="note"
                onClick={() => {
                  entrySheet.close();
                  noteSheet.open();
                }}
              >
                {targetExercise.note ? 'Modifier la note' : 'Ajouter une note (réglages machine…)'}
              </SheetAction>
            </>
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
          {targetExercise && <KindRow exercise={targetExercise} />}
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
              {targetSet.reps ? describeSet(targetSet.weight, targetSet.reps, targetTimed) : 'Série non renseignée'}
              {targetPr && ` — ${prLabel(targetPr, targetSet.weight ?? 0, targetTimed)}`}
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

      <NoteSheet sheet={noteSheet} exercise={targetExercise} />
    </>
  );
}
