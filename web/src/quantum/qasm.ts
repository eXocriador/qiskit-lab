import { GATES, MAX_QUBITS, isGate, ordered, span, validate, type Circuit, type GateId, type Op } from './circuit';

const NICE = [1, 2, 3, 4, 6, 8, 12, 16];

/** `pi/2`, `-3*pi/4` when the angle is a small fraction of π, else the shortest exact decimal. */
export function formatAngle(theta: number, pi = 'pi'): string {
  if (theta === 0) return '0';
  for (const d of NICE) {
    const k = Math.round((theta * d) / Math.PI);
    if (k !== 0 && Math.abs(theta - (k * Math.PI) / d) < 1e-12) {
      const sign = k < 0 ? '-' : '';
      const num = Math.abs(k) === 1 ? pi : `${Math.abs(k)}*${pi}`;
      return d === 1 ? `${sign}${num}` : `${sign}${num}/${d}`;
    }
  }
  return String(theta);
}

/** Qiskit's built-in qelib1.inc is the strict 2.0 one: it lacks these, so the file defines them. */
const DEFINED: Partial<Record<GateId, string>> = {
  p: 'gate p(theta) a { u1(theta) a; }',
  sx: 'gate sx a { h a; s a; h a; }',
  swap: 'gate swap a, b { cx a, b; cx b, a; cx a, b; }',
};

export function toQasm(c: Circuit): string {
  const measured = c.ops.some((op) => op.gate === 'measure');
  const used = new Set(c.ops.map((op) => op.gate));
  const defs = (Object.keys(DEFINED) as GateId[]).filter((g) => used.has(g)).map((g) => DEFINED[g]!);
  const lines = ['OPENQASM 2.0;', 'include "qelib1.inc";', ...defs, `qreg q[${c.qubits}];`];
  if (measured) lines.push(`creg c[${c.qubits}];`);
  for (const op of ordered(c)) {
    const args = op.qubits.map((q) => `q[${q}]`).join(',');
    if (op.gate === 'measure') lines.push(`measure ${args} -> c[${op.qubits[0]}];`);
    else if (op.theta !== undefined) lines.push(`${op.gate}(${formatAngle(op.theta)}) ${args};`);
    else lines.push(`${op.gate} ${args};`);
  }
  return lines.join('\n') + '\n';
}

export interface QasmError {
  line: number;
  message: string;
}

type Tok = { t: 'id' | 'num' | 'str' | 'sym'; v: string; line: number };

class Fail extends Error {
  line: number;
  constructor(line: number, message: string) {
    super(message);
    this.line = line;
  }
}

function tokenize(src: string): Tok[] {
  const out: Tok[] = [];
  let line = 1;
  let i = 0;
  while (i < src.length) {
    const ch = src[i]!;
    if (ch === '\n') { line++; i++; continue; }
    if (/\s/.test(ch)) { i++; continue; }
    if (src.startsWith('//', i)) { while (i < src.length && src[i] !== '\n') i++; continue; }
    if (src.startsWith('/*', i)) {
      const end = src.indexOf('*/', i + 2);
      if (end < 0) throw new Fail(line, 'unclosed comment');
      for (let k = i; k < end; k++) if (src[k] === '\n') line++;
      i = end + 2;
      continue;
    }
    const rest = src.slice(i);
    const m =
      /^[A-Za-z_][A-Za-z0-9_]*/.exec(rest) ??
      /^(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/.exec(rest) ??
      /^"[^"\n]*"/.exec(rest) ??
      /^(?:->|[;,()[\]+\-*/^{}])/.exec(rest);
    if (!m) throw new Fail(line, `unexpected character '${ch}'`);
    const v = m[0];
    const t = /^[A-Za-z_]/.test(v) ? 'id' : /^[\d.]/.test(v) ? 'num' : v.startsWith('"') ? 'str' : 'sym';
    out.push({ t, v, line });
    i += v.length;
  }
  return out;
}

const SUPPORTED = Object.keys(GATES).filter((g) => g !== 'measure').join(', ');

/** Parses the subset `toQasm` writes, plus broadcast (`h q;`), `barrier` and expressions in angles. */
export function fromQasm(src: string): { ok: true; circuit: Circuit } | { ok: false; error: QasmError } {
  try {
    return { ok: true, circuit: parse(tokenize(src)) };
  } catch (e) {
    if (e instanceof Fail) return { ok: false, error: { line: e.line, message: e.message } };
    throw e;
  }
}

function parse(toks: Tok[]): Circuit {
  let pos = 0;
  const lastLine = toks.at(-1)?.line ?? 1;
  const peek = () => toks[pos];
  const next = (): Tok => {
    const t = toks[pos++];
    if (!t) throw new Fail(lastLine, 'unexpected end of file');
    return t;
  };
  const expect = (v: string): Tok => {
    const t = next();
    if (t.v !== v) throw new Fail(t.line, `expected '${v}', got '${t.v}'`);
    return t;
  };

  const head = next();
  if (head.v !== 'OPENQASM') throw new Fail(head.line, 'the file must start with OPENQASM 2.0;');
  const ver = next();
  if (ver.v !== '2.0' && ver.v !== '2') throw new Fail(ver.line, 'only OpenQASM 2.0 is supported');
  expect(';');

  let qreg: { name: string; size: number } | null = null;
  let creg: { name: string; size: number } | null = null;
  const raw: { op: Omit<Op, 'col'>; line: number }[] = [];

  const qubitArg = (): number[] => {
    const t = next();
    if (t.t !== 'id') throw new Fail(t.line, `expected a qubit, got '${t.v}'`);
    if (!qreg || t.v !== qreg.name) throw new Fail(t.line, `unknown register '${t.v}'`);
    if (peek()?.v !== '[') return Array.from({ length: qreg.size }, (_, i) => i);
    next();
    const n = next();
    if (n.t !== 'num' || !/^\d+$/.test(n.v)) throw new Fail(n.line, 'expected a qubit index');
    const i = Number(n.v);
    if (i >= qreg.size) throw new Fail(n.line, `q[${i}] is outside qreg ${qreg.name}[${qreg.size}]`);
    expect(']');
    return [i];
  };

  const expr = (): number => {
    let v = term();
    while (peek()?.v === '+' || peek()?.v === '-') v = next().v === '+' ? v + term() : v - term();
    return v;
  };
  const term = (): number => {
    let v = unary();
    while (peek()?.v === '*' || peek()?.v === '/') {
      const op = next().v;
      const r = unary();
      v = op === '*' ? v * r : v / r;
    }
    return v;
  };
  const unary = (): number => {
    if (peek()?.v === '-') { next(); return -unary(); }
    if (peek()?.v === '+') { next(); return unary(); }
    return atom();
  };
  const atom = (): number => {
    const t = next();
    if (t.t === 'num') return Number(t.v);
    if (t.v === 'pi') return Math.PI;
    if (t.v === '(') { const v = expr(); expect(')'); return v; }
    throw new Fail(t.line, `unexpected '${t.v}' in an angle`);
  };

  while (pos < toks.length) {
    const t = next();
    if (t.v === 'include') {
      const f = next();
      if (f.v !== '"qelib1.inc"') throw new Fail(f.line, 'only "qelib1.inc" can be included');
      expect(';');
    } else if (t.v === 'qreg' || t.v === 'creg') {
      const name = next();
      if (name.t !== 'id') throw new Fail(name.line, 'expected a register name');
      expect('[');
      const size = next();
      if (size.t !== 'num' || !/^\d+$/.test(size.v)) throw new Fail(size.line, 'expected a register size');
      expect(']');
      expect(';');
      const n = Number(size.v);
      if (t.v === 'qreg') {
        if (qreg) throw new Fail(t.line, 'only one qreg is supported');
        if (n < 1 || n > MAX_QUBITS) throw new Fail(size.line, `1…${MAX_QUBITS} qubits are supported`);
        qreg = { name: name.v, size: n };
      } else {
        if (creg) throw new Fail(t.line, 'only one creg is supported');
        creg = { name: name.v, size: n };
      }
    } else if (t.v === 'gate') {
      const name = next();
      if (!(name.v in DEFINED)) throw new Fail(name.line, `custom gates are not supported here (only ${Object.keys(DEFINED).join(', ')})`);
      while (next().v !== '{');
      while (next().v !== '}');
    } else if (t.v === 'barrier') {
      while (next().v !== ';');
    } else if (t.v === 'measure') {
      const qs = qubitArg();
      expect('->');
      const c = next();
      if (!creg || c.v !== creg.name) throw new Fail(c.line, `unknown classical register '${c.v}'`);
      let cs: number[];
      if (peek()?.v === '[') {
        next();
        const n = next();
        cs = [Number(n.v)];
        expect(']');
      } else cs = Array.from({ length: creg.size }, (_, i) => i);
      expect(';');
      if (cs.length !== qs.length || qs.some((q, i) => cs[i] !== q))
        throw new Fail(t.line, 'measure q[i] must write to c[i]');
      for (const q of qs) raw.push({ op: { gate: 'measure', qubits: [q] }, line: t.line });
    } else if (t.t === 'id') {
      if (!qreg) throw new Fail(t.line, 'declare qreg before gates');
      const name = t.v === 'CX' ? 'cx' : t.v === 'u1' ? 'p' : t.v;
      if (!isGate(name) || name === 'measure')
        throw new Fail(t.line, `gate '${t.v}' is not supported here (supported: ${SUPPORTED})`);
      const spec = GATES[name as GateId];
      let theta: number | undefined;
      if (peek()?.v === '(') {
        if (!spec.angle) throw new Fail(t.line, `${name} takes no angle`);
        next();
        theta = expr();
        expect(')');
        if (!Number.isFinite(theta)) throw new Fail(t.line, 'the angle is not a finite number');
      } else if (spec.angle) throw new Fail(t.line, `${name} needs an angle, e.g. ${name}(pi/2)`);
      const args: number[][] = [qubitArg()];
      while (peek()?.v === ',') { next(); args.push(qubitArg()); }
      expect(';');
      if (args.length !== spec.arity) throw new Fail(t.line, `${name} takes ${spec.arity} qubit(s)`);
      const width = Math.max(...args.map((a) => a.length));
      if (args.some((a) => a.length !== 1 && a.length !== width))
        throw new Fail(t.line, 'registers in one statement must have the same size');
      for (let k = 0; k < width; k++) {
        const qubits = args.map((a) => (a.length === 1 ? a[0]! : a[k]!));
        if (new Set(qubits).size !== qubits.length) throw new Fail(t.line, 'a gate cannot use one qubit twice');
        raw.push({ op: theta === undefined ? { gate: name, qubits } : { gate: name, qubits, theta }, line: t.line });
      }
    } else {
      throw new Fail(t.line, `unexpected '${t.v}'`);
    }
  }
  if (!qreg) throw new Fail(lastLine, 'no qreg declared');

  // ASAP layering: each op takes the first column after everything on the wires it crosses.
  const free = new Array<number>(qreg.size).fill(0);
  const ops: Op[] = [];
  for (const { op, line } of raw) {
    const [lo, hi] = span({ ...op, col: 0 });
    let col = 0;
    for (let q = lo; q <= hi; q++) col = Math.max(col, free[q]!);
    for (let q = lo; q <= hi; q++) free[q] = col + 1;
    const placed = { ...op, col };
    ops.push(placed);
    const error = validate({ qubits: qreg.size, ops });
    if (error) throw new Fail(line, describe(error));
  }
  return { qubits: qreg.size, ops };
}

function describe(error: string): string {
  switch (error) {
    case 'after_measure': return 'after a measurement a qubit can only be a control (cx, ccx, cz)';
    case 'column': return 'the circuit is too deep';
    case 'too_many_ops': return 'too many gates';
    case 'angle': return 'the angle is out of range';
    default: return `invalid circuit (${error})`;
  }
}
