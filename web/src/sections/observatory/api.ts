/** Client of app/observatory/api.py. Responses are cached by URL for the page's life; data changes daily. */

export type Source = 'fake' | 'ibm';

export interface Summary {
  t1_us: number | null;
  t2_us: number | null;
  readout_error: number | null;
  sx_error: number | null;
  qubits_ok: number;
  two_q_error: number | null;
  edges_broken: number;
}

export interface Health {
  score: number;
  grade: string;
}

export interface DeviceRow {
  provider: string;
  name: string;
  num_qubits: number;
  processor: string | null;
  two_q_gate: string;
  source: Source;
  calibrated_at: string;
  fetched_at: string;
  snapshots: number;
  summary: Summary;
  health?: Health | null;
}

export interface DeviceList {
  devices: DeviceRow[];
  last_collect: { source: Source; finished_at: string | null; ok: boolean } | null;
}

export interface QubitCal {
  qubit: number;
  operational: boolean;
  t1_us: number | null;
  t2_us: number | null;
  frequency_ghz: number | null;
  readout_error: number | null;
  sx_error: number | null;
}

export interface EdgeCal {
  q: [number, number];
  operational: boolean;
  error: number | null;
  duration_ns: number | null;
}

export interface Device {
  name: string;
  provider: string;
  num_qubits: number;
  processor: string | null;
  two_q_gate: string;
  source: Source;
  calibrated_at: string;
  fetched_at: string;
  qubits: QubitCal[];
  edges: EdgeCal[];
}

export interface SummaryPoint extends Summary {
  calibrated_at: string;
  source: Source;
}

export interface MetricPoint {
  calibrated_at: string;
  source: Source;
  value: number | null;
}

export interface Chain {
  n: number;
  qubits: number[];
  initial_layout: number[];
  fidelity: number;
  two_q_errors: number[];
  readout_errors: number[];
}

export class ObsError extends Error {
  constructor(readonly status: number) {
    super(status === 0 ? 'network' : String(status));
    this.name = 'ObsError';
  }
}

const cache = new Map<string, Promise<unknown>>();

export function get<T>(path: string): Promise<T> {
  const hit = cache.get(path);
  if (hit) return hit as Promise<T>;
  const p = fetch(path)
    .catch(() => {
      throw new ObsError(0);
    })
    .then(async (res) => {
      if (!res.ok) throw new ObsError(res.status);
      return (await res.json()) as T;
    });
  cache.set(path, p);
  p.catch(() => cache.delete(path));
  return p;
}

const base = '/api/observatory/devices';
const dev = (name: string) => `${base}/${encodeURIComponent(name)}`;

export const paths = {
  devices: () => base,
  device: (name: string) => dev(name),
  summary: (name: string, days: number) => `${dev(name)}/summary?days=${days}`,
  qubitHistory: (name: string, metric: string, q: number, days: number) =>
    `${dev(name)}/history?metric=${metric}&qubit=${q}&days=${days}`,
  edgeHistory: (name: string, metric: string, a: number, b: number, days: number) =>
    `${dev(name)}/history?metric=${metric}&edge=${a}-${b}&days=${days}`,
  chain: (name: string, n: number) => `${dev(name)}/chain?n=${n}`,
};
