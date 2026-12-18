// Onglet « Journal » : repas, pas, contexte et activités d'une journée.
// Tout s'enregistre au fil des touches, sans bouton de validation. Le calendrier et les
// statistiques sont dans l'onglet « Analyse ».
import { type ReactNode, useMemo, useRef, useState } from 'react';
import { Icon } from '../components/Icon';
import { DurationField, IconButton, LevelPicker, NumberField, Screen, TopBar } from '../components/ui';
import { addDays, cx, daysAgo, fmtDateLong, fmtDuration, fmtEffort, fmtKg, fmtNum, fromIso, isoDate, norm, plural } from '../lib/format';
import {
  cleanTag,
  DAY_NOTE_MAX,
  MEALS,
  runTotals,
  STEPS,
  TAG_MAX,
  tagChoices,
  TAGS_PER_DAY,
  total,
} from '../lib/journal';
import { navigate } from '../lib/router';
import { summarize } from '../lib/stats';
import { updateDay, useStore } from '../lib/store';
import { toast } from '../lib/toast';
import type { DayLog, RunEntry, Workout } from '../lib/types';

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

// ---------- Contexte ----------

/** Tags du jour (malade, voyage…) et note libre : de quoi relire plus tard ce qui s'est passé. */
function Context({ date, day, days }: { date: string; day: DayLog | undefined; days: DayLog[] }) {
  const tags = day?.tags ?? [];
  const choices = useMemo(() => tagChoices(days, date), [days, date]);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState('');
  // Le texte en cours de frappe : la note enregistrée, elle, est débarrassée de ses espaces de fin.
  const [note, setNote] = useState(day?.note ?? '');

  const has = (tag: string) => tags.some((t) => norm(t) === norm(tag));
  const full = tags.length >= TAGS_PER_DAY;
  const toggle = (tag: string) =>
    updateDay(date, { tags: has(tag) ? tags.filter((t) => norm(t) !== norm(tag)) : [...tags, tag] });
  const fresh = cleanTag(draft);
  const create = () => {
    if (!fresh) return;
    if (!has(fresh)) updateDay(date, { tags: [...tags, fresh] });
    setDraft('');
    setAdding(false);
  };

  return (
    <section className="card j-card">
      <h2 className="j-title">Contexte</h2>
      <div className="tags" role="group" aria-label="Tags du jour">
        {choices.map((tag) => {
          const on = has(tag);
          return (
            <button key={tag} className={cx('tag', on && 'is-on')} aria-pressed={on} disabled={!on && full} onClick={() => toggle(tag)}>
              {tag}
            </button>
          );
        })}
        {!adding && !full && (
          <button className="tag tag-add" onClick={() => setAdding(true)}>
            <Icon name="plus" size={14} />
            Autre
          </button>
        )}
      </div>
      {adding && (
        <form
          className="act-form"
          onSubmit={(e) => {
            e.preventDefault();
            create();
          }}
        >
          <input
            className="text-input"
            autoFocus
            value={draft}
            maxLength={TAG_MAX}
            enterKeyHint="done"
            autoComplete="off"
            placeholder="Nouveau tag"
            aria-label="Nouveau tag"
            onChange={(e) => setDraft(e.target.value)}
            onBlur={() => {
              if (!fresh) setAdding(false);
            }}
          />
          <button type="submit" className="btn btn-sm act-add" disabled={!fresh}>
            Ajouter
          </button>
        </form>
      )}
      <input
        className="text-input"
        value={note}
        maxLength={DAY_NOTE_MAX}
        enterKeyHint="done"
        autoComplete="off"
        placeholder="Note du jour : lieu, détail…"
        aria-label="Note du jour"
        onChange={(e) => {
          setNote(e.target.value);
          updateDay(date, { note: e.target.value });
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur();
        }}
      />
    </section>
  );
}

// ---------- Écran ----------

/** Date d'ouverture demandée par la route, si elle est valide et pas dans le futur. */
function validDate(value: string | undefined, today: string): string | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value > today) return null;
  return isoDate(fromIso(value)) === value ? value : null;
}

export function JournalScreen({ initial }: { initial?: string }) {
  const days = useStore((s) => s.days);
  const workouts = useStore((s) => s.workouts);
  const bodyweights = useStore((s) => s.bodyweights);
  const today = isoDate();
  // Ouvert sur un jour précis depuis l'analyse : le bouton retour y ramène.
  const asked = validDate(initial, today);
  const [date, setDate] = useState(asked ?? today);

  const sessions = useMemo(() => {
    const out = new Map<string, Workout[]>();
    for (const w of workouts) {
      const key = isoDate(new Date(w.startedAt));
      out.set(key, [...(out.get(key) ?? []), w]);
    }
    return out;
  }, [workouts]);

  const day = days.find((d) => d.date === date);
  const ts = fromIso(date).getTime();
  const ago = daysAgo(ts);
  const daySessions = sessions.get(date) ?? [];
  const weighing = bodyweights.find((b) => b.date === date);

  const select = (next: string) => {
    if (next <= today) setDate(next);
  };
  const openAnalysis = () => navigate('/analyse', { replace: true });

  return (
    <Screen
      scrollKey={asked ? undefined : 'journal'}
      header={
        <TopBar
          title="Journal"
          back={asked ? '/analyse' : undefined}
          right={<IconButton icon="chart" label="Calendrier et analyse" onClick={openAnalysis} />}
        />
      }
    >
      <div className="card day-nav">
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
        {day?.steps === undefined && (
          <p className="j-hint">
            {date === today
              ? 'Coche le palier atteint en fin de journée.'
              : 'Rien de coché : les pas de ce jour ne sont pas notés.'}
          </p>
        )}
      </section>

      {/* Les champs repartent de zéro quand on change de jour. */}
      <Context key={`contexte-${date}`} date={date} day={day} days={days} />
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

      <section className="card group">
        <button className="row row-btn" onClick={openAnalysis}>
          <Icon name="chart" size={22} />
          <span className="row-text">
            <strong>Calendrier et analyse</strong>
            <small>Le mois en un coup d'œil, bilan de la semaine, poids</small>
          </span>
          <Icon name="chevronRight" size={18} />
        </button>
      </section>
    </Screen>
  );
}
