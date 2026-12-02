import { cn } from '../../ui/kit';
import { depth, GATES, span, type Circuit } from '../../quantum/circuit';
import { GateTile } from '../../ui';
import { Face, Link } from './gates';

const CELL = 44;
const LABEL = 30;

/** A circuit drawn small and read-only, with the composer's own gate faces. */
export function CircuitView({ circuit, label, row = 52, className }: { circuit: Circuit; label: string; row?: number; className?: string }) {
  const cols = Math.max(1, depth(circuit));
  const n = circuit.qubits;
  return (
    <div
      role="img"
      aria-label={label}
      // A wide circuit scrolls sideways: the tab stop lets a keyboard scroll it (axe scrollable-region-focusable).
      // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex
      tabIndex={0}
      className={cn(
        'min-w-0 overflow-x-auto rounded-tile [scrollbar-color:var(--line-strong)_transparent] [scrollbar-width:thin] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus',
        className,
      )}
    >
      <div
        className="relative grid text-ink"
        style={{ width: LABEL + (cols + 0.5) * CELL, gridTemplateColumns: `${LABEL}px repeat(${cols}, ${CELL}px) ${CELL / 2}px`, gridTemplateRows: `repeat(${n}, ${row}px)` }}
      >
        {Array.from({ length: n }, (_, q) => (
          <div key={`w${q}`} className="flex items-center" style={{ gridRow: q + 1, gridColumn: '1 / -1' }} aria-hidden>
            <span className="num shrink-0 text-[0.6875rem] text-ink-tertiary" style={{ width: LABEL }}>q{q}</span>
            <span className="h-px flex-1 bg-wire" />
          </div>
        ))}
        {circuit.ops.map((op, i) => {
          const [lo, hi] = span(op);
          return (
            <div key={i} className="relative grid place-items-center" style={{ gridColumn: op.col + 2, gridRow: `${lo + 1} / ${hi + 2}` }} aria-hidden>
              {GATES[op.gate].arity === 1 ? (
                <GateTile family={GATES[op.gate].family} size="sm">
                  <Face gate={op.gate} />
                </GateTile>
              ) : (
                <Link op={op} row={row} w={CELL} k={0.78} />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
