import { useCallback, useEffect, useState } from 'react';
import { MISSION_IDS, mission, type MissionId } from '../../quantum/missions';
import { decode, encode } from '../../quantum/share';
import type { Circuit } from '../../quantum/circuit';

export const KEY = 'qiskit-lab.learn.v1';

export interface Progress {
  done: MissionId[];
  /** The learner's circuit per mission, as share codes. */
  circuits: Partial<Record<MissionId, string>>;
}

export const EMPTY: Progress = { done: [], circuits: {} };

const isId = (x: unknown): x is MissionId => typeof x === 'string' && (MISSION_IDS as readonly string[]).includes(x);

/** Anything stored under the key, including garbage from an older build or a hand edit, becomes a valid Progress. */
export function parse(raw: string | null): Progress {
  if (!raw) return EMPTY;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return EMPTY;
  }
  if (!data || typeof data !== 'object') return EMPTY;
  const { done, circuits } = data as { done?: unknown; circuits?: unknown };
  const ids = Array.isArray(done) ? [...new Set(done.filter(isId))] : [];
  const kept: Progress['circuits'] = {};
  if (circuits && typeof circuits === 'object') {
    for (const [id, code] of Object.entries(circuits)) {
      if (isId(id) && typeof code === 'string' && circuitOf(id, code)) kept[id] = code;
    }
  }
  return { done: MISSION_IDS.filter((id) => ids.includes(id)), circuits: kept };
}

export function circuitOf(id: MissionId, code: string | undefined): Circuit | null {
  const c = code ? decode(code) : null;
  return c && c.qubits === mission(id).qubits ? c : null;
}

export function markDone(p: Progress, id: MissionId): Progress {
  return p.done.includes(id) ? p : { ...p, done: MISSION_IDS.filter((x) => x === id || p.done.includes(x)) };
}

export function withCircuit(p: Progress, id: MissionId, c: Circuit | null): Progress {
  const circuits = { ...p.circuits };
  if (c) circuits[id] = encode(c);
  else delete circuits[id];
  return { ...p, circuits };
}

function read(): Progress {
  try {
    return parse(localStorage.getItem(KEY));
  } catch {
    return EMPTY;
  }
}

/** Progress in this browser only; another tab's changes arrive through the storage event. */
export function useProgress() {
  const [progress, set] = useState(read);
  useEffect(() => {
    const on = (e: StorageEvent) => {
      if (e.key === KEY) set(parse(e.newValue));
    };
    addEventListener('storage', on);
    return () => removeEventListener('storage', on);
  }, []);
  const update = useCallback((f: (p: Progress) => Progress) => {
    set((p) => {
      const next = f(p);
      if (next !== p) {
        try {
          localStorage.setItem(KEY, JSON.stringify(next));
        } catch {
          /* private mode: progress lasts for this visit */
        }
      }
      return next;
    });
  }, []);
  return [progress, update] as const;
}
