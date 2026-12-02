import { describe, expect, it } from 'vitest';
import { MAX_QUBITS, validate } from './circuit';
import { bitsFor, drawNumber, LIBRARY, LIBRARY_BY_ID, LIBRARY_GROUPS, LIBRARY_IDS, MAX_RANDOM, outcomes, randomCircuit, type LibraryId } from './library';
import { LIBRARY_TEXT as LIBRARY_TEXT_LOADER } from './library.i18n';
import { decode, encode } from './share';

const LIBRARY_TEXT = await LIBRARY_TEXT_LOADER.every();

/** What each item's `look` text promises, as odds per reading. */
const CLAIM: Record<LibraryId, Record<string, number>> = {
  superposition: { 0: 0.5, 1: 0.5 },
  interference: { 0: 1 },
  bell: { '00': 0.5, '11': 0.5 },
  ghz: { '000': 0.5, '111': 0.5 },
  w: { '001': 1 / 3, '010': 1 / 3, '100': 1 / 3 },
  superdense: { '11': 1 },
  teleport: { '000': 0.25, '001': 0.25, '010': 0.25, '011': 0.25 },
  deutsch: { 1: 1 },
  dj: { 100: 0.25, 101: 0.25, 110: 0.25, 111: 0.25 },
  bv: { 101: 1 },
  grover2: { 11: 1 },
  grover3: { 101: 0.95 },
  qft: { '000': 0.5, 100: 0.5 },
  phase: { '01': 1 },
  swaptest: { 0: 0.75, 1: 0.25 },
  random: { 0: 0.5, 1: 0.5 },
};

describe('library', () => {
  it('lists every id once, in a known group', () => {
    expect(LIBRARY.map((i) => i.id)).toEqual([...LIBRARY_IDS]);
    for (const i of LIBRARY) expect(LIBRARY_GROUPS).toContain(i.group);
    for (const g of LIBRARY_GROUPS) expect(LIBRARY.some((i) => i.group === g)).toBe(true);
  });

  it.each(LIBRARY.map((i) => [i.id, i] as const))('%s is valid and survives a share code', (_, item) => {
    expect(validate(item.circuit)).toBeNull();
    expect(item.circuit.qubits).toBeLessThanOrEqual(MAX_QUBITS);
    expect(decode(encode(item.circuit))).toEqual(item.circuit);
  });

  it.each(LIBRARY.map((i) => [i.id, i] as const))('%s gives the outcome its text claims', (id, item) => {
    const got = Object.fromEntries(outcomes(item.circuit).map((o) => [o.label, o.p]));
    const claim = CLAIM[id];
    const tolerance = id === 'grover3' ? 0.01 : 1e-9;
    for (const [label, p] of Object.entries(claim)) expect(Math.abs((got[label] ?? 0) - p)).toBeLessThan(tolerance);
    if (id === 'grover3') {
      for (const [label, p] of Object.entries(got)) if (label !== '101') expect(p).toBeLessThan(0.01);
    } else {
      for (const [label, p] of Object.entries(got)) if (!(label in claim)) expect(p).toBeLessThan(1e-9);
    }
  });

  it('superdense coding reads 01 and 10 without the X or the Z', () => {
    const c = LIBRARY_BY_ID.superdense.circuit;
    const top = (gate: string) => {
      const o = outcomes({ ...c, ops: c.ops.filter((op) => op.gate !== gate) });
      return o.find((r) => r.p > 0.999)?.label;
    };
    expect(new Set([top('x'), top('z')])).toEqual(new Set(['01', '10']));
  });

  it('has every text in every language', () => {
    const keys = Object.keys(LIBRARY_TEXT.en);
    for (const i of LIBRARY) for (const f of ['name', 'what', 'look', 'idea', 'used']) expect(keys).toContain(`${i.id}.${f}`);
    for (const dict of Object.values(LIBRARY_TEXT)) {
      expect(Object.keys(dict).sort()).toEqual([...keys].sort());
      for (const v of Object.values(dict)) expect(v.trim()).not.toBe('');
    }
  });
});

describe('random numbers', () => {
  const seeds = (start: number) => {
    let s = start;
    return () => s++;
  };

  it('needs one qubit per bit of the range', () => {
    expect([2, 3, 4, 5, 6, 100, 256].map(bitsFor)).toEqual([1, 2, 2, 3, 3, 7, 8]);
    expect(randomCircuit(bitsFor(MAX_RANDOM)).qubits).toBe(8);
    expect(validate(randomCircuit(8))).toBeNull();
  });

  it('draws every number from 1 to n with equal odds', () => {
    const n = 6;
    const seed = seeds(1);
    const counts = new Array<number>(n + 1).fill(0);
    const draws = 6000;
    for (let k = 0; k < draws; k++) {
      const d = drawNumber(n, seed);
      expect(d.value).toBeGreaterThanOrEqual(1);
      expect(d.value).toBeLessThanOrEqual(n);
      expect(parseInt(d.readings.at(-1)!, 2)).toBe(d.value - 1);
      for (const r of d.readings.slice(0, -1)) expect(parseInt(r, 2)).toBeGreaterThanOrEqual(n);
      counts[d.value]!++;
    }
    for (let v = 1; v <= n; v++) expect(Math.abs(counts[v]! / draws - 1 / n)).toBeLessThan(0.02);
  });

  it('keeps 256 in range on eight qubits', () => {
    const seed = seeds(7);
    for (let k = 0; k < 200; k++) {
      const d = drawNumber(256, seed);
      expect(d.readings).toHaveLength(1);
      expect(d.readings[0]).toHaveLength(8);
      expect(d.value).toBeGreaterThanOrEqual(1);
      expect(d.value).toBeLessThanOrEqual(256);
    }
  });
});
