import { cn } from '../../ui/kit';
import { Tooltip } from '../../ui/tooltip';
import { useMemo, useState } from 'react';
import type { Device, EdgeCal, QubitCal } from './api';
import { useLocale, useObsT } from './i18n';
import type { ChipLayout } from './layout';
import { edgeKey, edgeUsable, fmtError, fmtMetric, fmtUs, GLOW_BELOW, heatColor, heatScale, type QubitMetric } from './logic';

const C = 40;
const Q = 24;
const M = 22;

export type Selection = { kind: 'qubit'; q: number } | { kind: 'edge'; a: number; b: number } | null;

type Hover = { kind: 'qubit'; q: QubitCal } | { kind: 'edge'; e: EdgeCal } | null;

export function ChipMap({
  device,
  layout,
  metric,
  chain,
  selected,
  onSelect,
}: {
  device: Device;
  layout: ChipLayout;
  metric: QubitMetric;
  chain: number[] | null;
  selected: Selection;
  onSelect: (s: Selection) => void;
}) {
  const t = useObsT();
  const locale = useLocale();
  const [hover, setHover] = useState<Hover>(null);

  const qHeat = useMemo(() => heatScale(device.qubits.map((q) => (q.operational ? q[metric] : null)), metric !== 't1_us' && metric !== 't2_us'), [device, metric]);
  const eHeat = useMemo(() => heatScale(device.edges.map((e) => (edgeUsable(e) ? e.error : null)), true), [device]);
  const onChain = useMemo(() => new Set(chain ?? []), [chain]);

  const W = layout.width * C + 2 * M;
  const H = layout.height * C + 2 * M;
  const cx = (q: number) => M + layout.pos[q]!.x * C + C / 2;
  const cy = (q: number) => M + layout.pos[q]!.y * C + C / 2;
  const selKey = selected?.kind === 'edge' ? edgeKey(selected.a, selected.b) : null;

  const tip = hover && (() => {
    if (hover.kind === 'qubit') {
      const q = hover.q;
      return {
        x: cx(q.qubit),
        y: cy(q.qubit) - Q / 2,
        title: t.qubit(q.qubit),
        lines: [
          ...(q.operational ? [] : [t.notWorking]),
          `T1 ${fmtUs(q.t1_us, locale)} · T2 ${fmtUs(q.t2_us, locale)}`,
          `${t.metric_readout_error}: ${fmtError(q.readout_error, locale)}`,
          `${t.metric_sx_error}: ${fmtError(q.sx_error, locale)}`,
          ...(q.frequency_ghz ? [`${t.frequency}: ${q.frequency_ghz.toFixed(3)} GHz`] : []),
        ],
      };
    }
    const [a, b] = hover.e.q;
    return {
      x: (cx(a) + cx(b)) / 2,
      y: Math.min(cy(a), cy(b)),
      title: t.coupler(a, b),
      lines: [edgeUsable(hover.e) ? `${t.metric_error}: ${fmtError(hover.e.error, locale)}` : t.broken],
    };
  })();

  const hasChain = !!chain && chain.length > 1;
  const chainEdges = useMemo(() => {
    const set = new Set<string>();
    if (chain) for (let i = 1; i < chain.length; i++) set.add(edgeKey(chain[i - 1]!, chain[i]!));
    return set;
  }, [chain]);

  return (
    <div className="grid min-w-0 gap-4">
      <div className="relative mx-auto w-full" style={{ maxWidth: Math.min(W * 1.3, 920) }}>
        <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full overflow-visible select-none" role="img" aria-label={t.mapTitle}>
          {device.edges.map((e) => {
            const [a, b] = e.q;
            if (!layout.pos[a] || !layout.pos[b]) return null;
            const usable = edgeUsable(e);
            const k = edgeKey(a, b);
            const onPath = chainEdges.has(k);
            return (
              <g key={k}>
                {!onPath && (
                  <line
                    x1={cx(a)} y1={cy(a)} x2={cx(b)} y2={cy(b)}
                    stroke={usable ? heatColor(eHeat.scale(e.error)) : 'var(--map-dead)'}
                    strokeWidth={usable ? 4 : 1.5}
                    strokeDasharray={usable ? undefined : '3 4'}
                    strokeLinecap="round"
                  />
                )}
                {selKey === k && (
                  <line x1={cx(a)} y1={cy(a)} x2={cx(b)} y2={cy(b)} stroke="var(--text-primary)" strokeWidth={2} strokeLinecap="round" />
                )}
                <line
                  x1={cx(a)} y1={cy(a)} x2={cx(b)} y2={cy(b)}
                  stroke="transparent"
                  strokeWidth={16}
                  className="cursor-pointer"
                  onMouseEnter={() => setHover({ kind: 'edge', e })}
                  onMouseLeave={() => setHover(null)}
                  onClick={() => onSelect({ kind: 'edge', a, b })}
                />
              </g>
            );
          })}
          {hasChain && (
            <polyline
              key={chain.join(',')}
              points={chain.map((q) => `${cx(q)},${cy(q)}`).join(' ')}
              pathLength={1}
              className="trace"
              fill="none"
              stroke="var(--text-primary)"
              strokeWidth={3}
              strokeLinejoin="round"
              strokeLinecap="round"
              pointerEvents="none"
            />
          )}
          {device.qubits.map((q) => {
            if (!layout.pos[q.qubit]) return null;
            const h = q.operational ? qHeat.scale(q[metric]) : null;
            const isSel = selected?.kind === 'qubit' && selected.q === q.qubit;
            const inChain = onChain.has(q.qubit);
            const lit = h !== null && h < 0.45;
            const fill = q.operational ? heatColor(h) : 'var(--surface-raised)';
            return (
              <g
                key={q.qubit}
                className="cursor-pointer"
                onMouseEnter={() => setHover({ kind: 'qubit', q })}
                onMouseLeave={() => setHover(null)}
                onClick={() => onSelect({ kind: 'qubit', q: q.qubit })}
              >
                <rect
                  x={cx(q.qubit) - Q / 2}
                  y={cy(q.qubit) - Q / 2}
                  width={Q}
                  height={Q}
                  rx={Q / 2}
                  fill={fill}
                  className={h !== null && h < GLOW_BELOW ? 'obs-glow' : undefined}
                  stroke={inChain ? 'var(--text-primary)' : q.operational ? 'none' : 'var(--map-dead)'}
                  strokeWidth={inChain ? 2.5 : 1}
                  strokeDasharray={q.operational ? undefined : '3 3'}
                />
                {isSel && <circle cx={cx(q.qubit)} cy={cy(q.qubit)} r={Q / 2 + 4} fill="none" stroke="var(--text-primary)" strokeWidth={1.5} strokeDasharray="3 2" />}
                <text
                  x={cx(q.qubit)}
                  y={cy(q.qubit)}
                  dy="0.35em"
                  textAnchor="middle"
                  className={cn('num text-[8.5px]', lit ? 'fill-on-signal font-semibold' : 'fill-ink-tertiary')}
                  pointerEvents="none"
                >
                  {q.qubit}
                </text>
              </g>
            );
          })}
        </svg>
        {tip && (
          <div
            role="tooltip"
            className="pointer-events-none absolute z-10 w-max max-w-64 -translate-x-1/2 -translate-y-full rounded-control bg-raised px-3 py-2 text-xs text-ink shadow-float"
            style={{ left: `${(tip.x / W) * 100}%`, top: `calc(${(tip.y / H) * 100}% - 6px)` }}
          >
            <div className="num mb-0.5 font-medium">{tip.title}</div>
            {tip.lines.map((l) => (
              <div key={l} className="num text-ink-secondary">
                {l}
              </div>
            ))}
          </div>
        )}
      </div>
      <Legend metric={metric} q={qHeat} e={eHeat} hasChain={hasChain} />
    </div>
  );
}

function Ramp({ lo, hi }: { lo: string; hi: string }) {
  const t = useObsT();
  return (
    <span className="num flex items-center gap-2 text-[0.75rem]">
      <span>{lo}</span>
      <Tooltip text={`${t.better} → ${t.worse}`}>
        <span
          role="img"
          aria-label={`${t.better} → ${t.worse}`}
          className="h-1.5 w-20 rounded-[2px]"
          style={{ background: `linear-gradient(to right, ${heatColor(0)}, ${heatColor(0.5)}, ${heatColor(1)})` }}
        />
      </Tooltip>
      <span>{hi}</span>
    </span>
  );
}

function Legend({
  metric,
  q,
  e,
  hasChain,
}: {
  metric: QubitMetric;
  q: { lo: number; hi: number };
  e: { lo: number; hi: number };
  hasChain: boolean;
}) {
  const t = useObsT();
  const locale = useLocale();
  const lowerBetter = metric !== 't1_us' && metric !== 't2_us';
  const [best, worst] = lowerBetter ? [q.lo, q.hi] : [q.hi, q.lo];
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-xs text-ink-secondary">
      <span className="flex items-center gap-2">
        {t[`metric_${metric}`]}
        <Ramp lo={fmtMetric(metric, best, locale)} hi={fmtMetric(metric, worst, locale)} />
      </span>
      <span className="flex items-center gap-2">
        {t.couplers}
        <Ramp lo={fmtError(e.lo, locale)} hi={fmtError(e.hi, locale)} />
      </span>
      <span className="flex items-center gap-1.5">
        <svg width="18" height="6" aria-hidden>
          <line x1="1" y1="3" x2="17" y2="3" stroke="var(--map-dead)" strokeWidth="1.5" strokeDasharray="3 3" />
        </svg>
        {t.broken}
      </span>
      {hasChain && (
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-[3px] w-4 rounded-[2px] bg-ink" />
          {t.chainLine}
        </span>
      )}
    </div>
  );
}
