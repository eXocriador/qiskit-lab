import { describe, expect, it } from 'vitest';
import { LANGS } from '../../i18n';
import { LAB as LAB_LOADER } from './i18n';
import { band, compare, pinnedLayout, share } from './logic';

const LAB = await LAB_LOADER.every();

describe('compare', () => {
  it('identical distributions overlap fully, nothing leaks', () => {
    const c = compare({ '00': 500, '11': 500 }, { '00': 250, '11': 250 });
    expect(c.overlap).toBeCloseTo(1);
    expect(c.leaked).toBe(0);
    expect(c.noiseOnly).toHaveLength(0);
    expect(c.sharp).toBe(true);
  });
  it('separates outcomes only noise produced', () => {
    const c = compare({ '00': 50, '11': 50 }, { '00': 45, '11': 45, '01': 6, '10': 4 });
    expect(c.ideal.map((r) => r.key)).toEqual(['00', '11']);
    expect(c.noiseOnly.map((r) => r.key)).toEqual(['01', '10']);
    expect(c.leaked).toBeCloseTo(0.1);
    expect(c.overlap).toBeCloseTo(0.9, 5);
  });
  it('folds the long tail into rest', () => {
    const ideal: Record<string, number> = {};
    const noisy: Record<string, number> = {};
    for (let i = 0; i < 40; i++) ideal[i.toString(2).padStart(6, '0')] = 1;
    for (let i = 0; i < 64; i++) noisy[i.toString(2).padStart(6, '0')] = 1;
    const c = compare(ideal, noisy, 16);
    expect(c.ideal).toHaveLength(16);
    expect(c.noiseOnly).toHaveLength(0);
    expect(c.rest.outcomes).toBe(64 - 16);
    expect(c.rest.ideal).toBeCloseTo(24 / 40);
    expect(c.sharp).toBe(false);
  });
});

it('bands', () => {
  expect(band(0.99)).toBe('clean');
  expect(band(0.95)).toBe('shifted');
  expect(band(0.8)).toBe('blurred');
  expect(band(0.3)).toBe('lost');
});

it('share keeps small values visible', () => {
  expect(share(0.004, 'en-GB')).toBe('0.4%');
  expect(share(0.123, 'en-GB')).toBe('12.3%');
});

it('lab strings exist in every language', () => {
  const keys = Object.keys(LAB.en).sort();
  for (const l of LANGS) expect(Object.keys(LAB[l]).sort()).toEqual(keys);
});

describe('pinned layout', () => {
  it('takes the head of the chain', () => {
    expect(pinnedLayout([12, 13, 14, 15], 2)).toEqual([12, 13]);
    expect(pinnedLayout([12, 13], 2)).toEqual([12, 13]);
    expect(pinnedLayout([12, 13], 3)).toBeNull();
    expect(pinnedLayout([12, 13], 0)).toBeNull();
  });
});
