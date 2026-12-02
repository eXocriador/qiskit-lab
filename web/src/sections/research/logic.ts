/** Pure data shaping for the page: no React, no fetch — what the tests cover. */
import type { Run, Source } from '../../api';

export const SOURCES: Source[] = ['random', 'ideal', 'ibm'];
/** Chemical accuracy, mHa (1 kcal/mol). */
export const CHEM_ACCURACY = 1.6;

export type MethodKey = 'hf' | 'ccsd' | Source;

export interface Row {
  key: MethodKey;
  /** Signed error vs exact, mHa; null when this source has no run yet. */
  error: number | null;
  run?: Run;
}

/** Bond lengths present in the data, ascending, rounded to 2 decimals. */
export function bonds(runs: Run[]): number[] {
  return [...new Set(runs.map((r) => round2(r.args.bond)))].sort((a, b) => a - b);
}

export function round2(x: number): number {
  return Math.round(x * 100) / 100;
}

/** Newest run per source at the given bond (ids sort by timestamp). */
export function latestBySource(runs: Run[], bond: number): Partial<Record<Source, Run>> {
  const out: Partial<Record<Source, Run>> = {};
  for (const r of [...runs].sort((a, b) => b.id.localeCompare(a.id))) {
    if (round2(r.args.bond) === bond && !out[r.source]) out[r.source] = r;
  }
  return out;
}

/** Rows of the error chart: classical baselines first, then SQD by sample source. */
export function rows(runs: Run[], bond: number): Row[] {
  const latest = latestBySource(runs, bond);
  const any = SOURCES.map((s) => latest[s]).find((r) => r !== undefined);
  return [
    { key: 'hf', error: any?.error_mha.hf ?? null },
    { key: 'ccsd', error: any?.error_mha.ccsd ?? null },
    ...SOURCES.map((s) => ({ key: s, error: latest[s]?.error_mha.sqd ?? null, run: latest[s] })),
  ];
}

/** Errors under this are drawn at the floor and labelled "< floor". */
export const LOG_FLOOR = 0.1;

/** Log10 scale for absolute errors: value → [0, 1]. */
export function logScale(min: number, max: number) {
  const lo = Math.log10(min);
  const hi = Math.log10(max);
  return (v: number) => (Math.log10(Math.max(v, min)) - lo) / (hi - lo);
}

/** Powers of ten covering [min, max]. */
export function decades(min: number, max: number): number[] {
  const out: number[] = [];
  for (let e = Math.floor(Math.log10(min)); e <= Math.ceil(Math.log10(max)); e++) out.push(10 ** e);
  return out;
}

/** Chart domain for the absolute errors: whole decades, always including chemical accuracy. */
export function errorDomain(values: number[]): [number, number] {
  const abs = values.map(Math.abs).filter((v) => v > 0);
  const hi = Math.max(CHEM_ACCURACY * 10, ...abs);
  return [LOG_FLOOR, 10 ** Math.ceil(Math.log10(hi))];
}

/** Error, mHa, per SQD iteration. */
export function convergence(run: Run): number[] {
  const exact = run.energy.exact;
  if (exact === null || !run.sqd_history) return [];
  return run.sqd_history.map((e) => (e - exact) * 1000);
}

export function fmtMha(v: number): string {
  const a = Math.abs(v);
  if (a < LOG_FLOOR) return `< ${LOG_FLOOR}`;
  const s = a >= 100 ? a.toFixed(0) : a >= 10 ? a.toFixed(1) : a.toFixed(2);
  return s.includes('.') ? s.replace(/0+$/, '').replace(/\.$/, '') : s;
}

export function fmtInt(n: number, locale: string): string {
  return n.toLocaleString(locale);
}

export function pct(part: number, whole: number): string {
  const p = (100 * part) / whole;
  return p >= 10 ? p.toFixed(0) : p >= 1 ? p.toFixed(1) : p.toFixed(2);
}

/** "20261016T170718Z-ideal" → Date. */
export function runDate(id: string): Date {
  const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z/.exec(id);
  if (!m) return new Date(NaN);
  const [, y, mo, d, h, mi, s] = m.map(Number) as number[];
  return new Date(Date.UTC(y!, mo! - 1, d!, h!, mi!, s!));
}

/** Histogram bars for a counts dict: most frequent first, at most `limit`, rest folded. */
export function topCounts(counts: Record<string, number>, limit = 12): { key: string; n: number }[] {
  const all = Object.entries(counts)
    .map(([key, n]) => ({ key, n }))
    .sort((a, b) => b.n - a.n || a.key.localeCompare(b.key));
  if (all.length <= limit) return all;
  const rest = all.slice(limit - 1).reduce((s, x) => s + x.n, 0);
  return [...all.slice(0, limit - 1), { key: '…', n: rest }];
}

export type Takeaway = 'take_ccsdBest' | 'take_ccsdBroken' | 'take_quantumBetter' | 'take_noiseBetter';

/** What the numbers at one bond length say — computed, so new runs cannot leave stale prose. */
export function takeaways(rs: Row[]): Takeaway[] {
  const err = (k: MethodKey) => rs.find((r) => r.key === k)?.error ?? null;
  const ccsd = err('ccsd');
  const sqd = SOURCES.map(err).filter((e): e is number => e !== null);
  const out: Takeaway[] = [];
  if (ccsd !== null && ccsd < 0) out.push('take_ccsdBroken');
  else if (ccsd !== null && sqd.length && Math.abs(ccsd) <= Math.min(...sqd.map(Math.abs))) out.push('take_ccsdBest');
  const ideal = err('ideal');
  const random = err('random');
  if (ideal !== null && random !== null) out.push(Math.abs(ideal) < Math.abs(random) ? 'take_quantumBetter' : 'take_noiseBetter');
  return out;
}
