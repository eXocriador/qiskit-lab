import { describe, expect, it } from 'vitest';
import { addOp, validate, type Circuit, type GateId, type Op } from './circuit';
import { MISSIONS, MISSION_IDS, available, check, fit, mission, requires, startCircuit, type MissionId } from './missions';
import { MISSION_TEXT as MISSION_TEXT_LOADER } from './missions.i18n';
import { run, sample } from './simulate';
import { SOLUTIONS } from './solutions.fixture';

const MISSION_TEXT = await MISSION_TEXT_LOADER.every();

const op = (gate: GateId, qubits: number[], col: number): Op => ({ gate, qubits, col });

function build(id: MissionId, extra: Op[]): Circuit {
  let c = startCircuit(mission(id));
  for (const o of extra) {
    const r = addOp(c, o);
    if (!r.ok) throw new Error(`${id}: ${r.error} at ${JSON.stringify(o)}`);
    c = r.circuit;
  }
  return c;
}

describe('missions', () => {
  it('has 10 missions in order, start circuits valid, unlocks known', () => {
    expect(MISSIONS.map((m) => m.id)).toEqual([...MISSION_IDS]);
    expect(MISSIONS.map((m) => m.order)).toEqual(MISSIONS.map((_, i) => i + 1));
    for (const m of MISSIONS) {
      expect(validate(startCircuit(m))).toBeNull();
      for (const u of m.unlocks) expect(MISSION_IDS).toContain(u);
    }
  });

  it('reaches every mission from the first', () => {
    let done = new Set<MissionId>();
    for (let i = 0; i < MISSIONS.length; i++) done = new Set(available(done));
    expect([...done].sort()).toEqual([...MISSION_IDS].sort());
    expect(available(new Set())).toEqual(['flip']);
    expect(available(new Set(['flip']))).toEqual(['flip', 'coin']);
  });

  it('accepts each solution and nothing at the start', () => {
    for (const [id, ops] of Object.entries(SOLUTIONS) as [MissionId, Op[]][]) {
      const m = mission(id);
      expect(check(m, build(id, ops)), id).toEqual({ done: true, progress: 1, hint: null });
      const start = check(m, startCircuit(m));
      expect(start.done, id).toBe(false);
      expect(start.hint, id).toBe('rule.empty');
    }
  });

  it('starts every meter at 0 and moves it on the way', () => {
    for (const m of MISSIONS) expect(check(m, startCircuit(m)).progress, m.id).toBe(0);
    const ghz = [1, 2, 3].map((k) => check(mission('ghz'), build('ghz', SOLUTIONS.ghz.slice(0, k))));
    expect(ghz.map((c) => c.done)).toEqual([false, false, true]);
    expect(ghz[0]!.hint).toBeNull();
    expect(ghz[0]!.progress).toBeGreaterThan(0);
    expect(ghz[1]!.progress).toBeGreaterThan(ghz[0]!.progress);
    const half = check(mission('superdense'), build('superdense', [op('x', [0], 2)]));
    expect(half.progress).toBeGreaterThan(0);
    expect(half.progress).toBeLessThan(1);
    expect(check(mission('flip'), build('flip', [op('h', [0], 0)])).progress).toBeCloseTo(0.5, 9);
  });

  it('enforces gates, start pieces and rules', () => {
    expect(check(mission('flip'), build('flip', [op('y', [0], 0)])).hint).toBe('rule.gate');
    const noStart = { qubits: 1, ops: [op('h', [0], 3)] };
    expect(check(mission('interference'), noStart).hint).toBe('rule.start');
    expect(check(mission('bell'), { qubits: 3, ops: [] }).hint).toBe('rule.qubits');
    // the trick that undoes qubit 1's state is not kickback
    const trick = build('kickback', [op('h', [1], 2), op('h', [1], 4)]);
    expect(check(mission('kickback'), trick).hint).toBe('kickback.rule');
    expect(check(mission('superdense'), build('superdense', [op('x', [0], 2), op('z', [0], 6)])).hint).toBe('superdense.rule');
    // carrying the message over with quantum gates instead of measured bits
    const carried = build('teleport', [op('cx', [0, 1], 2), op('cx', [1, 0], 3), op('cx', [0, 1], 4)]);
    expect(check(mission('teleport'), build('teleport', [...SOLUTIONS.teleport.slice(0, 4), op('cx', [1, 2], 5)])).done).toBe(false);
    expect(check(mission('teleport'), build('teleport', [op('cx', [0, 2], 2)])).hint).toBe('teleport.rule');
    expect(check(mission('teleport'), carried).done).toBe(false);
  });

  it('names what opens a mission, and fit() tells misfits from attempts', () => {
    expect(requires('flip')).toEqual([]);
    expect(requires('teleport')).toEqual(['ghz', 'superdense']);
    for (const m of MISSIONS) if (m.id !== 'flip') expect(requires(m.id).length, m.id).toBeGreaterThan(0);
    expect(fit(mission('flip'), build('flip', [op('y', [0], 0)]))).toEqual({ misfit: 'rule.gate' });
    expect(fit(mission('interference'), { qubits: 1, ops: [] })).toEqual({ misfit: 'rule.start' });
    expect(fit(mission('bell'), { qubits: 3, ops: [] })).toEqual({ misfit: 'rule.qubits' });
    expect(fit(mission('kickback'), build('kickback', [op('h', [0], 0)]))).toEqual({ own: [op('h', [0], 0)] });
  });

  it('teleports the message with fidelity 1', () => {
    const c = build('teleport', SOLUTIONS.teleport);
    const q2 = run(c).qubits[2]!;
    const t = 1.2;
    expect((1 + q2.x * Math.sin(t) + q2.z * Math.cos(t)) / 2).toBeCloseTo(1, 12);
    expect(q2.purity).toBeCloseTo(1, 12);
  });

  it('Grover finds the card in every shot, for every marked card', () => {
    const c = build('grover', SOLUTIONS.grover);
    expect(sample(c, 1000, 3)).toEqual({ '11': 1000 });
    const cheat = build('grover', [op('x', [0], 0), op('x', [1], 0)]);
    expect(check(mission('grover'), cheat).done).toBe(false);
  });

  it('the chip mission needs a run on a chip', () => {
    const m = mission('chip');
    expect(check(m, startCircuit(m))).toMatchObject({ done: false, progress: 0, hint: null });
    expect(check(m, { qubits: 2, ops: [] }).hint).toBe('rule.empty');
    expect(check(m, startCircuit(m), { ranOnChip: true })).toEqual({ done: true, progress: 1, hint: null });
  });

  it('has every text in every language', () => {
    const keys = Object.keys(MISSION_TEXT.en).sort();
    for (const id of MISSION_IDS) for (const f of ['title', 'teaches', 'story', 'goal', 'hint1', 'hint2', 'hint3', 'did']) expect(keys).toContain(`${id}.${f}`);
    for (const m of MISSIONS) if (m.rules.length > 0) expect(keys).toContain(`${m.id}.rule`);
    for (const lang of ['uk', 'ru'] as const) {
      expect(Object.keys(MISSION_TEXT[lang]).sort()).toEqual(keys);
      for (const v of Object.values(MISSION_TEXT[lang])) expect(v.trim()).not.toBe('');
    }
  });
});
