// Onglet « Poids » : saisie du poids de corps et courbe d'évolution.
import { useMemo, useState } from 'react';
import { type ChartPoint, LineChart } from '../components/LineChart';
import { ConfirmSheet, Empty, IconButton, Kg, NumberField, Screen, Segmented, Tile, TopBar } from '../components/ui';
import { capitalize, fmtDateWeekday, fmtKg, fmtNum, fromIso, isoDate, plural } from '../lib/format';
import { useSheet } from '../lib/router';
import { deleteBodyWeight, setBodyWeight, useStore } from '../lib/store';
import { toast } from '../lib/toast';

type Range = '1m' | '3m' | '6m' | '1a' | 'tout';

const RANGES: { value: Range; label: string; months: number | null }[] = [
  { value: '1m', label: '1 mois', months: 1 },
  { value: '3m', label: '3 mois', months: 3 },
  { value: '6m', label: '6 mois', months: 6 },
  { value: '1a', label: '1 an', months: 12 },
  { value: 'tout', label: 'Tout', months: null },
];

/** Écart signé : "+0,8 kg", "−1,2 kg", "=". */
function fmtDelta(delta: number): string {
  const rounded = Math.round(delta * 10) / 10;
  if (rounded === 0) return '=';
  return `${rounded > 0 ? '+' : '−'}${fmtNum(Math.abs(rounded), 1)} kg`;
}

export function WeightScreen() {
  const entries = useStore((s) => s.bodyweights);
  const today = isoDate();
  const [date, setDate] = useState(today);
  const [typed, setTyped] = useState<number | null>(null);
  const [touched, setTouched] = useState(false);
  const [range, setRange] = useState<Range>('3m');
  const remove = useSheet();
  const [removing, setRemoving] = useState<string | null>(null);

  const existing = entries.find((e) => e.date === date);
  const last = entries[entries.length - 1];
  // Tant que rien n'est tapé, le champ montre la pesée du jour choisi si elle existe.
  const value = touched ? typed : (existing?.weight ?? null);
  const valid = value !== null && value >= 20 && value <= 400;

  const scoped = useMemo(() => {
    const months = RANGES.find((r) => r.value === range)?.months;
    if (!months) return entries;
    const from = new Date();
    from.setMonth(from.getMonth() - months);
    const min = isoDate(from);
    return entries.filter((e) => e.date >= min);
  }, [entries, range]);

  const points = useMemo<ChartPoint[]>(() => scoped.map((e) => ({ t: fromIso(e.date).getTime(), v: e.weight })), [scoped]);
  const first = scoped[0];
  const latest = scoped[scoped.length - 1];
  const rangeLabel = RANGES.find((r) => r.value === range)?.label ?? '';

  const save = () => {
    if (!valid || value === null) return;
    setBodyWeight(date, Math.round(value * 100) / 100);
    setTouched(false);
    setTyped(null);
    toast(existing ? 'Pesée mise à jour' : 'Pesée enregistrée');
  };

  return (
    <Screen scrollKey="weight" header={<TopBar title="Poids" />}>
      <form
        className="card weigh"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <div className="weigh-top">
          <label htmlFor="weigh-date">Pesée du</label>
          <input
            id="weigh-date"
            className="date-input"
            type="date"
            value={date}
            max={today}
            onChange={(e) => {
              setDate(e.target.value || today);
              setTouched(false);
              setTyped(null);
            }}
          />
        </div>
        <div className="weigh-main">
          <div className="weigh-field">
            <NumberField
              className="weigh-input"
              decimal
              value={value}
              onChange={(v) => {
                setTouched(true);
                setTyped(v);
              }}
              placeholder={last ? fmtNum(last.weight, 1) : '70'}
              ariaLabel="Poids en kilogrammes"
            />
            <span className="weigh-unit">kg</span>
          </div>
          <button type="submit" className="btn btn-primary" disabled={!valid}>
            {existing ? 'Mettre à jour' : 'Enregistrer'}
          </button>
        </div>
      </form>

      {entries.length === 0 ? (
        <Empty icon="scale" title="Aucune pesée">
          Note ton poids régulièrement, toujours au même moment de la journée, pour suivre son évolution.
        </Empty>
      ) : (
        <>
          <Segmented label="Période affichée" value={range} onChange={setRange} options={RANGES} />

          {scoped.length === 0 ? (
            <p className="hint-card">Aucune pesée sur cette période.</p>
          ) : (
            <>
              <div className="tiles tiles-3">
                <Tile
                  label="Dernière pesée"
                  value={<Kg v={latest.weight} digits={1} />}
                  sub={fmtDateWeekday(fromIso(latest.date).getTime())}
                />
                <Tile
                  label="Évolution"
                  value={scoped.length > 1 ? fmtDelta(latest.weight - first.weight) : '—'}
                  sub={range === 'tout' ? 'depuis le début' : `sur ${rangeLabel}`}
                />
                <Tile
                  label="Moyenne"
                  value={<Kg v={scoped.reduce((sum, e) => sum + e.weight, 0) / scoped.length} digits={1} />}
                  sub={plural(scoped.length, 'pesée')}
                />
              </div>

              <section className="card chart-card">
                <div className="chart-head">
                  <h2 className="chart-title">Poids de corps (kg)</h2>
                </div>
                <LineChart
                  points={points}
                  formatValue={(v) => fmtKg(v, 1)}
                  ariaLabel={`Poids de corps : ${plural(points.length, 'pesée')}, dernière ${fmtKg(latest.weight, 1)}`}
                />
              </section>

              <section className="section">
                <header className="section-head">
                  <h2>Pesées</h2>
                  <span className="section-count">{scoped.length}</span>
                </header>
                <ul className="card weigh-list">
                  {[...scoped].reverse().map((e, i, arr) => {
                    const previous = arr[i + 1];
                    return (
                      <li key={e.date}>
                        <span className="weigh-date">{capitalize(fmtDateWeekday(fromIso(e.date).getTime()))}</span>
                        <span className="weigh-delta">{previous ? fmtDelta(e.weight - previous.weight) : ''}</span>
                        <strong>{fmtKg(e.weight, 1)}</strong>
                        <IconButton
                          icon="trash"
                          label={`Supprimer la pesée du ${fmtDateWeekday(fromIso(e.date).getTime())}`}
                          onClick={() => {
                            setRemoving(e.date);
                            remove.open();
                          }}
                        />
                      </li>
                    );
                  })}
                </ul>
              </section>
            </>
          )}
        </>
      )}

      <ConfirmSheet
        sheet={remove}
        title="Supprimer cette pesée ?"
        confirmLabel="Supprimer"
        danger
        onConfirm={() => {
          if (removing) deleteBodyWeight(removing);
        }}
      >
        {removing && `Pesée du ${fmtDateWeekday(fromIso(removing).getTime())}.`}
      </ConfirmSheet>
    </Screen>
  );
}
