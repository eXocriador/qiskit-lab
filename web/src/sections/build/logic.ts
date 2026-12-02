/** Real-chip run shaping: ideal-vs-noisy comparison. No React, no fetch. */

export type Counts = Record<string, number>;

/** Mirrors app/lab/sim.py MAX_QUBITS, for links into the lab that must fit before the catalog loads. */
export const LAB_MAX_QUBITS = 10;

/** The part of a pinned chain this circuit takes: its first k qubits, or none if the chain is shorter. */
export function pinnedLayout(chain: readonly number[], qubits: number): number[] | null {
  return qubits >= 1 && qubits <= chain.length ? chain.slice(0, qubits) : null;
}

export interface Row {
  key: string;
  ideal: number;
  noisy: number;
}

export interface Comparison {
  /** Outcomes the ideal run gave, by its frequency; then outcomes only noise produced. */
  ideal: Row[];
  noiseOnly: Row[];
  /** Outcomes beyond the shown rows, as shares of shots. */
  rest: { outcomes: number; ideal: number; noisy: number };
  /** Bhattacharyya overlap squared (Hellinger fidelity), 0…1. */
  overlap: number;
  /** Share of noisy shots on outcomes the ideal run never gave. */
  leaked: number;
  /** The ideal run has few enough outcomes for "never gave" to mean something. */
  sharp: boolean;
}

const total = (c: Counts) => Object.values(c).reduce((a, b) => a + b, 0) || 1;

export function compare(ideal: Counts, noisy: Counts, limit = 16): Comparison {
  const ti = total(ideal);
  const tn = total(noisy);
  const keys = new Set([...Object.keys(ideal), ...Object.keys(noisy)]);
  let bc = 0;
  let leaked = 0;
  const all: Row[] = [];
  for (const key of keys) {
    const i = (ideal[key] ?? 0) / ti;
    const n = (noisy[key] ?? 0) / tn;
    bc += Math.sqrt(i * n);
    if (i === 0) leaked += n;
    all.push({ key, ideal: i, noisy: n });
  }
  const byWeight = (a: Row, b: Row) => b.ideal - a.ideal || b.noisy - a.noisy || a.key.localeCompare(b.key);
  const idealRows = all.filter((r) => r.ideal > 0).sort(byWeight);
  const noiseRows = all.filter((r) => r.ideal === 0).sort(byWeight);
  const shownIdeal = idealRows.slice(0, limit);
  const shownNoise = noiseRows.slice(0, Math.max(0, Math.min(limit - shownIdeal.length, 8)));
  const hidden = [...idealRows.slice(shownIdeal.length), ...noiseRows.slice(shownNoise.length)];
  return {
    ideal: shownIdeal,
    noiseOnly: shownNoise,
    rest: {
      outcomes: hidden.length,
      ideal: hidden.reduce((a, r) => a + r.ideal, 0),
      noisy: hidden.reduce((a, r) => a + r.noisy, 0),
    },
    overlap: Math.min(1, bc * bc),
    leaked,
    sharp: idealRows.length <= 16,
  };
}

export type Band = 'clean' | 'shifted' | 'blurred' | 'lost';

/** Judged on the value as shown (one decimal of a percent), so "98%" never reads as "shifted". */
export function band(overlap: number): Band {
  overlap = Math.round(overlap * 1000) / 1000;
  if (overlap >= 0.98) return 'clean';
  if (overlap >= 0.9) return 'shifted';
  if (overlap >= 0.7) return 'blurred';
  return 'lost';
}

export function share(x: number, locale: string): string {
  return new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: x > 0 && x < 0.01 ? 2 : 1 }).format(x);
}
