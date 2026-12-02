/** Same-origin API of app/main.py. Errors surface as `ApiError`, never silently. */

export type Source = 'random' | 'ideal' | 'ibm';

export interface Run {
  id: string;
  molecule: string;
  source: Source;
  args: { bond: number; basis: string; ncas: number; shots: number; max_dim: number; n_reps: number };
  qubits: number;
  fci_dim: number;
  valid_fraction: number;
  energy: { exact: number | null; hf: number; ccsd: number; sqd: number };
  error_mha: { hf: number | null; ccsd: number | null; sqd: number | null };
  subspace_dim: number;
  sqd_seconds: number;
  backend?: string;
  job_id?: string;
  usage_s?: number;
  depth?: number;
  sqd_history?: number[];
}

export interface Health {
  status: string;
  version: string;
}

export interface Counts {
  circuit: string;
  shots: number;
  counts: Record<string, number>;
}

export class ApiError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
    this.name = 'ApiError';
  }
}

async function call<T>(path: string, method: 'GET' | 'POST' = 'GET'): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, { method });
  } catch {
    throw new ApiError(0, 'network');
  }
  if (!res.ok) throw new ApiError(res.status, `${res.status} ${res.statusText}`);
  return (await res.json()) as T;
}

export const api = {
  health: () => call<Health>('/health/live'),
  results: () => call<Run[]>('/api/results'),
  result: (id: string) => call<Run>(`/api/results/${encodeURIComponent(id)}`),
  bell: (shots: number) => call<Counts>(`/run/bell?shots=${shots}`, 'POST'),
  ghz: (qubits: number, shots: number) => call<Counts>(`/run/ghz?qubits=${qubits}&shots=${shots}`, 'POST'),
};
