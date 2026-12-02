import { GATES, ordered, type Circuit, type GateId, type Op } from './circuit';

export type Complex = [re: number, im: number];

export interface QubitView {
  x: number;
  y: number;
  z: number;
  /** Tr ρ² of the one-qubit reduced state: 1 alone, 0.5 fully entangled. */
  purity: number;
  p1: number;
}

export interface RunResult {
  probs: number[];
  amplitudes: Complex[];
  qubits: QubitView[];
}

export interface State {
  n: number;
  re: Float64Array;
  im: Float64Array;
}

/** Row-major 2×2: [a, b, c, d] as re/im pairs. */
type M2 = [number, number, number, number, number, number, number, number];

const R = Math.SQRT1_2;

function phase(phi: number): M2 {
  return [1, 0, 0, 0, 0, 0, Math.cos(phi), Math.sin(phi)];
}

function matrix(gate: GateId, theta = 0): M2 {
  const c = Math.cos(theta / 2);
  const s = Math.sin(theta / 2);
  switch (gate) {
    case 'h': return [R, 0, R, 0, R, 0, -R, 0];
    case 'x': case 'cx': case 'ccx': return [0, 0, 1, 0, 1, 0, 0, 0];
    case 'y': return [0, 0, 0, -1, 0, 1, 0, 0];
    case 'z': case 'cz': return phase(Math.PI);
    case 's': return phase(Math.PI / 2);
    case 'sdg': return phase(-Math.PI / 2);
    case 't': return phase(Math.PI / 4);
    case 'tdg': return phase(-Math.PI / 4);
    case 'p': return phase(theta);
    case 'sx': return [0.5, 0.5, 0.5, -0.5, 0.5, -0.5, 0.5, 0.5];
    case 'rx': return [c, 0, 0, -s, 0, -s, c, 0];
    case 'ry': return [c, 0, -s, 0, s, 0, c, 0];
    case 'rz': return [c, -s, 0, 0, 0, 0, c, s];
    default: throw new Error(`no matrix for ${gate}`);
  }
}

function apply1(st: State, target: number, m: M2, controls: number): void {
  const { re, im } = st;
  const bit = 1 << target;
  const [ar, ai, br, bi, cr, ci, dr, di] = m;
  for (let i = 0; i < re.length; i++) {
    if (i & bit || (i & controls) !== controls) continue;
    const j = i | bit;
    const xr = re[i]!, xi = im[i]!, yr = re[j]!, yi = im[j]!;
    re[i] = ar * xr - ai * xi + br * yr - bi * yi;
    im[i] = ar * xi + ai * xr + br * yi + bi * yr;
    re[j] = cr * xr - ci * xi + dr * yr - di * yi;
    im[j] = cr * xi + ci * xr + dr * yi + di * yr;
  }
}

function swap(st: State, a: number, b: number): void {
  const { re, im } = st;
  const ba = 1 << a, bb = 1 << b;
  for (let i = 0; i < re.length; i++) {
    if (!(i & ba) || i & bb) continue;
    const j = (i & ~ba) | bb;
    const r = re[i]!, m = im[i]!;
    re[i] = re[j]!;
    im[i] = im[j]!;
    re[j] = r;
    im[j] = m;
  }
}

export function zeroState(n: number): State {
  const re = new Float64Array(1 << n);
  re[0] = 1;
  return { n, re, im: new Float64Array(1 << n) };
}

/** Applies one op in place; `measure` is a terminal marker and leaves the state as is. */
export function applyOp(st: State, op: Op): void {
  if (op.gate === 'measure') return;
  if (op.gate === 'swap') return swap(st, op.qubits[0]!, op.qubits[1]!);
  const k = GATES[op.gate].controls;
  let mask = 0;
  for (let i = 0; i < k; i++) mask |= 1 << op.qubits[i]!;
  apply1(st, op.qubits[k]!, matrix(op.gate, op.theta), mask);
}

/** State after every op with `col < upToCol` (all ops by default), no validation: callers pass checked ops. */
export function statevector(n: number, ops: readonly Op[], upToCol = Infinity): State {
  const st = zeroState(n);
  for (const op of ops) if (op.col < upToCol) applyOp(st, op);
  return st;
}

export function probabilities(st: State): number[] {
  const out = new Array<number>(st.re.length);
  for (let i = 0; i < out.length; i++) out[i] = st.re[i]! ** 2 + st.im[i]! ** 2;
  return out;
}

export function bloch(st: State, q: number): QubitView {
  const bit = 1 << q;
  let p0 = 0, p1 = 0, br = 0, bi = 0;
  for (let i = 0; i < st.re.length; i++) {
    if (i & bit) continue;
    const j = i | bit;
    const xr = st.re[i]!, xi = st.im[i]!, yr = st.re[j]!, yi = st.im[j]!;
    p0 += xr * xr + xi * xi;
    p1 += yr * yr + yi * yi;
    // ρ01 = Σ ψ(…0…)·conj ψ(…1…)
    br += xr * yr + xi * yi;
    bi += xi * yr - xr * yi;
  }
  const x = 2 * br, y = -2 * bi, z = p0 - p1;
  return { x, y, z, purity: (1 + x * x + y * y + z * z) / 2, p1 };
}

export function run(circuit: Circuit, upToCol?: number): RunResult {
  const st = statevector(circuit.qubits, ordered(circuit), upToCol);
  const amplitudes: Complex[] = Array.from(st.re, (r, i) => [r, st.im[i]!]);
  const qubits = Array.from({ length: circuit.qubits }, (_, q) => bloch(st, q));
  return { probs: probabilities(st), amplitudes, qubits };
}

/** Qiskit order: qubit 0 is the rightmost character. */
export function label(index: number, n: number): string {
  return index.toString(2).padStart(n, '0');
}

export function indexOf(label: string): number {
  return parseInt(label, 2);
}

/** |⟨a|b⟩|², so a global phase does not count. */
export function fidelity(a: readonly Complex[], b: readonly Complex[]): number {
  let re = 0, im = 0;
  for (let i = 0; i < a.length; i++) {
    const [ar, ai] = a[i]!;
    const [br, bi] = b[i] ?? [0, 0];
    re += ar * br + ai * bi;
    im += ar * bi - ai * br;
  }
  return re * re + im * im;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const MAX_SHOTS = 100_000;

/**
 * Counts by label. Like Qiskit: with no `measure` every qubit is read (measure_all); with some,
 * unmeasured qubits read 0, as the untouched bits of `creg c[n]` do.
 */
export function sample(circuit: Circuit, shots: number, seed = 1): Record<string, number> {
  const n = Math.max(1, Math.min(MAX_SHOTS, Math.floor(shots)));
  const probs = run(circuit).probs;
  let mask = 0;
  for (const op of circuit.ops) if (op.gate === 'measure') mask |= 1 << op.qubits[0]!;
  if (mask === 0) mask = (1 << circuit.qubits) - 1;
  const cdf: number[] = [];
  let acc = 0;
  for (const p of probs) cdf.push((acc += p));
  const rand = mulberry32(seed);
  const counts: Record<string, number> = {};
  for (let s = 0; s < n; s++) {
    const r = rand() * acc;
    let lo = 0, hi = cdf.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (cdf[mid]! > r) hi = mid;
      else lo = mid + 1;
    }
    const key = label(lo & mask, circuit.qubits);
    counts[key] = (counts[key] ?? 0) + 1;
  }
  return counts;
}
