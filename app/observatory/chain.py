"""Best connected chain of N qubits for a linear circuit.

Cost of a chain = -log of its estimated success: one 2q gate per link, one sx and one
measurement per qubit, errors independent. Exact search is a longest-path problem, so it is a
beam search that grows paths at both ends; on graphs smaller than the beam it is exhaustive.
"""

import itertools
import math
from dataclasses import dataclass

from app.observatory.model import Snapshot

MAX_CHAIN = 64
BEAM = 512
UNUSABLE = 0.5


@dataclass(frozen=True)
class Chain:
    qubits: tuple[int, ...]
    cost: float
    two_q_errors: tuple[float, ...]
    readout_errors: tuple[float | None, ...]

    @property
    def fidelity(self) -> float:
        return math.exp(-self.cost)


def _nll(p: float | None) -> float | None:
    if p is None or p < 0 or p >= UNUSABLE:
        return None
    return -math.log1p(-p)


def graph(snap: Snapshot) -> tuple[dict[int, float], dict[int, dict[int, float]]]:
    """Usable qubits with their cost, and undirected links with the worse direction's cost."""
    node: dict[int, float] = {}
    for q in snap.qubits:
        if not q.operational:
            continue
        ro, sx = _nll(q.readout_error), _nll(q.sx_error if q.sx_error is not None else 0.0)
        if ro is not None and sx is not None:
            node[q.qubit] = ro + sx
    adj: dict[int, dict[int, float]] = {q: {} for q in node}
    for e in snap.edges:
        if e.gate != snap.two_q_gate or not e.operational or e.q0 not in node or e.q1 not in node or e.q0 == e.q1:
            continue
        c = _nll(e.error)
        if c is None:
            continue
        cur = adj[e.q0].get(e.q1)
        if cur is None or c > cur:
            adj[e.q0][e.q1] = c
            adj[e.q1][e.q0] = c
    return node, adj


def _canon(path: tuple[int, ...]) -> tuple[int, ...]:
    return path if path[0] <= path[-1] else path[::-1]


def best_chain(snap: Snapshot, n: int, beam: int = BEAM) -> Chain | None:
    if not 1 <= n <= MAX_CHAIN:
        raise ValueError(f"n must be 1..{MAX_CHAIN}")
    node, adj = graph(snap)
    paths: dict[tuple[int, ...], float] = {(q,): c for q, c in node.items()}
    for _ in range(n - 1):
        grown: dict[tuple[int, ...], float] = {}
        for path, cost in paths.items():
            seen = set(path)
            grown_from = [((*path, nb), link, nb) for nb, link in adj[path[-1]].items() if nb not in seen]
            grown_from += [((nb, *path), link, nb) for nb, link in adj[path[0]].items() if nb not in seen]
            for candidate, link, nb in grown_from:
                key = _canon(candidate)
                c = cost + link + node[nb]
                if c < grown.get(key, math.inf):
                    grown[key] = c
        if not grown:
            return None
        paths = dict(sorted(grown.items(), key=lambda kv: (kv[1], kv[0]))[:beam])
    if not paths:
        return None
    path, cost = min(paths.items(), key=lambda kv: (kv[1], kv[0]))
    errors = {q.qubit: q.readout_error for q in snap.qubits}
    links = tuple(-math.expm1(-adj[a][b]) for a, b in itertools.pairwise(path))
    return Chain(qubits=path, cost=cost, two_q_errors=links, readout_errors=tuple(errors[q] for q in path))
