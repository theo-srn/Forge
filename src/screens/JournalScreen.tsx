// Onglet « Journal » : repas, pas et activités d'une journée, puis le calendrier du mois.
// Tout s'enregistre au fil des touches, sans bouton de validation.
import { type ReactNode, useMemo, useRef, useState } from 'react';
import { Icon } from '../components/Icon';
import { DurationField, LevelPicker, NumberField, Screen, Tile, TopBar } from '../components/ui';
import {
  addDays,
  cx,
  daysAgo,
  fmtDateLong,
  fmtDateWeekday,
  fmtDuration,
  fmtEffort,
  fmtKg,
  fmtMonth,
  fmtNum,
  fromIso,
  isoDate,
  plural,
} from '../lib/format';
import {
  dayMarks,
  describeDay,
  hasActivity,
  MEALS,
  mealStreaks,
  monthCells,
  monthSummary,
  runTotals,
  STEPS,
  stepStreaks,
  total,
} from '../lib/journal';
import { navigate } from '../lib/router';
import { summarize } from '../lib/stats';
import { updateDay, useStore } from '../lib/store';
import { toast } from '../lib/toast';
import type { DayLog, RunEntry, Workout } from '../lib/types';

const WEEKDAYS = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];

const fmtRun = (r: RunEntry) => (r.km ? `${fmtNum(r.km)} km · ${fmtEffort(r.seconds)}` : fmtEffort(r.seconds));

// ---------- Activités ----------

/** Une activité du jour : son total, ce qui est déjà noté (une pastille par saisie), et de quoi en ajouter. */
function Activity({
  title,
  summary,
  entries,
  onRemove,
  onAdd,
  canAdd,
  addLabel = 'Ajouter',
  children,
}: {
  title: string;
  summary: string | null;
  entries: string[];
  onRemove: (index: number) => void;
  onAdd: () => void;
  canAdd: boolean;
  addLabel?: string;
  children: ReactNode;
}) {
  const form = useRef<HTMLFormElement>(null);
  const inputs = () => [...(form.current?.querySelectorAll('input') ?? [])];
  const submit = () => {
    if (!canAdd) return;
    // Les champs quittent la saisie : ils se vident avec la valeur, et le clavier se referme.
    inputs().forEach((input) => input.blur());
    onAdd();
  };
  return (
    <div className="act">
      <div className="act-head">
        <strong>{title}</strong>
        {summary && <span>{summary}</span>}
      </div>
      {entries.length > 0 && (
        <div className="chips">
          {entries.map((text, i) => (
            <button key={`${i}-${text}`} className="chip chip-x" onClick={() => onRemove(i)} aria-label={`Retirer ${text}`}>
              {text}
              <Icon name="x" size={14} />
            </button>
          ))}
        </div>
      )}
      <form
        ref={form}
        className="act-form"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
        // Touche « OK » du clavier : champ suivant s'il y en a un, sinon ajout — et seulement si
        // quelque chose a été tapé, pour qu'un clavier refermé à vide n'ajoute rien.
        onKeyDown={(e) => {
          if (e.key !== 'Enter' || !(e.target instanceof HTMLInputElement)) return;
          e.preventDefault();
          const all = inputs();
          const next = all[all.indexOf(e.target) + 1];
          if (next) next.focus();
          else if (all.some((input) => input.value !== '')) submit();
        }}
      >
        {children}
        <button type="submit" className="btn btn-sm act-add" disabled={!canAdd}>
          {addLabel}
        </button>
      </form>
    </div>
  );
}

function Activities({ date, day }: { date: string; day: DayLog | undefined }) {
  const [reps, setReps] = useState<number | null>(null);
  const [rope, setRope] = useState<number | null>(null);
  const [runTime, setRunTime] = useState<number | null>(null);
  const [runKm, setRunKm] = useState<number | null>(null);

  const pushups = day?.pushups ?? [];
  const ropes = day?.rope ?? [];
  const runs = day?.runs ?? [];
  const lastReps = pushups[pushups.length - 1];
  const run = runTotals(runs);

  /** Retire une saisie ; le message permet de la remettre. */
  const remove = <K extends 'pushups' | 'rope' | 'runs'>(key: K, list: NonNullable<DayLog[K]>, index: number) => {
    updateDay(date, { [key]: list.filter((_, i) => i !== index) });
    toast('Saisie retirée', 'info', { label: 'Annuler', run: () => updateDay(date, { [key]: list }) });
  };

  return (
    <section className="card j-card">
      <h2 className="j-title">Activités en plus</h2>

      <Activity
        title="Pompes"
        summary={
          pushups.length > 1
            ? `${pushups.join(' + ')} = ${total(pushups)}`
            : pushups.length === 1
              ? plural(pushups[0], 'pompe')
              : null
        }
        entries={pushups.map(String)}
        onRemove={(i) => remove('pushups', pushups, i)}
        // Champ vide : on reprend la série précédente, pour enchaîner 25 + 25 + 25 d'un seul geste.
        canAdd={(reps ?? lastReps ?? 0) > 0}
        addLabel={reps === null && lastReps ? `Encore ${lastReps}` : 'Ajouter'}
        onAdd={() => {
          const n = reps ?? lastReps;
          if (!n) return;
          updateDay(date, { pushups: [...pushups, Math.round(n)] });
          setReps(null);
        }}
      >
        <NumberField
          className="set-input"
          value={reps}
          onChange={setReps}
          placeholder={lastReps ? String(lastReps) : '—'}
          ariaLabel="Pompes de la série"
        />
        <span className="act-unit">pompes</span>
      </Activity>

      <Activity
        title="Corde à sauter"
        summary={ropes.length > 0 ? fmtEffort(total(ropes)) : null}
        entries={ropes.map(fmtEffort)}
        onRemove={(i) => remove('rope', ropes, i)}
        canAdd={(rope ?? 0) > 0}
        onAdd={() => {
          if (!rope) return;
          updateDay(date, { rope: [...ropes, rope] });
          setRope(null);
        }}
      >
        <DurationField className="set-input" value={rope} onChange={setRope} placeholder="—" ariaLabel="Durée de corde à sauter en minutes" />
        <span className="act-unit">min</span>
      </Activity>

      <Activity
        title="Course à pied"
        summary={runs.length > 0 ? (run.km > 0 ? `${fmtNum(run.km)} km en ${fmtEffort(run.seconds)}` : fmtEffort(run.seconds)) : null}
        entries={runs.map(fmtRun)}
        onRemove={(i) => remove('runs', runs, i)}
        canAdd={(runTime ?? 0) > 0}
        onAdd={() => {
          if (!runTime) return;
          updateDay(date, { runs: [...runs, { seconds: runTime, ...(runKm ? { km: runKm } : {}) }] });
          setRunTime(null);
          setRunKm(null);
        }}
      >
        <DurationField className="set-input" value={runTime} onChange={setRunTime} placeholder="—" ariaLabel="Durée de la course en minutes" />
        <span className="act-unit">min</span>
        <NumberField
          className="set-input"
          decimal
          digits={3}
          value={runKm}
          onChange={setRunKm}
          placeholder="—"
          ariaLabel="Distance de la course en kilomètres"
        />
        <span className="act-unit">km</span>
      </Activity>
    </section>
  );
}

// ---------- Écran ----------

export function JournalScreen() {
  const days = useStore((s) => s.days);
  const workouts = useStore((s) => s.workouts);
  const bodyweights = useStore((s) => s.bodyweights);
  const today = isoDate();
  const [date, setDate] = useState(today);
  const [view, setView] = useState(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  });
  const top = useRef<HTMLDivElement>(null);

  const byDate = useMemo(() => new Map(days.map((d) => [d.date, d])), [days]);
  const sessions = useMemo(() => {
    const out = new Map<string, Workout[]>();
    for (const w of workouts) {
      const key = isoDate(new Date(w.startedAt));
      out.set(key, [...(out.get(key) ?? []), w]);
    }
    return out;
  }, [workouts]);

  const day = byDate.get(date);
  const firstDate = days[0]?.date ?? null;
  const ts = fromIso(date).getTime();
  const ago = daysAgo(ts);
  const daySessions = sessions.get(date) ?? [];
  const weighing = bodyweights.find((b) => b.date === date);

  const select = (next: string) => {
    if (next > today) return;
    setDate(next);
    const d = fromIso(next);
    setView({ year: d.getFullYear(), month: d.getMonth() });
  };

  const meals = useMemo(() => mealStreaks(days, today), [days, today]);
  const steps = useMemo(() => stepStreaks(days, today), [days, today]);
  const cells = useMemo(() => monthCells(view.year, view.month), [view]);
  const summary = useMemo(() => monthSummary(days, view.year, view.month), [days, view]);
  const now = new Date();
  const latestMonth = view.year === now.getFullYear() && view.month === now.getMonth();
  const shiftMonth = (delta: number) => {
    const d = new Date(view.year, view.month + delta, 1, 12);
    setView({ year: d.getFullYear(), month: d.getMonth() });
  };

  const selectedMarks = dayMarks(day, date, firstDate, today);
  const selectedSport = hasActivity(day) || daySessions.length > 0;

  return (
    <Screen scrollKey="journal" header={<TopBar title="Journal" />}>
      <div className="card day-nav" ref={top}>
        <button className="icon-btn" onClick={() => select(addDays(date, -1))} aria-label="Jour précédent">
          <Icon name="chevronLeft" />
        </button>
        <div className="day-nav-text" aria-live="polite">
          <strong>{ago === 0 ? "Aujourd'hui" : ago === 1 ? 'Hier' : fmtDateLong(ts)}</strong>
          <small>{ago <= 1 ? fmtDateLong(ts) : `Il y a ${ago} jours`}</small>
        </div>
        <button
          className="icon-btn"
          disabled={date >= today}
          onClick={() => select(addDays(date, 1))}
          aria-label="Jour suivant"
        >
          <Icon name="chevronRight" />
        </button>
      </div>
      {date !== today && (
        <button className="link day-today" onClick={() => select(today)}>
          Revenir à aujourd'hui
        </button>
      )}

      <section className="card j-card">
        <h2 className="j-title">Repas</h2>
        <div className="j-line">
          <span className="j-label">Midi</span>
          <LevelPicker label="Repas du midi" options={MEALS} value={day?.lunch} onChange={(lunch) => updateDay(date, { lunch })} />
        </div>
        <div className="j-line">
          <span className="j-label">Soir</span>
          <LevelPicker label="Repas du soir" options={MEALS} value={day?.dinner} onChange={(dinner) => updateDay(date, { dinner })} />
        </div>
      </section>

      <section className="card j-card">
        <h2 className="j-title">Pas</h2>
        <LevelPicker label="Palier de pas atteint" options={STEPS} value={day?.steps} onChange={(steps) => updateDay(date, { steps })} />
        {!day?.steps && (
          <p className="j-hint">
            {date === today
              ? 'Coche le palier atteint en fin de journée.'
              : 'Rien de coché : la journée compte pour moins de 5 000 pas.'}
          </p>
        )}
      </section>

      {/* Les champs repartent de zéro quand on change de jour. */}
      <Activities key={date} date={date} day={day} />

      {(daySessions.length > 0 || weighing) && (
        <section className="card group" aria-label="Aussi ce jour-là">
          {daySessions.map((w) => {
            const sum = summarize(w);
            return (
              <button key={w.id} className="row row-btn" onClick={() => navigate(`/historique/${w.id}`)}>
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
          {weighing && (
            <button className="row row-btn" onClick={() => navigate('/poids', { replace: true })}>
              <Icon name="scale" size={22} />
              <span className="row-text">
                <strong>Pesée</strong>
                <small>{fmtKg(weighing.weight, 1)}</small>
              </span>
              <Icon name="chevronRight" size={18} />
            </button>
          )}
        </section>
      )}

      <section className="section">
        <header className="section-head">
          <h2>Calendrier</h2>
        </header>
        <div className="tiles tiles-2">
          <Tile label="Repas propres" value={plural(meals.current, 'jour')} sub={`d'affilée · record ${meals.best}`} />
          <Tile label="10K pas ou plus" value={plural(steps.current, 'jour')} sub={`d'affilée · record ${steps.best}`} />
        </div>

        <div className="card cal">
          <div className="cal-head">
            <button className="icon-btn" onClick={() => shiftMonth(-1)} aria-label="Mois précédent">
              <Icon name="chevronLeft" />
            </button>
            <div className="cal-head-text">
              <h3>{fmtMonth(new Date(view.year, view.month, 1, 12).getTime())}</h3>
              <small>
                {summary.logged === 0
                  ? 'Rien de noté ce mois-là'
                  : `Repas propres : ${summary.meals} j · 10K pas : ${summary.steps} j`}
              </small>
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
              const log = byDate.get(iso);
              const marks = dayMarks(log, iso, firstDate, today);
              const sport = hasActivity(log) || sessions.has(iso);
              return (
                <button
                  key={iso}
                  className={cx('cal-day', iso === date && 'is-sel', iso === today && 'is-today')}
                  disabled={iso > today}
                  aria-pressed={iso === date}
                  aria-label={`${fmtDateLong(fromIso(iso).getTime())} : ${describeDay(log, marks)}${sport ? ', sport' : ''}`}
                  onClick={() => select(iso)}
                >
                  <span className="cal-num">{Number(iso.slice(8))}</span>
                  <span className="cal-marks" aria-hidden="true">
                    <span className="cal-meals">
                      <i className={`is-${marks.lunch ?? 'none'}`} />
                      <i className={`is-${marks.dinner ?? 'none'}`} />
                    </span>
                    <i className={`cal-steps is-${marks.steps ?? 'none'}`} />
                  </span>
                  <span className={cx('cal-sport', sport && 'is-on')} aria-hidden="true" />
                </button>
              );
            })}
          </div>

          <p className="cal-caption" aria-live="polite">
            <strong>{fmtDateWeekday(ts)}</strong> · {describeDay(day, selectedMarks)}
            {selectedSport && ' · sport'}{' '}
            <button
              className="link link-inline"
              onClick={() => top.current?.scrollIntoView({ block: 'start', behavior: 'smooth' })}
            >
              Modifier
            </button>
          </p>

          <div className="cal-legend">
            <ul className="cal-key">
              <li>
                <span className="cal-marks" aria-hidden="true">
                  <span className="cal-meals">
                    <i className="is-good" />
                    <i className="is-good" />
                  </span>
                </span>
                <span>
                  <strong>Repas</strong> : midi, puis soir
                </span>
              </li>
              <li>
                <span className="cal-marks" aria-hidden="true">
                  <i className="cal-steps is-good" />
                </span>
                <span>
                  <strong>Pas</strong> de la journée
                </span>
              </li>
            </ul>
            <ul>
              <li>
                <i className="is-good" />
                Propre · 10K pas ou plus
              </li>
              <li>
                <i className="is-mid" />
                Moyen · 5K pas
              </li>
              <li>
                <i className="is-bad" />
                Cheat · moins de 5K pas
              </li>
              <li>
                <i className="is-none" />
                Non noté
              </li>
              <li>
                <span className="cal-sport is-on" />
                Séance ou activité ce jour-là
              </li>
            </ul>
            <p>Repas et pas se comptent séparément : un jour bien mangé reste vert côté repas, même sans les pas.</p>
          </div>
        </div>
      </section>
    </Screen>
  );
}
