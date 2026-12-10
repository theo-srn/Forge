// Séances par semaine, en colonnes. Toucher une colonne (ou flèches du clavier) affiche sa valeur.
import { type KeyboardEvent, type PointerEvent, useLayoutEffect, useRef, useState } from 'react';
import { cx, fmtDate, plural } from '../lib/format';
import type { WeekCount } from '../lib/insights';

const HEIGHT = 142;
// La marge haute laisse la place à la valeur de la semaine en cours et à l'infobulle.
const M = { top: 32, right: 4, bottom: 24, left: 22 };
const MAX_BAR = 24;
const RADIUS = 4;

/** Colonne à sommet arrondi, base droite posée sur l'axe. */
function column(x: number, y: number, w: number, base: number): string {
  const r = Math.min(RADIUS, base - y, w / 2);
  return `M${x} ${base}V${y + r}Q${x} ${y} ${x + r} ${y}H${x + w - r}Q${x + w} ${y} ${x + w} ${y + r}V${base}Z`;
}

export function WeekBars({ weeks, ariaLabel }: { weeks: WeekCount[]; ariaLabel: string }) {
  const wrap = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);

  useLayoutEffect(() => {
    const el = wrap.current;
    if (!el) return;
    setWidth(el.clientWidth);
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const n = weeks.length;
  const last = n - 1;
  const max = Math.max(1, ...weeks.map((w) => w.count));
  const step = max <= 4 ? 1 : max <= 8 ? 2 : Math.ceil(max / 4);
  const top = Math.ceil(max / step) * step;
  const ticks: number[] = [];
  for (let v = 0; v <= top; v += step) ticks.push(v);

  const plotW = Math.max(10, width - M.left - M.right);
  const plotH = HEIGHT - M.top - M.bottom;
  const base = M.top + plotH;
  const slot = plotW / n;
  const barW = Math.min(MAX_BAR, Math.max(6, slot - 12));
  const center = (i: number) => M.left + slot * (i + 0.5);
  const y = (v: number) => M.top + (1 - v / top) * plotH;

  const pick = (e: PointerEvent<SVGSVGElement>) => {
    const px = e.clientX - e.currentTarget.getBoundingClientRect().left;
    setSelected(Math.min(last, Math.max(0, Math.floor((px - M.left) / slot))));
  };

  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      const delta = e.key === 'ArrowLeft' ? -1 : 1;
      setSelected(selected === null ? last : Math.min(last, Math.max(0, selected + delta)));
    } else if (e.key === 'Escape') {
      setSelected(null);
    }
  };

  const sel = selected !== null ? weeks[selected] : null;

  return (
    <div
      className="chart"
      ref={wrap}
      tabIndex={0}
      role="img"
      aria-label={ariaLabel}
      onKeyDown={onKey}
      onBlur={() => setSelected(null)}
    >
      {width > 0 && (
        <svg
          width={width}
          height={HEIGHT}
          onPointerDown={pick}
          onPointerMove={(e) => {
            if (e.pointerType !== 'mouse' || e.buttons === 0) pick(e);
          }}
          onPointerLeave={(e) => {
            if (e.pointerType === 'mouse') setSelected(null);
          }}
        >
          {ticks.map((tick) => (
            <g key={tick}>
              <line className="chart-grid" x1={M.left} x2={width - M.right} y1={y(tick)} y2={y(tick)} />
              <text className="chart-tick" x={M.left - 8} y={y(tick)} dy="0.32em" textAnchor="end">
                {tick}
              </text>
            </g>
          ))}

          {weeks.map((w, i) =>
            w.count > 0 ? (
              <path
                key={w.start}
                className={cx('chart-bar', selected !== null && selected !== i && 'is-dim')}
                d={column(center(i) - barW / 2, y(w.count), barW, base)}
              />
            ) : null,
          )}

          {/* Seule la semaine en cours porte sa valeur : les autres se lisent sur l'axe ou au toucher. */}
          {selected === null && (
            <text className="chart-end" x={center(last)} y={y(weeks[last].count) - 7} textAnchor="middle">
              {weeks[last].count}
            </text>
          )}

          <text className="chart-tick" x={center(0)} y={HEIGHT - 6} textAnchor="middle">
            {fmtDate(weeks[0].start)}
          </text>
          <text className="chart-tick" x={width - M.right} y={HEIGHT - 6} textAnchor="end">
            cette sem.
          </text>
        </svg>
      )}

      {sel && selected !== null && (
        <div
          className="chart-tip"
          style={{ left: Math.min(Math.max(center(selected), 84), Math.max(84, width - 84)) }}
          aria-live="polite"
        >
          <strong>{plural(sel.count, 'séance')}</strong>
          <span>{selected === last ? 'cette semaine' : `sem. du ${fmtDate(sel.start)}`}</span>
        </div>
      )}
    </div>
  );
}
