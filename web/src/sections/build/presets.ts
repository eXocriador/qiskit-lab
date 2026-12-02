import { depth, type Circuit, type Family, type GateId, type Op } from '../../quantum/circuit';
import type { LibraryId } from '../../quantum/library';

const op = (gate: GateId, qubits: number[], col: number, theta?: number): Op =>
  theta === undefined ? { gate, qubits, col } : { gate, qubits, col, theta };

export const PRESETS = ['coin', 'twins', 'teleport', 'grover'] as const;
export type Preset = (typeof PRESETS)[number];

/** Each preset is also a library circuit; the note under the row links there. */
export const PRESET_ITEM: Record<Preset, LibraryId> = { coin: 'superposition', twins: 'bell', teleport: 'teleport', grover: 'grover2' };

/** H and a row of CNOTs: every qubit ends up matching the first. */
export function chain(n: number): Circuit {
  return { qubits: n, ops: [op('h', [0], 0), ...Array.from({ length: n - 1 }, (_, i) => op('cx', [i, i + 1], i + 1))] };
}

const MESSAGE = 1.2;

export const PRESET: Record<Preset, Circuit> = {
  coin: { qubits: 1, ops: [op('h', [0], 0)] },
  twins: chain(2),
  // q0 carries a tilted state to q2; the last gate tilts q2 back, so q2 reading 0 means it arrived.
  teleport: {
    qubits: 3,
    ops: [
      op('ry', [0], 0, MESSAGE),
      op('h', [1], 0),
      op('cx', [1, 2], 1),
      op('cx', [0, 1], 2),
      op('h', [0], 3),
      op('cx', [1, 2], 4),
      op('cz', [0, 2], 5),
      op('ry', [2], 6, -MESSAGE),
    ],
  },
  // One look at the marked card (the first CZ marks 11) is enough to find it among four.
  grover: {
    qubits: 2,
    ops: [
      op('h', [0], 0), op('h', [1], 0),
      op('cz', [0, 1], 1),
      op('h', [0], 2), op('h', [1], 2),
      op('x', [0], 3), op('x', [1], 3),
      op('cz', [0, 1], 4),
      op('x', [0], 5), op('x', [1], 5),
      op('h', [0], 6), op('h', [1], 6),
    ],
  },
};

export const same = (a: Circuit, b: Circuit) => JSON.stringify(a) === JSON.stringify(b);

/** The circuit as the server runs it: every qubit measured at the end unless the circuit measures some itself. */
export function measured(c: Circuit): Circuit {
  if (c.ops.some((o) => o.gate === 'measure')) return c;
  const col = depth(c);
  return { qubits: c.qubits, ops: [...c.ops, ...Array.from({ length: c.qubits }, (_, q) => op('measure', [q], col))] };
}

export const GLYPH: Record<GateId, string> = {
  h: 'H', x: 'X', y: 'Y', z: 'Z', s: 'S', sdg: 'S†', t: 'T', tdg: 'T†', sx: '√X',
  rx: 'Rx', ry: 'Ry', rz: 'Rz', p: 'P', cx: 'CX', cz: 'CZ', swap: 'SW', ccx: 'CCX', measure: 'M',
};

export const PALETTE: readonly GateId[] = [
  'h', 'x', 'y', 'z', 's', 't', 'rx', 'ry', 'rz', 'cx', 'cz', 'swap', 'ccx', 'measure', 'sx', 'p', 'sdg', 'tdg',
];

/** The palette, grouped the way it is shown. */
export const FAMILIES: readonly { id: Family; gates: readonly GateId[] }[] = [
  { id: 'superpose', gates: ['h', 'sx'] },
  { id: 'flip', gates: ['x', 'y'] },
  { id: 'phase', gates: ['z', 's', 't', 'p', 'sdg', 'tdg'] },
  { id: 'rotate', gates: ['rx', 'ry', 'rz'] },
  { id: 'entangle', gates: ['cx', 'cz', 'swap', 'ccx'] },
  { id: 'measure', gates: ['measure'] },
];

/** Angle as a multiple of π in twelfths where it is one, else radians. */
export function fmtAngle(theta: number): string {
  const k = (theta / Math.PI) * 12;
  if (Math.abs(k - Math.round(k)) > 1e-6) return theta.toFixed(2);
  const n = Math.round(k);
  if (n === 0) return '0';
  const g = gcd(Math.abs(n), 12);
  const num = n / g;
  const den = 12 / g;
  return `${num === 1 ? '' : num === -1 ? '−' : String(num).replace('-', '−')}π${den === 1 ? '' : `/${den}`}`;
}

function gcd(a: number, b: number): number {
  return b ? gcd(b, a % b) : a;
}
