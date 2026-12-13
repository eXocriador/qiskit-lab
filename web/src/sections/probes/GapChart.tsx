import { useId } from 'react';
import type { RunSource } from './api';
import { useProbeT } from './i18n';
import { niceTicks, pct, successDomain, tickPct, type Point } from './logic';
import { useWidth } from './useWidth';
import { Tooltip } from '../../ui/tooltip';

const H = 220;
const PAD = { top: 12, right: 16, bottom: 26, left: 44 };

/**
 * Predicted (dashed, ink) against measured (solid, source colour) over one family. The band between
 * them is the gap: hatched when the "measurement" is a simulation, solid when it came from the processor.
 */
export function GapChart({
  title,
  hint,
  axis,
  points,
  source,
  scale,
}: {
  title: string;
  hint: string;
  axis: string;
  points: Point[];
  source: RunSource;
  scale: 'linear' | 'log2';
}) {
  const t = useProbeT();
  const [box, w] = useWidth<HTMLDivElement>();
  const hatch = `probe-hatch-${useId().replace(/:/g, '')}`;
  const colour = `var(--probe-${source})`;
  const sim = source === 'simulated';

  const fx = (x: number) => (scale === 'log2' ? Math.log2(x) : x);
  const xs = points.map((p) => fx(p.x));
  const x0 = Math.min(...xs);
  const x1 = Math.max(...xs);
  const [lo, hi] = successDomain(points);
  const ticks = niceTicks(lo, hi);
  const iw = Math.max(1, w - PAD.left - PAD.right);
  const ih = H - PAD.top - PAD.bottom;
  const px = (x: number) => PAD.left + (x1 === x0 ? iw / 2 : ((fx(x) - x0) / (x1 - x0)) * iw);
  const py = (v: number) => PAD.top + ih * (1 - (v - lo) / (hi - lo || 1));

  const measured = points.filter((p): p is Point & { measured: number } => p.measured !== null);
  const band =
    measured.length > 1
      ? [...measured.map((p) => `${px(p.x)},${py(p.predicted)}`), ...[...measured].reverse().map((p) => `${px(p.x)},${py(p.measured)}`)].join(' ')
      : null;

  return (
    <figure className="grid min-w-0 content-start gap-2">
      <figcaption className="grid gap-0.5">
        <Tooltip text={hint}>
          <span className="text-[0.9375rem] font-medium text-ink">
            {title}
          </span>
        </Tooltip>
      </figcaption>
      <div ref={box} className="relative min-w-0" style={{ height: H }}>
        {w > 0 && points.length > 0 && (
          <svg width={w} height={H} className="block overflow-visible" role="img" aria-label={`${title}. ${t.predicted} / ${t.measured}`}>
            <defs>
              <pattern id={hatch} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                <rect width="6" height="6" fill={colour} fillOpacity="0.08" />
                <line x1="0" y1="0" x2="0" y2="6" stroke={colour} strokeWidth="2" strokeOpacity="0.45" />
              </pattern>
            </defs>
            {ticks.map((v) => (
              <g key={v}>
                <line x1={PAD.left} x2={w - PAD.right} y1={py(v)} y2={py(v)} className="stroke-line" />
                <text x={PAD.left - 6} y={py(v)} dy="0.32em" textAnchor="end" className="num fill-ink-tertiary text-[0.65rem]">
                  {tickPct(v, ticks)}
                </text>
              </g>
            ))}
            {points.map((p) => (
              <text key={p.x} x={px(p.x)} y={H - 8} textAnchor="middle" className="num fill-ink-tertiary text-[0.65rem]">
                {p.label}
              </text>
            ))}
            {band && <polygon points={band} fill={sim ? `url(#${hatch})` : colour} fillOpacity={sim ? 1 : 0.16} />}
            <polyline
              fill="none"
              stroke="var(--probe-predicted)"
              strokeWidth={1.5}
              strokeDasharray="5 4"
              points={points.map((p) => `${px(p.x)},${py(p.predicted)}`).join(' ')}
            />
            {points.map((p) => (
              <line key={`p${p.x}`} x1={px(p.x) - 6} x2={px(p.x) + 6} y1={py(p.predicted)} y2={py(p.predicted)} stroke="var(--probe-predicted)" strokeWidth={2} />
            ))}
            {measured.length > 1 && (
              <polyline fill="none" stroke={colour} strokeWidth={2} strokeLinejoin="round" points={measured.map((p) => `${px(p.x)},${py(p.measured)}`).join(' ')} />
            )}
            {points.flatMap((p) =>
              (p.spread ?? [])
                .filter((s) => s.measured !== null)
                .map((s, i) => <circle key={`s${p.x}-${i}`} cx={px(p.x) + (i - 0.5) * 8} cy={py(s.measured!)} r={2} fill={colour} fillOpacity={0.7} />),
            )}
            {measured.map((p) => (
              <circle
                key={`m${p.x}`}
                cx={px(p.x)}
                cy={py(p.measured)}
                r={4}
                fill={sim ? 'var(--surface-raised)' : colour}
                stroke={colour}
                strokeWidth={2}
              >
                <title>{`${p.label}: ${t.predicted.toLowerCase()} ${pct(p.predicted)}, ${t.measured.toLowerCase()} ${pct(p.measured)}`}</title>
              </circle>
            ))}
          </svg>
        )}
      </div>
      <span className="cap">{axis}</span>
    </figure>
  );
}
