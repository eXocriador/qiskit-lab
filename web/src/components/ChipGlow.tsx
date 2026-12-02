import { useMemo } from 'react';
import type { Device } from '../sections/observatory/api';
import { chipLayout } from '../sections/observatory/layout';

const C = 20;
const M = 8;

const band = (e: number | null, ok: boolean) => (!ok || e === null ? 4 : e < 0.005 ? 0 : e < 0.01 ? 1 : e < 0.02 ? 2 : e < 0.05 ? 3 : 4);

/**
 * The whole chip as dots. Without `used` every qubit is lit by how reliably it is read;
 * with it only the qubits a run touched are lit (`own` are the circuit's, the rest are routing helpers).
 */
export function ChipGlow({ device, used, label, className }: { device: Device; used?: { all: number[]; own: number[] }; label: string; className?: string }) {
  const grid = useMemo(() => chipLayout(device.num_qubits, device.edges.map((e) => e.q)), [device]);
  if (!grid) return null;
  const all = new Set(used?.all);
  const own = new Set(used?.own);
  const x = (q: number) => M + grid.pos[q]!.x * C;
  const y = (q: number) => M + grid.pos[q]!.y * C;
  return (
    <div className={`chip-glow ${className ?? ''}`}>
      <svg viewBox={`0 0 ${(grid.width - 1) * C + 2 * M} ${(grid.height - 1) * C + 2 * M}`} role="img" aria-label={label}>
        {device.edges.map(({ q: [a, b] }) =>
          grid.pos[a] && grid.pos[b] ? (
            <line key={`${a}-${b}`} className={all.has(a) && all.has(b) ? 'e on' : 'e'} x1={x(a)} y1={y(a)} x2={x(b)} y2={y(b)} />
          ) : null,
        )}
        {device.qubits.map(({ qubit: q, readout_error, operational }) => {
          if (!grid.pos[q]) return null;
          const cls = used ? (own.has(q) ? 'q on' : all.has(q) ? 'q via' : 'q') : `q b${band(readout_error, operational)}`;
          return <circle key={q} className={cls} cx={x(q)} cy={y(q)} r={cls === 'q on' ? 4.2 : cls === 'q' ? 2.6 : 3.4} />;
        })}
      </svg>
    </div>
  );
}
