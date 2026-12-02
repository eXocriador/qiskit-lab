import { describe, expect, it } from 'vitest';
import { GATES, GATE_IDS, MAX_OPS, type Circuit, type Op } from './circuit';
import { formatAngle, fromQasm, toQasm } from './qasm';
import { toQiskit } from './qiskit';
import { decode, encode } from './share';
import { run } from './simulate';

/** Every gate once, angles both π-fractions and plain decimals, plus measures that end the circuit. */
function everything(): Circuit {
  const ops: Op[] = [];
  let col = 0;
  for (const gate of GATE_IDS) {
    if (gate === 'measure') continue;
    const qubits = Array.from({ length: GATES[gate].arity }, (_, i) => (i + col) % 4);
    const theta = GATES[gate].angle ? (col % 2 ? Math.PI / 4 : -1.2345) : undefined;
    ops.push(theta === undefined ? { gate, qubits, col } : { gate, qubits, col, theta });
    col++;
  }
  ops.push({ gate: 'measure', qubits: [0], col }, { gate: 'measure', qubits: [2], col });
  ops.push({ gate: 'cx', qubits: [0, 1], col: col + 1 });
  return { qubits: 4, ops };
}

const sortOps = (ops: Op[]) => [...ops].sort((a, b) => a.col - b.col || a.qubits[0]! - b.qubits[0]!);

describe('qasm', () => {
  it('writes OpenQASM 2 with qelib1 only', () => {
    const q = toQasm({ qubits: 2, ops: [{ gate: 'h', qubits: [0], col: 0 }, { gate: 'cx', qubits: [0, 1], col: 1 }] });
    expect(q).toBe('OPENQASM 2.0;\ninclude "qelib1.inc";\nqreg q[2];\nh q[0];\ncx q[0],q[1];\n');
    const m = toQasm({ qubits: 1, ops: [{ gate: 'rx', qubits: [0], col: 0, theta: -Math.PI / 2 }, { gate: 'measure', qubits: [0], col: 1 }] });
    expect(m).toContain('creg c[1];\nrx(-pi/2) q[0];\nmeasure q[0] -> c[0];');
  });

  it('defines the gates strict qelib1.inc lacks', () => {
    const q = toQasm({ qubits: 2, ops: [{ gate: 'swap', qubits: [0, 1], col: 0 }, { gate: 'p', qubits: [0], col: 1, theta: 1 }] });
    expect(q).toContain('gate swap a, b {');
    expect(q).toContain('gate p(theta) a { u1(theta) a; }');
    expect(q).not.toContain('gate sx');
    const u1 = fromQasm('OPENQASM 2.0;\ninclude "qelib1.inc";\nqreg q[1];\nu1(0.5) q[0];');
    expect(u1.ok && u1.circuit.ops[0]).toEqual({ gate: 'p', qubits: [0], col: 0, theta: 0.5 });
    const custom = fromQasm('OPENQASM 2.0;\ngate foo a { h a; }\nqreg q[1];');
    expect(custom.ok ? null : custom.error.line).toBe(2);
  });

  it('formats angles', () => {
    expect(formatAngle(Math.PI)).toBe('pi');
    expect(formatAngle((3 * Math.PI) / 4)).toBe('3*pi/4');
    expect(formatAngle(-Math.PI / 8)).toBe('-pi/8');
    expect(formatAngle(0)).toBe('0');
    expect(formatAngle(1.2)).toBe('1.2');
  });

  it('round-trips every gate', () => {
    const c = everything();
    const back = fromQasm(toQasm(c));
    expect(back.ok).toBe(true);
    if (!back.ok) return;
    expect(back.circuit.qubits).toBe(4);
    const strip = (ops: Op[]) => sortOps(ops).map(({ gate, qubits, theta }) => ({ gate, qubits, theta: theta && +theta.toFixed(12) }));
    expect(strip(back.circuit.ops)).toEqual(strip(c.ops));
    expect(run(back.circuit).probs.map((p) => +p.toFixed(10))).toEqual(run(c).probs.map((p) => +p.toFixed(10)));
  });

  it('reads broadcast, expressions, comments and barriers, laying ops out ASAP', () => {
    const r = fromQasm(`OPENQASM 2.0;
include "qelib1.inc";
// a comment
qreg r[3];
creg m[3];
h r;
barrier r;
rz(-(pi/2) + 2*0.25) r[1];
cx r[0], r[2];
measure r -> m;
`);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const ops = r.circuit.ops;
    expect(ops.filter((o) => o.gate === 'h').map((o) => o.col)).toEqual([0, 0, 0]);
    expect(ops.find((o) => o.gate === 'rz')!.theta).toBeCloseTo(-Math.PI / 2 + 0.5, 12);
    expect(ops.find((o) => o.gate === 'cx')!.col).toBe(2); // crosses wire 1, which rz holds in column 1
    expect(ops.filter((o) => o.gate === 'measure')).toHaveLength(3);
  });

  it('reports the line of an error', () => {
    const bad = (src: string) => {
      const r = fromQasm(src);
      return r.ok ? null : r.error;
    };
    const head = 'OPENQASM 2.0;\ninclude "qelib1.inc";\nqreg q[2];\n';
    expect(bad(head + 'h q[0];\nfoo q[1];\n')).toMatchObject({ line: 5 });
    expect(bad(head + 'h q[2];')).toMatchObject({ line: 4 });
    expect(bad(head + 'rx q[0];')!.message).toContain('angle');
    expect(bad(head + 'measure q[0] -> c[0];')).toMatchObject({ line: 4 });
    expect(bad('OPENQASM 3.0;')).toMatchObject({ line: 1 });
    expect(bad('OPENQASM 2.0;\ninclude "other.inc";')).toMatchObject({ line: 2 });
    expect(bad('OPENQASM 2.0;\nqreg q[9];')!.message).toContain('8');
    expect(bad(head + 'creg c[2];\nmeasure q[0] -> c[1];')).toMatchObject({ line: 5 });
    expect(bad(head + 'creg c[2];\nmeasure q[0] -> c[0];\nh q[0];')!.message).toContain('control');
    expect(bad(head + 'h q[0]')).not.toBeNull();
    expect(bad('')).not.toBeNull();
  });
});

describe('qiskit', () => {
  it('writes runnable Python with the same gates', () => {
    const py = toQiskit({
      qubits: 2,
      ops: [{ gate: 'h', qubits: [0], col: 0 }, { gate: 'cx', qubits: [0, 1], col: 1 }, { gate: 'rz', qubits: [1], col: 2, theta: Math.PI / 2 }],
    });
    expect(py).toContain('from math import pi');
    expect(py).toContain('qc = QuantumCircuit(2)\nqc.h(0)\nqc.cx(0, 1)\nqc.rz(pi/2, 1)\nqc.measure_all()');
    expect(py).toContain('data.meas.get_counts()');
    const m = toQiskit({ qubits: 1, ops: [{ gate: 'x', qubits: [0], col: 0 }, { gate: 'measure', qubits: [0], col: 1 }] });
    expect(m).toContain('QuantumCircuit(1, 1)');
    expect(m).toContain('qc.measure(0, 0)');
    expect(m).toContain('data.c.get_counts()');
    expect(m).not.toContain('math');
  });
});

describe('share', () => {
  it('round-trips exactly, URL-safe and compact', () => {
    const c = everything();
    c.ops.push({ gate: 'rx', qubits: [3], col: 30, theta: 0.1234567891234 });
    const text = encode(c);
    expect(text).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(decode(text)).toEqual(c);
    const bell = encode({ qubits: 2, ops: [{ gate: 'h', qubits: [0], col: 0 }, { gate: 'cx', qubits: [0, 1], col: 1 }] });
    expect(bell.length).toBeLessThan(16);
  });

  it('rejects garbage', () => {
    const good = encode({ qubits: 2, ops: [{ gate: 'h', qubits: [0], col: 0 }] });
    expect(decode('')).toBeNull();
    expect(decode('!!!!')).toBeNull();
    expect(decode('AAAA')).toBeNull(); // version 0
    expect(decode(good.slice(0, -1))).toBeNull();
    expect(decode('x'.repeat(5000))).toBeNull();
    expect(decode(encode({ qubits: 2, ops: [{ gate: 'h', qubits: [0], col: 0 }, { gate: 'x', qubits: [0], col: 0 }] }))).toBeNull();
    expect(decode(encode({ qubits: 9, ops: [] }))).toBeNull();
    const many = Array.from({ length: MAX_OPS + 1 }, (_, i): Op => ({ gate: 'h', qubits: [i % 8], col: Math.floor(i / 8) }));
    expect(decode(encode({ qubits: 8, ops: many }))).toBeNull();
    for (let i = 0; i < 300; i++) {
      const junk = Array.from({ length: 4 + (i % 40) }, (_, k) => 'AB_-xyz09'[(i * 7 + k * 13) % 9]).join('');
      const d = decode(junk);
      if (d) expect(d.qubits).toBeLessThanOrEqual(8);
    }
  });
});
