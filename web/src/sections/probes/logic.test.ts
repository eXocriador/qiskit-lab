import { describe, expect, it } from 'vitest';
import type { ResultBrief, Run } from './api';
import { PROBE_DICTS as PROBE_DICTS_LOADER } from './i18n';
import { gap, ghzSeries, history, meanMiss, mirrorSeries, pickDevice, pp, successDomain, tickPct } from './logic';

const PROBE_DICTS = await PROBE_DICTS_LOADER.every();

const r = (o: Partial<ResultBrief>): ResultBrief => ({
  name: 'x', family: 'ghz', width: 3, depth: null, seed: null, predicted: 0.9, measured: 0.8, ...o,
});

const run = (id: number, at: string, source: Run['source'], results: ResultBrief[]): Run => ({
  id, device: 'ibm_fez', snapshot_id: 1, calibrated_at: at, calibration_source: 'fake', source, status: 'done',
  job_id: null, shots: 1000, seconds_estimated: 9, seconds_used: null, created_at: at, finished_at: at, results,
});

describe('probe logic', () => {
  it('puts Bell first on the GHZ line', () => {
    const s = ghzSeries([r({ name: 'ghz-5', width: 5 }), r({ name: 'bell', family: 'bell', width: 2 }), r({ family: 'mirror', depth: 1 })]);
    expect(s.map((p) => p.label)).toEqual(['Bell', '5']);
  });

  it('averages mirror seeds per depth', () => {
    const s = mirrorSeries([
      r({ family: 'mirror', depth: 2, seed: 1, predicted: 0.9, measured: 0.8 }),
      r({ family: 'mirror', depth: 2, seed: 2, predicted: 0.7, measured: null }),
      r({ family: 'mirror', depth: 1, seed: 1, predicted: 1, measured: 1 }),
    ]);
    expect(s.map((p) => p.x)).toEqual([1, 2]);
    expect(s[1]!.predicted).toBeCloseTo(0.8);
    expect(s[1]!.measured).toBeCloseTo(0.8);
    expect(s[1]!.spread).toHaveLength(2);
  });

  it('measures the gap and its history oldest first', () => {
    expect(gap([r({ predicted: 0.9, measured: 0.8 }), r({ predicted: 0.9, measured: 0.9 })], 'ghz')).toBeCloseTo(-0.05);
    expect(gap([r({ measured: null })], 'ghz')).toBeNull();
    const h = history([run(2, '2026-11-02T00:00:00Z', 'ibm', [r({})]), run(1, '2026-11-01T00:00:00Z', 'simulated', [r({})])], 'ghz');
    expect(h.map((p) => p.id)).toEqual([1, 2]);
  });

  it('opens the device with a processor run first', () => {
    expect(pickDevice([])).toBeNull();
    expect(
      pickDevice([
        { device: 'a', runs: 3, last_run_at: '2026-11-03T00:00:00Z', ibm_runs: 0 },
        { device: 'b', runs: 1, last_run_at: '2026-11-01T00:00:00Z', ibm_runs: 1 },
      ]),
    ).toBe('b');
  });

  it('formats percentage points with a real minus', () => {
    expect(pp(-0.0321, 'pp')).toBe('−3.2 pp');
    expect(pp(0.01, 'pp')).toBe('+1.0 pp');
    expect(pp(-0.0002, 'pp')).toBe('0.0 pp');
  });

  it('starts the success axis under the lowest value', () => {
    expect(successDomain([{ x: 1, label: '1', predicted: 0.93, measured: 0.71 }])).toEqual([0.65, 1]);
    expect(tickPct(0.925, [0.9, 0.925, 0.95])).toBe('92.5%');
    expect(tickPct(0.9, [0.9, 0.95])).toBe('90%');
  });

  it('has every key in every language', () => {
    const keys = Object.keys(PROBE_DICTS.en).sort();
    for (const lang of ['uk', 'ru'] as const) expect(Object.keys(PROBE_DICTS[lang]).sort()).toEqual(keys);
  });
});

describe('meanMiss', () => {
  it('averages the absolute gap over measured circuits only', () => {
    const m = meanMiss([r({ predicted: 0.9, measured: 0.8 }), r({ predicted: 0.5, measured: 0.7 }), r({ measured: null })]);
    expect(m?.n).toBe(2);
    expect(m?.miss).toBeCloseTo(0.15);
    expect(meanMiss([r({ measured: null })])).toBeNull();
  });
});
