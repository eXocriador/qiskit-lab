import { paths, type Device, type DeviceRow, type QubitCal } from './api';

export type QubitMetric = 'readout_error' | 't1_us' | 't2_us' | 'sx_error';
export const QUBIT_METRICS: readonly QubitMetric[] = ['readout_error', 't1_us', 't2_us', 'sx_error'];
export const DAYS = [30, 90, 365] as const;
/** The range the device page opens with, also fetched before it. */
export const FIRST_DAYS = 90;

/** Best first: health score, then the lower two-qubit error. */
export const byHealth = (a: DeviceRow, b: DeviceRow) =>
  (b.health?.score ?? 0) - (a.health?.score ?? 0) || (a.summary.two_q_error ?? 1) - (b.summary.two_q_error ?? 1);

/** What a view needs before it draws. The device page also reads the list for the chip's health score. */
export const needs = (device: string | null) =>
  device ? [paths.device(device), paths.summary(device, FIRST_DAYS), paths.devices()] : [paths.devices()];
export const LOWER_IS_BETTER: Record<QubitMetric | 'error', boolean> = {
  readout_error: true,
  sx_error: true,
  error: true,
  t1_us: false,
  t2_us: false,
};
export const UNUSABLE = 0.5;

export function quantile(sorted: readonly number[], p: number): number {
  if (sorted.length === 0) return NaN;
  const i = (sorted.length - 1) * p;
  const lo = Math.floor(i);
  const hi = Math.ceil(i);
  return sorted[lo]! + (sorted[hi]! - sorted[lo]!) * (i - lo);
}

/**
 * Maps a value to 0 (best) … 1 (worst) between the device's own 5th and 95th percentiles, so one
 * dead qubit does not wash out the rest. Errors are compared on a log axis, coherence times linearly.
 */
export function heatScale(values: readonly (number | null)[], lowerIsBetter: boolean) {
  const log = lowerIsBetter;
  const f = (v: number) => (log ? Math.log10(Math.max(v, 1e-6)) : v);
  const xs = values.filter((v): v is number => v !== null && Number.isFinite(v) && (!log || v < UNUSABLE)).map(f);
  xs.sort((a, b) => a - b);
  const lo = quantile(xs, 0.05);
  const hi = quantile(xs, 0.95);
  const span = hi - lo || 1;
  const scale = (v: number | null): number | null => {
    if (v === null || !Number.isFinite(v)) return null;
    if (log && v >= UNUSABLE) return 1;
    const t = Math.min(1, Math.max(0, (f(v) - lo) / span));
    return lowerIsBetter ? t : 1 - t;
  };
  const unf = (x: number) => (log ? 10 ** x : x);
  return { scale, lo: unf(lo), hi: unf(hi) };
}

/** Map colour: lit in the signal colour at 0 (best), fading to the neutral chip surface at 1 (worst). */
export function heatColor(t: number | null): string {
  if (t === null) return 'transparent';
  return `color-mix(in oklab, var(--map-hi) ${Math.round(100 * (1 - t) ** 1.3)}%, var(--map-lo))`;
}

/** The best qubits glow; the rest stay flat so the glow still means something. */
export const GLOW_BELOW = 0.25;

export function fmtError(p: number | null, locale: string): string {
  if (p === null || !Number.isFinite(p)) return '—';
  if (p >= 1) return '100%';
  return `${(p * 100).toLocaleString(locale, { maximumSignificantDigits: 2 })}%`;
}

export function fmtUs(v: number | null, locale: string): string {
  if (v === null || !Number.isFinite(v)) return '—';
  return `${Math.round(v).toLocaleString(locale)} µs`;
}

export function fmtMetric(metric: QubitMetric | 'error', v: number | null, locale: string): string {
  return metric === 't1_us' || metric === 't2_us' ? fmtUs(v, locale) : fmtError(v, locale);
}

export function fmtDate(iso: string, locale: string, withTime = true): string {
  return new Intl.DateTimeFormat(locale, withTime ? { dateStyle: 'medium', timeStyle: 'short' } : { dateStyle: 'medium' }).format(
    new Date(iso),
  );
}

export function edgeKey(a: number, b: number): string {
  return a < b ? `${a}-${b}` : `${b}-${a}`;
}

export function chainEdges(qubits: readonly number[]): Set<string> {
  const s = new Set<string>();
  for (let i = 1; i < qubits.length; i++) s.add(edgeKey(qubits[i - 1]!, qubits[i]!));
  return s;
}

export function maxChain(device: Device): number {
  return Math.max(2, Math.min(64, device.qubits.filter((q: QubitCal) => q.operational).length));
}

export function edgeUsable(e: { operational: boolean; error: number | null }): boolean {
  return e.operational && e.error !== null && e.error < UNUSABLE;
}

/** An error rate as "1 in N", N to two significant digits. */
export function oneIn(p: number | null, locale: string): string | null {
  if (p === null || !Number.isFinite(p) || p <= 0 || p >= 0.5) return null;
  const n = 1 / p;
  const mag = 10 ** Math.max(0, Math.floor(Math.log10(n)) - 1);
  return (Math.round(n / mag) * mag).toLocaleString(locale);
}
