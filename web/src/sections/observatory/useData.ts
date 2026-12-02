import { useEffect, useState } from 'react';
import { get, ObsError } from './api';

const done = new Map<string, unknown>();
const inflight = new Map<string, Promise<unknown>>();

/** One request per path at a time: the entry starts Home's list before Home mounts, and Home joins it. */
export function load<T>(path: string): Promise<T> {
  let p = inflight.get(path);
  if (!p) {
    p = get<T>(path)
      .then((v) => {
        done.set(path, v);
        return v;
      })
      .finally(() => inflight.delete(path));
    inflight.set(path, p);
  }
  return p as Promise<T>;
}

export function peek<T>(path: string): T | undefined {
  return done.get(path) as T | undefined;
}

/** Data for `path`; while a new path loads the previous data stays, marked stale. */
export function useData<T>(path: string | null): { data: T | undefined; error: ObsError | null; stale: boolean; retry: () => void } {
  const [state, setState] = useState<{ path: string | null; data: T | undefined; error: ObsError | null }>(() => ({
    path,
    data: path ? peek<T>(path) : undefined,
    error: null,
  }));
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!path) return;
    const cached = peek<T>(path);
    if (cached !== undefined) {
      setState({ path, data: cached, error: null });
      return;
    }
    let live = true;
    load<T>(path)
      .then((data) => live && setState({ path, data, error: null }))
      .catch((e: unknown) => live && setState((s) => ({ ...s, path, error: e instanceof ObsError ? e : new ObsError(0) })));
    return () => {
      live = false;
    };
  }, [path, attempt]);

  return {
    data: state.data,
    error: state.path === path ? state.error : null,
    stale: state.path !== path,
    retry: () => setAttempt((a) => a + 1),
  };
}
