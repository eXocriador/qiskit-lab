"""Backends rebuilt from stored calibration: the seam for noise models.

`backend("ibm_kingston")` is the latest stored snapshot of that device, or the snapshot shipped in
qiskit-ibm-runtime when there is no database. Nothing connects at import time.
"""

import threading
import time
from datetime import datetime
from typing import Any

from qiskit.circuit import Parameter
from qiskit.circuit.library import CXGate, CZGate, ECRGate, IGate, Measure, RZGate, SXGate, XGate
from qiskit.providers import BackendV2, Options, QubitProperties
from qiskit.transpiler import InstructionProperties, Target

from app.observatory import sources, store
from app.observatory.chain import UNUSABLE
from app.observatory.model import Snapshot

CACHE_SECONDS = 60
_TWO_Q = {"cz": CZGate, "ecr": ECRGate, "cx": CXGate}
_cache: dict[str, tuple[float, "SnapshotBackend"]] = {}
_lock = threading.Lock()


def _seconds(ns: float | None) -> float | None:
    return None if ns is None else ns * 1e-9


def build_target(snap: Snapshot) -> Target:
    target = Target(
        description=f"{snap.device} calibrated {snap.calibrated_at.isoformat()} ({snap.source})",
        num_qubits=snap.num_qubits,
        dt=None if snap.dt_ns is None else snap.dt_ns * 1e-9,
        qubit_properties=[
            QubitProperties(
                t1=None if q.t1_us is None else q.t1_us * 1e-6,
                t2=None if q.t2_us is None else q.t2_us * 1e-6,
                frequency=None if q.frequency_ghz is None else q.frequency_ghz * 1e9,
            )
            for q in sorted(snap.qubits, key=lambda q: q.qubit)
        ],
    )
    ok = [q for q in snap.qubits if q.operational]
    one_q = {(q.qubit,): InstructionProperties(duration=_seconds(q.sx_ns), error=q.sx_error) for q in ok}
    target.add_instruction(SXGate(), dict(one_q))
    target.add_instruction(XGate(), dict(one_q))
    target.add_instruction(IGate(), dict(one_q))
    target.add_instruction(
        RZGate(Parameter("θ")), {(q.qubit,): InstructionProperties(duration=0.0, error=0.0) for q in ok}
    )
    target.add_instruction(
        Measure(),
        {(q.qubit,): InstructionProperties(duration=_seconds(q.readout_ns), error=q.readout_error) for q in ok},
    )
    usable = {q.qubit for q in ok}
    links = {
        (e.q0, e.q1): InstructionProperties(duration=_seconds(e.duration_ns), error=e.error)
        for e in snap.edges
        if e.gate == snap.two_q_gate
        and e.operational
        and e.error is not None
        and e.error < UNUSABLE
        and e.q0 in usable
        and e.q1 in usable
    }
    target.add_instruction(_TWO_Q[snap.two_q_gate](), links)
    return target


class SnapshotBackend(BackendV2):
    """A device as it was calibrated. `run` simulates on Aer with this calibration's noise."""

    def __init__(self, snap: Snapshot):
        super().__init__(name=snap.device, backend_version=snap.calibrated_at.isoformat())
        self.snapshot = snap
        self._target = build_target(snap)
        self._simulator: Any = None

    @property
    def target(self) -> Target:
        return self._target

    @property
    def max_circuits(self) -> None:
        return None

    @classmethod
    def _default_options(cls) -> Options:
        return Options(shots=1024)

    def run(self, run_input: Any, **options: Any) -> Any:
        # Building the noise model of a 156-qubit device takes seconds; do it once per snapshot.
        if self._simulator is None:
            from qiskit_aer import AerSimulator

            self._simulator = AerSimulator.from_backend(self)
        return self._simulator.run(run_input, **options)


def _stored(name: str) -> Snapshot | None:
    if not store.configured():
        return None
    try:
        with store.connect() as conn:
            return store.latest(conn, name)
    except Exception:  # noqa: BLE001 — the database is an upgrade, never a requirement for the seam
        return None


def backend(name: str) -> SnapshotBackend:
    """Latest calibration of `name`; KeyError when neither the database nor the shipped snapshots know it."""
    now = time.monotonic()
    with _lock:
        hit = _cache.get(name)
        if hit and now - hit[0] < CACHE_SECONDS:
            return hit[1]
    snap = _stored(name) or sources.fake_snapshot(name)
    b = SnapshotBackend(snap)
    with _lock:
        _cache[name] = (now, b)
    return b


def _info(
    name: str, provider: str, num_qubits: int, processor: str | None, source: str, calibrated_at: datetime
) -> dict:
    return {
        "name": name,
        "provider": provider,
        "num_qubits": num_qubits,
        "processor": processor,
        "source": source,
        "calibrated_at": calibrated_at.isoformat() if calibrated_at else None,
    }


def list_devices() -> list[dict]:
    """Devices the seam can build: stored ones, else the shipped snapshots. `calibrated_at` is ISO 8601."""
    if store.configured():
        try:
            with store.connect() as conn:
                rows = store.devices(conn)
            if rows:
                return [
                    _info(r["name"], r["provider"], r["num_qubits"], r["processor"], r["source"], r["calibrated_at"])
                    for r in rows
                ]
        except Exception:  # noqa: BLE001, S110 — no database or no rows: the shipped snapshots below
            pass
    return [
        _info(s.device, s.provider, s.num_qubits, s.processor, s.source, s.calibrated_at)
        for s in sources.fake_snapshots()
    ]
