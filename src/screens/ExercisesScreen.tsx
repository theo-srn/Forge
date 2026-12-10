// Onglet « Exercices » : bibliothèque, puis fiche d'un exercice (records, courbe, historique).
import { useMemo, useState } from 'react';
import { KindRow, NoteSheet } from '../components/ExerciseOptions';
import { useLastUsed } from '../components/ExercisePicker';
import { Icon } from '../components/Icon';
import { type ChartPoint, LineChart } from '../components/LineChart';
import {
  ConfirmSheet,
  Empty,
  IconButton,
  Kg,
  Screen,
  Segmented,
  Sheet,
  SheetAction,
  Stepper,
  Tile,
  TopBar,
} from '../components/ui';
import {
  cleanName,
  cx,
  fmtClock,
  fmtDate,
  fmtDateWeekday,
  fmtDistance,
  fmtEffort,
  fmtLoad,
  fmtNum,
  fmtRelative,
  fmtSeconds,
  fmtSigned,
  fmtSpeed,
  plural,
  shortSet,
  speedOf,
} from '../lib/format';
import { trend } from '../lib/insights';
import { formatOf } from '../lib/kind';
import { muscleLabel, MUSCLES, musclesOf } from '../lib/muscles';
import { goBack, navigate, useSheet } from '../lib/router';
import { searchExercises } from '../lib/search';
import { type ExerciseHistory, historyIndex, prLabel } from '../lib/stats';
import {
  createExercise,
  deleteExercise,
  renameExercise,
  setExerciseMuscles,
  setExerciseRest,
  useStore,
} from '../lib/store';
import { toast } from '../lib/toast';
import type { CardioUnit, Exercise, MuscleId } from '../lib/types';

export function ExercisesScreen() {
  const exercises = useStore((s) => s.exercises);
  const workouts = useStore((s) => s.workouts);
  const lastUsed = useLastUsed();
  const [query, setQuery] = useState('');
  const index = historyIndex(workouts);

  const { matches, exact } = useMemo(() => {
    const res = searchExercises(exercises, query, lastUsed);
    // Sans recherche : ordre alphabétique, plus simple pour retrouver un exercice.
    if (!query.trim()) res.matches.sort((a, b) => a.name.localeCompare(b.name, 'fr'));
    return res;
  }, [exercises, query, lastUsed]);
  const name = cleanName(query);
  const canCreate = name.length > 0 && !exact;

  const create = () => {
    const created = createExercise(name);
    if (created) {
      setQuery('');
      navigate(`/exercices/${created.id}`);
    }
  };

  return (
    <Screen
      scrollKey="exercises"
      header={
        <>
          <TopBar title="Exercices" />
          <form
            className="search-bar"
            onSubmit={(e) => {
              e.preventDefault();
              if (exact) navigate(`/exercices/${exact.id}`);
              else if (canCreate) create();
            }}
          >
            <div className="search-field">
              <Icon name="search" size={20} />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Chercher ou créer un exercice"
                aria-label="Chercher ou créer un exercice"
                enterKeyHint="search"
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                maxLength={60}
              />
              {query && (
                <button type="button" className="search-clear" onClick={() => setQuery('')} aria-label="Effacer">
                  <Icon name="x" size={18} />
                </button>
              )}
            </div>
          </form>
        </>
      }
    >
      {canCreate && (
        <button className="card list-row list-create" onClick={create}>
          <span className="picker-badge">
            <Icon name="plus" size={20} />
          </span>
          <span className="list-text">
            <strong>Créer « {name} »</strong>
            <small>Nouvel exercice</small>
          </span>
        </button>
      )}

      {exercises.length === 0 && !canCreate ? (
        <Empty icon="list" title="Ta bibliothèque est vide">
          Elle se remplit toute seule : chaque exercice ajouté pendant une séance y est enregistré, avec
          l'historique de tes perfs.
        </Empty>
      ) : (
        <div className="stack">
          {matches.map((e) => {
            const hist = index.get(e.id);
            const used = lastUsed.get(e.id);
            const best = hist?.bests;
            const { timed, unit } = formatOf(e);
            // Repère affiché à droite : distance ou durée, charge (ou aide) record, sinon répétitions.
            const value = !best
              ? null
              : unit
                ? best.distance > 0
                  ? fmtDistance(best.distance, unit)
                  : fmtEffort(best.reps)
                : timed
                  ? fmtSeconds(best.reps)
                  : best.weight !== 0
                    ? fmtLoad(best.weight)
                    : `${best.weightReps} reps`;
            return (
              <button key={e.id} className="card list-row" onClick={() => navigate(`/exercices/${e.id}`)}>
                <span className="list-text">
                  <strong>{e.name}</strong>
                  <small>
                    {used
                      ? `${plural(hist?.sessions.length ?? 0, 'séance')} · dernière ${fmtRelative(used)}`
                      : 'Jamais réalisé'}
                  </small>
                </span>
                {value && <span className="list-value">{value}</span>}
                <Icon name="chevronRight" size={18} className="muted" />
              </button>
            );
          })}
          {matches.length === 0 && !canCreate && <p className="hint-card">Aucun exercice ne correspond.</p>}
        </div>
      )}
    </Screen>
  );
}

// ---------- Fiche d'un exercice ----------

type Metric = 'weight' | 'e1rm' | 'volume' | 'maxReps' | 'totalReps' | 'distance' | 'speed' | 'minutes';

const TREND_ICON = { up: 'trendUp', down: 'trendDown', flat: 'trendFlat' } as const;

interface MetricInfo {
  label: string;
  title: string;
  unit: string;
}

const METRICS: Record<Metric, MetricInfo> = {
  weight: { label: 'Charge max', title: 'Charge maximale par séance', unit: 'kg' },
  e1rm: { label: '1RM estimé', title: '1RM estimé par séance', unit: 'kg' },
  volume: { label: 'Volume', title: 'Volume par séance (charge × reps)', unit: 'kg' },
  maxReps: { label: 'Reps max', title: 'Meilleure série par séance', unit: 'reps' },
  totalReps: { label: 'Reps totales', title: 'Répétitions totales par séance', unit: 'reps' },
  distance: { label: 'Distance', title: 'Distance par séance', unit: 'km' },
  speed: { label: 'Vitesse', title: 'Vitesse moyenne par séance', unit: 'km/h' },
  minutes: { label: 'Durée', title: 'Durée par séance', unit: 'min' },
};

/** Libellés d'une mesure, adaptés aux exercices chronométrés et assistés, et à l'unité en cardio. */
function metricInfo(metric: Metric, timed: boolean, aid: boolean, unit: CardioUnit | null): MetricInfo {
  if (metric === 'distance' && unit === 'floors') return { label: 'Étages', title: 'Étages par séance', unit: 'étages' };
  if (metric === 'distance' && unit === 'm') return { ...METRICS.distance, unit: 'm' };
  if (metric === 'speed' && unit === 'floors') return { ...METRICS.speed, unit: 'étages/min' };
  if (timed && metric === 'maxReps') return { label: 'Durée max', title: 'Meilleure série par séance', unit: 's' };
  if (timed && metric === 'totalReps') return { label: 'Durée totale', title: 'Durée totale par séance', unit: 's' };
  if (aid && metric === 'weight') return { label: 'Charge', title: 'Charge par séance (aide en négatif)', unit: 'kg' };
  return METRICS[metric];
}

function metricValue(metric: Metric, s: ExerciseHistory['sessions'][number], unit: CardioUnit | null): number {
  switch (metric) {
    case 'distance':
      return s.distance;
    case 'speed':
      return speedOf(s.distance, s.distanceSeconds, unit ?? 'km');
    case 'minutes':
      return s.totalReps / 60;
    case 'weight':
      return s.topWeight;
    case 'e1rm':
      return s.bestE1rm;
    case 'volume':
      return s.volume;
    case 'maxReps':
      return s.maxReps;
    case 'totalReps':
      return s.totalReps;
  }
}

export function ExerciseDetailScreen({ id }: { id: string }) {
  const exercise = useStore((s) => s.exercises.find((e) => e.id === id));
  if (!exercise) {
    return (
      <Screen header={<TopBar title="Exercice" back="/exercices" />}>
        <Empty icon="list" title="Exercice introuvable">
          Cet exercice a été supprimé.
        </Empty>
      </Screen>
    );
  }
  return <ExerciseDetail exercise={exercise} />;
}

function ExerciseDetail({ exercise }: { exercise: Exercise }) {
  const workouts = useStore((s) => s.workouts);
  const defaultRest = useStore((s) => s.settings.restSeconds);
  const hist = historyIndex(workouts).get(exercise.id);
  const sessions = hist?.sessions ?? [];
  const bests = hist?.bests;
  const format = formatOf(exercise);
  const unit = format.unit;
  // Chronométré au sens strict (gainage) : le cardio a ses propres mesures.
  const timed = format.timed && !unit;
  const weighted = !format.timed && !!bests && bests.weight > 0;
  // Des séances avec aide : la courbe de charge reste parlante, même sans charge positive.
  const aid = !format.timed && sessions.some((s) => s.topWeight < 0);
  // Cardio dont la distance a été notée au moins une fois : elle a alors sa tuile et ses courbes.
  const tracked = !!unit && !!bests && bests.distance > 0;

  const menu = useSheet();
  const noteSheet = useSheet();
  const remove = useSheet();
  const muscleSheet = useSheet();
  const [renaming, setRenaming] = useState<string | null>(null);
  const [metricChoice, setMetric] = useState<Metric | null>(null);
  const options: Metric[] = unit
    ? tracked
      ? ['distance', 'speed', 'minutes']
      : ['minutes']
    : weighted
      ? ['weight', 'e1rm', 'volume']
      : aid
        ? ['weight', 'maxReps', 'totalReps']
        : ['maxReps', 'totalReps'];
  const metric = metricChoice && options.includes(metricChoice) ? metricChoice : options[0];
  const info = metricInfo(metric, timed, aid, unit);

  const points = useMemo<ChartPoint[]>(() => {
    // Distance et vitesse : seulement les séances où la distance a été notée.
    const shown = metric === 'distance' || metric === 'speed' ? sessions.filter((s) => s.distance > 0) : sessions;
    return shown.map((s) => ({ t: s.date, v: metricValue(metric, s, unit) }));
  }, [sessions, metric, unit]);
  const evolution = useMemo(() => trend(points, info.unit), [points, info.unit]);
  const formatValue = (v: number) => {
    if (metric === 'distance' && unit) return fmtDistance(v, unit);
    if (metric === 'speed' && unit) return fmtSpeed(v, unit);
    if (metric === 'minutes') return fmtEffort(v * 60);
    if (info.unit === 's') return fmtSeconds(v);
    return `${fmtSigned(v, metric === 'volume' ? 0 : 1)} ${info.unit}`;
  };

  const rest = exercise.restSeconds ?? defaultRest;
  const setRest = (seconds: number) => setExerciseRest(exercise.id, Math.min(600, Math.max(15, seconds)));

  const muscles = musclesOf(exercise);
  const toggleMuscle = (id: MuscleId) => {
    const next = muscles.includes(id) ? muscles.filter((m) => m !== id) : [...muscles, id];
    // Rangés dans l'ordre de la liste, quel que soit l'ordre des taps.
    setExerciseMuscles(
      exercise.id,
      MUSCLES.map((m) => m.id).filter((m) => next.includes(m)),
    );
  };

  const submitRename = () => {
    if (renaming === null) return;
    if (cleanName(renaming) === exercise.name || renameExercise(exercise.id, renaming)) setRenaming(null);
    else toast(cleanName(renaming) ? 'Un autre exercice porte déjà ce nom' : 'Le nom ne peut pas être vide', 'error');
  };

  return (
    <Screen
      header={
        <TopBar
          title={exercise.name}
          back="/exercices"
          right={<IconButton icon="more" label="Options de l'exercice" onClick={menu.open} />}
        />
      }
    >
      {renaming !== null && (
        <form
          className="card rename"
          onSubmit={(e) => {
            e.preventDefault();
            submitRename();
          }}
        >
          <label htmlFor="rename">Nom de l'exercice</label>
          <input
            id="rename"
            className="text-input"
            type="text"
            value={renaming}
            onChange={(e) => setRenaming(e.target.value)}
            autoFocus
            maxLength={60}
            autoComplete="off"
            enterKeyHint="done"
          />
          <div className="rename-actions">
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setRenaming(null)}>
              Annuler
            </button>
            <button type="submit" className="btn btn-primary btn-sm">
              Renommer
            </button>
          </div>
        </form>
      )}

      {sessions.length === 0 ? (
        <Empty icon="dumbbell" title="Pas encore de perf">
          Ajoute cet exercice à une séance : tes séries apparaîtront ici, avec tes records et ta progression.
        </Empty>
      ) : (
        <>
          <div className={weighted || tracked ? 'tiles tiles-3' : 'tiles tiles-2'}>
            {unit && bests ? (
              <>
                {tracked && (
                  <Tile
                    label={unit === 'floors' ? 'Étages max' : 'Distance max'}
                    value={
                      <>
                        {fmtNum(bests.distance, unit === 'km' ? 2 : 0)}
                        <small> {unit === 'floors' ? 'étages' : unit}</small>
                      </>
                    }
                    sub={fmtDate(bests.distanceDate)}
                  />
                )}
                <Tile label="Durée max" value={fmtEffort(bests.reps)} sub={fmtDate(bests.repsDate)} />
              </>
            ) : weighted && bests ? (
              <>
                <Tile
                  label="Record"
                  value={<Kg v={bests.weight} />}
                  sub={`× ${bests.weightReps} · ${fmtDate(bests.weightDate)}`}
                />
                <Tile label="1RM estimé" value={<Kg v={bests.e1rm} digits={1} />} sub={fmtDate(bests.e1rmDate)} />
              </>
            ) : timed && bests ? (
              <Tile label="Record" value={fmtSeconds(bests.reps)} sub={fmtDate(bests.repsDate)} />
            ) : bests && bests.weight < 0 ? (
              <Tile
                label="Aide minimale"
                value={<Kg v={-bests.weight} />}
                sub={`× ${bests.weightReps} · ${fmtDate(bests.weightDate)}`}
              />
            ) : (
              bests && <Tile label="Record" value={`${bests.weightReps} reps`} sub={fmtDate(bests.weightDate)} />
            )}
            <Tile label="Séances" value={sessions.length} sub={`depuis le ${fmtDate(sessions[0].date)}`} />
          </div>

          {options.length > 1 && (
            <Segmented
              label="Mesure affichée"
              value={metric}
              onChange={setMetric}
              options={options.map((m) => ({ value: m, label: metricInfo(m, timed, aid, unit).label }))}
            />
          )}
          <section className="card chart-card">
            <div className="chart-head">
              <h2 className="chart-title">{info.title}</h2>
              {evolution && (
                <p className={`trend is-${evolution.dir}`}>
                  <Icon name={TREND_ICON[evolution.dir]} size={16} />
                  {evolution.label}
                </p>
              )}
            </div>
            <LineChart
              points={points}
              formatValue={formatValue}
              ariaLabel={`${info.title} : ${plural(points.length, 'séance')}, dernière valeur ${formatValue(points[points.length - 1].v)}`}
            />
          </section>
        </>
      )}

      <section className="card group">
        <div className="row">
          <span className="row-text">
            <strong>Temps de récup</strong>
            <small>
              {exercise.restSeconds === undefined ? (
                `Réglage par défaut (${fmtClock(defaultRest)})`
              ) : (
                <button className="link link-inline" onClick={() => setExerciseRest(exercise.id, undefined)}>
                  Revenir au réglage par défaut
                </button>
              )}
            </small>
          </span>
          <Stepper
            display={fmtClock(rest)}
            onMinus={() => setRest(rest - 15)}
            onPlus={() => setRest(rest + 15)}
            minusLabel="Réduire la récup de 15 secondes"
            plusLabel="Allonger la récup de 15 secondes"
          />
        </div>
        <KindRow exercise={exercise} />
        <button className="row row-btn" onClick={noteSheet.open}>
          <span className="row-text">
            <strong>Note</strong>
            <small className={exercise.note ? 'note-text' : undefined}>
              {exercise.note ?? 'Réglages machine, prise, repères…'}
            </small>
          </span>
          <Icon name="chevronRight" size={18} />
        </button>
        <button className="row row-btn" onClick={muscleSheet.open}>
          <span className="row-text">
            <strong>Groupes musculaires</strong>
            <small>
              {muscles.length === 0
                ? 'Non renseignés : touche pour les choisir'
                : muscles.map(muscleLabel).join(' · ') + (exercise.muscles === undefined ? ' (d’après le nom)' : '')}
            </small>
          </span>
          <Icon name="chevronRight" size={18} />
        </button>
      </section>

      {sessions.length > 0 && (
        <section className="section">
          <header className="section-head">
            <h2>Historique</h2>
            <span className="section-count">{sessions.length}</span>
          </header>
          <div className="stack">
            {[...sessions].reverse().map((s) => (
              <button key={s.workoutId} className="card hist-row" onClick={() => navigate(`/historique/${s.workoutId}`)}>
                <span className="hist-head">
                  <strong>{fmtDateWeekday(s.date)}</strong>
                  <small>
                    {unit
                      ? s.distance > 0
                        ? `${fmtDistance(s.distance, unit)} en ${fmtEffort(s.totalReps)}`
                        : `${fmtEffort(s.totalReps)} au total`
                      : weighted
                        ? `${fmtNum(s.volume, 0)} kg de volume`
                        : timed
                          ? `${fmtSeconds(s.totalReps)} au total`
                          : `${s.totalReps} reps au total`}
                  </small>
                </span>
                <span className="chips">
                  {s.sets.map((set) => (
                    <span
                      key={set.setId}
                      className={set.pr ? 'chip is-pr' : 'chip'}
                      title={set.pr ? prLabel(set.pr, set.weight, format) : undefined}
                    >
                      {set.pr && <Icon name="trophy" size={13} />}
                      {shortSet(set.weight, set.reps, format, set.distance)}
                    </span>
                  ))}
                </span>
              </button>
            ))}
          </div>
        </section>
      )}

      <Sheet sheet={muscleSheet} title="Groupes musculaires">
        <div className="sheet-body">
          <p className="sheet-text">
            Coche les muscles que « {exercise.name} » fait travailler. Ils alimentent le calendrier des groupes
            musculaires de l'accueil.
          </p>
          <div className="muscle-chips" role="group" aria-label="Groupes musculaires">
            {MUSCLES.map((m) => {
              const on = muscles.includes(m.id);
              return (
                <button
                  key={m.id}
                  className={cx('muscle-chip', on && 'is-on')}
                  aria-pressed={on}
                  onClick={() => toggleMuscle(m.id)}
                >
                  {on && <Icon name="check" size={16} />}
                  {m.label}
                </button>
              );
            })}
          </div>
          <button className="btn btn-primary" onClick={muscleSheet.close}>
            Terminé
          </button>
        </div>
      </Sheet>

      <NoteSheet sheet={noteSheet} exercise={exercise} />

      <Sheet sheet={menu} title={exercise.name}>
        <div className="sheet-body">
          <SheetAction
            icon="edit"
            onClick={() => {
              menu.close();
              setRenaming(exercise.name);
            }}
          >
            Renommer
          </SheetAction>
          <SheetAction
            icon="trash"
            danger
            onClick={() => {
              menu.close();
              remove.open();
            }}
          >
            Supprimer l'exercice
          </SheetAction>
        </div>
      </Sheet>

      <ConfirmSheet
        sheet={remove}
        title={`Supprimer « ${exercise.name} » ?`}
        confirmLabel="Supprimer l'exercice et son historique"
        danger
        onConfirm={() => {
          deleteExercise(exercise.id);
          toast('Exercice supprimé');
          goBack('/exercices');
        }}
      >
        {sessions.length > 0
          ? `Son historique (${plural(sessions.length, 'séance')}) sera aussi retiré de tes séances passées. Cette action est définitive.`
          : 'Il sera retiré de ta bibliothèque et de tes séances types.'}
      </ConfirmSheet>
    </Screen>
  );
}
