import { describe, expect, it } from 'vitest';
import { MISSION_IDS, mission, startCircuit } from '../../quantum/missions';
import { encode } from '../../quantum/share';
import { after, nextMission, refuse, statuses } from './path';
import { EMPTY, circuitOf, markDone, parse, withCircuit } from './progress';

describe('progress store', () => {
  it('reads nothing and garbage as empty progress', () => {
    for (const raw of [null, '', '{', 'null', '42', '"x"', '[]', '{"done":"flip"}', '{"done":[1,null,{}],"circuits":7}']) {
      expect(parse(raw), String(raw)).toEqual(EMPTY);
    }
  });

  it('keeps known ids in path order, once, and only circuits that fit their mission', () => {
    const bell = encode(startCircuit(mission('bell')));
    const raw = JSON.stringify({
      v: 1,
      done: ['coin', 'flip', 'coin', 'nope', 3],
      circuits: { bell, flip: bell, coin: 'not-a-code', nope: bell, ghz: 5 },
    });
    expect(parse(raw)).toEqual({ done: ['flip', 'coin'], circuits: { bell } });
  });

  it('round-trips through JSON as useProgress stores it', () => {
    let p = markDone(EMPTY, 'coin');
    p = markDone(p, 'flip');
    expect(markDone(p, 'flip')).toBe(p);
    const c = startCircuit(mission('interference'));
    p = withCircuit(p, 'interference', c);
    const back = parse(JSON.stringify(p));
    expect(back).toEqual(p);
    expect(back.done).toEqual(['flip', 'coin']);
    expect(circuitOf('interference', back.circuits.interference)).toEqual(c);
    expect(withCircuit(back, 'interference', null).circuits).toEqual({});
  });
});

describe('path', () => {
  it('opens the first mission and points to it', () => {
    const s = statuses([]);
    expect(s.flip).toBe('next');
    expect(MISSION_IDS.filter((id) => s[id] === 'locked')).toHaveLength(MISSION_IDS.length - 1);
    expect(nextMission([])).toBe('flip');
  });

  it('follows unlocks: done, next, open, locked', () => {
    const s = statuses(['flip', 'coin']);
    expect(s.flip).toBe('done');
    expect(s.interference).toBe('next');
    expect(s.bell).toBe('open');
    expect(s.teleport).toBe('locked');
    expect(after('coin', ['flip', 'coin'])).toBe('interference');
    expect(after('interference', ['flip', 'coin', 'interference'])).toBe('bell');
  });

  it('ends with nothing next once every mission is done', () => {
    expect(nextMission([...MISSION_IDS])).toBeNull();
    expect(after('chip', [...MISSION_IDS])).toBeNull();
    expect(Object.values(statuses([...MISSION_IDS])).every((s) => s === 'done')).toBe(true);
  });

  it('wraps back to an earlier unfinished mission after the last one in order', () => {
    const done = MISSION_IDS.filter((id) => id !== 'kickback' && id !== 'grover');
    expect(after('chip', [...done])).toBe('kickback');
  });
});

describe('edit guard', () => {
  const at = (gate: 'h' | 'x' | 'y' | 'cx', qubits: number[], col: number) => ({ gate, qubits, col });
  it('lets the mission’s own gates through and stops the rest', () => {
    const m = mission('kickback');
    const start = startCircuit(m);
    expect(refuse(m, { ...start, ops: [...start.ops, at('h', [0], 0)] })).toBeNull();
    expect(refuse(m, { ...start, ops: [...start.ops, at('x', [0], 2)] })).toEqual({ kind: 'gate', gate: 'x' });
    expect(refuse(m, { ...start, ops: start.ops.slice(1) })).toEqual({ kind: 'start' });
    expect(refuse(m, { qubits: 3, ops: start.ops })).toEqual({ kind: 'qubits' });
  });
});
