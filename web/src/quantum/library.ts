import type { Circuit, GateId, Op } from './circuit';
import { run, sample } from './simulate';

export const LIBRARY_GROUPS = ['basics', 'entanglement', 'communication', 'algorithms', 'blocks', 'random'] as const;
export type LibraryGroup = (typeof LIBRARY_GROUPS)[number];

export const LIBRARY_IDS = [
  'superposition', 'interference',
  'bell', 'ghz', 'w',
  'superdense', 'teleport',
  'deutsch', 'dj', 'bv', 'grover2', 'grover3',
  'qft', 'phase', 'swaptest',
  'random',
] as const;
export type LibraryId = (typeof LIBRARY_IDS)[number];

export interface LibraryItem {
  id: LibraryId;
  group: LibraryGroup;
  circuit: Circuit;
}

const op = (gate: GateId, qubits: number[], col: number, theta?: number): Op =>
  theta === undefined ? { gate, qubits, col } : { gate, qubits, col, theta };
const each = (gate: GateId, qubits: number[], col: number) => qubits.map((q) => op(gate, [q], col));
const measure = (qubits: number[], col: number) => each('measure', qubits, col);

/** Controlled phase in four columns; the engine has no CP gate, so it is built from P and CX. */
function cp(theta: number, c: number, t: number, col: number): Op[] {
  return [
    op('p', [c], col, theta / 2),
    op('p', [t], col, theta / 2),
    op('cx', [c, t], col + 1),
    op('p', [t], col + 2, -theta / 2),
    op('cx', [c, t], col + 3),
  ];
}

/** Flips the phase of |111⟩ on q0..q2, with q2 as the target: H, Toffoli, H. */
const ccz = (col: number) => [op('h', [2], col), op('ccx', [0, 1, 2], col + 1), op('h', [2], col + 2)];

const W_TILT = 2 * Math.asin(1 / Math.sqrt(3));
const MESSAGE = 1.2;

function grover3(): Circuit {
  const ops: Op[] = each('h', [0, 1, 2], 0);
  let c = 1;
  for (let round = 0; round < 2; round++) {
    // Oracle: marks 101 by turning q1 into a control-on-0 around a CCZ.
    ops.push(op('x', [1], c), ...ccz(c + 1), op('x', [1], c + 4));
    c += 5;
    // Diffusion: reflect about the even mix.
    ops.push(...each('h', [0, 1, 2], c), ...each('x', [0, 1, 2], c + 1), ...ccz(c + 2), ...each('x', [0, 1, 2], c + 5), ...each('h', [0, 1, 2], c + 6));
    c += 7;
  }
  return { qubits: 3, ops };
}

export const LIBRARY: readonly LibraryItem[] = [
  { id: 'superposition', group: 'basics', circuit: { qubits: 1, ops: [op('h', [0], 0)] } },
  { id: 'interference', group: 'basics', circuit: { qubits: 1, ops: [op('h', [0], 0), op('h', [0], 1)] } },
  { id: 'bell', group: 'entanglement', circuit: { qubits: 2, ops: [op('h', [0], 0), op('cx', [0, 1], 1)] } },
  { id: 'ghz', group: 'entanglement', circuit: { qubits: 3, ops: [op('h', [0], 0), op('cx', [0, 1], 1), op('cx', [1, 2], 2)] } },
  {
    id: 'w',
    group: 'entanglement',
    // q0 = 1 with odds 1/3; otherwise a controlled H (Ry, CX, Ry) splits the rest between q1 and q2.
    circuit: {
      qubits: 3,
      ops: [
        op('ry', [0], 0, W_TILT),
        op('x', [0], 1),
        op('ry', [1], 2, -Math.PI / 4),
        op('cx', [0, 1], 3),
        op('ry', [1], 4, Math.PI / 4),
        op('x', [1], 5),
        op('ccx', [0, 1, 2], 6),
        op('x', [0], 7), op('x', [1], 7),
      ],
    },
  },
  {
    id: 'superdense',
    group: 'communication',
    // A Bell pair; q0 travels, carrying X and Z (the message 11); q1 stays. Undoing the pair reads both bits.
    circuit: {
      qubits: 2,
      ops: [op('h', [0], 0), op('cx', [0, 1], 1), op('x', [0], 2), op('z', [0], 3), op('cx', [0, 1], 4), op('h', [0], 5)],
    },
  },
  {
    id: 'teleport',
    group: 'communication',
    circuit: {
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
  },
  {
    id: 'deutsch',
    group: 'algorithms',
    // The hidden rule is f(x) = x (balanced): the CX copies q0's answer onto the helper q1.
    circuit: {
      qubits: 2,
      ops: [op('x', [1], 0), op('h', [0], 1), op('h', [1], 1), op('cx', [0, 1], 2), op('h', [0], 3), ...measure([0], 4)],
    },
  },
  {
    id: 'dj',
    group: 'algorithms',
    // Balanced rule f(x) = x2 XOR (x0 AND x1) on q0..q2, written onto the helper q3.
    circuit: {
      qubits: 4,
      ops: [
        op('x', [3], 0),
        ...each('h', [0, 1, 2, 3], 1),
        op('cx', [2, 3], 2),
        op('ccx', [0, 1, 3], 3),
        ...each('h', [0, 1, 2], 4),
        ...measure([0, 1, 2], 5),
      ],
    },
  },
  {
    id: 'bv',
    group: 'algorithms',
    // Hidden string 101: a CX from every input bit that is 1 in it.
    circuit: {
      qubits: 4,
      ops: [
        op('x', [3], 0),
        ...each('h', [0, 1, 2, 3], 1),
        op('cx', [0, 3], 2),
        op('cx', [2, 3], 3),
        ...each('h', [0, 1, 2], 4),
        ...measure([0, 1, 2], 5),
      ],
    },
  },
  {
    id: 'grover2',
    group: 'algorithms',
    circuit: {
      qubits: 2,
      ops: [
        ...each('h', [0, 1], 0),
        op('cz', [0, 1], 1),
        ...each('h', [0, 1], 2),
        ...each('x', [0, 1], 3),
        op('cz', [0, 1], 4),
        ...each('x', [0, 1], 5),
        ...each('h', [0, 1], 6),
      ],
    },
  },
  { id: 'grover3', group: 'algorithms', circuit: grover3() },
  {
    id: 'qft',
    group: 'blocks',
    // Input: every even number (0, 2, 4, 6) at once — a pattern that repeats every 2 steps.
    circuit: {
      qubits: 3,
      ops: [
        ...each('h', [1, 2], 0),
        op('h', [2], 1),
        ...cp(Math.PI / 2, 1, 2, 2),
        ...cp(Math.PI / 4, 0, 2, 6),
        op('h', [1], 10),
        ...cp(Math.PI / 2, 0, 1, 11),
        op('h', [0], 15),
        op('swap', [0, 2], 16),
      ],
    },
  },
  {
    id: 'phase',
    group: 'blocks',
    // Estimates S's turn on |1⟩ (a quarter) with two counting qubits, then an inverse QFT on them.
    circuit: {
      qubits: 3,
      ops: [
        ...each('h', [0, 1], 0),
        op('x', [2], 0),
        ...cp(Math.PI / 2, 0, 2, 1),
        op('cz', [1, 2], 5),
        op('swap', [0, 1], 6),
        op('h', [0], 7),
        ...cp(-Math.PI / 2, 0, 1, 8),
        op('h', [1], 12),
        ...measure([0, 1], 13),
      ],
    },
  },
  {
    id: 'swaptest',
    group: 'blocks',
    // q1 = an even mix, q2 = 0; a controlled swap (CX, Toffoli, CX) between them, read on q0.
    circuit: {
      qubits: 3,
      ops: [
        op('h', [0], 0),
        op('ry', [1], 0, Math.PI / 2),
        op('cx', [2, 1], 1),
        op('ccx', [0, 1, 2], 2),
        op('cx', [2, 1], 3),
        op('h', [0], 4),
        ...measure([0], 5),
      ],
    },
  },
  { id: 'random', group: 'random', circuit: randomCircuit(1) },
];

export const LIBRARY_BY_ID = Object.fromEntries(LIBRARY.map((i) => [i.id, i])) as Record<LibraryId, LibraryItem>;

export function isLibraryId(id: unknown): id is LibraryId {
  return typeof id === 'string' && (LIBRARY_IDS as readonly string[]).includes(id);
}

/** Qubits a reading reports, highest first: the measured ones, or every qubit when none is measured. */
export function readQubits(c: Circuit): number[] {
  const m = c.ops.filter((o) => o.gate === 'measure').map((o) => o.qubits[0]!);
  const qs = m.length ? m : Array.from({ length: c.qubits }, (_, q) => q);
  return [...new Set(qs)].sort((a, b) => b - a);
}

export interface Outcome {
  label: string;
  p: number;
}

/** Odds of every reading over `readQubits`, in counting order; label bits follow the same order. */
export function outcomes(c: Circuit): Outcome[] {
  const qs = readQubits(c);
  const probs = run(c).probs;
  const out = new Array<number>(1 << qs.length).fill(0);
  probs.forEach((p, i) => {
    const k = qs.reduce((acc, q) => (acc << 1) | ((i >> q) & 1), 0);
    out[k] = out[k]! + p;
  });
  return out.map((p, k) => ({ label: k.toString(2).padStart(qs.length, '0'), p }));
}

/** H on every qubit, every qubit measured: each reading is one fair random number of `bits` bits. */
export function randomCircuit(bits: number): Circuit {
  const qs = Array.from({ length: bits }, (_, q) => q);
  return { qubits: bits, ops: [...each('h', qs, 0), ...measure(qs, 1)] };
}

export const MAX_RANDOM = 256;

export const bitsFor = (n: number) => Math.max(1, Math.ceil(Math.log2(n)));

export interface Draw {
  /** 1…n */
  value: number;
  /** Raw readings, first to last; every one but the last was ≥ n and thrown away. */
  readings: string[];
}

/** A number from 1 to n: read the circuit once; a reading past n is thrown away and read again, so every number has equal odds. */
export function drawNumber(n: number, seed: () => number): Draw {
  const size = Math.max(2, Math.min(MAX_RANDOM, Math.floor(n)));
  const circuit = randomCircuit(bitsFor(size));
  const readings: string[] = [];
  for (;;) {
    const counts = sample(circuit, 1, seed());
    const reading = Object.keys(counts)[0]!;
    readings.push(reading);
    const v = parseInt(reading, 2);
    if (v < size) return { value: v + 1, readings };
  }
}
