import { useMemo } from 'react';
import type { Device } from './api';
import { chipLayout } from './layout';
import { GLOW_BELOW, heatColor, heatScale } from './logic';

const C = 22;
const M = 12;

/** The die at a glance: qubits lit by readout reliability, nothing to click. */
export function MiniMap({ device, label }: { device: Device; label: string }) {
  const grid = useMemo(() => chipLayout(device.num_qubits, device.edges.map((e) => e.q)), [device]);
  const heat = useMemo(() => heatScale(device.qubits.map((q) => (q.operational ? q.readout_error : null)), true), [device]);
  if (!grid) return null;
  const W = grid.width * C + 2 * M;
  const H = grid.height * C + 2 * M;
  const cx = (q: number) => M + grid.pos[q]!.x * C + C / 2;
  const cy = (q: number) => M + grid.pos[q]!.y * C + C / 2;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="fade-in block h-full w-full overflow-visible" role="img" aria-label={label}>
      {device.edges.map(({ q: [a, b] }) =>
        grid.pos[a] && grid.pos[b] ? (
          <line key={`${a}-${b}`} x1={cx(a)} y1={cy(a)} x2={cx(b)} y2={cy(b)} stroke="var(--map-edge)" strokeWidth={1} />
        ) : null,
      )}
      {device.qubits.map((q) => {
        if (!grid.pos[q.qubit]) return null;
        const h = q.operational ? heat.scale(q.readout_error) : null;
        return h === null ? (
          <circle key={q.qubit} cx={cx(q.qubit)} cy={cy(q.qubit)} r={4} fill="var(--surface-raised)" stroke="var(--map-dead)" strokeWidth={1} strokeDasharray="2 2" />
        ) : (
          <circle key={q.qubit} cx={cx(q.qubit)} cy={cy(q.qubit)} r={5} fill={heatColor(h)} className={h < GLOW_BELOW ? 'obs-glow' : undefined} />
        );
      })}
    </svg>
  );
}
