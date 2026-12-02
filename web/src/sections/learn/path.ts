import { sameOp, type Circuit, type GateId } from '../../quantum/circuit';
import { MISSIONS, available, type Mission, type MissionId } from '../../quantum/missions';

export type Status = 'done' | 'next' | 'open' | 'locked';

/** The first open mission in path order that is not done yet; null when the path is complete. */
export function nextMission(done: readonly MissionId[]): MissionId | null {
  const open = new Set(available(new Set(done)));
  return MISSIONS.find((m) => open.has(m.id) && !done.includes(m.id))?.id ?? null;
}

export function statuses(done: readonly MissionId[]): Record<MissionId, Status> {
  const open = new Set(available(new Set(done)));
  const next = nextMission(done);
  return Object.fromEntries(
    MISSIONS.map((m) => [m.id, done.includes(m.id) ? 'done' : m.id === next ? 'next' : open.has(m.id) ? 'open' : 'locked']),
  ) as Record<MissionId, Status>;
}

/** Where to go after finishing `id`: the next open unfinished mission after it in order, else any open unfinished one. */
export function after(id: MissionId, done: readonly MissionId[]): MissionId | null {
  const open = new Set(available(new Set(done)));
  const at = MISSIONS.findIndex((m) => m.id === id);
  const later = MISSIONS.slice(at + 1).find((m) => open.has(m.id) && !done.includes(m.id));
  return later?.id ?? nextMission(done);
}

export type Refusal = { kind: 'qubits' } | { kind: 'start' } | { kind: 'gate'; gate: GateId };

/** An edit the composer would accept but this mission cannot: other wires, a given gate moved, a gate it does not use. */
export function refuse(m: Mission, c: Circuit): Refusal | null {
  if (c.qubits !== m.qubits) return { kind: 'qubits' };
  if (!m.start.every((s) => c.ops.some((o) => sameOp(o, s)))) return { kind: 'start' };
  const own = c.ops.filter((o) => !m.start.some((s) => sameOp(o, s)));
  const stray = own.find((o) => !m.gates.includes(o.gate));
  return stray ? { kind: 'gate', gate: stray.gate } : null;
}
