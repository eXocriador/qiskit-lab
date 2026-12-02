import { describe, expect, it } from 'vitest';
import type { Run } from '../../api';
import { LANGS } from '../../i18n';
import { DICTS as DICTS_LOADER } from './i18n';
import { bonds, convergence, decades, errorDomain, fmtMha, latestBySource, rows, runDate, takeaways, topCounts } from './logic';

const DICTS = await DICTS_LOADER.every();

function run(id: string, source: Run['source'], bond: number, sqd: number, ccsd = 3): Run {
  return {
    id,
    molecule: 'N2',
    source,
    args: { bond, basis: '6-31g', ncas: 12, shots: 1000, max_dim: 100, n_reps: 1 },
    qubits: 24,
    fci_dim: 627264,
    valid_fraction: 1,
    energy: { exact: -109, hf: -108.9, ccsd: -109 + ccsd / 1000, sqd: -109 + sqd / 1000 },
    error_mha: { hf: 100, ccsd, sqd },
    subspace_dim: 10000,
    sqd_seconds: 1,
  };
}

describe('logic', () => {
  const runs = [
    run('20261016T170641Z-random', 'random', 2.2, 80, -96),
    run('20261016T170718Z-ideal', 'ideal', 2.2, 59, -96),
    run('20261016T100000Z-ideal', 'ideal', 2.2, 70, -96), // older, must lose
    run('20261016T210332Z-random', 'random', 1.1, 11),
  ];

  it('lists bonds and picks the newest run per source', () => {
    expect(bonds(runs)).toEqual([1.1, 2.2]);
    expect(latestBySource(runs, 2.2).ideal?.error_mha.sqd).toBe(59);
  });

  it('builds rows with an empty IBM slot', () => {
    const r = rows(runs, 2.2);
    expect(r.map((x) => x.key)).toEqual(['hf', 'ccsd', 'random', 'ideal', 'ibm']);
    expect(r.find((x) => x.key === 'ibm')?.error).toBeNull();
  });

  it('derives takeaways from the numbers', () => {
    expect(takeaways(rows(runs, 2.2))).toEqual(['take_ccsdBroken', 'take_quantumBetter']);
    expect(takeaways(rows(runs, 1.1))).toEqual(['take_ccsdBest']);
  });

  it('formats and scales', () => {
    expect(fmtMha(100)).toBe('100');
    expect(fmtMha(-95.987)).toBe('96');
    expect(fmtMha(11.066)).toBe('11.1');
    expect(fmtMha(0.03)).toBe('< 0.1');
    expect(errorDomain([563, -96, 3])).toEqual([0.1, 1000]);
    expect(decades(0.1, 1000)).toEqual([0.1, 1, 10, 100, 1000]);
    expect(runDate('20261016T170718Z-ideal').toISOString()).toBe('2026-10-16T17:07:18.000Z');
  });

  it('turns history into mHa errors', () => {
    const r = { ...run('20261016T170718Z-ideal', 'ideal', 2.2, 59), sqd_history: [-108.9, -108.95] };
    expect(convergence(r).map(Math.round)).toEqual([100, 50]);
  });

  it('folds long histograms', () => {
    const counts = Object.fromEntries(Array.from({ length: 20 }, (_, i) => [String(i), 20 - i]));
    const bars = topCounts(counts, 5);
    expect(bars).toHaveLength(5);
    expect(bars[4]).toEqual({ key: '…', n: 16 + 15 + 14 + 13 + 12 + 11 + 10 + 9 + 8 + 7 + 6 + 5 + 4 + 3 + 2 + 1 });
  });
});

describe('i18n', () => {
  it('every language has every key', () => {
    const keys = Object.keys(DICTS.uk).sort();
    for (const l of LANGS) expect(Object.keys(DICTS[l]).sort()).toEqual(keys);
  });
});
