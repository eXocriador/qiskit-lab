import { useEffect, useRef, useState } from 'react';
import type { Source } from './api';
import { useLocale, useObsT } from './i18n';
import { fmtDate } from './logic';

export interface DriftPoint {
  at: string;
  source: Source;
  value: number | null;
}

const H = 120;
const PAD = { top: 10, right: 12, bottom: 22, left: 52 };

function niceTicks(lo: number, hi: number, count = 3): number[] {
  if (lo === hi) return [lo];
  const step0 = (hi - lo) / count;
  const mag = 10 ** Math.floor(Math.log10(step0));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= step0) ?? step0;
  const out: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + step * 1e-9; v += step) out.push(+v.toPrecision(12));
  return out;
}

/** One metric over calibrations. A snapshot point is hollow, a live IBM point is filled. */
export function Drift({ label, points, format }: { label: string; points: DriftPoint[]; format: (v: number) => string }) {
  const t = useObsT();
  const locale = useLocale();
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

  const pts = points.filter((p): p is DriftPoint & { value: number } => p.value !== null);
  const times = pts.map((p) => Date.parse(p.at));
  const vs = pts.map((p) => p.value);
  const t0 = Math.min(...times);
  const t1 = Math.max(...times);
  let lo = Math.min(...vs);
  let hi = Math.max(...vs);
  const pad = (hi - lo || Math.abs(hi) || 1) * 0.15;
  lo = Math.max(0, lo - pad);
  hi += pad;
  const iw = Math.max(1, w - PAD.left - PAD.right);
  const ih = H - PAD.top - PAD.bottom;
  const px = (tm: number) => PAD.left + (t1 === t0 ? iw / 2 : ((tm - t0) / (t1 - t0)) * iw);
  const py = (v: number) => PAD.top + ih * (1 - (v - lo) / (hi - lo || 1));

  function onMove(e: React.MouseEvent<SVGRectElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    const x = PAD.left + ((e.clientX - r.left) / r.width) * iw;
    let best = 0;
    for (let i = 1; i < pts.length; i++) if (Math.abs(px(times[i]!) - x) < Math.abs(px(times[best]!) - x)) best = i;
    setHover(best);
  }

  const hp = hover === null ? null : pts[hover];

  return (
    <figure className="grid min-w-0 gap-1">
      <figcaption className="text-[0.8125rem] text-ink-secondary">{label}</figcaption>
      <div ref={box} className="relative min-w-0" style={{ height: H }}>
        {w > 0 && pts.length > 0 && (
          <svg width={w} height={H} className="block overflow-visible" role="img" aria-label={label}>
            {niceTicks(lo, hi).map((v) => (
              <g key={v}>
                <line x1={PAD.left} x2={w - PAD.right} y1={py(v)} y2={py(v)} className="stroke-line" />
                <text x={PAD.left - 6} y={py(v)} dy="0.32em" textAnchor="end" className="num fill-ink-tertiary text-[0.65rem]">
                  {format(v)}
                </text>
              </g>
            ))}
            <text x={PAD.left} y={H - 6} className="num fill-ink-tertiary text-[0.65rem]">
              {fmtDate(pts[0]!.at, locale, false)}
            </text>
            {pts.length > 1 && (
              <text x={w - PAD.right} y={H - 6} textAnchor="end" className="num fill-ink-tertiary text-[0.65rem]">
                {fmtDate(pts[pts.length - 1]!.at, locale, false)}
              </text>
            )}
            {pts.length > 1 && (
              <polyline
                fill="none"
                stroke="var(--ref)"
                strokeWidth={1.5}
                strokeLinejoin="round"
                points={pts.map((p, i) => `${px(times[i]!)},${py(p.value)}`).join(' ')}
              />
            )}
            {hp && <line x1={px(times[hover!]!)} x2={px(times[hover!]!)} y1={PAD.top} y2={PAD.top + ih} className="stroke-line-strong" />}
            {pts.map((p, i) => (
              <circle
                key={p.at}
                cx={px(times[i]!)}
                cy={py(p.value)}
                r={hover === i ? 4.5 : pts.length > 60 ? 2 : 3.5}
                fill={p.source === 'ibm' ? 'var(--signal-mark)' : 'var(--surface-raised)'}
                stroke={p.source === 'ibm' ? 'var(--surface-raised)' : 'var(--ref)'}
                strokeWidth={1.5}
              />
            ))}
            <rect x={PAD.left} y={PAD.top} width={iw} height={ih} fill="transparent" onMouseMove={onMove} onMouseLeave={() => setHover(null)} />
          </svg>
        )}
        {hp && (
          <div
            role="tooltip"
            className="pointer-events-none absolute z-10 w-max -translate-x-1/2 -translate-y-full rounded-control bg-raised px-2.5 py-1.5 text-xs text-ink shadow-float"
            style={{ left: px(times[hover!]!), top: py(hp.value) - 8 }}
          >
            <div className="text-ink-tertiary">{fmtDate(hp.at, locale)}</div>
            <div className="num font-medium">{format(hp.value)}</div>
            <div className="text-ink-tertiary">{t[`source_${hp.source}`]}</div>
          </div>
        )}
      </div>
    </figure>
  );
}
