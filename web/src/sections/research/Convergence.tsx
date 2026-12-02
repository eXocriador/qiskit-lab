import { useEffect, useRef, useState } from 'react';
import type { Source } from '../../api';
import { useT } from './i18n';
import { decades, fmtMha, LOG_FLOOR, logScale } from './logic';
import { ChartTooltip } from '../../components/ChartTooltip';
import { Mark } from './ErrorChart';

const STROKE: Record<Source, string> = {
  random: 'var(--text-secondary)',
  ideal: 'var(--text-primary)',
  ibm: 'var(--signal-mark)',
};
// Random guesses are the dashed, hollow baseline; the two quantum sources are solid.
const DASH: Record<Source, string | undefined> = { random: '5 4', ideal: undefined, ibm: undefined };

export interface Series {
  source: Source;
  label: string;
  values: number[]; // error, mHa, per iteration
}

const H = 220;
const PAD = { top: 12, right: 16, bottom: 28, left: 44 };

/** Error per SQD iteration, log y. Crosshair + tooltip on hover; legend is the line-end labels plus a key below. */
export function Convergence({ series }: { series: Series[] }) {
  const t = useT();
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  const [hover, setHover] = useState<number | null>(null);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    setW(el.clientWidth);
    const ro = new ResizeObserver(([e]) => e && setW(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const n = Math.max(0, ...series.map((s) => s.values.length));
  if (n === 0) return null;
  const ready = w > 0;
  const all = series.flatMap((s) => s.values.map(Math.abs)).filter((v) => v > 0);
  const lo = Math.min(...all) >= 1 ? 1 : LOG_FLOOR;
  const hi = 10 ** Math.ceil(Math.log10(Math.max(10, ...all)));
  const y = logScale(lo, hi);
  const iw = w - PAD.left - PAD.right;
  const ih = H - PAD.top - PAD.bottom;
  const px = (i: number) => PAD.left + (n === 1 ? iw / 2 : (i * iw) / (n - 1));
  const py = (v: number) => PAD.top + ih * (1 - y(Math.abs(v)));

  function onMove(e: React.MouseEvent<SVGRectElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    const i = Math.round(((e.clientX - r.left) / r.width) * (n - 1));
    setHover(Math.min(n - 1, Math.max(0, i)));
  }

  return (
    <figure className="grid gap-2">
      <figcaption className="cap">{t.convergence}</figcaption>
      <div ref={box} className="relative min-w-0">
        {ready && (
        <svg width="100%" height={H} viewBox={`0 0 ${w} ${H}`} className="block overflow-visible" role="img" aria-label={t.convergence}>
          {decades(lo, hi).map((v) => (
            <g key={v}>
              <line x1={PAD.left} x2={w - PAD.right} y1={py(v)} y2={py(v)} className="stroke-line" />
              <text x={PAD.left - 8} y={py(v)} dy="0.32em" textAnchor="end" className="num fill-ink-tertiary text-[0.7rem]">
                {v}
              </text>
            </g>
          ))}
          {Array.from({ length: n }, (_, i) => (
            <text key={i} x={px(i)} y={H - 8} textAnchor="middle" className="num fill-ink-tertiary text-[0.7rem]">
              {i + 1}
            </text>
          ))}
          {hover !== null && <line x1={px(hover)} x2={px(hover)} y1={PAD.top} y2={PAD.top + ih} className="stroke-line-strong" />}
          {series.map((s) => (
            <g key={s.source}>
              <polyline
                fill="none"
                stroke={STROKE[s.source]}
                strokeWidth={2}
                strokeDasharray={DASH[s.source]}
                strokeLinejoin="round"
                points={s.values.map((v, i) => `${px(i)},${py(v)}`).join(' ')}
              />
              {s.values.map((v, i) => (
                <circle
                  key={i}
                  cx={px(i)}
                  cy={py(v)}
                  r={hover === i ? 5 : 4}
                  fill={s.source === 'random' ? 'var(--surface-raised)' : STROKE[s.source]}
                  stroke={s.source === 'random' ? STROKE[s.source] : 'var(--surface-raised)'}
                  strokeWidth={s.source === 'random' ? 1.5 : 2}
                />
              ))}
            </g>
          ))}
          <rect
            x={PAD.left}
            y={PAD.top}
            width={iw}
            height={ih}
            fill="transparent"
            onMouseMove={onMove}
            onMouseLeave={() => setHover(null)}
          />
        </svg>
        )}
        {hover !== null && (
          <ChartTooltip x={px(hover)} y={PAD.top + 4}>
            <div className="mb-1 text-ink-tertiary">
              {t.iteration} {hover + 1}
            </div>
            {series.map((s) =>
              s.values[hover] === undefined ? null : (
                <div key={s.source} className="flex items-center gap-2">
                  <Mark method={s.source} className="size-2" />
                  <span className="text-ink-secondary">{s.label}</span>
                  <span className="num ml-auto pl-3 font-medium">{fmtMha(s.values[hover])}</span>
                </div>
              ),
            )}
          </ChartTooltip>
        )}
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-secondary">
        {series.map((s) => (
          <span key={s.source} className="flex items-center gap-1.5">
            <svg width="18" height="4" aria-hidden>
              <line x1="0" x2="18" y1="2" y2="2" stroke={STROKE[s.source]} strokeWidth="2" strokeDasharray={DASH[s.source]} />
            </svg>
            {s.label}
          </span>
        ))}
        <span className="text-ink-tertiary">· x — {t.iteration}</span>
      </div>
    </figure>
  );
}
