/**
 * Grid positions of a heavy-hex chip from its coupling map alone: rows are runs of consecutively
 * numbered linked qubits, every other qubit is a bridge between two rows. Anything else → null.
 */
export interface Point {
  x: number;
  y: number;
}

export interface ChipLayout {
  pos: Point[];
  width: number;
  height: number;
}

export function chipLayout(n: number, edges: readonly (readonly [number, number])[]): ChipLayout | null {
  if (n < 3) return null;
  const adj = Array.from({ length: n }, () => new Set<number>());
  for (const [a, b] of edges) {
    if (a < 0 || b < 0 || a >= n || b >= n || a === b) continue;
    adj[a]!.add(b);
    adj[b]!.add(a);
  }
  const rowOf = new Array<number>(n).fill(-1);
  const starts: number[] = [];
  const bridges: number[] = [];
  let q = 0;
  while (q < n) {
    let end = q;
    while (end + 1 < n && adj[end]!.has(end + 1)) end++;
    if (end - q >= 2) {
      for (let i = q; i <= end; i++) rowOf[i] = starts.length;
      starts.push(q);
    } else {
      for (let i = q; i <= end; i++) bridges.push(i);
    }
    q = end + 1;
  }
  if (starts.length === 0) return null;

  const offset = new Array<number | null>(starts.length).fill(null);
  offset[0] = 0;
  const links = bridges.map((b) => [b, ...[...adj[b]!].filter((v) => rowOf[v]! >= 0).sort((x, y) => x - y)] as const);
  if (links.some((l) => l.length !== 3 || rowOf[l[2]!]! !== rowOf[l[1]!]! + 1)) return null;
  const xOf = (v: number) => offset[rowOf[v]!]! + (v - starts[rowOf[v]!]!);
  for (let changed = true; changed; ) {
    changed = false;
    for (const [, u, l] of links) {
      const rl = rowOf[l!]!;
      if (offset[rowOf[u!]!] != null && offset[rl] == null) {
        offset[rl] = xOf(u!) - (l! - starts[rl]!);
        changed = true;
      }
    }
  }
  if (offset.some((o) => o == null)) return null;

  const pos = new Array<Point>(n);
  for (let i = 0; i < n; i++) {
    const r = rowOf[i]!;
    if (r >= 0) pos[i] = { x: offset[r]! + (i - starts[r]!), y: 2 * r };
  }
  for (const [b, u] of links) pos[b] = { x: xOf(u!), y: 2 * rowOf[u!]! + 1 };
  const minX = Math.min(...pos.map((p) => p.x));
  for (const p of pos) p.x -= minX;
  return {
    pos,
    width: Math.max(...pos.map((p) => p.x)) + 1,
    height: Math.max(...pos.map((p) => p.y)) + 1,
  };
}
