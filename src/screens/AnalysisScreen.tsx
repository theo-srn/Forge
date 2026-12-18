// Onglet « Analyse » : bilan de la semaine, calendrier du mois, tendance du poids et force
// rapportée au poids. Rien ne se saisit ici, à part le poids visé : on y relit ce qui est noté ailleurs.
import { type ReactNode, useMemo, useState } from 'react';
import { Icon } from '../components/Icon';
import { type ChartPoint, LineChart } from '../components/LineChart';
import { Empty, Kg, NumberField, Screen, Segmented, Tile, TopBar } from '../components/ui';
import {
  firstWeek,
  goalStatus,
  type GoalStatus,
  type Logs,
  mondayOf,
  smoothWeights,
  strengthRatios,
  tagCounts,
  weekReview,
  weightPace,
} from '../lib/analysis';
import {
  addDays,
  cx,
  fmtDate,
  fmtDateLong,
  fmtDelta,
  fmtDuration,
  fmtEffort,
  fmtKg,
  fmtMonth,
  fmtNum,
  fromIso,
  isoDate,
  plural,
} from '../lib/format';
import { trend } from '../lib/insights';
import {
  describeMeals,
  describeSteps,
  hasActivity,
  mealLevel,
  mealStreaks,
  monthCells,
  monthSummary,
  runTotals,
  stepsLevel,
  stepStreaks,
  total,
} from '../lib/journal';
import { navigate } from '../lib/router';
import { summarize } from '../lib/stats';
import { updateSettings, useStore } from '../lib/store';
import type { BodyWeight, DayLog, Level, Workout } from '../lib/types';

const WEEKDAYS = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];
const TREND_ICON = { up: 'trendUp', down: 'trendDown', flat: 'trendFlat' } as const;

const ts = (iso: string) => fromIso(iso).getTime();

// ---------- Bilan de la semaine ----------

/** Écart du poids moyen avec la semaine d'avant, assez court pour une demi-largeur d'iPhone. */
function weekDelta(delta: number): string {
  const text = fmtDelta(delta);
  return text === '=' ? 'stable en une semaine' : `${text} en une semaine`;
}

function WeekSection({ logs, today }: { logs: Logs; today: string }) {
  const thisMonday = mondayOf(today);
  const [monday, setMonday] = useState(thisMonday);
  const first = useMemo(() => firstWeek(logs), [logs]);
  const week = useMemo(() => weekReview(logs, monday, today), [logs, monday, today]);
  const before = useMemo(() => weekReview(logs, addDays(monday, -7), today), [logs, monday, today]);
  // La semaine d'avant ne sert de repère que si quelque chose y était déjà noté.
  const compare = first !== null && before.from >= first;

  const title =
    monday === thisMonday
      ? 'Cette semaine'
      : monday === addDays(thisMonday, -7)
        ? 'Semaine dernière'
        : `Semaine du ${fmtDate(ts(monday))}`;
  const extras = [
    week.pushups > 0 && plural(week.pushups, 'pompe'),
    week.ropeSeconds > 0 && `${fmtEffort(week.ropeSeconds)} de corde`,
    week.runSeconds > 0 && (week.runKm > 0 ? `${fmtNum(week.runKm)} km de course` : `${fmtEffort(week.runSeconds)} de course`),
  ].filter(Boolean);

  const outOf = (n: number) => (
    <>
      {n}
      <small> / {week.elapsed} j</small>
    </>
  );

  return (
    <section className="section">
      <header className="section-head">
        <h2>Bilan de la semaine</h2>
      </header>
      <div className="card day-nav">
        <button
          className="icon-btn"
          disabled={first === null || monday <= first}
          onClick={() => setMonday(addDays(monday, -7))}
          aria-label="Semaine précédente"
        >
          <Icon name="chevronLeft" />
        </button>
        <div className="day-nav-text" aria-live="polite">
          <strong>{title}</strong>
          <small>
            du {fmtDate(ts(week.from))} au {fmtDate(ts(week.to))}
          </small>
        </div>
        <button
          className="icon-btn"
          disabled={monday >= thisMonday}
          onClick={() => setMonday(addDays(monday, 7))}
          aria-label="Semaine suivante"
        >
          <Icon name="chevronRight" />
        </button>
      </div>

      <div className="tiles tiles-2">
        <Tile label="Séances" value={week.sessions} sub={compare ? `${before.sessions} la semaine d'avant` : undefined} />
        <Tile
          label="Poids moyen"
          value={week.weight !== null ? <Kg v={week.weight} digits={1} /> : '—'}
          sub={
            week.weight === null
              ? 'aucune pesée'
              : compare && before.weight !== null
                ? weekDelta(week.weight - before.weight)
                : plural(week.weighIns, 'pesée')
          }
        />
        <Tile
          label="Repas propres"
          value={outOf(week.cleanDays)}
          sub={compare ? `${before.cleanDays} / 7 la semaine d'avant` : undefined}
        />
        <Tile
          label="10K pas ou plus"
          value={outOf(week.stepDays)}
          sub={compare ? `${before.stepDays} / 7 la semaine d'avant` : undefined}
        />
      </div>

      {(extras.length > 0 || week.tags.length > 0) && (
        <div className="card an-notes">
          {extras.length > 0 && (
            <p>
              <strong>En plus</strong> : {extras.join(' · ')}
            </p>
          )}
          {week.tags.length > 0 && (
            <p>
              <strong>Contexte</strong> : {week.tags.map((t) => `${t.tag} ${t.days} j`).join(' · ')}
            </p>
          )}
        </div>
      )}
    </section>
  );
}

// ---------- Calendrier ----------

type Layer = 'repas' | 'pas' | 'seances' | 'poids' | 'tags';

const LAYERS: { value: Layer; label: string }[] = [
  { value: 'repas', label: 'Repas' },
  { value: 'pas', label: 'Pas' },
  { value: 'seances', label: 'Séances' },
  { value: 'poids', label: 'Poids' },
  { value: 'tags', label: 'Tags' },
];

/** Ce que le calendrier montrait la dernière fois, tant que l'appli reste ouverte. */
let lastLayer: Layer = 'repas';

const STEP_SHORT: Record<number, string> = { 0: '< 5', 5: '5K', 10: '10K', 15: '15K', 20: '20K' };

/** Première activité notée ce jour-là, en un mot. */
function activityWord(day: DayLog | undefined): string | null {
  if (day?.runs?.length) return 'Course';
  if (day?.rope?.length) return 'Corde';
  if (day?.pushups?.length) return 'Pompes';
  return null;
}

/** Pompes, corde et course d'un jour, en une ligne. */
function describeActivities(day: DayLog | undefined): string | null {
  if (!hasActivity(day)) return null;
  const run = runTotals(day?.runs);
  return [
    day?.pushups?.length && plural(total(day.pushups), 'pompe'),
    day?.rope?.length && `${fmtEffort(total(day.rope))} de corde`,
    day?.runs?.length && (run.km > 0 ? `${fmtNum(run.km)} km en ${fmtEffort(run.seconds)}` : `${fmtEffort(run.seconds)} de course`),
  ]
    .filter(Boolean)
    .join(' · ');
}

interface DayData {
  log: DayLog | undefined;
  sessions: Workout[];
  weight: number | undefined;
}

/** La case d'un jour pour la vue choisie : ce qui s'y dessine, et sa lecture en clair. */
function dayCell(layer: Layer, { log, sessions, weight }: DayData): { mark: ReactNode; text: string } {
  switch (layer) {
    case 'repas': {
      const half = (level: Level | null) => <i className={`is-${level ?? 'none'}`} />;
      return {
        mark: (
          <span className="cal-pill cal-halves">
            {half(mealLevel(log?.lunch))}
            {half(mealLevel(log?.dinner))}
          </span>
        ),
        text: describeMeals(log),
      };
    }
    case 'pas': {
      const level = stepsLevel(log?.steps);
      return {
        mark: <span className={`cal-pill is-${level ?? 'none'}`}>{log?.steps !== undefined && STEP_SHORT[log.steps]}</span>,
        text: describeSteps(log?.steps),
      };
    }
    case 'seances': {
      if (sessions.length > 0) {
        const name = sessions.length > 1 ? `× ${sessions.length}` : sessions[0].name;
        return {
          mark: <span className="cal-pill is-session">{name || <Icon name="dumbbell" size={13} />}</span>,
          text: sessions.length > 1 ? `${sessions.length} séances` : `séance${sessions[0].name ? ` ${sessions[0].name}` : ''}`,
        };
      }
      const word = activityWord(log);
      return word
        ? { mark: <span className="cal-pill is-extra">{word}</span>, text: `activité : ${word.toLowerCase()}` }
        : { mark: <span className="cal-pill is-none" />, text: 'aucune séance' };
    }
    case 'poids':
      return weight !== undefined
        ? { mark: <span className="cal-pill is-extra">{fmtNum(weight, 1)}</span>, text: fmtKg(weight, 1) }
        : { mark: <span className="cal-pill is-none" />, text: 'pas de pesée' };
    case 'tags': {
      const tags = log?.tags ?? [];
      if (tags.length > 0) {
        return {
          mark: (
            <span className="cal-pill is-tag">
              {tags[0]}
              {tags.length > 1 && ` +${tags.length - 1}`}
            </span>
          ),
          text: tags.join(', '),
        };
      }
      return log?.note
        ? { mark: <span className="cal-pill is-extra">Note</span>, text: 'une note' }
        : { mark: <span className="cal-pill is-none" />, text: 'aucun tag' };
    }
  }
}

/** Légende de la vue affichée : uniquement ce que cette vue dessine. */
function Legend({ layer }: { layer: Layer }) {
  const swatch = (cls: string, label: string) => (
    <li>
      <i className={cls} />
      {label}
    </li>
  );
  return (
    <details className="cal-legend">
      <summary>Légende</summary>
      {layer === 'repas' && (
        <>
          <p>Chaque jour est coupé en deux : à gauche le midi, à droite le soir.</p>
          <ul>
            {swatch('is-good', 'Propre')}
            {swatch('is-mid', 'Moyen')}
            {swatch('is-bad', 'Cheat')}
            {swatch('is-none', 'Non noté')}
          </ul>
        </>
      )}
      {layer === 'pas' && (
        <ul>
          {swatch('is-good', '10K pas ou plus')}
          {swatch('is-mid', '5K pas')}
          {swatch('is-bad', 'Moins de 5K pas')}
          {swatch('is-none', 'Non noté')}
        </ul>
      )}
      {layer === 'seances' && (
        <ul>
          {swatch('is-session', 'Séance de muscu, avec son nom si elle vient d’une séance type')}
          {swatch('is-extra', 'Activité en plus : pompes, corde ou course')}
        </ul>
      )}
      {layer === 'poids' && <p>Le poids noté ce jour-là, en kilos.</p>}
      {layer === 'tags' && <p>Le premier tag du jour, et « +1 » quand il y en a d’autres. Touche un jour pour tout lire.</p>}
    </details>
  );
}

function CalendarSection({ logs, today }: { logs: Logs; today: string }) {
  const { days, workouts, bodyweights } = logs;
  const [layer, setLayerState] = useState<Layer>(lastLayer);
  const [date, setDate] = useState(today);
  const [view, setView] = useState(() => {
    const now = fromIso(today);
    return { year: now.getFullYear(), month: now.getMonth() };
  });
  const setLayer = (next: Layer) => {
    lastLayer = next;
    setLayerState(next);
  };

  const byDate = useMemo(() => new Map(days.map((d) => [d.date, d])), [days]);
  const weights = useMemo(() => new Map(bodyweights.map((b) => [b.date, b.weight])), [bodyweights]);
  const sessions = useMemo(() => {
    const out = new Map<string, Workout[]>();
    for (const w of workouts) {
      const key = isoDate(new Date(w.startedAt));
      out.set(key, [...(out.get(key) ?? []), w]);
    }
    return out;
  }, [workouts]);
  const dataOf = (iso: string): DayData => ({ log: byDate.get(iso), sessions: sessions.get(iso) ?? [], weight: weights.get(iso) });

  const meals = useMemo(() => mealStreaks(days, today), [days, today]);
  const steps = useMemo(() => stepStreaks(days, today), [days, today]);
  const cells = useMemo(() => monthCells(view.year, view.month), [view]);

  const monthLine = useMemo(() => {
    const prefix = `${view.year}-${String(view.month + 1).padStart(2, '0')}-`;
    const inMonth = (iso: string) => iso.startsWith(prefix);
    const summary = monthSummary(days, view.year, view.month);
    switch (layer) {
      case 'repas':
        return `Repas propres : ${summary.meals} j`;
      case 'pas':
        return `10K pas ou plus : ${summary.steps} j`;
      case 'seances': {
        const count = workouts.filter((w) => inMonth(isoDate(new Date(w.startedAt)))).length;
        return count ? plural(count, 'séance') : 'Aucune séance';
      }
      case 'poids': {
        const month = bodyweights.filter((b) => inMonth(b.date));
        if (!month.length) return 'Aucune pesée';
        return `Moyenne ${fmtKg(month.reduce((sum, b) => sum + b.weight, 0) / month.length, 1)} · ${plural(month.length, 'pesée')}`;
      }
      case 'tags': {
        const counts = tagCounts(days.filter((d) => inMonth(d.date)));
        return counts.length ? counts.slice(0, 2).map((t) => `${t.tag} ${t.days} j`).join(' · ') : 'Aucun tag';
      }
    }
  }, [layer, days, workouts, bodyweights, view]);

  const now = fromIso(today);
  const latestMonth = view.year === now.getFullYear() && view.month === now.getMonth();
  const shiftMonth = (delta: number) => {
    const d = new Date(view.year, view.month + delta, 1, 12);
    setView({ year: d.getFullYear(), month: d.getMonth() });
  };

  const picked = dataOf(date);
  const activities = describeActivities(picked.log);
  const tags = picked.log?.tags ?? [];

  return (
    <section className="section">
      <header className="section-head">
        <h2>Calendrier</h2>
      </header>
      <div className="tiles tiles-2">
        <Tile label="Repas propres" value={plural(meals.current, 'jour')} sub={`d'affilée · record ${meals.best}`} />
        <Tile label="10K pas ou plus" value={plural(steps.current, 'jour')} sub={`d'affilée · record ${steps.best}`} />
      </div>

      <Segmented label="Ce que le calendrier affiche" value={layer} onChange={setLayer} options={LAYERS} />

      <div className="card cal">
        <div className="cal-head">
          <button className="icon-btn" onClick={() => shiftMonth(-1)} aria-label="Mois précédent">
            <Icon name="chevronLeft" />
          </button>
          <div className="cal-head-text">
            <h3>{fmtMonth(new Date(view.year, view.month, 1, 12).getTime())}</h3>
            <small>{monthLine}</small>
          </div>
          <button className="icon-btn" disabled={latestMonth} onClick={() => shiftMonth(1)} aria-label="Mois suivant">
            <Icon name="chevronRight" />
          </button>
        </div>

        <div className="cal-grid cal-week" aria-hidden="true">
          {WEEKDAYS.map((d, i) => (
            <span key={i}>{d}</span>
          ))}
        </div>
        <div className="cal-grid">
          {cells.map((iso, i) => {
            if (iso === null) return <span key={`pad-${i}`} />;
            const cell = dayCell(layer, dataOf(iso));
            return (
              <button
                key={iso}
                className={cx('cal-day', iso === date && 'is-sel', iso === today && 'is-today')}
                disabled={iso > today}
                aria-pressed={iso === date}
                aria-label={`${fmtDateLong(ts(iso))} : ${cell.text}`}
                onClick={() => setDate(iso)}
              >
                <span className="cal-num">{Number(iso.slice(8))}</span>
                {cell.mark}
              </button>
            );
          })}
        </div>

        <Legend layer={layer} />

        <div className="cal-detail" aria-live="polite">
          <div className="cal-detail-head">
            <strong>{fmtDateLong(ts(date))}</strong>
            <button className="link" onClick={() => navigate(`/journal/${date}`)}>
              Modifier
            </button>
          </div>
          <dl className="cal-facts">
            <div>
              <dt>Repas</dt>
              <dd>{describeMeals(picked.log)}</dd>
            </div>
            <div>
              <dt>Pas</dt>
              <dd>{describeSteps(picked.log?.steps)}</dd>
            </div>
            {activities && (
              <div>
                <dt>En plus</dt>
                <dd>{activities}</dd>
              </div>
            )}
            {picked.weight !== undefined && (
              <div>
                <dt>Pesée</dt>
                <dd>{fmtKg(picked.weight, 1)}</dd>
              </div>
            )}
            {(tags.length > 0 || picked.log?.note) && (
              <div>
                <dt>Contexte</dt>
                <dd>{[tags.join(' · '), picked.log?.note && `« ${picked.log.note} »`].filter(Boolean).join(' — ')}</dd>
              </div>
            )}
          </dl>
          {picked.sessions.map((w) => {
            const sum = summarize(w);
            return (
              <button key={w.id} className="row row-btn cal-session" onClick={() => navigate(`/historique/${w.id}`)}>
                <Icon name="dumbbell" size={22} />
                <span className="row-text">
                  <strong>{w.name || 'Séance de muscu'}</strong>
                  <small>
                    {fmtDuration((w.endedAt ?? w.startedAt) - w.startedAt)} · {plural(sum.sets, 'série')}
                  </small>
                </span>
                <Icon name="chevronRight" size={18} />
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}

// ---------- Poids ----------

/** La courbe couvre les trois derniers mois : assez pour lire une tendance, sans écraser le présent. */
const CHART_DAYS = 90;

function goalLine(status: GoalStatus, goal: number, current: number): string {
  switch (status.kind) {
    case 'reached':
      return `Objectif atteint : la moyenne des 7 derniers jours est à ${fmtKg(current, 1)}.`;
    case 'eta': {
      const weeks = Math.max(1, Math.round(status.weeks));
      return `À ce rythme, ${fmtKg(goal, 1)} vers le ${fmtDate(ts(status.date))}, dans ${plural(weeks, 'semaine')}.`;
    }
    case 'away':
      return 'En ce moment, le poids s’éloigne de l’objectif.';
    case 'slow':
      return 'Le poids est presque stable : pas de date estimée à ce rythme.';
    case 'unknown':
      return 'Il faut au moins 3 pesées sur une semaine pour estimer une date.';
  }
}

/** Sous-titres de la tuile Objectif : trois tuiles de front, donc très courts. La phrase complète est dessous. */
const GOAL_SUB: Record<GoalStatus['kind'], string> = {
  reached: 'atteint',
  eta: '',
  away: 'tu t’éloignes',
  slow: 'trop lent',
  unknown: 'pas de date',
};

function WeightSection({ bodyweights, today }: { bodyweights: BodyWeight[]; today: string }) {
  const goal = useStore((s) => s.settings.goalWeight);
  const pace = useMemo(() => weightPace(bodyweights, today), [bodyweights, today]);
  const status = useMemo(
    () => (goal !== null ? goalStatus(bodyweights, pace, goal, today) : null),
    [bodyweights, pace, goal, today],
  );

  const { points, raw } = useMemo(() => {
    const min = addDays(today, -CHART_DAYS);
    const recent = bodyweights.filter((b) => b.date >= min);
    // Le lissage regarde aussi les pesées d'avant la fenêtre affichée.
    const smooth = smoothWeights(bodyweights).filter((p) => p.date >= min);
    return {
      points: smooth.map<ChartPoint>((p) => ({ t: ts(p.date), v: p.weight })),
      raw: recent.map<ChartPoint>((b) => ({ t: ts(b.date), v: b.weight })),
    };
  }, [bodyweights, today]);

  return (
    <section className="section">
      <header className="section-head">
        <h2>Poids</h2>
      </header>
      {!pace ? (
        <p className="hint-card">Aucune pesée pour l’instant : note ton poids dans l’onglet Poids pour suivre ton rythme.</p>
      ) : (
        <>
          <div className="tiles tiles-3">
            <Tile label="Tendance" value={<Kg v={pace.current} digits={1} />} sub="moyenne sur 7 j" />
            <Tile
              label="Rythme"
              value={pace.perWeek !== null ? fmtDelta(pace.perWeek, 2) : '—'}
              sub={pace.perWeek !== null ? 'par semaine' : 'peu de pesées'}
            />
            <Tile
              label="Objectif"
              value={goal !== null ? <Kg v={goal} digits={1} /> : '—'}
              sub={
                goal === null || !status
                  ? 'à définir'
                  : status.kind === 'eta'
                    ? fmtDate(ts(status.date))
                    : GOAL_SUB[status.kind]
              }
            />
          </div>

          <div className="card an-goal">
            <label className="an-goal-field">
              <span>Poids visé</span>
              <NumberField
                className="set-input"
                decimal
                digits={3}
                value={goal}
                onChange={(v) => updateSettings({ goalWeight: v !== null && v >= 20 && v <= 400 ? v : null })}
                placeholder="—"
                ariaLabel="Poids visé en kilogrammes"
              />
              <span className="act-unit">kg</span>
            </label>
            {goal !== null && status && <p>{goalLine(status, goal, pace.current)}</p>}
            {pace.perWeek !== null && (
              <p>
                Rythme mesuré sur {pace.spanDays < 14 ? plural(pace.spanDays, 'jour') : `${Math.round(pace.spanDays / 7)} semaines`} de
                pesées.
              </p>
            )}
          </div>

          {points.length > 0 && (
            <div className="card chart-card">
              <div className="chart-head">
                <h3 className="chart-title">Tendance du poids (kg)</h3>
                <ul className="chart-key">
                  <li>
                    <i className="key-line" />
                    moyenne sur 7 jours
                  </li>
                  <li>
                    <i className="key-dot" />
                    pesées
                  </li>
                </ul>
              </div>
              <LineChart
                points={points}
                raw={raw}
                formatValue={(v) => fmtKg(v, 1)}
                formatRaw={(v) => `pesée ${fmtKg(v, 1)}`}
                ariaLabel={`Tendance du poids sur 3 mois : ${plural(raw.length, 'pesée')}, moyenne des 7 derniers jours ${fmtKg(pace.current, 1)}`}
              />
            </div>
          )}
        </>
      )}
    </section>
  );
}

// ---------- Force rapportée au poids ----------

const fmtRatio = (v: number) => `× ${fmtNum(v, 2)}`;

function StrengthSection({ logs }: { logs: Logs }) {
  const exercises = useStore((s) => s.exercises);
  const rows = useMemo(
    () => strengthRatios(logs.workouts, exercises, logs.bodyweights),
    [logs.workouts, exercises, logs.bodyweights],
  );
  const [picked, setPicked] = useState<string | null>(null);
  const current = rows.find((r) => r.exerciseId === picked) ?? rows[0];
  const evolution = useMemo(() => (current ? trend(current.points) : null), [current]);

  return (
    <section className="section">
      <header className="section-head">
        <h2>Force rapportée au poids</h2>
      </header>
      {!current ? (
        <p className="hint-card">
          Il faut au moins une pesée et une séance avec charge pour calculer ce rapport : ton 1RM estimé divisé par ton poids.
        </p>
      ) : (
        <>
          <p className="an-intro">
            Ton 1RM estimé divisé par ton poids, sur tes exercices les plus pratiqués. S’il tient pendant que le poids baisse, tu
            gardes ta force.
          </p>
          <div className="card group" role="group" aria-label="Exercice affiché">
            {rows.map((row) => (
              <button
                key={row.exerciseId}
                className={cx('row row-btn an-strength', row === current && 'is-on')}
                aria-pressed={row === current}
                onClick={() => setPicked(row.exerciseId)}
              >
                <span className="row-text">
                  <strong>{row.name}</strong>
                  <small>
                    {fmtKg(row.e1rm, 1)} ÷ {fmtKg(row.bodyweight, 1)}
                  </small>
                </span>
                <span className="an-ratio">{fmtRatio(row.ratio)}</span>
              </button>
            ))}
          </div>
          <div className="card chart-card">
            <div className="chart-head">
              <h3 className="chart-title">{current.name} : 1RM estimé ÷ poids</h3>
              {evolution && (
                <p className={`trend is-${evolution.dir}`}>
                  <Icon name={TREND_ICON[evolution.dir]} size={16} />
                  {evolution.label}
                </p>
              )}
            </div>
            <LineChart
              points={current.points}
              tickDigits={2}
              formatValue={fmtRatio}
              ariaLabel={`${current.name}, 1RM estimé divisé par le poids du corps : ${plural(current.points.length, 'séance')}, dernière valeur ${fmtNum(current.ratio, 2)}`}
            />
            <button className="link an-more" onClick={() => navigate(`/exercices/${current.exerciseId}`)}>
              Voir la fiche de l’exercice
            </button>
          </div>
        </>
      )}
    </section>
  );
}

// ---------- Écran ----------

export function AnalysisScreen() {
  const days = useStore((s) => s.days);
  const workouts = useStore((s) => s.workouts);
  const bodyweights = useStore((s) => s.bodyweights);
  const today = isoDate();
  const logs = useMemo<Logs>(() => ({ days, workouts, bodyweights }), [days, workouts, bodyweights]);
  const empty = days.length === 0 && workouts.length === 0 && bodyweights.length === 0;

  return (
    <Screen scrollKey="analyse" header={<TopBar title="Analyse" />}>
      {empty ? (
        <Empty icon="chart" title="Rien à analyser pour l’instant">
          Note tes journées, tes séances et ton poids : le bilan de la semaine, le calendrier et les tendances apparaîtront ici.
        </Empty>
      ) : (
        <>
          <WeekSection logs={logs} today={today} />
          <CalendarSection logs={logs} today={today} />
          <WeightSection bodyweights={bodyweights} today={today} />
          <StrengthSection logs={logs} />
        </>
      )}
    </Screen>
  );
}
