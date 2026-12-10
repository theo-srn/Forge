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
  fmtLoad,
  fmtNum,
  fmtRelative,
  fmtSeconds,
  fmtSigned,
  plural,
  shortSet,
} from '../lib/format';
import { trend } from '../lib/insights';
import { kindOf } from '../lib/kind';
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
import type { Exercise, MuscleId } from '../lib/types';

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
            // Repère affiché à droite : durée, charge (ou aide) record, sinon répétitions.
            const value = !best
              ? null
              : kindOf(e) === 'timed'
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

type Metric = 'weight' | 'e1rm' | 'volume' | 'maxReps' | 'totalReps';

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
};

/** Libellés d'une mesure, adaptés aux exercices chronométrés et assistés. */
function metricInfo(metric: Metric, timed: boolean, aid: boolean): MetricInfo {
  if (timed && metric === 'maxReps') return { label: 'Durée max', title: 'Meilleure série par séance', unit: 's' };
  if (timed && metric === 'totalReps') return { label: 'Durée totale', title: 'Durée totale par séance', unit: 's' };
  if (aid && metric === 'weight') return { label: 'Charge', title: 'Charge par séance (aide en négatif)', unit: 'kg' };
  return METRICS[metric];
}

function metricValue(metric: Metric, s: ExerciseHistory['sessions'][number]): number {
  switch (metric) {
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
  const timed = kindOf(exercise) === 'timed';
  const weighted = !timed && !!bests && bests.weight > 0;
  // Des séances avec aide : la courbe de charge reste parlante, même sans charge positive.
  const aid = !timed && sessions.some((s) => s.topWeight < 0);

  const menu = useSheet();
  const noteSheet = useSheet();
  const remove = useSheet();
  const muscleSheet = useSheet();
  const [renaming, setRenaming] = useState<string | null>(null);
  const [metricChoice, setMetric] = useState<Metric | null>(null);
  const options: Metric[] = weighted
    ? ['weight', 'e1rm', 'volume']
    : aid
      ? ['weight', 'maxReps', 'totalReps']
      : ['maxReps', 'totalReps'];
  const metric = metricChoice && options.includes(metricChoice) ? metricChoice : options[0];
  const info = metricInfo(metric, timed, aid);

  const points = useMemo<ChartPoint[]>(
    () => sessions.map((s) => ({ t: s.date, v: metricValue(metric, s) })),
    [sessions, metric],
  );
  const unit = info.unit;
  const evolution = useMemo(() => trend(points, unit), [points, unit]);
  const formatValue = (v: number) =>
    unit === 's' ? fmtSeconds(v) : `${fmtSigned(v, metric === 'volume' ? 0 : 1)} ${unit}`;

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
          <div className={weighted ? 'tiles tiles-3' : 'tiles tiles-2'}>
            {weighted && bests ? (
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

          <Segmented
            label="Mesure affichée"
            value={metric}
            onChange={setMetric}
            options={options.map((m) => ({ value: m, label: metricInfo(m, timed, aid).label }))}
          />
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
                    {weighted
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
                      title={set.pr ? prLabel(set.pr, set.weight, timed) : undefined}
                    >
                      {set.pr && <Icon name="trophy" size={13} />}
                      {shortSet(set.weight, set.reps, timed)}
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
