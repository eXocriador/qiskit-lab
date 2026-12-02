import type { DeviceRow, ResultBrief, Run } from './api';

export interface Point {
  x: number;
  label: string;
  predicted: number;
  measured: number | null;
  /** Single circuits behind a point that averages several seeds. */
  spread?: { predicted: number; measured: number | null }[];
}

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

/** Bell is the 2-qubit GHZ state, so it opens the GHZ line. */
export function ghzSeries(results: ResultBrief[]): Point[] {
  return results
    .filter((r) => r.family === 'bell' || r.family === 'ghz')
    .map((r) => ({ x: r.width, label: r.family === 'bell' ? 'Bell' : String(r.width), predicted: r.predicted, measured: r.measured }))
    .sort((a, b) => a.x - b.x);
}

/** Mirror circuits grouped by depth; each point is the mean over seeds. */
export function mirrorSeries(results: ResultBrief[]): Point[] {
  const by = new Map<number, ResultBrief[]>();
  for (const r of results) {
    if (r.family !== 'mirror' || r.depth === null) continue;
    by.set(r.depth, [...(by.get(r.depth) ?? []), r]);
  }
  return [...by.entries()]
    .sort(([a], [b]) => a - b)
    .map(([depth, rs]) => {
      const ms = rs.map((r) => r.measured).filter((m): m is number => m !== null);
      return {
        x: depth,
        label: String(depth),
        predicted: mean(rs.map((r) => r.predicted)),
        measured: ms.length ? mean(ms) : null,
        spread: rs.map((r) => ({ predicted: r.predicted, measured: r.measured })),
      };
    });
}

/** Mean of measured − predicted over a family in one run; null when nothing was measured. */
export function gap(results: ResultBrief[], family: 'bell' | 'ghz' | 'mirror'): number | null {
  const ds = results.filter((r) => r.family === family && r.measured !== null).map((r) => r.measured! - r.predicted);
  return ds.length ? mean(ds) : null;
}

export interface HistoryPoint {
  at: string;
  source: Run['source'];
  gap: number;
  id: number;
}

/** Oldest first, for a time axis. */
export function history(runs: Run[], family: 'bell' | 'ghz' | 'mirror'): HistoryPoint[] {
  const out: HistoryPoint[] = [];
  for (const r of [...runs].reverse()) {
    const g = gap(r.results, family);
    if (g !== null) out.push({ at: r.created_at, source: r.source, gap: g, id: r.id });
  }
  return out;
}

/** The device to open first: the one with a QPU run, else the latest run. */
export function pickDevice(rows: DeviceRow[]): string | null {
  if (!rows.length) return null;
  const sorted = [...rows].sort((a, b) => b.ibm_runs - a.ibm_runs || Date.parse(b.last_run_at) - Date.parse(a.last_run_at));
  return sorted[0]!.device;
}

export const pct = (v: number) => `${(v * 100).toFixed(1)}%`;

export function pp(v: number, unit: string): string {
  const s = Math.abs(v * 100).toFixed(1);
  const sign = s === '0.0' ? '' : v > 0 ? '+' : '−';
  return `${sign}${s} ${unit}`;
}

/** Whole percents unless a tick needs the decimal (97.5%). */
export function tickPct(v: number, ticks: number[]): string {
  const digits = ticks.some((x) => Math.abs(x * 100 - Math.round(x * 100)) > 1e-6) ? 1 : 0;
  return `${(v * 100).toFixed(digits)}%`;
}

export function fmtDate(iso: string, locale: string, time = true): string {
  const d = new Date(iso);
  return d.toLocaleString(locale, time ? { dateStyle: 'medium', timeStyle: 'short' } : { dateStyle: 'medium' });
}

export function niceTicks(lo: number, hi: number, count = 4): number[] {
  if (lo === hi) return [lo];
  const step0 = (hi - lo) / count;
  const mag = 10 ** Math.floor(Math.log10(step0));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= step0) ?? step0;
  const out: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + step * 1e-9; v += step) out.push(+v.toPrecision(12));
  return out;
}

/** Success axis: from a rounded floor under the lowest value to 1. */
export function successDomain(points: Point[]): [number, number] {
  const vs = points.flatMap((p) => [p.predicted, p.measured, ...(p.spread ?? []).flatMap((s) => [s.predicted, s.measured])]);
  const lo = Math.min(...vs.filter((v): v is number => v !== null && v !== undefined));
  if (!Number.isFinite(lo)) return [0, 1];
  return [Math.max(0, Math.floor((lo - 0.02) * 20) / 20), 1];
}

/** Mean of |measured − predicted| over the circuits that have a measurement. */
export function meanMiss(results: ResultBrief[]): { miss: number; n: number } | null {
  const gaps = results.flatMap((r) => (r.measured === null ? [] : [Math.abs(r.measured - r.predicted)]));
  return gaps.length ? { miss: gaps.reduce((a, b) => a + b, 0) / gaps.length, n: gaps.length } : null;
}
