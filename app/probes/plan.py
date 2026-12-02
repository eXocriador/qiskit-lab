"""A probe set for one device: chains, ISA circuits, the calibration's prediction and the QPU-time estimate.

Prediction model (ESP): product of (1 - error) over every gate and every readout of the transpiled circuit,
errors from the stored calibration; idling, crosstalk and leakage ignored. Errors that leave the outcome
right (a Z flip before a measurement) still count as failures, so ESP leans low.
"""

import os
from dataclasses import dataclass, field

from qiskit import QuantumCircuit, transpile
from qiskit.transpiler import Target

from app.lab.sim import compact, success_estimate
from app.observatory.chain import best_chain
from app.observatory.model import Snapshot
from app.probes.circuits import Spec, build, specs

MODEL = "ESP: product of (1 - error) over every gate and readout of the transpiled circuit, from the calibration"
TRANSPILE_SEED = 7
DEFAULT_SHOTS = 1000
MAX_SHOTS = 4000

# QPU-time model, deliberately pessimistic; seconds_used of live runs is stored next to it to correct it.
REP_DELAY_S = 250e-6  # IBM's default delay between shots
JOB_OVERHEAD_S = 2.0
PER_CIRCUIT_S = 0.05
MARGIN = 1.5
BUDGET_SECONDS = 30.0  # one set; 10 min per 28 days is the whole Open Plan
MONTHLY_SECONDS = 120.0  # all live probe runs in the IBM window
WINDOW_DAYS = 28


def budget_seconds() -> float:
    return float(os.environ.get("PROBES_BUDGET_SECONDS", "").strip() or BUDGET_SECONDS)


def monthly_seconds() -> float:
    return float(os.environ.get("PROBES_MONTHLY_SECONDS", "").strip() or MONTHLY_SECONDS)


@dataclass
class Probe:
    spec: Spec
    qubits: tuple[int, ...]
    expected: list[str]
    predicted: float
    two_q: int
    duration_s: float | None
    isa: QuantumCircuit
    sim: QuantumCircuit
    sim_target: Target


@dataclass
class Plan:
    snapshot: Snapshot
    shots: int
    probes: list[Probe] = field(default_factory=list)
    skipped: list[str] = field(default_factory=list)

    @property
    def seconds(self) -> float:
        return estimate_seconds([p.duration_s for p in self.probes], self.shots)


def estimate_seconds(durations: list[float | None], shots: int) -> float:
    per_shot = [REP_DELAY_S + (d or 0.0) for d in durations]
    return MARGIN * (JOB_OVERHEAD_S + sum(PER_CIRCUIT_S + shots * s for s in per_shot))


def _probe(spec: Spec, chain: tuple[int, ...], target: Target) -> Probe:
    qc, expected = build(spec)
    tq = transpile(
        qc,
        target=target,
        initial_layout=list(chain),
        optimization_level=1,
        scheduling_method="alap",
        seed_transpiler=TRANSPILE_SEED,
    )
    cq, sub, used = compact(tq, target)
    if sorted(used) != sorted(chain):
        raise RuntimeError(f"{spec.name}: transpiled onto {used}, chain was {list(chain)}")
    try:
        duration = tq.estimate_duration(target, unit="s") if target.dt else None
    except Exception:  # noqa: BLE001 — missing durations in an old calibration
        duration = None
    return Probe(
        spec=spec,
        qubits=chain,
        expected=expected,
        predicted=success_estimate(cq, sub),
        two_q=sum(1 for i in cq.data if len(i.qubits) == 2 and i.operation.name not in ("barrier", "delay")),
        duration_s=duration,
        isa=tq,
        sim=cq,
        sim_target=sub,
    )


def plan(snapshot: Snapshot, target: Target, shots: int = DEFAULT_SHOTS) -> Plan:
    if not 1 <= shots <= MAX_SHOTS:
        raise ValueError(f"shots must be 1..{MAX_SHOTS}")
    out = Plan(snapshot=snapshot, shots=shots)
    chains: dict[int, tuple[int, ...] | None] = {}
    for spec in specs():
        if spec.width not in chains:
            c = best_chain(snapshot, spec.width)
            chains[spec.width] = None if c is None else c.qubits
        chain = chains[spec.width]
        if chain is None:
            out.skipped.append(spec.name)
            continue
        out.probes.append(_probe(spec, chain, target))
    return out


def success(counts: dict[str, int], expected: list[str]) -> float:
    total = sum(counts.values())
    return 0.0 if total == 0 else sum(counts.get(e, 0) for e in expected) / total


def top_counts(counts: dict[str, int], expected: list[str], keep: int = 16) -> dict[str, int]:
    """The expected outcomes plus the most frequent others: enough to see where shots went, bounded in size."""
    out = {e: counts.get(e, 0) for e in expected}
    for k, v in sorted(counts.items(), key=lambda kv: (-kv[1], kv[0])):
        if len(out) >= keep:
            break
        out.setdefault(k, v)
    return out


def describe(p: Plan) -> str:
    s = p.snapshot
    lines = [
        f"{s.device}: calibration {s.calibrated_at.isoformat()} ({s.source}, snapshot {s.id or 'not stored'}), "
        f"{len(p.probes)} circuits x {p.shots} shots",
        f"{'probe':<20} {'qubits':<34} {'2q':>4} {'us':>8} {'predicted':>9}",
    ]
    for pr in p.probes:
        us = "-" if pr.duration_s is None else f"{pr.duration_s * 1e6:.2f}"
        lines.append(f"{pr.spec.name:<20} {list(pr.qubits)!s:<34} {pr.two_q:>4} {us:>8} {pr.predicted:>9.3f}")
    for name in p.skipped:
        lines.append(f"{name:<20} skipped: no connected chain of usable qubits")
    lines.append(f"estimated QPU time: {p.seconds:.1f} s (budget {budget_seconds():.0f} s per set)")
    return "\n".join(lines)
