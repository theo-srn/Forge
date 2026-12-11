// Onglet « Séance » : accueil quand rien n'est en cours, séance en direct sinon.
import { Fragment, useMemo, useState } from 'react';
import { ExercisePicker } from '../components/ExercisePicker';
import { Icon } from '../components/Icon';
import { MuscleGrid } from '../components/MuscleGrid';
import { ConfirmSheet, IconButton, Kg, Screen, Sheet, SheetAction, Tile, Toggle, TopBar } from '../components/ui';
import { WeekBars } from '../components/WeekBars';
import { WorkoutEditor } from '../components/WorkoutEditor';
import { WorkoutRow } from '../components/WorkoutRow';
import { backupReminder, SNOOZE_MS } from '../lib/backup';
import { exportNow } from '../lib/export';
import { daysAgo, fmtClock, fmtDuration, fmtNum, fmtRelative, fmtTime, plural } from '../lib/format';
import { useNow } from '../lib/hooks';
import { muscleTimeline, weeklyAverage, weeklyCounts } from '../lib/insights';
import { navigate, useSheet } from '../lib/router';
import { summarize } from '../lib/stats';
import {
  addExerciseToActive,
  discardWorkout,
  finishWorkout,
  startWorkout,
  updateActive,
  updateSettings,
  useStore,
} from '../lib/store';
import { toast } from '../lib/toast';
import type { Workout } from '../lib/types';
import { pendingSets, resolveEnd } from '../lib/workout';

export function SessionScreen() {
  const active = useStore((s) => s.active);
  return active ? <ActiveWorkout workout={active} /> : <Home />;
}

// ---------- Accueil ----------

function Home() {
  const workouts = useStore((s) => s.workouts);
  const templates = useStore((s) => s.templates);
  const exercises = useStore((s) => s.exercises);
  const settings = useStore((s) => s.settings);
  const names = useMemo(() => new Map(exercises.map((e) => [e.id, e.name])), [exercises]);

  const last = workouts[workouts.length - 1];
  const thisWeek = useMemo(() => {
    const now = new Date();
    const sinceMonday = (now.getDay() + 6) % 7;
    return workouts.filter((w) => daysAgo(w.startedAt) <= sinceMonday).length;
  }, [workouts]);
  const recent = useMemo(() => workouts.slice(-3).reverse(), [workouts]);

  // Rafraîchi chaque minute : le repos restant par groupe musculaire se décompte tout seul.
  const now = useNow(60_000);
  const weeks = useMemo(() => weeklyCounts(workouts, 8, now), [workouts, now]);
  const average = weeklyAverage(weeks, workouts[0]?.startedAt);
  const timeline = useMemo(() => muscleTimeline(workouts, exercises, 14, now), [workouts, exercises, now]);
  const reminder = useMemo(() => backupReminder(settings, workouts, now), [settings, workouts, now]);

  return (
    <Screen
      scrollKey="home"
      header={
        <TopBar
          title="Forge"
          right={<IconButton icon="sliders" label="Réglages" onClick={() => navigate('/reglages')} />}
        />
      }
    >
      <div className="hero">
        <p className="hero-kicker">
          {last
            ? `${plural(thisWeek, 'séance')} cette semaine · dernière ${fmtRelative(last.startedAt)}`
            : 'Aucune séance pour le moment'}
        </p>
        <h2 className="hero-title">{last ? 'Prêt pour la suite ?' : 'Première séance ?'}</h2>
        <button className="btn btn-primary btn-xl" onClick={() => startWorkout()}>
          <Icon name="play" size={22} />
          Démarrer une séance
        </button>
      </div>

      {reminder && (
        <div className="card backup-card">
          <div className="backup-text">
            <Icon name="download" size={22} />
            <p>
              <strong>Pense à sauvegarder</strong>
              {reminder.days === null
                ? reminder.unsaved === 1
                  ? "Ta séance n'est enregistrée que sur ce téléphone."
                  : `Tes ${reminder.unsaved} séances ne sont enregistrées que sur ce téléphone.`
                : `Dernière sauvegarde il y a ${reminder.days} jours : ${plural(reminder.unsaved, 'séance')} depuis.`}
            </p>
          </div>
          <div className="backup-actions">
            <button className="btn btn-ghost btn-sm" onClick={() => updateSettings({ backupSnoozedUntil: Date.now() + SNOOZE_MS })}>
              Plus tard
            </button>
            <button className="btn btn-primary btn-sm" onClick={() => void exportNow()}>
              Sauvegarder
            </button>
          </div>
        </div>
      )}

      <section className="section">
        <header className="section-head">
          <h2>Séances types</h2>
          <button className="link" onClick={() => navigate('/modele/nouveau')}>
            <Icon name="plus" size={18} />
            Créer
          </button>
        </header>
        {templates.length === 0 ? (
          <p className="hint-card">
            Crée des séances types (Push, Pull, Jambes…) pour charger tous tes exercices d'un seul tap, déjà
            pré-remplis avec tes dernières perfs.
          </p>
        ) : (
          <div className="stack">
            {templates.map((t) => {
              const list = t.exerciseIds.map((id) => names.get(id)).filter(Boolean);
              return (
                <div key={t.id} className="card tpl-card">
                  <button className="tpl-main" onClick={() => startWorkout(t.id)} aria-label={`Démarrer ${t.name}`}>
                    <span className="tpl-play">
                      <Icon name="play" size={20} />
                    </span>
                    <span className="tpl-text">
                      <strong>{t.name}</strong>
                      <small>{list.length ? list.join(' · ') : 'Aucun exercice'}</small>
                    </span>
                  </button>
                  <IconButton icon="edit" label={`Modifier ${t.name}`} onClick={() => navigate(`/modele/${t.id}`)} />
                </div>
              );
            })}
          </div>
        )}
      </section>

      {workouts.length > 0 && (
        <section className="section">
          <header className="section-head">
            <h2>Suivi</h2>
          </header>
          {(timeline.rows.length > 0 || timeline.unassigned.length > 0) && (
            <div className="card chart-card">
              <div className="chart-head">
                <h3 className="chart-title">Groupes musculaires sur 14 jours</h3>
              </div>
              {timeline.rows.length > 0 && <MuscleGrid timeline={timeline} now={now} />}
              {timeline.unassigned.length > 0 && (
                <p className="mg-missing">
                  Sans groupe musculaire :{' '}
                  {timeline.unassigned.map((e, i) => (
                    <Fragment key={e.id}>
                      {i > 0 && ', '}
                      <button className="link link-inline" onClick={() => navigate(`/exercices/${e.id}`)}>
                        {e.name}
                      </button>
                    </Fragment>
                  ))}
                </p>
              )}
            </div>
          )}
          <div className="card chart-card">
            <div className="chart-head">
              <h3 className="chart-title">Séances par semaine</h3>
              {average !== null && <span className="chart-stat">moyenne {fmtNum(average, 1)}</span>}
            </div>
            <WeekBars
              weeks={weeks}
              ariaLabel={`Séances par semaine, de la plus ancienne à la semaine en cours : ${weeks.map((w) => w.count).join(', ')}`}
            />
          </div>
        </section>
      )}

      {recent.length > 0 && (
        <section className="section">
          <header className="section-head">
            <h2>Dernières séances</h2>
            <button className="link" onClick={() => navigate('/historique', { replace: true })}>
              Tout voir
            </button>
          </header>
          <div className="stack">
            {recent.map((w) => (
              <WorkoutRow key={w.id} workout={w} />
            ))}
          </div>
        </section>
      )}
    </Screen>
  );
}

// ---------- Séance en cours ----------

function SessionClock({ startedAt }: { startedAt: number }) {
  const now = useNow(1000);
  return <span className="session-clock">{fmtClock((now - startedAt) / 1000)}</span>;
}

function ActiveWorkout({ workout }: { workout: Workout }) {
  const picker = useSheet();
  const finish = useSheet();
  const menu = useSheet();
  const discard = useSheet();
  const present = useMemo(() => new Set(workout.exercises.map((e) => e.exerciseId)), [workout.exercises]);

  return (
    <Screen
      scrollKey={`active-${workout.id}`}
      header={
        <header className="session-head">
          <div className="session-info">
            <span className="session-name">{workout.name || 'Séance en cours'}</span>
            <SessionClock startedAt={workout.startedAt} />
          </div>
          <IconButton icon="more" label="Options de la séance" onClick={menu.open} />
          <button className="btn btn-primary btn-sm" onClick={finish.open}>
            Terminer
          </button>
        </header>
      }
    >
      {workout.exercises.length === 0 && (
        <div className="session-empty">
          <h2>C'est parti !</h2>
          <p>Ajoute ton premier exercice : tes séries de la dernière fois seront reprises automatiquement.</p>
        </div>
      )}

      <WorkoutEditor workout={workout} onChange={updateActive} live />

      <button className="btn btn-dashed" onClick={picker.open}>
        <Icon name="plus" size={22} />
        Ajouter un exercice
      </button>

      <ExercisePicker sheet={picker} exclude={present} onPick={(e) => addExerciseToActive(e.id)} />

      <FinishSheet sheet={finish} workout={workout} />

      <Sheet sheet={menu} title="Séance">
        <div className="sheet-body">
          <p className="sheet-note">
            <Icon name="timer" size={18} />
            Commencée à {fmtTime(workout.startedAt)}
          </p>
          <SheetAction
            icon="trash"
            danger
            onClick={() => {
              menu.close();
              discard.open();
            }}
          >
            Abandonner la séance
          </SheetAction>
        </div>
      </Sheet>

      <ConfirmSheet
        sheet={discard}
        title="Abandonner la séance ?"
        confirmLabel="Abandonner"
        danger
        onConfirm={() => {
          discardWorkout();
          toast('Séance abandonnée');
        }}
      >
        Rien ne sera enregistré : les séries saisies pendant cette séance seront perdues.
      </ConfirmSheet>
    </Screen>
  );
}

function FinishSheet({ sheet, workout }: { sheet: ReturnType<typeof useSheet>; workout: Workout }) {
  const [includeUnchecked, setIncludeUnchecked] = useState(false);
  if (!sheet.isOpen) return null;

  const now = Date.now();
  const done = summarize(workout);
  const pending = pendingSets(workout);
  const sets = done.sets + (includeUnchecked ? pending : 0);
  const end = resolveEnd(workout, now);
  const shortened = end < now;
  const nothing = sets === 0;

  return (
    <Sheet sheet={sheet} title={nothing ? 'Aucune série validée' : 'Terminer la séance ?'}>
      <div className="sheet-body">
        {nothing ? (
          <p className="sheet-text">
            Coche au moins une série pour enregistrer cette séance. Si tu termines maintenant, elle sera abandonnée.
          </p>
        ) : (
          <div className="tiles tiles-3">
            <Tile label="Durée" value={fmtDuration(end - workout.startedAt)} />
            <Tile label="Séries" value={sets} />
            <Tile label="Volume" value={<Kg v={done.volume} digits={0} />} />
          </div>
        )}

        {shortened && !nothing && (
          <p className="sheet-note">
            <Icon name="timer" size={18} />
            Dernière série validée à {fmtTime(end - 60_000)} : la fin de séance est fixée à cette heure.
          </p>
        )}

        {pending > 0 && (
          <label className="row">
            <span className="row-text">
              <strong>
                {pending === 1 ? 'Compter la série non cochée' : `Compter les ${pending} séries non cochées`}
              </strong>
              <small>Sinon, seules les séries cochées sont enregistrées.</small>
            </span>
            <Toggle
              checked={includeUnchecked}
              onChange={setIncludeUnchecked}
              label="Compter aussi les séries non cochées"
            />
          </label>
        )}

        <button
          className={nothing ? 'btn btn-danger' : 'btn btn-primary'}
          onClick={() => {
            const saved = finishWorkout(includeUnchecked);
            if (saved) {
              toast('Séance enregistrée');
              navigate(`/historique/${saved.id}`);
            } else {
              toast('Séance abandonnée');
            }
          }}
        >
          {nothing ? 'Abandonner la séance' : 'Terminer et enregistrer'}
        </button>
        <button className="btn btn-ghost" onClick={sheet.close}>
          Continuer la séance
        </button>
      </div>
    </Sheet>
  );
}
