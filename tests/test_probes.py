import math
from datetime import UTC, datetime, timedelta
from types import SimpleNamespace
from typing import Any, ClassVar

import pytest
from fastapi.testclient import TestClient
from qiskit import qasm2
from qiskit_aer import AerSimulator

from app.main import app
from app.observatory import devices
from app.observatory.devices import SnapshotBackend
from app.observatory.model import Edge, Qubit, Snapshot
from app.probes import circuits, plan, run

LINE = 12


def toy(
    readout: float = 0.02, cz: float = 5e-3, sx: float = 2e-4, source: str = "fake", age: timedelta | None = None
) -> Snapshot:
    at = datetime.now(UTC) - age if age is not None else datetime(2026, 11, 1, tzinfo=UTC)
    return Snapshot(
        provider="ibm",
        device="ibm_toy",
        num_qubits=LINE,
        processor=None,
        two_q_gate="cz",
        source=source,
        calibrated_at=at,
        fetched_at=at,
        dt_ns=4.0,
        qubits=[
            Qubit(
                q,
                True,
                t1_us=200.0,
                t2_us=150.0,
                frequency_ghz=5.0,
                readout_error=readout * (1 + q / 100),
                readout_ns=1500.0,
                sx_error=sx,
                sx_ns=32.0,
            )
            for q in range(LINE)
        ],
        edges=[Edge(q, q + 1, "cz", True, error=cz * (1 + q / 50), duration_ns=68.0) for q in range(LINE - 1)],
    )


def toy_plan(**kw: Any) -> plan.Plan:
    b = SnapshotBackend(toy(**kw))
    return plan.plan(b.snapshot, b.target, shots=400)


@pytest.fixture(scope="module")
def full() -> plan.Plan:
    return toy_plan()


def test_specs_cover_families_with_unique_names():
    s = circuits.specs()
    assert len({x.name for x in s}) == len(s)
    assert {x.family for x in s} == set(circuits.FAMILIES)


def test_mirror_is_fixed_by_its_seed():
    a, want_a = circuits.mirror(4, 4, 1)
    b, want_b = circuits.mirror(4, 4, 1)
    c, _ = circuits.mirror(4, 4, 2)
    assert qasm2.dumps(a) == qasm2.dumps(b) and want_a == want_b
    assert qasm2.dumps(a) != qasm2.dumps(c)


def test_every_probe_is_right_on_an_ideal_simulator(full):
    assert not full.skipped and len(full.probes) == len(circuits.specs())
    for p in full.probes:
        counts = AerSimulator().run(p.sim, shots=200, seed_simulator=1).result().get_counts()
        assert plan.success(counts, p.expected) == 1.0, p.spec.name


def test_probes_stay_on_their_chain_and_mirrors_are_not_cancelled(full):
    by = {p.spec.name: p for p in full.probes}
    for p in full.probes:
        assert p.sim.num_qubits == p.spec.width and len(set(p.qubits)) == p.spec.width
        assert all(b - a in (1, -1) for a, b in zip(p.qubits, p.qubits[1:], strict=False))
    assert by["bell"].two_q == 1 and by["ghz-10"].two_q == 9
    assert by["mirror-w4-d8-s1"].two_q > by["mirror-w4-d1-s1"].two_q > 0


def test_prediction_is_the_product_of_readout_and_gate_fidelities():
    p = {x.spec.name: x for x in toy_plan(readout=0.03, cz=1e-9, sx=1e-9).probes}
    chain = p["ghz-5"].qubits
    assert p["ghz-5"].predicted == pytest.approx(math.prod(1 - 0.03 * (1 + q / 100) for q in chain), rel=1e-5)
    p = {x.spec.name: x for x in toy_plan(readout=1e-9, cz=0.01, sx=1e-9).probes}
    a, b = p["bell"].qubits
    assert p["bell"].predicted == pytest.approx(1 - 0.01 * (1 + min(a, b) / 50), rel=1e-5)


def test_estimate_model_and_full_set_under_budget(full):
    assert plan.estimate_seconds([None], 1000) == pytest.approx(1.5 * (2.0 + 0.05 + 1000 * 250e-6))
    assert all(p.duration_s and 0 < p.duration_s < 1e-4 for p in full.probes)
    assert full.seconds < plan.budget_seconds() < 120


def test_simulated_success_is_near_the_prediction(full):
    a = run.simulate(full, seed=3)
    assert a == run.simulate(full, seed=3)
    for p in full.probes:
        measured, counts = a[p.spec.name]
        assert 0 <= measured <= 1 and set(p.expected) <= set(counts) and len(counts) <= 16
        assert abs(measured - p.predicted) < 0.2, p.spec.name


def test_success_and_top_counts():
    counts = {"000": 40, "111": 50, "001": 5, "100": 5}
    assert plan.success(counts, ["000", "111"]) == 0.9
    assert plan.top_counts(counts, ["010"], keep=2) == {"010": 0, "111": 50}


def test_live_needs_a_fresh_ibm_calibration_and_budget(monkeypatch):
    with pytest.raises(run.Refused, match="shipped snapshot"):
        run.check_live(toy_plan(), 0)
    with pytest.raises(run.Refused, match="older than"):
        run.check_live(toy_plan(source="ibm", age=timedelta(days=3)), 0)
    fresh = toy_plan(source="ibm", age=timedelta(hours=2))
    run.check_live(fresh, 0)
    with pytest.raises(run.Refused, match="PROBES_MONTHLY_SECONDS"):
        run.check_live(fresh, plan.monthly_seconds() - 1)
    monkeypatch.setenv("PROBES_BUDGET_SECONDS", "1")
    with pytest.raises(run.Refused, match="PROBES_BUDGET_SECONDS=1"):
        run.check_live(fresh, 0)


class FakeIbm:
    """Stands in for IbmClient: records every call, never reaches IBM."""

    calls: ClassVar[list] = []

    def __init__(self, estimate: float | None = 4.0):
        self.estimate = estimate

    def sampler(self, device):
        ibm = self

        class Sampler:
            def run(self, pubs, shots, dry_run=False):
                FakeIbm.calls.append(("run", device, len(pubs), shots, dry_run))
                return FakeJob(pubs, shots, ibm.estimate if dry_run else None)

        return Sampler()

    def job(self, job_id):
        FakeIbm.calls.append(("job", job_id))
        return FakeJob(None, 0, None)


class FakeJob:
    def __init__(self, pubs, shots, estimate):
        self.pubs, self.shots, self.estimate = pubs, shots, estimate

    def job_id(self):
        return "d0fake"

    def wait_for_final_state(self, timeout=None):
        pass

    def usage_estimation(self):
        return {"quantum_seconds": self.estimate}

    def usage(self):
        return 3.0

    def result(self):
        out = []
        for qc in self.pubs or []:
            n = qc.num_clbits
            counts = {"0" * n: self.shots // 2, "1" * n: self.shots // 2}
            out.append(SimpleNamespace(data=SimpleNamespace(meas=SimpleNamespace(get_counts=lambda c=counts: c))))
        return out


@pytest.fixture
def on_toy(monkeypatch):
    snap = toy()
    monkeypatch.setattr(
        devices,
        "backend",
        lambda name: SnapshotBackend(snap) if name == "ibm_toy" else (_ for _ in ()).throw(KeyError(name)),
    )
    monkeypatch.delenv("DATABASE_URL", raising=False)
    FakeIbm.calls.clear()


def test_live_without_token_is_refused_before_ibm(on_toy, monkeypatch, capsys):
    monkeypatch.delenv("IBM_QUANTUM_TOKEN", raising=False)
    assert run.main(["--device", "ibm_toy", "--live"], ibm=FakeIbm) == 2
    assert "IBM_QUANTUM_TOKEN is not set" in capsys.readouterr().err and FakeIbm.calls == []


def test_live_without_database_is_refused(on_toy, monkeypatch, capsys):
    monkeypatch.setenv("IBM_QUANTUM_TOKEN", "x")
    assert run.main(["--device", "ibm_toy", "--live"], ibm=FakeIbm) == 2
    assert "DATABASE_URL" in capsys.readouterr().err and FakeIbm.calls == []


def test_dry_run_prints_the_plan_only(on_toy, monkeypatch, capsys):
    monkeypatch.setenv("IBM_QUANTUM_TOKEN", "x")
    monkeypatch.setattr(run, "simulate", lambda *a, **k: pytest.fail("simulated on --dry-run"))
    assert run.main(["--device", "ibm_toy", "--dry-run"], ibm=FakeIbm) == 0
    out = capsys.readouterr().out
    assert "estimated QPU time" in out and "mirror-w4-d8-s2" in out and FakeIbm.calls == []


def test_simulated_run_without_database_prints(on_toy, capsys):
    assert run.main(["--device", "ibm_toy", "--shots", "200", "--seed", "1"], ibm=FakeIbm) == 0
    out = capsys.readouterr().out
    assert "not stored" in out and "measured" in out and FakeIbm.calls == []


def test_unknown_device_and_bad_args(on_toy):
    assert run.main(["--device", "ibm_nowhere", "--dry-run"]) == 2
    assert run.main(["--device", "ibm_toy", "--shots", "999999", "--dry-run"]) == 2
    with pytest.raises(SystemExit):
        run.main(["--device", "../etc", "--dry-run"])
    with pytest.raises(SystemExit):
        run.main(["--device", "ibm_toy", "--live", "--dry-run"])


def test_score_reads_the_meas_register(full):
    job = FakeJob([p.isa for p in full.probes[:2]], 100, None)
    got = run.score(job.result(), [{"name": p.spec.name, "expected": p.expected} for p in full.probes[:2]])
    assert got["bell"][0] == 1.0


def test_api_without_database_is_503(monkeypatch):
    monkeypatch.delenv("DATABASE_URL", raising=False)
    from app.probes import api

    api._cache.clear()
    client = TestClient(app)
    assert client.get("/api/probes/devices").status_code == 503
    assert client.get("/api/probes/devices/ibm_fez/runs").status_code == 503
    assert client.get("/api/probes/devices/BAD/runs").status_code == 422
    assert client.get("/api/probes/devices/ibm_fez/runs?limit=500").status_code == 422
    assert client.get("/api/probes/runs/0").status_code == 422
