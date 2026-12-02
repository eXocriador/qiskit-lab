/** Client of app/probes/api.py. Cached by URL for the page's life: probe sets arrive monthly at most. */

export type RunSource = 'simulated' | 'ibm';
export type Family = 'bell' | 'ghz' | 'mirror';

export interface ResultBrief {
  name: string;
  family: Family;
  width: number;
  depth: number | null;
  seed: number | null;
  predicted: number;
  measured: number | null;
}

export interface ResultFull extends ResultBrief {
  position: number;
  qubits: number[];
  two_q_gates: number;
  duration_us: number | null;
  expected: string[];
  counts: Record<string, number> | null;
}

export interface Run<R extends ResultBrief = ResultBrief> {
  id: number;
  device: string;
  snapshot_id: number | null;
  calibrated_at: string;
  calibration_source: 'fake' | 'ibm';
  source: RunSource;
  status: 'pending' | 'done' | 'failed';
  job_id: string | null;
  shots: number;
  seconds_estimated: number;
  seconds_used: number | null;
  created_at: string;
  finished_at: string | null;
  results: R[];
}

interface Meta {
  model: string;
  families: Family[];
}

export interface DeviceRow {
  device: string;
  runs: number;
  last_run_at: string;
  ibm_runs: number;
}

export interface Devices extends Meta {
  devices: DeviceRow[];
}

export interface Runs extends Meta {
  device: string;
  runs: Run[];
}

export interface Latest extends Meta {
  run: Run<ResultFull>;
}

export class ProbeError extends Error {
  constructor(readonly status: number) {
    super(status === 0 ? 'network' : String(status));
    this.name = 'ProbeError';
  }
}

const cache = new Map<string, Promise<unknown>>();
const done = new Map<string, unknown>();

export function load<T>(path: string): Promise<T> {
  const hit = cache.get(path);
  if (hit) return hit as Promise<T>;
  const p = fetch(path)
    .catch(() => {
      throw new ProbeError(0);
    })
    .then(async (res) => {
      if (!res.ok) throw new ProbeError(res.status);
      const v = (await res.json()) as T;
      done.set(path, v);
      return v;
    });
  cache.set(path, p);
  p.catch(() => cache.delete(path));
  return p;
}

export function peek<T>(path: string): T | undefined {
  return done.get(path) as T | undefined;
}

const dev = (name: string) => `/api/probes/devices/${encodeURIComponent(name)}`;

export const HISTORY = 20;

export const paths = {
  devices: () => '/api/probes/devices',
  runs: (name: string) => `${dev(name)}/runs?limit=${HISTORY}`,
  latest: (name: string) => `${dev(name)}/latest`,
};
