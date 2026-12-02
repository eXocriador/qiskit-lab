import { describe, expect, it } from 'vitest';
import { GATES, GATE_IDS, validate, type Circuit, type GateId, type Op } from './circuit';
import { bloch, fidelity, label, run, sample, statevector, type Complex } from './simulate';

const close = (a: number, b: number, eps = 1e-9) => expect(Math.abs(a - b)).toBeLessThan(eps);

function one(gate: GateId, theta?: number, before: Op[] = []): ReturnType<typeof run>['qubits'][number] {
  const ops = [...before, theta === undefined ? { gate, qubits: [0], col: before.length } : { gate, qubits: [0], col: before.length, theta }];
  return run({ qubits: 1, ops }).qubits[0]!;
}

function rng(seed: number) {
  let s = seed;
  return () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
}

/** Random valid circuit: one gate per column, on random wires. */
function randomCircuit(n: number, count: number, rand: () => number): Circuit {
  const gates = GATE_IDS.filter((g) => g !== 'measure' && GATES[g].arity <= n);
  const ops: Op[] = [];
  for (let col = 0; col < count; col++) {
    const gate = gates[Math.floor(rand() * gates.length)]!;
    const pool = Array.from({ length: n }, (_, i) => i);
    const qubits: number[] = [];
    for (let k = 0; k < GATES[gate].arity; k++) qubits.push(pool.splice(Math.floor(rand() * pool.length), 1)[0]!);
    ops.push(GATES[gate].angle ? { gate, qubits, col, theta: (rand() - 0.5) * 8 } : { gate, qubits, col });
  }
  return { qubits: n, ops };
}

describe('simulate', () => {
  it('uses Qiskit bit order: qubit 0 is the rightmost character', () => {
    const c: Circuit = { qubits: 3, ops: [{ gate: 'x', qubits: [0], col: 0 }] };
    const r = run(c);
    expect(r.probs[1]).toBe(1);
    expect(label(1, 3)).toBe('001');
    expect(sample(c, 100, 3)).toEqual({ '001': 100 });
    expect(sample({ qubits: 3, ops: [{ gate: 'x', qubits: [2], col: 0 }] }, 10)).toEqual({ '100': 10 });
    // cx: control q0, target q1 → |11⟩ from |01⟩
    const cx = run({ qubits: 2, ops: [{ gate: 'x', qubits: [0], col: 0 }, { gate: 'cx', qubits: [0, 1], col: 1 }] });
    expect(cx.probs[3]).toBeCloseTo(1, 12);
  });

  it('builds a Bell pair whose single qubits look fully mixed', () => {
    const r = run({ qubits: 2, ops: [{ gate: 'h', qubits: [0], col: 0 }, { gate: 'cx', qubits: [0, 1], col: 1 }] });
    close(r.probs[0]!, 0.5);
    close(r.probs[3]!, 0.5);
    close(r.amplitudes[0]![0], Math.SQRT1_2);
    for (const q of r.qubits) {
      close(q.purity, 0.5);
      close(Math.hypot(q.x, q.y, q.z), 0);
      close(q.p1, 0.5);
    }
  });

  it('builds GHZ', () => {
    const r = run({
      qubits: 3,
      ops: [{ gate: 'h', qubits: [0], col: 0 }, { gate: 'cx', qubits: [0, 1], col: 1 }, { gate: 'cx', qubits: [1, 2], col: 2 }],
    });
    close(r.probs[0]!, 0.5);
    close(r.probs[7]!, 0.5);
    expect(r.probs.reduce((a, b) => a + b)).toBeCloseTo(1, 12);
  });

  it('H·H interferes back to 0', () => {
    const r = run({ qubits: 1, ops: [{ gate: 'h', qubits: [0], col: 0 }, { gate: 'h', qubits: [0], col: 1 }] });
    close(r.probs[0]!, 1);
    close(r.qubits[0]!.z, 1);
  });

  it('matches Qiskit gate conventions on the Bloch sphere', () => {
    const plus = [{ gate: 'h' as const, qubits: [0], col: 0 }];
    expect(one('s', undefined, plus).y).toBeCloseTo(1, 12);
    expect(one('sdg', undefined, plus).y).toBeCloseTo(-1, 12);
    expect(one('t', undefined, plus).x).toBeCloseTo(Math.SQRT1_2, 12);
    expect(one('t', undefined, plus).y).toBeCloseTo(Math.SQRT1_2, 12);
    expect(one('tdg', undefined, plus).y).toBeCloseTo(-Math.SQRT1_2, 12);
    expect(one('z', undefined, plus).x).toBeCloseTo(-1, 12);
    expect(one('sx').y).toBeCloseTo(-1, 12);
    expect(one('y').z).toBeCloseTo(-1, 12);
    const t = 0.7;
    const ry = one('ry', t);
    expect([ry.x, ry.y, ry.z].map((v) => +v.toFixed(12))).toEqual([+Math.sin(t).toFixed(12), 0, +Math.cos(t).toFixed(12)]);
    const rx = one('rx', t);
    expect(rx.y).toBeCloseTo(-Math.sin(t), 12);
    expect(one('rz', t, plus).y).toBeCloseTo(Math.sin(t), 12);
    expect(one('p', t, plus).x).toBeCloseTo(Math.cos(t), 12);
  });

  it('runs swap, cz and ccx', () => {
    const x0: Op = { gate: 'x', qubits: [0], col: 0 };
    expect(run({ qubits: 2, ops: [x0, { gate: 'swap', qubits: [0, 1], col: 1 }] }).probs[2]).toBeCloseTo(1, 12);
    const toffoli = (a: number, b: number) => {
      const ops: Op[] = [];
      if (a) ops.push({ gate: 'x', qubits: [0], col: 0 });
      if (b) ops.push({ gate: 'x', qubits: [1], col: 0 });
      ops.push({ gate: 'ccx', qubits: [0, 1, 2], col: 1 });
      return run({ qubits: 3, ops }).qubits[2]!.p1;
    };
    expect([toffoli(0, 0), toffoli(1, 0), toffoli(0, 1), toffoli(1, 1)].map(Math.round)).toEqual([0, 0, 0, 1]);
    const cz = run({
      qubits: 2,
      ops: [{ gate: 'h', qubits: [0], col: 0 }, { gate: 'x', qubits: [1], col: 0 }, { gate: 'cz', qubits: [1, 0], col: 1 }],
    });
    expect(cz.qubits[0]!.x).toBeCloseTo(-1, 12);
  });

  it('steps through columns', () => {
    const c: Circuit = { qubits: 1, ops: [{ gate: 'h', qubits: [0], col: 0 }, { gate: 'h', qubits: [0], col: 1 }] };
    expect(run(c, 0).probs[0]).toBe(1);
    close(run(c, 1).probs[0]!, 0.5);
    close(run(c, 2).probs[0]!, 1);
  });

  it('shows the state before collapse at a measure, and samples only measured qubits', () => {
    const c: Circuit = {
      qubits: 2,
      ops: [{ gate: 'h', qubits: [0], col: 0 }, { gate: 'x', qubits: [1], col: 0 }, { gate: 'measure', qubits: [0], col: 1 }],
    };
    close(run(c).qubits[0]!.x, 1);
    const counts = sample(c, 2000, 7);
    expect(Object.keys(counts).sort()).toEqual(['00', '01']);
    expect(Math.abs(counts['01']! - 1000)).toBeLessThan(120);
  });

  it('samples reproducibly by seed', () => {
    const c: Circuit = { qubits: 2, ops: [{ gate: 'h', qubits: [0], col: 0 }, { gate: 'h', qubits: [1], col: 0 }] };
    expect(sample(c, 500, 42)).toEqual(sample(c, 500, 42));
    const total = Object.values(sample(c, 500, 42)).reduce((a, b) => a + b);
    expect(total).toBe(500);
  });

  it('keeps the norm at 1 on random circuits', () => {
    const rand = rng(11);
    for (let i = 0; i < 200; i++) {
      const n = 1 + Math.floor(rand() * 8);
      const c = randomCircuit(n, 1 + Math.floor(rand() * 30), rand);
      expect(validate(c)).toBeNull();
      const r = run(c);
      close(r.probs.reduce((a, b) => a + b, 0), 1, 1e-9);
      for (const q of r.qubits) {
        expect(q.purity).toBeGreaterThan(0.5 - 1e-9);
        expect(q.purity).toBeLessThan(1 + 1e-9);
      }
    }
  });

  it('compares states up to a global phase', () => {
    const st = statevector(1, [{ gate: 'x', qubits: [0], col: 0 }, { gate: 'z', qubits: [0], col: 1 }]);
    const minusOne: Complex[] = [[0, 0], [-1, 0]];
    const plusI: Complex[] = [[0, 0], [0, 1]];
    const amps = Array.from(st.re, (r, i) => [r, st.im[i]!] as Complex);
    close(fidelity(amps, minusOne), 1);
    close(fidelity(amps, plusI), 1);
    close(bloch(st, 0).z, -1);
  });

  it('reruns 8 qubits × 40 ops well under 5 ms', () => {
    const c = randomCircuit(8, 40, rng(5));
    for (let i = 0; i < 20; i++) run(c);
    const t0 = performance.now();
    const reps = 100;
    for (let i = 0; i < reps; i++) run(c);
    expect((performance.now() - t0) / reps).toBeLessThan(5);
  });
});
