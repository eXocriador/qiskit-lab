"""Calibration sources. Reads only properties and configuration: no jobs, no QPU minutes."""

import logging
import os
from collections.abc import Iterator
from datetime import UTC, datetime
from functools import lru_cache
from typing import Any

from app.observatory.model import Edge, Qubit, Snapshot

log = logging.getLogger(__name__)

TWO_Q_GATES = ("cz", "ecr", "cx")
# Real calibration snapshots shipped inside qiskit-ibm-runtime, keyed by the device they came from.
FAKES = {
    "ibm_kingston": "FakeKingston",
    "ibm_fez": "FakeFez",
    "ibm_marrakesh": "FakeMarrakesh",
    "ibm_torino": "FakeTorino",
}


def _scaled(props: dict, name: str, factor: float) -> float | None:
    v = props.get(name)
    return None if v is None or v[0] is None else float(v[0]) * factor


def _processor(conf: Any) -> str | None:
    p = getattr(conf, "processor_type", None)
    if not isinstance(p, dict) or not p.get("family"):
        return None
    return f"{p['family']} r{p['revision']}" if p.get("revision") else str(p["family"])


def from_ibm_backend(backend: Any, source: str, fetched_at: datetime | None = None) -> Snapshot | None:
    """Any IBM-style backend with `properties()` (IBMBackend or a fake) → Snapshot."""
    props = backend.properties(refresh=True) if source == "ibm" else backend.properties()
    if props is None:
        return None
    conf = backend.configuration()
    names = {g.gate for g in props.gates}
    two_q = next((g for g in TWO_Q_GATES if g in names), None)
    if two_q is None:
        return None

    qubits = []
    for q in range(len(props.qubits)):
        p = props.qubit_property(q)
        sx = props.gate_property("sx", [q]) if "sx" in names else {}
        qubits.append(
            Qubit(
                qubit=q,
                operational=bool(props.is_qubit_operational(q)),
                t1_us=_scaled(p, "T1", 1e6),
                t2_us=_scaled(p, "T2", 1e6),
                frequency_ghz=_scaled(p, "frequency", 1e-9),
                readout_error=_scaled(p, "readout_error", 1),
                prob_meas0_prep1=_scaled(p, "prob_meas0_prep1", 1),
                prob_meas1_prep0=_scaled(p, "prob_meas1_prep0", 1),
                readout_ns=_scaled(p, "readout_length", 1e9),
                sx_error=_scaled(sx, "gate_error", 1),
                sx_ns=_scaled(sx, "gate_length", 1e9),
            )
        )

    edges = []
    for g in props.gates:
        if g.gate != two_q or len(g.qubits) != 2:
            continue
        gp = props.gate_property(two_q, g.qubits)
        edges.append(
            Edge(
                q0=g.qubits[0],
                q1=g.qubits[1],
                gate=two_q,
                operational=bool(props.is_gate_operational(two_q, g.qubits)),
                error=_scaled(gp, "gate_error", 1),
                duration_ns=_scaled(gp, "gate_length", 1e9),
            )
        )

    calibrated = props.last_update_date
    if calibrated.tzinfo is None:
        calibrated = calibrated.replace(tzinfo=UTC)
    return Snapshot(
        provider="ibm",
        device=props.backend_name,
        num_qubits=len(qubits),
        processor=_processor(conf),
        two_q_gate=two_q,
        source=source,
        calibrated_at=calibrated,
        fetched_at=fetched_at or datetime.now(UTC),
        qubits=qubits,
        edges=edges,
        dt_ns=None if getattr(conf, "dt", None) is None else float(conf.dt) * 1e9,
    )


@lru_cache(maxsize=len(FAKES))
def fake_snapshot(name: str) -> Snapshot:
    from qiskit_ibm_runtime import fake_provider

    if name not in FAKES:
        raise KeyError(name)
    snap = from_ibm_backend(getattr(fake_provider, FAKES[name])(), "fake")
    if snap is None or snap.device != name:
        raise RuntimeError(f"{FAKES[name]} does not describe {name}")
    return snap


def fake_snapshots() -> Iterator[Snapshot]:
    for name in FAKES:
        yield fake_snapshot(name)


def ibm_token() -> str | None:
    return os.environ.get("IBM_QUANTUM_TOKEN", "").strip() or None


def ibm_snapshots(token: str, instance: str | None = None) -> Iterator[Snapshot | Exception]:
    """Every real device of the account. A failing device yields its exception, the rest go on."""
    from qiskit_ibm_runtime import QiskitRuntimeService

    service = QiskitRuntimeService(channel="ibm_quantum_platform", token=token, instance=instance or None)
    for b in service.backends(simulator=False):
        try:
            snap = from_ibm_backend(b, "ibm")
        except Exception as e:  # noqa: BLE001 — one device with broken properties must not stop the others
            log.warning("skip %s: %s", getattr(b, "name", "?"), e)
            yield e
            continue
        if snap is not None:
            yield snap
