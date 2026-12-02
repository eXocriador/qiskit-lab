import type { GateId, Op } from './circuit';
import type { MissionId } from './missions';

const op = (gate: GateId, qubits: number[], col: number): Op => ({ gate, qubits, col });

/** One known solution per mission, as ops added to its start circuit in this order. */
const TELEPORT = [
  op('cx', [0, 1], 2), op('h', [0], 3), op('measure', [1], 3), op('measure', [0], 4),
  op('cx', [1, 2], 5), op('cz', [0, 2], 6),
];
const GROVER = [
  op('h', [0], 0), op('h', [1], 0), op('h', [0], 3), op('h', [1], 3), op('x', [0], 4), op('x', [1], 4),
  op('cz', [0, 1], 5), op('x', [0], 6), op('x', [1], 6), op('h', [0], 7), op('h', [1], 7),
];

export const SOLUTIONS: Record<Exclude<MissionId, 'chip'>, Op[]> = {
  flip: [op('x', [0], 0)],
  coin: [op('h', [0], 0)],
  interference: [op('h', [0], 1)],
  bell: [op('h', [0], 0), op('cx', [0, 1], 1)],
  ghz: [op('h', [0], 0), op('cx', [0, 1], 1), op('cx', [1, 2], 2)],
  kickback: [op('h', [0], 0), op('h', [0], 4)],
  superdense: [op('x', [0], 2), op('z', [0], 3)],
  teleport: TELEPORT,
  grover: GROVER,
};
