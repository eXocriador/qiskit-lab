export const GATE_IDS = [
  'h', 'x', 'y', 'z', 's', 'sdg', 't', 'tdg', 'sx', 'rx', 'ry', 'rz', 'p', 'cx', 'cz', 'swap', 'ccx', 'measure',
] as const;
export type GateId = (typeof GATE_IDS)[number];
export type Family = 'flip' | 'superpose' | 'phase' | 'rotate' | 'entangle' | 'measure';

export interface GateSpec {
  arity: number;
  controls: number;
  angle: boolean;
  family: Family;
}

export const GATES: Record<GateId, GateSpec> = {
  h: { arity: 1, controls: 0, angle: false, family: 'superpose' },
  x: { arity: 1, controls: 0, angle: false, family: 'flip' },
  y: { arity: 1, controls: 0, angle: false, family: 'flip' },
  z: { arity: 1, controls: 0, angle: false, family: 'phase' },
  s: { arity: 1, controls: 0, angle: false, family: 'phase' },
  sdg: { arity: 1, controls: 0, angle: false, family: 'phase' },
  t: { arity: 1, controls: 0, angle: false, family: 'phase' },
  tdg: { arity: 1, controls: 0, angle: false, family: 'phase' },
  sx: { arity: 1, controls: 0, angle: false, family: 'superpose' },
  rx: { arity: 1, controls: 0, angle: true, family: 'rotate' },
  ry: { arity: 1, controls: 0, angle: true, family: 'rotate' },
  rz: { arity: 1, controls: 0, angle: true, family: 'rotate' },
  p: { arity: 1, controls: 0, angle: true, family: 'phase' },
  cx: { arity: 2, controls: 1, angle: false, family: 'entangle' },
  cz: { arity: 2, controls: 1, angle: false, family: 'entangle' },
  swap: { arity: 2, controls: 0, angle: false, family: 'entangle' },
  ccx: { arity: 3, controls: 2, angle: false, family: 'entangle' },
  measure: { arity: 1, controls: 0, angle: false, family: 'measure' },
};

export interface Op {
  gate: GateId;
  /** Controls first, target last. */
  qubits: number[];
  theta?: number;
  col: number;
}

export interface Circuit {
  qubits: number;
  ops: Op[];
}

export const MIN_QUBITS = 1;
export const MAX_QUBITS = 8;
export const MAX_COLS = 48;
export const MAX_OPS = 200;
export const MAX_ANGLE = 64;

export type CircuitError =
  | 'qubit_count'
  | 'gate'
  | 'arity'
  | 'qubit_range'
  | 'qubit_repeat'
  | 'angle'
  | 'column'
  | 'occupied'
  | 'after_measure'
  | 'too_many_ops'
  | 'index';

export type Edit = { ok: true; circuit: Circuit } | { ok: false; error: CircuitError };

export function isGate(g: unknown): g is GateId {
  return typeof g === 'string' && (GATE_IDS as readonly string[]).includes(g);
}

export function emptyCircuit(qubits: number): Circuit {
  return { qubits, ops: [] };
}

/** Wires an op blocks in its column: a multi-qubit op blocks every wire its line crosses. */
export function span(op: Op): [number, number] {
  return [Math.min(...op.qubits), Math.max(...op.qubits)];
}

export function depth(c: Circuit): number {
  return c.ops.reduce((d, op) => Math.max(d, op.col + 1), 0);
}

/** Ops in time order; ops sharing a column touch disjoint wires, so their order there does not matter. */
export function ordered(c: Circuit): Op[] {
  return [...c.ops].sort((a, b) => a.col - b.col);
}

/** Index in `c.ops` of the op covering this wire in this column, or -1. */
export function opAt(c: Circuit, qubit: number, col: number): number {
  return c.ops.findIndex((op) => {
    if (op.col !== col) return false;
    const [lo, hi] = span(op);
    return qubit >= lo && qubit <= hi;
  });
}

export const sameOp = (a: Op, b: Op) =>
  a.gate === b.gate && a.col === b.col && a.theta === b.theta &&
  a.qubits.length === b.qubits.length && a.qubits.every((q, i) => q === b.qubits[i]);

/** Every one of `ops` is still in `c`, unchanged. */
export const keeps = (c: Circuit, ops: readonly Op[]) => ops.every((l) => c.ops.some((o) => sameOp(o, l)));

function checkOp(n: number, op: Op): CircuitError | null {
  if (!isGate(op.gate)) return 'gate';
  const spec = GATES[op.gate];
  if (!Array.isArray(op.qubits) || op.qubits.length !== spec.arity) return 'arity';
  if (op.qubits.some((q) => !Number.isInteger(q) || q < 0 || q >= n)) return 'qubit_range';
  if (new Set(op.qubits).size !== op.qubits.length) return 'qubit_repeat';
  if (spec.angle !== (op.theta !== undefined)) return 'angle';
  if (op.theta !== undefined && !(Number.isFinite(op.theta) && Math.abs(op.theta) <= MAX_ANGLE)) return 'angle';
  if (!Number.isInteger(op.col) || op.col < 0 || op.col >= MAX_COLS) return 'column';
  return null;
}

/** Does this op leave a measured qubit's Z value alone (so the measurement may stay a terminal marker)? */
function keepsMeasured(op: Op, q: number): boolean {
  if (op.gate === 'cz') return true;
  if (op.gate === 'cx' || op.gate === 'ccx') return op.qubits.indexOf(q) < GATES[op.gate].controls;
  return false;
}

export function validate(c: Circuit): CircuitError | null {
  if (!Number.isInteger(c.qubits) || c.qubits < MIN_QUBITS || c.qubits > MAX_QUBITS) return 'qubit_count';
  if (c.ops.length > MAX_OPS) return 'too_many_ops';
  const taken = new Set<number>();
  const measuredAt = new Map<number, number>();
  for (const op of c.ops) {
    const e = checkOp(c.qubits, op);
    if (e) return e;
    const [lo, hi] = span(op);
    for (let q = lo; q <= hi; q++) {
      const key = op.col * MAX_QUBITS + q;
      if (taken.has(key)) return 'occupied';
      taken.add(key);
    }
    if (op.gate === 'measure') {
      const q = op.qubits[0]!;
      if (measuredAt.has(q)) return 'after_measure';
      measuredAt.set(q, op.col);
    }
  }
  // A measured wire may later serve only as a control (deferred measurement keeps that exact).
  for (const op of c.ops) {
    for (const q of op.qubits) {
      const m = measuredAt.get(q);
      if (m !== undefined && op.col > m && !keepsMeasured(op, q)) return 'after_measure';
    }
  }
  return null;
}

function result(c: Circuit): Edit {
  const error = validate(c);
  return error ? { ok: false, error } : { ok: true, circuit: c };
}

export function addOp(c: Circuit, op: Op): Edit {
  return result({ qubits: c.qubits, ops: [...c.ops, { ...op, qubits: [...op.qubits] }] });
}

export function moveOp(c: Circuit, index: number, to: { col: number; qubits?: number[] }): Edit {
  const op = c.ops[index];
  if (!op) return { ok: false, error: 'index' };
  const moved: Op = { ...op, col: to.col, qubits: [...(to.qubits ?? op.qubits)] };
  return result({ qubits: c.qubits, ops: c.ops.map((o, i) => (i === index ? moved : o)) });
}

export function setTheta(c: Circuit, index: number, theta: number): Edit {
  const op = c.ops[index];
  if (!op) return { ok: false, error: 'index' };
  return result({ qubits: c.qubits, ops: c.ops.map((o, i) => (i === index ? { ...o, theta } : o)) });
}

export function removeOp(c: Circuit, index: number): Edit {
  if (!c.ops[index]) return { ok: false, error: 'index' };
  return result({ qubits: c.qubits, ops: c.ops.filter((_, i) => i !== index) });
}

/** Changes the wire count; shrinking drops every op that touched a removed wire. */
export function setQubits(c: Circuit, qubits: number): Edit {
  return result({ qubits, ops: c.ops.filter((op) => op.qubits.every((q) => q < qubits)) });
}
