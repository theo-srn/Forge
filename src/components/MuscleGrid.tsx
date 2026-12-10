// Calendrier des groupes musculaires : une ligne par groupe, une case par jour,
// et à droite le repos restant (repère de 48 h) ou le temps écoulé depuis la dernière séance.
import { type KeyboardEvent, type PointerEvent, useState } from 'react';
import { cx, fmtDateWeekday, plural } from '../lib/format';
import { type MuscleTimeline, RECOVERY_HOURS, recovery } from '../lib/insights';
import { Icon } from './Icon';

const dayInitial = new Intl.DateTimeFormat('fr-FR', { weekday: 'narrow' });

interface Cell {
  row: number;
  col: number;
}

export function MuscleGrid({ timeline, now }: { timeline: MuscleTimeline; now: number }) {
  const { days, rows } = timeline;
  const [sel, setSel] = useState<Cell | null>(null);
  const lastCol = days.length - 1;

  const pick = (row: number) => (e: PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const col = Math.floor(((e.clientX - box.left) / box.width) * days.length);
    setSel({ row, col: Math.min(lastCol, Math.max(0, col)) });
  };

  const onKey = (e: KeyboardEvent) => {
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [0, -1],
      ArrowRight: [0, 1],
      ArrowUp: [-1, 0],
      ArrowDown: [1, 0],
    };
    const move = moves[e.key];
    if (move) {
      e.preventDefault();
      // Première touche : on part d'aujourd'hui, sur la première ligne.
      if (sel === null) setSel({ row: 0, col: lastCol });
      else {
        setSel({
          row: Math.min(rows.length - 1, Math.max(0, sel.row + move[0])),
          col: Math.min(lastCol, Math.max(0, sel.col + move[1])),
        });
      }
    } else if (e.key === 'Escape') {
      setSel(null);
    }
  };

  const selRow = sel ? rows[sel.row] : undefined;
  const selCell = sel && selRow ? selRow.cells[sel.col] : undefined;

  return (
    <div
      className="mg"
      tabIndex={0}
      role="group"
      aria-label={`Groupes musculaires travaillés sur les ${days.length} derniers jours`}
      onKeyDown={onKey}
      onBlur={() => setSel(null)}
    >
      <div className="mg-row mg-head" aria-hidden="true">
        <span />
        <div className="mg-cells">
          {days.map((day, i) => (
            <span key={day} className={i === lastCol ? 'is-today' : undefined}>
              {dayInitial.format(day)}
            </span>
          ))}
        </div>
        <span />
      </div>

      <ul>
        {rows.map((row, r) => {
          const rec = recovery(row.lastAt, now);
          return (
            <li
              key={row.id}
              className="mg-row"
              aria-label={
                rec.ready
                  ? `${row.label} : dernière séance il y a ${rec.text.replace(' j', ' jours')}`
                  : `${row.label} : encore ${rec.text.replace(' h', ' heures')} de repos`
              }
            >
              <span className="mg-label">{row.label}</span>
              <div
                className="mg-cells"
                aria-hidden="true"
                onPointerDown={pick(r)}
                onPointerMove={(e) => {
                  if (e.pointerType !== 'mouse' || e.buttons === 0) pick(r)(e);
                }}
              >
                {row.cells.map((cell, c) => (
                  <span
                    key={days[c]}
                    className={cx('mg-cell', cell.sets > 0 && 'is-on', sel?.row === r && sel.col === c && 'is-sel')}
                  />
                ))}
              </div>
              <span className={cx('mg-status', rec.ready ? 'is-ready' : 'is-rest')} aria-hidden="true">
                <Icon name={rec.ready ? 'check' : 'timer'} size={14} />
                {rec.text}
              </span>
            </li>
          );
        })}
      </ul>

      {sel && selRow && selCell ? (
        <p className="mg-caption" aria-live="polite">
          <strong>
            {selRow.label} · {fmtDateWeekday(days[sel.col])}
          </strong>{' '}
          {selCell.sets > 0 ? `${plural(selCell.sets, 'série')} (${selCell.names.join(', ')})` : 'repos'}
        </p>
      ) : (
        <p className="mg-caption mg-legend">
          <span>
            <Icon name="timer" size={14} className="mg-rest-icon" />
            repos restant (repère : {RECOVERY_HOURS} h)
          </span>
          <span>
            <Icon name="check" size={14} className="mg-ready-icon" />
            jours depuis la dernière séance
          </span>
        </p>
      )}
    </div>
  );
}
