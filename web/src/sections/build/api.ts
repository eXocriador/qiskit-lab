import { ApiError } from '../../api';
import type { Counts } from './logic';

export interface Device {
  name: string;
  num_qubits: number;
  processor: string;
  calibrated_at: string | null;
}

export interface Limits {
  qubits: number;
  gates: number;
  shots: number;
  source: number;
}

export interface LabRun {
  device: string;
  shots: number;
  seed: number;
  qubits: number;
  ideal: Counts;
  noisy: Counts;
  transpiled: {
    depth: number;
    two_qubit: number;
    gates: number;
    duration_us: number | null;
    physical: number[];
    layout: number[];
  };
  success_estimate: number;
}

/** A refusal of the lab API: `code` from the server (`busy`, `parse`, `cost`, …) and its detail. */
export class LabError extends ApiError {
  constructor(status: number, readonly code: string, readonly detail: string) {
    super(status, detail);
  }
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, init);
  } catch {
    throw new LabError(0, 'network', 'network');
  }
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { detail?: { code?: string; detail?: string } | unknown } | null;
    const d = body?.detail;
    if (d && typeof d === 'object' && 'code' in d) {
      const { code, detail } = d as { code?: string; detail?: string };
      throw new LabError(res.status, code ?? 'error', detail ?? '');
    }
    throw new LabError(res.status, res.status === 422 ? 'invalid' : 'error', `${res.status} ${res.statusText}`);
  }
  return (await res.json()) as T;
}

export const labApi = {
  devices: () => call<{ devices: Device[]; limits: Limits }>('/api/lab/devices'),
  run: (qasm: string, device: string, shots: number, layout: number[] | null) =>
    call<LabRun>('/api/lab/run', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(layout ? { qasm, device, shots, layout } : { qasm, device, shots }),
    }),
};
