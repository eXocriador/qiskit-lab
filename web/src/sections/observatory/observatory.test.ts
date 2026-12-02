import { describe, expect, it } from 'vitest';
import { OBS_DICTS as OBS_DICTS_LOADER } from './i18n';
import { chipLayout } from './layout';
import { chainEdges, edgeKey, fmtError, heatScale } from './logic';

const OBS_DICTS = await OBS_DICTS_LOADER.every();

/** Heron r2 topology: rows of 16, four bridges between rows, bridge columns alternate 3,7,11,15 / 1,5,9,13. */
function heron(rows: number): { n: number; edges: [number, number][] } {
  const edges: [number, number][] = [];
  let q = 0;
  const rowStart: number[] = [];
  const bridgeStart: number[] = [];
  for (let r = 0; r < rows; r++) {
    rowStart.push(q);
    for (let i = 0; i < 15; i++) edges.push([q + i, q + i + 1]);
    q += 16;
    if (r < rows - 1) {
      bridgeStart.push(q);
      q += 4;
    }
  }
  for (let r = 0; r < rows - 1; r++) {
    const cols = r % 2 === 0 ? [3, 7, 11, 15] : [1, 5, 9, 13];
    cols.forEach((c, k) => {
      edges.push([rowStart[r]! + c, bridgeStart[r]! + k]);
      edges.push([bridgeStart[r]! + k, rowStart[r + 1]! + c]);
    });
  }
  return { n: q, edges };
}

describe('chipLayout', () => {
  it('lays out a Heron r2 chip on a 16 × 15 grid', () => {
    const { n, edges } = heron(8);
    expect(n).toBe(156);
    const l = chipLayout(n, edges)!;
    expect(l).not.toBeNull();
    expect([l.width, l.height]).toEqual([16, 15]);
    expect(l.pos[0]).toEqual({ x: 0, y: 0 });
    expect(l.pos[16]).toEqual({ x: 3, y: 1 });
    expect(l.pos[23]).toEqual({ x: 3, y: 2 });
    for (const [a, b] of edges) {
      const pa = l.pos[a]!;
      const pb = l.pos[b]!;
      expect(Math.abs(pa.x - pb.x) + Math.abs(pa.y - pb.y)).toBe(1);
    }
    expect(new Set(l.pos.map((p) => `${p.x},${p.y}`)).size).toBe(n);
  });

  it('accepts edges in both directions and refuses a non heavy-hex graph', () => {
    const { n, edges } = heron(3);
    expect(chipLayout(n, [...edges, ...edges.map(([a, b]) => [b, a] as [number, number])])).not.toBeNull();
    expect(chipLayout(4, [[0, 2], [1, 3]])).toBeNull();
    expect(chipLayout(6, [[0, 1], [1, 2], [3, 4], [4, 5]])).toBeNull();
  });
});

describe('scales and formats', () => {
  it('maps errors to 0 = best, 1 = worst, broken at 1', () => {
    const values = [0.001, 0.002, 0.004, 0.008, 0.016, 0.9];
    const { scale } = heatScale(values, true);
    expect(scale(0.001)).toBe(0);
    expect(scale(0.016)).toBe(1);
    expect(scale(0.9)).toBe(1);
    expect(scale(0.004)! > scale(0.002)!).toBe(true);
    expect(scale(null)).toBeNull();
  });

  it('maps coherence times the other way round', () => {
    const { scale } = heatScale([100, 200, 300, 400], false);
    expect(scale(400)).toBe(0);
    expect(scale(100)).toBe(1);
  });

  it('formats errors as percent', () => {
    expect(fmtError(0.0016388, 'en-GB')).toBe('0.16%');
    expect(fmtError(1, 'en-GB')).toBe('100%');
    expect(fmtError(null, 'en-GB')).toBe('—');
  });

  it('keys edges without direction', () => {
    expect(edgeKey(5, 3)).toBe('3-5');
    expect([...chainEdges([1, 2, 7])]).toEqual(['1-2', '2-7']);
  });
});

describe('i18n', () => {
  it('has every key in every language', () => {
    const keys = Object.keys(OBS_DICTS.en).sort();
    for (const d of Object.values(OBS_DICTS)) {
      expect(Object.keys(d).sort()).toEqual(keys);
      for (const [k, v] of Object.entries(d)) expect(typeof v, k).toBe(typeof OBS_DICTS.en[k as keyof typeof OBS_DICTS.en]);
    }
  });
});
