"""Probe circuits on n logical qubits wired as a line: qubit i talks only to i ± 1, so a chain layout needs no swaps.

Every probe has a known ideal outcome set; success = the share of shots that land in it.
"""

import random
from dataclasses import dataclass

from qiskit import QuantumCircuit
from qiskit.quantum_info import random_clifford

GHZ_SIZES = (3, 4, 5, 6, 8, 10)
MIRROR_WIDTH = 4
MIRROR_DEPTHS = (1, 2, 4, 8)
MIRROR_SEEDS = (1, 2)
FAMILIES = ("bell", "ghz", "mirror")


@dataclass(frozen=True)
class Spec:
    name: str
    family: str
    width: int
    depth: int | None = None
    seed: int | None = None


def specs() -> list[Spec]:
    out = [Spec("bell", "bell", 2)]
    out += [Spec(f"ghz-{n}", "ghz", n) for n in GHZ_SIZES]
    out += [
        Spec(f"mirror-w{MIRROR_WIDTH}-d{d}-s{s}", "mirror", MIRROR_WIDTH, d, s)
        for d in MIRROR_DEPTHS
        for s in MIRROR_SEEDS
    ]
    return out


def _bits(ones: set[int], n: int) -> str:
    # Qiskit counts are little-endian: clbit 0 is the rightmost character.
    return "".join("1" if i in ones else "0" for i in reversed(range(n)))


def ghz(n: int) -> QuantumCircuit:
    """H in the middle, CNOTs outwards: depth ~n/2 instead of n."""
    qc = QuantumCircuit(n)
    mid = (n - 1) // 2
    qc.h(mid)
    for k in range(1, n):
        if mid - k >= 0:
            qc.cx(mid - k + 1, mid - k)
        if mid + k < n:
            qc.cx(mid + k - 1, mid + k)
    qc.measure_all()
    return qc


def mirror(width: int, depth: int, seed: int) -> tuple[QuantumCircuit, str]:
    """Random X prep, `depth` layers of random 1q Cliffords + CZ on neighbours, a barrier, the exact inverse.

    The barrier keeps the transpiler from cancelling the layers against their inverse.
    """
    rng = random.Random(seed)
    ones = {q for q in range(width) if rng.random() < 0.5}
    body = QuantumCircuit(width)
    for layer in range(depth):
        for q in range(width):
            body.compose(random_clifford(1, seed=rng.randrange(2**31)).to_circuit(), [q], inplace=True)
        pairs = [(a, a + 1) for a in range(layer % 2, width - 1, 2)]
        for a, b in pairs:
            if rng.random() < 0.75:
                body.cz(a, b)
    qc = QuantumCircuit(width)
    for q in sorted(ones):
        qc.x(q)
    qc.barrier()
    qc.compose(body, inplace=True)
    qc.barrier()
    qc.compose(body.inverse(), inplace=True)
    qc.measure_all()
    return qc, _bits(ones, width)


def build(spec: Spec) -> tuple[QuantumCircuit, list[str]]:
    """The logical circuit and its ideal outcomes."""
    if spec.family in ("bell", "ghz"):
        return ghz(spec.width), ["0" * spec.width, "1" * spec.width]
    if spec.family == "mirror":
        qc, want = mirror(spec.width, spec.depth or 1, spec.seed or 0)
        return qc, [want]
    raise ValueError(spec.family)
