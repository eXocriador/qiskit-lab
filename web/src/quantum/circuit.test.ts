import { describe, expect, it } from 'vitest';
import { GATES, GATE_IDS, addOp, depth, emptyCircuit, moveOp, opAt, removeOp, setQubits, setTheta, validate, type Circuit } from './circuit';

const bell: Circuit = { qubits: 2, ops: [{ gate: 'h', qubits: [0], col: 0 }, { gate: 'cx', qubits: [0, 1], col: 1 }] };

describe('circuit', () => {
  it('describes every gate', () => {
    expect(Object.keys(GATES).sort()).toEqual([...GATE_IDS].sort());
    expect(GATES.ccx).toMatchObject({ arity: 3, controls: 2, family: 'entangle' });
    expect(GATES.rx.angle).toBe(true);
    expect(GATES.measure.family).toBe('measure');
  });

  it('adds, moves and removes ops', () => {
    let c = emptyCircuit(2);
    const a = addOp(c, { gate: 'h', qubits: [0], col: 0 });
    expect(a.ok).toBe(true);
    if (!a.ok) return;
    c = a.circuit;
    const b = addOp(c, { gate: 'cx', qubits: [0, 1], col: 1 });
    expect(b.ok && depth(b.circuit)).toBe(2);
    if (!b.ok) return;
    const m = moveOp(b.circuit, 0, { col: 3, qubits: [1] });
    expect(m.ok && m.circuit.ops[0]).toEqual({ gate: 'h', qubits: [1], col: 3 });
    const r = removeOp(b.circuit, 1);
    expect(r.ok && r.circuit.ops).toHaveLength(1);
    expect(removeOp(c, 5)).toEqual({ ok: false, error: 'index' });
    expect(c.ops).toHaveLength(1);
  });

  it('rejects bad ops', () => {
    const c = emptyCircuit(3);
    expect(addOp(c, { gate: 'cx', qubits: [0], col: 0 })).toEqual({ ok: false, error: 'arity' });
    expect(addOp(c, { gate: 'h', qubits: [3], col: 0 })).toEqual({ ok: false, error: 'qubit_range' });
    expect(addOp(c, { gate: 'cx', qubits: [1, 1], col: 0 })).toEqual({ ok: false, error: 'qubit_repeat' });
    expect(addOp(c, { gate: 'rx', qubits: [0], col: 0 })).toEqual({ ok: false, error: 'angle' });
    expect(addOp(c, { gate: 'h', qubits: [0], col: 0, theta: 1 })).toEqual({ ok: false, error: 'angle' });
    expect(addOp(c, { gate: 'rx', qubits: [0], col: 0, theta: NaN })).toEqual({ ok: false, error: 'angle' });
    expect(addOp(c, { gate: 'h', qubits: [0], col: -1 })).toEqual({ ok: false, error: 'column' });
    expect(addOp(c, { gate: 'nope' as never, qubits: [0], col: 0 })).toEqual({ ok: false, error: 'gate' });
    expect(validate({ qubits: 9, ops: [] })).toBe('qubit_count');
    expect(validate({ qubits: 0, ops: [] })).toBe('qubit_count');
  });

  it('keeps one op per wire per column, counting the wires a line crosses', () => {
    const c: Circuit = { qubits: 3, ops: [{ gate: 'cx', qubits: [0, 2], col: 0 }] };
    expect(addOp(c, { gate: 'h', qubits: [1], col: 0 })).toEqual({ ok: false, error: 'occupied' });
    expect(addOp(c, { gate: 'h', qubits: [1], col: 1 }).ok).toBe(true);
    expect(opAt(c, 1, 0)).toBe(0);
    expect(opAt(c, 1, 1)).toBe(-1);
  });

  it('lets a measured qubit act only as a control', () => {
    const m: Circuit = { qubits: 2, ops: [{ gate: 'measure', qubits: [0], col: 0 }] };
    expect(addOp(m, { gate: 'h', qubits: [0], col: 1 })).toEqual({ ok: false, error: 'after_measure' });
    expect(addOp(m, { gate: 'cx', qubits: [1, 0], col: 1 })).toEqual({ ok: false, error: 'after_measure' });
    expect(addOp(m, { gate: 'measure', qubits: [0], col: 2 })).toEqual({ ok: false, error: 'after_measure' });
    expect(addOp(m, { gate: 'cx', qubits: [0, 1], col: 1 }).ok).toBe(true);
    expect(addOp(m, { gate: 'cz', qubits: [1, 0], col: 1 }).ok).toBe(true);
    expect(addOp(m, { gate: 'h', qubits: [1], col: 0 }).ok).toBe(true);
  });

  it('changes the wire count and drops ops on removed wires', () => {
    const r = setQubits(bell, 1);
    expect(r.ok && r.circuit.ops).toEqual([{ gate: 'h', qubits: [0], col: 0 }]);
    expect(setQubits(bell, 9)).toEqual({ ok: false, error: 'qubit_count' });
  });

  it('sets an angle', () => {
    const c: Circuit = { qubits: 1, ops: [{ gate: 'ry', qubits: [0], col: 0, theta: 0 }] };
    const r = setTheta(c, 0, 1.5);
    expect(r.ok && r.circuit.ops[0]!.theta).toBe(1.5);
    expect(setTheta(c, 0, 1e9).ok).toBe(false);
  });
});
