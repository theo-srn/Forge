// Résumé d'une séance passée, sous forme de ligne cliquable.
import { useMemo } from 'react';
import { fmtDate, fmtDuration, fmtWeekday, plural } from '../lib/format';
import { navigate } from '../lib/router';
import { historyIndex, summarize, workoutFlags } from '../lib/stats';
import { useStore } from '../lib/store';
import type { Workout } from '../lib/types';
import { Icon } from './Icon';

export function WorkoutRow({ workout }: { workout: Workout }) {
  const workouts = useStore((s) => s.workouts);
  const exercises = useStore((s) => s.exercises);
  const sum = useMemo(() => summarize(workout), [workout]);
  const records = workoutFlags(workout, historyIndex(workouts)).size;
  const title = useMemo(() => {
    if (workout.name) return workout.name;
    const names = new Map(exercises.map((e) => [e.id, e.name]));
    const list = workout.exercises.map((e) => names.get(e.exerciseId)).filter(Boolean);
    return list.length ? list.join(', ') : 'Séance';
  }, [workout, exercises]);
  const day = new Date(workout.startedAt).getDate();

  return (
    <button className="card wk-row" onClick={() => navigate(`/historique/${workout.id}`)}>
      <span className="wk-date" aria-label={fmtDate(workout.startedAt)}>
        <small>{fmtWeekday(workout.startedAt)}</small>
        <strong>{day}</strong>
      </span>
      <span className="wk-text">
        <strong>{title}</strong>
        <small>
          {fmtDuration((workout.endedAt ?? workout.startedAt) - workout.startedAt)} ·{' '}
          {plural(sum.exercises, 'exercice')} · {plural(sum.sets, 'série')}
        </small>
      </span>
      {records > 0 && (
        <span className="pr-chip" aria-label={plural(records, 'record')}>
          <Icon name="trophy" size={14} />
          {records}
        </span>
      )}
      <Icon name="chevronRight" size={18} className="muted" />
    </button>
  );
}
