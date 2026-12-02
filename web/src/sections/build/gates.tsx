import { GATES, span, type GateId, type Op } from '../../quantum/circuit';
import { GLYPH } from './presets';

export const CELL = 52;
export const ROW = 72;

export function Gauge() {
  return (
    <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" aria-hidden>
      <path d="M4.5 16.5a7.5 7.5 0 0 1 15 0M12 16.5l4-6.5" />
    </svg>
  );
}

export function Face({ gate }: { gate: GateId }) {
  return gate === 'measure' ? <Gauge /> : <span className={GLYPH[gate].length > 2 ? 'text-xs' : undefined}>{GLYPH[gate]}</span>;
}

/** A gate across several wires: the line, the control dots and what sits on the target. `k` shrinks it for the palette. */
export function Link({ op, row = ROW, w = CELL, k = 1, under = 'var(--tile-under)' }: { op: Op; row?: number; w?: number; k?: number; under?: string }) {
  const [lo, hi] = span(op);
  const y = (q: number) => (q - lo) * row + row / 2;
  const controls = op.qubits.slice(0, GATES[op.gate].controls);
  const targets = op.qubits.slice(GATES[op.gate].controls);
  const x = w / 2;
  const r = 10.5 * k;
  return (
    <svg viewBox={`0 0 ${w} ${(hi - lo + 1) * row}`} width={w} height={(hi - lo + 1) * row} stroke="currentColor" strokeWidth={1.5} aria-hidden>
      <line x1={x} y1={y(lo)} x2={x} y2={y(hi)} />
      {controls.map((q) => (
        <circle key={q} cx={x} cy={y(q)} r={4.5 * Math.max(k, 0.7)} fill="currentColor" stroke="none" />
      ))}
      {targets.map((q) =>
        op.gate === 'cz' ? (
          <circle key={q} cx={x} cy={y(q)} r={4.5 * Math.max(k, 0.7)} fill="currentColor" stroke="none" />
        ) : op.gate === 'swap' ? (
          <path key={q} d={`M${x - 6 * k} ${y(q) - 6 * k}l${12 * k} ${12 * k}m0 ${-12 * k}l${-12 * k} ${12 * k}`} strokeLinecap="round" />
        ) : (
          <g key={q}>
            <circle cx={x} cy={y(q)} r={r} fill={under} />
            <path d={`M${x} ${y(q) - r}v${2 * r}M${x - r} ${y(q)}h${2 * r}`} />
          </g>
        ),
      )}
    </svg>
  );
}

