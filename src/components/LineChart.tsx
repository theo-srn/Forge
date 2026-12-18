// Courbe d'évolution à une série, dessinée en SVG.
// Balayer la courbe du doigt (ou flèches du clavier) affiche la valeur du point le plus proche.
// Avec `raw`, la courbe est une moyenne : les mesures qu'elle résume restent visibles, en retrait.
import { type KeyboardEvent, type PointerEvent, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { fmtDate, fmtSigned } from '../lib/format';

export interface ChartPoint {
  /** Date (horodatage). */
  t: number;
  v: number;
}

const HEIGHT = 206;
// La marge haute laisse la place à l'étiquette du dernier point quand il est au maximum.
const M = { top: 26, right: 14, bottom: 26, left: 40 };
/** Au-delà, seuls le dernier point et le point sélectionné portent un marqueur. */
const MAX_MARKERS = 24;

/** Graduations « rondes » couvrant [min, max]. */
export function niceTicks(min: number, max: number, target = 4): number[] {
  if (min === max) {
    const pad = Math.max(1, Math.abs(min) * 0.05);
    min -= pad;
    max += pad;
  }
  const rough = (max - min) / target;
  const mag = 10 ** Math.floor(Math.log10(rough));
  const norm = rough / mag;
  const step = (norm < 1.5 ? 1 : norm < 3 ? 2 : norm < 7 ? 5 : 10) * mag;
  const lo = Math.floor(min / step + 1e-9) * step;
  const hi = Math.ceil(max / step - 1e-9) * step;
  const ticks: number[] = [];
  for (let v = lo; v <= hi + step / 2; v += step) ticks.push(Math.round(v * 1000) / 1000);
  return ticks;
}

export function LineChart({
  points,
  raw,
  formatValue,
  formatRaw,
  tickDigits = 1,
  ariaLabel,
}: {
  /** Points triés par date croissante. */
  points: ChartPoint[];
  /** Mesures brutes, une par point de la courbe et dans le même ordre. */
  raw?: ChartPoint[];
  formatValue: (v: number) => string;
  /** Texte de la mesure brute dans l'étiquette du point sélectionné. */
  formatRaw?: (v: number) => string;
  /** Décimales des graduations : 2 pour un rapport proche de 1. */
  tickDigits?: number;
  ariaLabel: string;
}) {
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

  useEffect(() => setSelected(null), [points]);

  const last = points.length - 1;
  const endText = points.length ? formatValue(points[last].v) : '';
  // Avec des mesures brutes, l'étiquette du dernier point se range à droite de la courbe :
  // au-dessus ou en dessous, elle tomberait sur les mesures ou sur le trait.
  const right = raw ? M.right + Math.ceil(endText.length * 7) + 4 : M.right;

  const geo = useMemo(() => {
    if (!width || !points.length) return null;
    const plotW = Math.max(10, width - M.left - right);
    const plotH = HEIGHT - M.top - M.bottom;
    const values = [...points, ...(raw ?? [])].map((p) => p.v);
    const ticks = niceTicks(Math.min(...values), Math.max(...values));
    const y0 = ticks[0];
    const y1 = ticks[ticks.length - 1];
    const t0 = points[0].t;
    const t1 = points[points.length - 1].t;
    const x = (t: number) => (t1 === t0 ? M.left + plotW / 2 : M.left + ((t - t0) / (t1 - t0)) * plotW);
    const y = (v: number) => M.top + (1 - (v - y0) / (y1 - y0)) * plotH;
    const xy = points.map((p) => ({ x: x(p.t), y: y(p.v) }));
    const line = xy.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
    const bottom = M.top + plotH;
    const area =
      xy.length > 1 ? `${line} L${xy[xy.length - 1].x.toFixed(1)} ${bottom} L${xy[0].x.toFixed(1)} ${bottom} Z` : '';
    const rawXy = (raw ?? []).map((p) => ({ x: x(p.t), y: y(p.v) }));
    return { plotW, plotH, ticks, xy, rawXy, line, area, bottom, y };
  }, [points, raw, width, right]);

  const pick = (e: PointerEvent<SVGSVGElement>) => {
    if (!geo) return;
    const px = e.clientX - e.currentTarget.getBoundingClientRect().left;
    let best = 0;
    for (let i = 1; i < geo.xy.length; i++) {
      if (Math.abs(geo.xy[i].x - px) < Math.abs(geo.xy[best].x - px)) best = i;
    }
    setSelected(best);
  };

  const onKey = (e: KeyboardEvent) => {
    if (!points.length) return;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      const from = selected ?? points.length - 1;
      const step = e.key === 'ArrowLeft' ? -1 : 1;
      setSelected(Math.min(points.length - 1, Math.max(0, selected === null ? from : from + step)));
    } else if (e.key === 'Escape') {
      setSelected(null);
    }
  };

  // Quand les mesures brutes sont dessinées, la courbe ne garde que son dernier point : deux nuées se confondraient.
  const showAllMarkers = !raw && points.length <= MAX_MARKERS;
  const sel = selected !== null && geo ? { point: points[selected], pos: geo.xy[selected] } : null;
  const multiYear = points.length > 1 && new Date(points[0].t).getFullYear() !== new Date(points[last].t).getFullYear();
  const axisDate = (t: number) =>
    multiYear ? new Intl.DateTimeFormat('fr-FR', { month: 'short', year: '2-digit' }).format(t) : fmtDate(t);

  // Étiquette du dernier point : au-dessus si la courbe monte vers lui, en dessous sinon.
  let endLabel: { x: number; y: number; anchor: 'start' | 'end' } | null = null;
  if (geo && !sel) {
    const end = geo.xy[last];
    if (raw) {
      endLabel = { x: end.x + 9, y: end.y + 4, anchor: 'start' };
    } else {
      const rising = last === 0 || points[last].v >= points[last - 1].v;
      let ly = rising ? end.y - 10 : end.y + 18;
      if (ly < 11) ly = end.y + 18;
      if (ly > geo.bottom - 4) ly = end.y - 10;
      endLabel = { x: end.x + 5, y: ly, anchor: 'end' };
    }
  }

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
      {geo && (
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
          {geo.ticks.map((tick) => (
            <g key={tick}>
              <line className="chart-grid" x1={M.left} x2={width - right} y1={geo.y(tick)} y2={geo.y(tick)} />
              <text className="chart-tick" x={M.left - 8} y={geo.y(tick)} dy="0.32em" textAnchor="end">
                {fmtSigned(tick, tickDigits)}
              </text>
            </g>
          ))}

          {points.length > 1 ? (
            <>
              <text className="chart-tick" x={M.left} y={HEIGHT - 6} textAnchor="start">
                {axisDate(points[0].t)}
              </text>
              <text className="chart-tick" x={width - right} y={HEIGHT - 6} textAnchor="end">
                {axisDate(points[last].t)}
              </text>
            </>
          ) : (
            <text className="chart-tick" x={geo.xy[0].x} y={HEIGHT - 6} textAnchor="middle">
              {fmtDate(points[0].t)}
            </text>
          )}

          {geo.area && <path className="chart-area" d={geo.area} />}
          {geo.rawXy.map((p, i) => (
            <circle key={i} className="chart-raw" cx={p.x} cy={p.y} r={i === selected ? 4 : 2.8} />
          ))}
          {points.length > 1 && <path className="chart-line" d={geo.line} />}

          {sel && <line className="chart-cross" x1={sel.pos.x} x2={sel.pos.x} y1={M.top} y2={geo.bottom} />}

          {geo.xy.map((p, i) =>
            showAllMarkers || i === last || i === selected ? (
              <circle key={i} className="chart-dot" cx={p.x} cy={p.y} r={i === selected ? 5.5 : 4} />
            ) : null,
          )}

          {endLabel && (
            <text className="chart-end" x={endLabel.x} y={endLabel.y} textAnchor={endLabel.anchor}>
              {endText}
            </text>
          )}
        </svg>
      )}

      {sel && (
        <div
          className="chart-tip"
          style={{ left: Math.min(Math.max(sel.pos.x, 62), Math.max(62, width - 62)) }}
          aria-live="polite"
        >
          <strong>{formatValue(sel.point.v)}</strong>
          {raw && formatRaw && selected !== null && raw[selected] && <span>{formatRaw(raw[selected].v)}</span>}
          <span>{fmtDate(sel.point.t)}</span>
        </div>
      )}
    </div>
  );
}
