import type { Circuit } from '../../quantum/circuit';

export interface History {
  past: Circuit[];
  now: Circuit;
  future: Circuit[];
  /** Edits sharing a tag (an angle being dragged, QASM being typed) fold into one undo step. */
  tag: string | null;
}

const LIMIT = 100;

export const start = (now: Circuit): History => ({ past: [], now, future: [], tag: null });

export function commit(h: History, now: Circuit, tag: string | null = null): History {
  if (now === h.now) return h;
  if (tag !== null && tag === h.tag) return { ...h, now, future: [] };
  return { past: [...h.past, h.now].slice(-LIMIT), now, future: [], tag };
}

export function undo(h: History): History {
  const prev = h.past[h.past.length - 1];
  return prev ? { past: h.past.slice(0, -1), now: prev, future: [h.now, ...h.future], tag: null } : h;
}

export function redo(h: History): History {
  const [next, ...rest] = h.future;
  return next ? { past: [...h.past, h.now], now: next, future: rest, tag: null } : h;
}
