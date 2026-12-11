// Onglet « Historique » : séances passées, puis détail et modification d'une séance.
import { useMemo, useState } from 'react';
import { ExercisePicker } from '../components/ExercisePicker';
import { Icon } from '../components/Icon';
import { ConfirmSheet, Empty, IconButton, Kg, Screen, Sheet, SheetAction, Tile, TopBar } from '../components/ui';
import { WorkoutEditor } from '../components/WorkoutEditor';
import { WorkoutRow } from '../components/WorkoutRow';
import { feelLabel, feelLevel } from '../lib/feel';
import {
  describeSet,
  fmtDateLong,
  fmtDuration,
  fmtMonth,
  fmtSpeed,
  fmtTime,
  REPS_FORMAT,
  speedOf,
} from '../lib/format';
import { sessionReview } from '../lib/insights';
import { formatOf, kindOf } from '../lib/kind';
import { goBack, navigate, useSheet } from '../lib/router';
import { historyIndex, prLabel, summarize, workoutFlags } from '../lib/stats';
import { deleteWorkout, saveWorkout, useStore } from '../lib/store';
import { toast } from '../lib/toast';
import type { Workout } from '../lib/types';
import { buildEntry, finalize } from '../lib/workout';

export function HistoryScreen() {
  const workouts = useStore((s) => s.workouts);
  const groups = useMemo(() => {
    const out: { month: string; items: Workout[] }[] = [];
    for (let i = workouts.length - 1; i >= 0; i--) {
      const month = fmtMonth(workouts[i].startedAt);
      const group = out[out.length - 1];
      if (group?.month === month) group.items.push(workouts[i]);
      else out.push({ month, items: [workouts[i]] });
    }
    return out;
  }, [workouts]);

  return (
    <Screen scrollKey="history" header={<TopBar title="Historique" />}>
      {groups.length === 0 ? (
        <Empty icon="history" title="Aucune séance enregistrée">
          Tes séances terminées apparaîtront ici, de la plus récente à la plus ancienne.
        </Empty>
      ) : (
        groups.map((g) => (
          <section key={g.month} className="section">
            <header className="section-head">
              <h2>{g.month}</h2>
              <span className="section-count">{g.items.length}</span>
            </header>
            <div className="stack">
              {g.items.map((w) => (
                <WorkoutRow key={w.id} workout={w} />
              ))}
            </div>
          </section>
        ))
      )}
    </Screen>
  );
}

export function WorkoutDetailScreen({ id }: { id: string }) {
  const workout = useStore((s) => s.workouts.find((w) => w.id === id));
  const [draft, setDraft] = useState<Workout | null>(null);

  if (!workout) {
    return (
      <Screen header={<TopBar title="Séance" back="/historique" />}>
        <Empty icon="history" title="Séance introuvable">
          Cette séance a été supprimée.
        </Empty>
      </Screen>
    );
  }
  if (draft) return <EditWorkout draft={draft} setDraft={setDraft} />;
  return <ViewWorkout workout={workout} onEdit={() => setDraft(workout)} />;
}

const REVIEW_ICON = { up: 'trendUp', down: 'trendDown', flat: 'trendFlat', new: 'plus' } as const;

function ViewWorkout({ workout, onEdit }: { workout: Workout; onEdit: () => void }) {
  const workouts = useStore((s) => s.workouts);
  const exercises = useStore((s) => s.exercises);
  const names = useMemo(() => new Map(exercises.map((e) => [e.id, e.name])), [exercises]);
  const formats = useMemo(() => new Map(exercises.map((e) => [e.id, formatOf(e)])), [exercises]);
  const index = historyIndex(workouts);
  const flags = workoutFlags(workout, index);
  const sum = useMemo(() => summarize(workout), [workout]);
  const review = useMemo(
    () =>
      sessionReview(workout, index, (id) => formats.get(id) ?? REPS_FORMAT).filter((r) => names.has(r.exerciseId)),
    [workout, index, formats, names],
  );
  const progress = review.filter((r) => r.delta.dir === 'up').length;
  const compared = review.filter((r) => r.delta.dir !== 'new').length;
  const menu = useSheet();
  const remove = useSheet();
  const end = workout.endedAt ?? workout.startedAt;

  return (
    <Screen
      header={
        <TopBar
          title={workout.name || 'Séance'}
          back="/historique"
          right={<IconButton icon="more" label="Options de la séance" onClick={menu.open} />}
        />
      }
    >
      <p className="detail-date">
        {fmtDateLong(workout.startedAt)} · {fmtTime(workout.startedAt)} – {fmtTime(end)}
      </p>

      <div className="tiles tiles-4">
        <Tile label="Durée" value={fmtDuration(end - workout.startedAt)} />
        <Tile label="Séries" value={sum.sets} />
        <Tile label="Volume" value={<Kg v={sum.volume} digits={0} />} />
        <Tile label="Records" value={flags.size} />
      </div>

      {review.length > 0 && (
        <section className="card review" aria-label="Bilan de la séance">
          <header className="review-head">
            <h2 className="chart-title">Bilan par rapport à la dernière fois</h2>
            {compared > 0 && (
              <span className="chart-stat">
                {progress} / {compared} en progrès
              </span>
            )}
          </header>
          <ul>
            {review.map((r) => (
              <li key={r.exerciseId} className={`review-row is-${r.delta.dir}`}>
                <Icon name={REVIEW_ICON[r.delta.dir]} size={18} />
                <span className="review-name">{names.get(r.exerciseId)}</span>
                <span className="review-text">{r.delta.text}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {workout.exercises.map((entry) => (
        <article key={entry.id} className="card ex-card">
          <header className="ex-head">
            <button
              className="ex-name"
              disabled={!names.has(entry.exerciseId)}
              onClick={() => navigate(`/exercices/${entry.exerciseId}`)}
            >
              <span>{names.get(entry.exerciseId) ?? 'Exercice supprimé'}</span>
              {names.has(entry.exerciseId) && <Icon name="chevronRight" size={18} />}
            </button>
          </header>
          <ol className="set-list">
            {entry.sets.map((s, i) => {
              const pr = flags.get(s.id);
              const format = formats.get(entry.exerciseId) ?? REPS_FORMAT;
              const speed =
                format.unit && s.distance && s.reps ? fmtSpeed(speedOf(s.distance, s.reps, format.unit), format.unit) : null;
              return (
                <li key={s.id}>
                  <span className="set-num">{i + 1}</span>
                  <span className="set-value">
                    {describeSet(s.weight, s.reps, format, s.distance)}
                    {speed && <small>{speed}</small>}
                  </span>
                  {s.feel && (
                    <span className={`feel-tag is-${feelLevel(s.feel)}`}>
                      <span className="level-dot" />
                      {feelLabel(s.feel)}
                    </span>
                  )}
                  {pr && (
                    <span className="pr-chip">
                      <Icon name="trophy" size={14} />
                      {prLabel(pr, s.weight ?? 0, format)}
                    </span>
                  )}
                </li>
              );
            })}
          </ol>
        </article>
      ))}

      <Sheet sheet={menu} title="Séance">
        <div className="sheet-body">
          <SheetAction
            icon="edit"
            onClick={() => {
              menu.close();
              onEdit();
            }}
          >
            Modifier la séance
          </SheetAction>
          <SheetAction icon="bookmark" onClick={() => navigate(`/modele/nouveau/${workout.id}`)}>
            En faire une séance type
          </SheetAction>
          <SheetAction
            icon="trash"
            danger
            onClick={() => {
              menu.close();
              remove.open();
            }}
          >
            Supprimer la séance
          </SheetAction>
        </div>
      </Sheet>

      <ConfirmSheet
        sheet={remove}
        title="Supprimer cette séance ?"
        confirmLabel="Supprimer"
        danger
        onConfirm={() => {
          deleteWorkout(workout.id);
          toast('Séance supprimée');
          goBack('/historique');
        }}
      >
        Les perfs de cette séance disparaîtront de l'historique de tes exercices. Cette action est définitive.
      </ConfirmSheet>
    </Screen>
  );
}

function EditWorkout({ draft, setDraft }: { draft: Workout; setDraft: (w: Workout | null) => void }) {
  const workouts = useStore((s) => s.workouts);
  const picker = useSheet();
  const present = useMemo(() => new Set(draft.exercises.map((e) => e.exerciseId)), [draft.exercises]);

  const save = () => {
    const cleaned = finalize(draft, true, Date.now());
    if (!cleaned) {
      toast('Garde au moins une série avec des répétitions', 'error');
      return;
    }
    saveWorkout(cleaned);
    setDraft(null);
    toast('Séance modifiée');
  };

  return (
    <Screen
      header={
        <header className="topbar topbar-sub">
          <button className="link" onClick={() => setDraft(null)}>
            Annuler
          </button>
          <h1 className="topbar-title is-center">Modifier</h1>
          <button className="btn btn-primary btn-sm" onClick={save}>
            Enregistrer
          </button>
        </header>
      }
    >
      <WorkoutEditor workout={draft} onChange={setDraft} live={false} />
      <button className="btn btn-dashed" onClick={picker.open}>
        <Icon name="plus" size={22} />
        Ajouter un exercice
      </button>
      <ExercisePicker
        sheet={picker}
        exclude={present}
        onPick={(e) => {
          // Pré-remplissage à partir des séances antérieures à celle-ci uniquement.
          const before = historyIndex(workouts.filter((w) => w.startedAt < draft.startedAt));
          setDraft({ ...draft, exercises: [...draft.exercises, buildEntry(e.id, before.get(e.id), kindOf(e))] });
        }}
      />
    </Screen>
  );
}
