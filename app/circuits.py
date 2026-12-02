"""Circuits and the local Aer runner."""

import threading

from qiskit import QuantumCircuit, transpile
from qiskit_aer import AerSimulator

MAX_QUBITS = 24
MAX_SHOTS = 10_000  # public page: ~0.25 s of CPU for GHZ-24

_sim = AerSimulator()

# One simulation at a time for the whole process: the sandbox is public, and a queue of heavy runs would starve
# the page. Every route that simulates takes it with `acquire(blocking=False)` and answers "busy" (429) instead
# of queueing.
SIM_LOCK = threading.Lock()


def bell() -> QuantumCircuit:
    qc = QuantumCircuit(2)
    qc.h(0)
    qc.cx(0, 1)
    qc.measure_all()
    return qc


def ghz(n: int) -> QuantumCircuit:
    qc = QuantumCircuit(n)
    qc.h(0)
    for i in range(n - 1):
        qc.cx(i, i + 1)
    qc.measure_all()
    return qc


def run_local(qc: QuantumCircuit, shots: int = 1024) -> dict[str, int]:
    return _sim.run(transpile(qc, _sim), shots=shots).result().get_counts()
