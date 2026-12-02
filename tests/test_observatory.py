import argparse
import itertools
import math
from dataclasses import replace
from datetime import UTC, datetime

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.observatory import collect, devices, sources
from app.observatory.chain import best_chain, graph
from app.observatory.model import Edge, Qubit, Snapshot

client = TestClient(app)


def toy(edges: dict[tuple[int, int], float], readout: dict[int, float]) -> Snapshot:
    return Snapshot(
        provider="ibm",
        device="toy",
        num_qubits=len(readout),
        processor=None,
        two_q_gate="cz",
        source="fake",
        calibrated_at=datetime(2026, 1, 1, tzinfo=UTC),
        fetched_at=datetime(2026, 1, 1, tzinfo=UTC),
        qubits=[Qubit(q, True, readout_error=r, sx_error=0.0) for q, r in readout.items()],
        edges=[Edge(a, b, "cz", True, error=e) for (a, b), e in edges.items()],
    )


def brute(snap: Snapshot, n: int) -> float:
    node, adj = graph(snap)
    best = math.inf
    for path in itertools.permutations(node, n):
        if all(b in adj[a] for a, b in itertools.pairwise(path)):
            best = min(best, sum(node[q] for q in path) + sum(adj[a][b] for a, b in itertools.pairwise(path)))
    return best


def test_fake_snapshot_units_and_shape():
    s = sources.fake_snapshot("ibm_kingston")
    assert (s.device, s.provider, s.source, s.two_q_gate, s.num_qubits) == ("ibm_kingston", "ibm", "fake", "cz", 156)
    assert s.processor == "Heron r2"
    assert s.calibrated_at.tzinfo is not None and s.dt_ns == pytest.approx(4.0)
    q0 = s.qubits[0]
    assert 10 < q0.t1_us < 2000 and 10 < q0.t2_us < 2000
    assert 0 <= q0.readout_error < 0.5 and q0.readout_ns > 100 and q0.sx_ns > 1
    assert len(s.edges) == 352 and all(e.gate == "cz" for e in s.edges)
    assert {sources.fake_snapshot(n).num_qubits for n in sources.FAKES} == {133, 156}


def test_chain_matches_brute_force_on_small_graph():
    # A ring of 6 with a chord; one bad link and one bad readout steer the optimum.
    edges = {(0, 1): 0.01, (1, 2): 0.002, (2, 3): 0.003, (3, 4): 0.2, (4, 5): 0.001, (5, 0): 0.004, (1, 4): 0.005}
    readout = {0: 0.01, 1: 0.02, 2: 0.01, 3: 0.3, 4: 0.01, 5: 0.015}
    snap = toy(edges, readout)
    for n in range(2, 7):
        c = best_chain(snap, n)
        assert c is not None and len(set(c.qubits)) == n
        assert c.cost == pytest.approx(brute(snap, n))
        assert all((a, b) in edges or (b, a) in edges for a, b in itertools.pairwise(c.qubits))


def test_chain_skips_broken_and_reports_none():
    snap = toy({(0, 1): 0.01, (1, 2): 1.0}, {0: 0.01, 1: 0.01, 2: 0.01})
    assert best_chain(snap, 2).qubits in ((0, 1), (1, 0))
    assert best_chain(snap, 3) is None
    with pytest.raises(ValueError):
        best_chain(snap, 0)


def test_chain_on_real_calibration_is_connected():
    s = sources.fake_snapshot("ibm_fez")
    _, adj = graph(s)
    c = best_chain(s, 12)
    assert len(c.qubits) == 12 and len(set(c.qubits)) == 12
    assert all(b in adj[a] for a, b in itertools.pairwise(c.qubits))
    assert 0 < c.fidelity < 1 and all(e < 0.5 for e in c.two_q_errors)


def test_backend_seam_without_database(monkeypatch):
    monkeypatch.delenv("DATABASE_URL", raising=False)
    devices._cache.clear()
    b = devices.backend("ibm_kingston")
    assert devices.backend("ibm_kingston") is b
    assert b.name == "ibm_kingston" and b.num_qubits == 156 and "cz" in b.target.operation_names
    king = sources.fake_snapshot("ibm_kingston")
    assert b.target.qubit_properties[0].t1 == pytest.approx(king.qubits[0].t1_us * 1e-6)
    assert b.target["cz"][(72, 73)].error == pytest.approx(
        next(e.error for e in king.edges if (e.q0, e.q1) == (72, 73))
    )
    assert (83, 96) not in b.target["cz"]  # error 1.0 on this calibration: not offered to the transpiler
    assert b.target.dt == pytest.approx(4e-9)
    listed = devices.list_devices()
    assert {d["name"] for d in listed} == set(sources.FAKES)
    assert all(isinstance(d["num_qubits"], int) and isinstance(d["calibrated_at"], str) for d in listed)
    with pytest.raises(KeyError):
        devices.backend("ibm_nowhere")


def test_snapshot_backend_runs_with_its_noise():
    from qiskit import QuantumCircuit, transpile
    from qiskit_aer.noise import NoiseModel

    snap = toy({(0, 1): 0.02, (1, 2): 0.01}, {0: 0.03, 1: 0.02, 2: 0.04})
    snap.qubits = [replace(q, t1_us=200.0, t2_us=150.0, sx_ns=32.0, readout_ns=1500.0) for q in snap.qubits]
    snap.edges = [replace(e, duration_ns=68.0) for e in snap.edges] + [
        replace(e, q0=e.q1, q1=e.q0, duration_ns=68.0) for e in snap.edges
    ]
    b = devices.SnapshotBackend(snap)
    assert set(NoiseModel.from_backend(b).noise_qubits) == {0, 1, 2}
    qc = QuantumCircuit(3)
    qc.h(0)
    qc.cx(0, 1)
    qc.cx(1, 2)
    qc.measure_all()
    counts = b.run(transpile(qc, b, optimization_level=1), shots=2000, seed_simulator=7).result().get_counts()
    good = counts.get("000", 0) + counts.get("111", 0)
    assert sum(counts.values()) == 2000 and 1500 < good < 2000


def test_api_without_database_answers_503(monkeypatch):
    monkeypatch.delenv("DATABASE_URL", raising=False)
    assert client.get("/api/observatory/devices").status_code == 503
    assert client.get("/api/observatory/devices/ibm_kingston").status_code == 503
    assert client.get("/health/live").status_code == 200


def test_api_unreachable_database_answers_503(monkeypatch):
    monkeypatch.setenv("DATABASE_URL", "postgresql://nobody:x@127.0.0.1:1/none?connect_timeout=1")
    assert client.get("/api/observatory/devices").status_code == 503


def test_api_validates_input(monkeypatch):
    monkeypatch.delenv("DATABASE_URL", raising=False)
    base = "/api/observatory/devices"
    assert client.get(f"{base}/IBM..kingston").status_code == 422
    assert client.get(f"{base}/ibm_kingston/chain", params={"n": 65}).status_code == 422
    assert client.get(f"{base}/ibm_kingston/summary", params={"days": 9999}).status_code == 422
    h = f"{base}/ibm_kingston/history"
    assert client.get(h, params={"metric": "t1_us"}).status_code == 422
    assert client.get(h, params={"metric": "t1_us", "qubit": 1, "edge": "1-2"}).status_code == 422
    assert client.get(h, params={"metric": "t1_us", "edge": "1-2"}).status_code == 422
    assert client.get(h, params={"metric": "error", "edge": "1;2"}).status_code == 422
    assert client.get(h, params={"metric": "nope", "qubit": 1}).status_code == 422


def test_source_switches_on_token(monkeypatch):
    monkeypatch.delenv("IBM_QUANTUM_TOKEN", raising=False)
    assert collect.pick_source("auto") == "fake"
    monkeypatch.setenv("IBM_QUANTUM_TOKEN", "  ")
    assert collect.pick_source("auto") == "fake"
    monkeypatch.setenv("IBM_QUANTUM_TOKEN", "t")
    assert collect.pick_source("auto") == "ibm"
    assert collect.pick_source("fake") == "fake"


def test_interval_parsing():
    assert [collect._interval(x) for x in ("0", "45", "30m", "6h")] == [0, 45, 1800, 21600]
    with pytest.raises(argparse.ArgumentTypeError):
        collect._interval("6 days")


def test_ibm_source_reads_properties_only(monkeypatch):
    from qiskit_ibm_runtime import fake_provider

    calls = []

    class Broken:
        name = "ibm_broken"

        def properties(self, refresh=False):
            raise RuntimeError("bad")

    class Tracking(fake_provider.FakeTorino):
        def properties(self, refresh=False):
            calls.append(refresh)
            return super().properties()

        def run(self, *a, **k):
            raise AssertionError("the observatory must never submit jobs")

    class Service:
        def __init__(self, channel, token, instance):
            assert (channel, token, instance) == ("ibm_quantum_platform", "tok", None)

        def backends(self, simulator):
            assert simulator is False
            return [Broken(), Tracking()]

    import qiskit_ibm_runtime

    monkeypatch.setattr(qiskit_ibm_runtime, "QiskitRuntimeService", Service)
    out = list(sources.ibm_snapshots("tok"))
    assert isinstance(out[0], RuntimeError)
    assert out[1].source == "ibm" and out[1].device == "ibm_torino"
    assert calls == [True]


def test_health_score_and_grade():
    from app.observatory.health import health

    perfect = {"readout_error": 0.0, "two_q_error": 0.0, "qubits_ok": 10, "edges_broken": 0}
    assert health(perfect, 10, 20) == {"score": 100, "grade": "good"}
    heron = {"readout_error": 0.0095, "two_q_error": 0.0018, "qubits_ok": 156, "edges_broken": 14}
    h = health(heron, 156, 352)
    assert h["grade"] == "good" and h["score"] == round(100 * 0.9905**10 * 0.9982**20 * (1 - 14 / 352))
    worn = {**heron, "readout_error": 0.023, "two_q_error": 0.0042, "edges_broken": 22}
    assert health(worn, 156, 352)["grade"] == "fair"
    half = health({**heron, "qubits_ok": 78}, 156, 352)
    assert half["grade"] == "poor" and half["score"] < h["score"] / 1.9
    awful = health({**heron, "readout_error": 3.0, "two_q_error": 1.0}, 156, 352)
    assert awful == {"score": 0, "grade": "poor"}
    assert health({**heron, "two_q_error": None}, 156, 352) is None
    assert health(heron, 156, 0) is None


def test_health_on_shipped_calibrations():
    import statistics

    from app.observatory.health import health

    scores = {}
    for name in sources.FAKES:
        s = sources.fake_snapshot(name)
        links = [e for e in s.edges if e.gate == s.two_q_gate]
        summary = {
            "readout_error": statistics.median(q.readout_error for q in s.qubits if q.operational),
            "two_q_error": statistics.median(e.error for e in links),
            "qubits_ok": sum(q.operational for q in s.qubits),
            "edges_broken": sum(not e.operational or e.error >= 1 for e in links),
        }
        scores[name] = health(summary, s.num_qubits, len(links))
    assert all(0 <= h["score"] <= 100 for h in scores.values())
    assert scores["ibm_kingston"]["score"] > scores["ibm_torino"]["score"]
