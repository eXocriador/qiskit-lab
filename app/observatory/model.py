from dataclasses import dataclass, field
from datetime import datetime

SOURCES = ("fake", "ibm")
QUBIT_METRICS = ("t1_us", "t2_us", "frequency_ghz", "readout_error", "sx_error")
EDGE_METRICS = ("error", "duration_ns")


@dataclass(frozen=True)
class Qubit:
    qubit: int
    operational: bool
    t1_us: float | None = None
    t2_us: float | None = None
    frequency_ghz: float | None = None
    readout_error: float | None = None
    prob_meas0_prep1: float | None = None
    prob_meas1_prep0: float | None = None
    readout_ns: float | None = None
    sx_error: float | None = None
    sx_ns: float | None = None


@dataclass(frozen=True)
class Edge:
    q0: int
    q1: int
    gate: str
    operational: bool
    error: float | None = None
    duration_ns: float | None = None


@dataclass
class Snapshot:
    provider: str
    device: str
    num_qubits: int
    processor: str | None
    two_q_gate: str
    source: str
    calibrated_at: datetime
    fetched_at: datetime
    qubits: list[Qubit] = field(default_factory=list)
    edges: list[Edge] = field(default_factory=list)
    id: int | None = None
    dt_ns: float | None = None


QUBIT_COLUMNS = tuple(Qubit.__dataclass_fields__)
EDGE_COLUMNS = tuple(Edge.__dataclass_fields__)
