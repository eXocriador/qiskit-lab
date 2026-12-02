import { ordered, sameOp, validate, type Circuit, type GateId, type Op } from './circuit';
import { bloch, fidelity, indexOf, probabilities, statevector, type Complex } from './simulate';

export const MISSION_IDS = [
  'flip', 'coin', 'interference', 'bell', 'ghz', 'kickback', 'superdense', 'teleport', 'grover', 'chip',
] as const;
export type MissionId = (typeof MISSION_IDS)[number];

/** What a correct circuit must produce; `tolerance` is per kind (distance for probs/p1, 1 − fidelity otherwise). */
export type Goal =
  | { kind: 'probs'; probs: Record<string, number> }
  | { kind: 'p1'; qubit: number; p1: number }
  | { kind: 'bloch'; qubit: number; vec: [number, number, number] }
  | { kind: 'state'; amplitudes: Complex[] };

/** One run of the circuit; `oracle` swaps start op `index` for other ops (the hidden card in Grover). */
export interface Case {
  goal: Goal;
  oracle?: { index: number; ops: Op[] };
}

export type Rule =
  /** The player's own ops only on these wires, within these columns. */
  | { kind: 'zone'; qubits: number[]; cols?: [number, number] }
  /** Wires `from` reach wire `to` only as a classical signal: after they are measured. */
  | { kind: 'far'; from: number[]; to: number };

export interface Mission {
  id: MissionId;
  order: number;
  qubits: number;
  gates: GateId[];
  /** Start ops are fixed: removing or moving one fails the check. */
  start: Op[];
  /** Given at the start but free to change. */
  preset?: Op[];
  cases: Case[];
  tolerance: number;
  rules: Rule[];
  /** Done only after a run on a chip's noise; the circuit itself is not judged. */
  needsChip?: boolean;
  unlocks: MissionId[];
}

const op = (gate: GateId, qubits: number[], col: number, theta?: number): Op =>
  theta === undefined ? { gate, qubits, col } : { gate, qubits, col, theta };

const MESSAGE = 1.2;

/** Marks card `label` (q1q0) with a phase: X on its 0 bits around a CZ, all in one column for the check. */
function oracleFor(label: string, col: number): Op[] {
  const zeros = [...label].reverse().flatMap((b, q) => (b === '0' ? [q] : []));
  const flips = zeros.map((q) => op('x', [q], col));
  return [...flips, op('cz', [0, 1], col), ...flips];
}

export const MISSIONS: Mission[] = [
  {
    id: 'flip', order: 1, qubits: 1, gates: ['x', 'h'], start: [],
    cases: [{ goal: { kind: 'probs', probs: { '1': 1 } } }],
    tolerance: 0.01, rules: [], unlocks: ['coin'],
  },
  {
    id: 'coin', order: 2, qubits: 1, gates: ['h', 'x'], start: [],
    cases: [{ goal: { kind: 'probs', probs: { '0': 0.5, '1': 0.5 } } }],
    tolerance: 0.01, rules: [], unlocks: ['interference', 'bell'],
  },
  {
    id: 'interference', order: 3, qubits: 1, gates: ['h', 'x', 'z'], start: [op('h', [0], 0)],
    cases: [{ goal: { kind: 'probs', probs: { '0': 1 } } }],
    tolerance: 0.01, rules: [], unlocks: ['kickback'],
  },
  {
    id: 'bell', order: 4, qubits: 2, gates: ['h', 'x', 'cx'], start: [],
    cases: [{ goal: { kind: 'probs', probs: { '00': 0.5, '11': 0.5 } } }],
    tolerance: 0.01, rules: [], unlocks: ['ghz', 'superdense', 'chip'],
  },
  {
    id: 'ghz', order: 5, qubits: 3, gates: ['h', 'x', 'cx'], start: [],
    cases: [{ goal: { kind: 'probs', probs: { '000': 0.5, '111': 0.5 } } }],
    tolerance: 0.01, rules: [], unlocks: ['teleport'],
  },
  {
    id: 'kickback', order: 6, qubits: 2, gates: ['h'],
    start: [op('x', [1], 0), op('h', [1], 1), op('cx', [0, 1], 3)],
    cases: [{ goal: { kind: 'p1', qubit: 0, p1: 1 } }],
    tolerance: 0.01, rules: [{ kind: 'zone', qubits: [0] }], unlocks: ['grover'],
  },
  {
    id: 'superdense', order: 7, qubits: 2, gates: ['x', 'z'],
    start: [op('h', [0], 0), op('cx', [0, 1], 1), op('cx', [0, 1], 4), op('h', [0], 5)],
    cases: [{ goal: { kind: 'probs', probs: { '11': 1 } } }],
    tolerance: 0.01, rules: [{ kind: 'zone', qubits: [0], cols: [2, 3] }], unlocks: ['teleport'],
  },
  {
    id: 'teleport', order: 8, qubits: 3, gates: ['h', 'x', 'z', 'cx', 'cz', 'measure'],
    start: [op('ry', [0], 0, MESSAGE), op('h', [1], 0), op('cx', [1, 2], 1)],
    cases: [{ goal: { kind: 'bloch', qubit: 2, vec: [Math.sin(MESSAGE), 0, Math.cos(MESSAGE)] } }],
    tolerance: 0.01, rules: [{ kind: 'far', from: [0, 1], to: 2 }], unlocks: [],
  },
  {
    id: 'grover', order: 9, qubits: 2, gates: ['h', 'x', 'z', 'cz'], start: [op('cz', [0, 1], 2)],
    cases: ['00', '01', '10', '11'].map((card) => ({
      goal: { kind: 'probs', probs: { [card]: 1 } },
      oracle: { index: 0, ops: oracleFor(card, 2) },
    })),
    tolerance: 0.05, rules: [], unlocks: [],
  },
  {
    id: 'chip', order: 10, qubits: 2, gates: ['h', 'x', 'cx', 'measure'],
    start: [], preset: [op('h', [0], 0), op('cx', [0, 1], 1)],
    cases: [], tolerance: 0, rules: [], needsChip: true, unlocks: [],
  },
];

export function mission(id: MissionId): Mission {
  return MISSIONS.find((m) => m.id === id)!;
}

export function startCircuit(m: Mission): Circuit {
  const ops = [...m.start, ...(m.preset ?? [])];
  return { qubits: m.qubits, ops: ops.map((o) => ({ ...o, qubits: [...o.qubits] })) };
}

/** Missions open to try: the first one, and any that a done mission unlocks. */
export function available(done: ReadonlySet<MissionId>): MissionId[] {
  const open = new Set<MissionId>(['flip']);
  for (const m of MISSIONS) if (done.has(m.id)) for (const u of m.unlocks) open.add(u);
  return MISSIONS.filter((m) => open.has(m.id) || done.has(m.id)).map((m) => m.id);
}

/** Missions with a rule on where the player's gates may go; each has its own `<id>.rule` text. */
export type RuledId = 'kickback' | 'superdense' | 'teleport';

export type HintKey = 'rule.empty' | 'rule.qubits' | 'rule.gate' | 'rule.start' | `${RuledId}.rule`;

export interface Check {
  done: boolean;
  progress: number;
  /** A broken rule or an empty circuit; the step-by-step hints are the UI's ladder, not this. */
  hint: HintKey | null;
}

export interface CheckContext {
  /** The circuit has been run on a chip's noise at least once in this mission. */
  ranOnChip?: boolean;
}

/** Missions whose completion opens this one (any of them is enough). */
export function requires(id: MissionId): MissionId[] {
  return MISSIONS.filter((m) => m.unlocks.includes(id)).map((m) => m.id);
}

export type Misfit = 'rule.qubits' | 'rule.start' | 'rule.gate';

/** Why a circuit cannot be this mission's at all (as opposed to not solving it yet); the player's own ops come back otherwise. */
export function fit(m: Mission, c: Circuit): { own: Op[] } | { misfit: Misfit } {
  if (c.qubits !== m.qubits || validate(c)) return { misfit: 'rule.qubits' };
  const kept = m.start.map((s) => c.ops.findIndex((o) => sameOp(o, s)));
  if (kept.some((i) => i < 0)) return { misfit: 'rule.start' };
  const own = c.ops.filter((_, i) => !kept.includes(i));
  if (own.some((o) => !m.gates.includes(o.gate))) return { misfit: 'rule.gate' };
  return { own };
}

/** `exact` judges done; `near` also credits each qubit read right on its own, so the meter moves step by step. */
function score(goal: Goal, n: number, ops: Op[]): { exact: number; near: number } {
  const st = statevector(n, ops);
  switch (goal.kind) {
    case 'probs': {
      const want = new Array<number>(1 << n).fill(0);
      for (const [label, p] of Object.entries(goal.probs)) want[indexOf(label)] = p;
      const got = probabilities(st);
      const exact = 1 - got.reduce((acc, p, i) => acc + Math.abs(p - want[i]!), 0) / 2;
      let bits = 0;
      for (let q = 0; q < n; q++) {
        const one = (ps: ArrayLike<number>) => Array.from(ps).reduce((a, p, i) => a + ((i >> q) & 1 ? p : 0), 0);
        bits += 1 - Math.abs(one(got) - one(want));
      }
      return { exact, near: (exact + bits / n) / 2 };
    }
    case 'p1': {
      const s = 1 - Math.abs(bloch(st, goal.qubit).p1 - goal.p1);
      return { exact: s, near: s };
    }
    case 'bloch': {
      const b = bloch(st, goal.qubit);
      const [x, y, z] = goal.vec;
      const s = (1 + b.x * x + b.y * y + b.z * z) / 2;
      return { exact: s, near: s };
    }
    case 'state': {
      const s = fidelity(Array.from(st.re, (r, i) => [r, st.im[i]!] as Complex), goal.amplitudes);
      return { exact: s, near: s };
    }
  }
}

function breaks(rule: Rule, own: Op[], all: Op[]): boolean {
  if (rule.kind === 'zone') {
    return own.some(
      (o) => o.qubits.some((q) => !rule.qubits.includes(q)) ||
        (rule.cols !== undefined && (o.col < rule.cols[0] || o.col > rule.cols[1])),
    );
  }
  const measuredAt = new Map<number, number>();
  for (const o of all) if (o.gate === 'measure') measuredAt.set(o.qubits[0]!, o.col);
  return own.some((o) => {
    if (!o.qubits.includes(rule.to)) return false;
    return o.qubits.some((q) => {
      if (!rule.from.includes(q)) return false;
      const m = measuredAt.get(q);
      return m === undefined || o.col <= m;
    });
  });
}

function scoresOf(m: Mission, c: Circuit): { exact: number; near: number }[] {
  const ops = ordered(c);
  return m.cases.map(({ goal, oracle }) => {
    if (!oracle) return score(goal, c.qubits, ops);
    const swapped = m.start[oracle.index]!;
    const at = ops.findIndex((o) => sameOp(o, swapped));
    return score(goal, c.qubits, [...ops.slice(0, at), ...oracle.ops, ...ops.slice(at + 1)]);
  });
}

const baselines = new Map<MissionId, number>();

/** The start circuit's score, so progress reads 0 at the start rather than wherever chance puts it. */
function baseline(m: Mission): number {
  let b = baselines.get(m.id);
  if (b === undefined) {
    const s = scoresOf(m, startCircuit(m));
    b = s.reduce((a, x) => a + x.near, 0) / Math.max(1, s.length);
    baselines.set(m.id, b);
  }
  return b;
}

export function check(m: Mission, c: Circuit, ctx: CheckContext = {}): Check {
  if (m.needsChip) {
    const ok = !validate(c) && c.ops.length > 0 && ctx.ranOnChip === true;
    return { done: ok, progress: ok ? 1 : 0, hint: c.ops.length > 0 ? null : 'rule.empty' };
  }
  const f = fit(m, c);
  if ('misfit' in f) return { done: false, progress: 0, hint: f.misfit };
  const { own } = f;

  const scores = scoresOf(m, c);
  const p0 = baseline(m);
  const mean = scores.reduce((a, s) => a + s.near, 0) / Math.max(1, scores.length);
  const progress = Math.max(0, Math.min(1, (mean - p0) / Math.max(1e-9, 1 - p0)));
  if (m.rules.some((r) => breaks(r, own, c.ops))) return { done: false, progress, hint: `${m.id as RuledId}.rule` };
  if (scores.every((s) => s.exact >= 1 - m.tolerance)) return { done: true, progress: 1, hint: null };
  return { done: false, progress, hint: own.length === 0 ? 'rule.empty' : null };
}
