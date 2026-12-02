import { describe, expect, it } from 'vitest';
import { validate } from '../../quantum/circuit';
import { fromQasm, toQasm } from '../../quantum/qasm';
import { decode, encode } from '../../quantum/share';
import { run } from '../../quantum/simulate';
import { commit, redo, start, undo } from './history';
import { LIBRARY_BY_ID } from '../../quantum/library';
import { chain, fmtAngle, measured, PRESET, PRESET_ITEM, PRESETS, same } from './presets';

describe('presets', () => {
  it('are library circuits', () => {
    for (const p of PRESETS) expect(same(PRESET[p], LIBRARY_BY_ID[PRESET_ITEM[p]].circuit)).toBe(true);
  });

  it('are valid circuits that survive the share link and QASM', () => {
    for (const p of [...PRESETS.map((k) => PRESET[k]), chain(8)]) {
      expect(validate(p)).toBeNull();
      expect(decode(encode(p))).toEqual(p);
      const back = fromQasm(toQasm(measured(p)));
      expect(back.ok).toBe(true);
    }
  });
  it('do what their names say', () => {
    expect(run(PRESET.coin).probs).toEqual([expect.closeTo(0.5), expect.closeTo(0.5)]);
    const twins = run(PRESET.twins).probs;
    expect(twins[0]).toBeCloseTo(0.5);
    expect(twins[3]).toBeCloseTo(0.5);
    expect(run(PRESET.grover).probs[3]).toBeCloseTo(1);
    expect(run(PRESET.teleport).qubits[2]!.p1).toBeCloseTo(0);
  });
  it('measured adds a measurement per qubit only when there is none', () => {
    const m = measured(PRESET.twins);
    expect(m.ops.filter((o) => o.gate === 'measure')).toHaveLength(2);
    expect(measured(m)).toBe(m);
  });
});

describe('history', () => {
  const a = PRESET.coin;
  const b = PRESET.twins;
  const c = PRESET.grover;
  it('undo and redo walk the edits', () => {
    let h = commit(commit(start(a), b), c);
    h = undo(h);
    expect(h.now).toBe(b);
    h = redo(h);
    expect(h.now).toBe(c);
    expect(redo(h)).toBe(h);
    expect(undo(undo(undo(h))).now).toBe(a);
  });
  it('edits with one tag fold into one step', () => {
    let h = commit(commit(start(a), b, 'angle:0'), c, 'angle:0');
    expect(h.past).toHaveLength(1);
    h = undo(h);
    expect(h.now).toBe(a);
    expect(same(h.now, PRESET.coin)).toBe(true);
  });
});

it('angles read as fractions of pi', () => {
  expect(fmtAngle(Math.PI / 2)).toBe('π/2');
  expect(fmtAngle(-Math.PI)).toBe('−π');
  expect(fmtAngle((3 * Math.PI) / 4)).toBe('3π/4');
  expect(fmtAngle(0)).toBe('0');
  expect(fmtAngle(1.2)).toBe('1.20');
});
