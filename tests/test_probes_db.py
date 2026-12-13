"""Against a throwaway Postgres only: TEST_DATABASE_URL, never DATABASE_URL. The image build skips this module."""

import os
import re
from datetime import timedelta
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

URL = os.environ.get("TEST_DATABASE_URL", "").strip()
if not URL and os.environ.get("CI"):
    # `deploy.sh test` (DB_TESTS) and CI set CI: a missing database there is a failure, not a skip.
    raise RuntimeError("TEST_DATABASE_URL is not set, and CI is: the Postgres tests would skip silently")
pytestmark = pytest.mark.skipif(not URL, reason="TEST_DATABASE_URL is not set")

MIGRATIONS = Path(__file__).parent.parent / "db" / "migrations"


def _part(name: str, stem: str) -> str:
    text = next(MIGRATIONS.glob(f"*_{stem}.sql")).read_text()
    return re.split(r"^-- migrate:(?:up|down)\s*$", text, flags=re.M)[1 if name == "up" else 2]


@pytest.fixture
def db(monkeypatch):
    import psycopg

    monkeypatch.setenv("DATABASE_URL", URL)
    with psycopg.connect(URL, autocommit=True) as conn:
        conn.execute("DROP TABLE IF EXISTS probe_result, probe_run")
        conn.execute("DROP TABLE IF EXISTS obs_collect_run, obs_edge, obs_qubit, obs_snapshot, obs_device")
        conn.execute(_part("up", "observatory"))
        conn.execute(_part("up", "probes"))
    from app.observatory import devices
    from app.probes import api

    api._cache.clear()
    devices._cache.clear()
    yield URL
    with psycopg.connect(URL, autocommit=True) as conn:
        conn.execute(_part("down", "probes"))
        conn.execute(_part("down", "observatory"))


@pytest.fixture
def toy_device(monkeypatch):
    from test_probes import toy

    from app.observatory import devices
    from app.observatory.devices import SnapshotBackend

    state = {"snap": toy()}
    monkeypatch.setattr(devices, "backend", lambda name: SnapshotBackend(state["snap"]))
    return state


def test_migration_down_then_up(db):
    import psycopg

    with psycopg.connect(db, autocommit=True) as conn:
        conn.execute(_part("down", "probes"))
        conn.execute(_part("up", "probes"))
        assert conn.execute("SELECT count(*) FROM probe_run").fetchone()[0] == 0
        with pytest.raises(psycopg.errors.CheckViolation):
            conn.execute(
                "INSERT INTO probe_run "
                "(device, calibrated_at, calibration_source, source, status, shots, seconds_estimated) "
                "VALUES ('x', now(), 'fake', 'ibm', 'pending', 1, 1)"
            )


def test_simulated_run_on_a_stored_calibration(db):
    """The real path: collector stores the shipped snapshots, the runner predicts from one and links it."""
    from app.observatory import collect, store
    from app.probes import run
    from app.probes import store as probe_store

    collect.collect_once("fake")
    assert run.main(["--device", "ibm_fez", "--shots", "300", "--seed", "2"]) == 0
    with store.connect() as conn:
        snap_id = store.latest(conn, "ibm_fez").id
        latest = probe_store.latest(conn, "ibm_fez")
        assert probe_store.spent(conn) == 0
    assert latest["snapshot_id"] == snap_id and latest["source"] == "simulated" and latest["status"] == "done"
    assert latest["calibration_source"] == "fake" and latest["job_id"] is None
    assert len(latest["results"]) == 15 and all(r["measured"] is not None for r in latest["results"])
    bell = latest["results"][0]
    assert bell["name"] == "bell" and len(bell["qubits"]) == 2 and set(bell["expected"]) <= set(bell["counts"])


def test_live_run_with_a_fake_ibm(db, toy_device, monkeypatch, capsys):
    from test_probes import FakeIbm, toy

    from app.observatory import store
    from app.probes import run
    from app.probes import store as probe_store

    toy_device["snap"] = toy(source="ibm", age=timedelta(hours=1))
    monkeypatch.setenv("IBM_QUANTUM_TOKEN", "x")
    FakeIbm.calls.clear()
    assert run.main(["--device", "ibm_toy", "--live", "--shots", "100"], ibm=FakeIbm) == 0
    assert [c[0] for c in FakeIbm.calls] == ["run", "run"] and FakeIbm.calls[0][4] is True
    assert FakeIbm.calls[1][2] == 15 and FakeIbm.calls[1][4] is False  # one batched job of every probe
    with store.connect() as conn:
        r = probe_store.latest(conn, "ibm_toy")
        assert probe_store.spent(conn) == 3.0
    assert (r["source"], r["status"], r["job_id"], r["seconds_used"]) == ("ibm", "done", "d0fake", 3.0)
    assert r["snapshot_id"] is None and r["results"][0]["measured"] == 1.0

    monkeypatch.setenv("PROBES_MONTHLY_SECONDS", "5")
    FakeIbm.calls.clear()
    assert run.main(["--device", "ibm_toy", "--live", "--shots", "100"], ibm=FakeIbm) == 2
    assert "PROBES_MONTHLY_SECONDS" in capsys.readouterr().err and FakeIbm.calls == []

    monkeypatch.setenv("PROBES_MONTHLY_SECONDS", "500")
    FakeIbm.calls.clear()
    assert run.main(["--device", "ibm_toy", "--live", "--shots", "100"], ibm=lambda: FakeIbm(estimate=99.0)) == 2
    assert "PROBES_BUDGET_SECONDS" in capsys.readouterr().err and [c[4] for c in FakeIbm.calls] == [True]


def test_collect_finishes_a_pending_run(db, toy_device, monkeypatch):
    from test_probes import FakeIbm, FakeJob, toy_plan

    from app.observatory import store
    from app.probes import run
    from app.probes import store as probe_store

    p = toy_plan(source="ibm", age=timedelta(hours=1))
    with store.connect() as conn:
        run_id = probe_store.save_run(conn, p, "ibm", job_id="d0late")
    monkeypatch.setenv("IBM_QUANTUM_TOKEN", "x")

    class Late(FakeIbm):
        def job(self, job_id):
            FakeIbm.calls.append(("job", job_id))
            return FakeJob([pr.isa for pr in p.probes], 100, None)

    client = TestClient(__import__("app.main", fromlist=["app"]).app)
    assert client.get(f"/api/probes/runs/{run_id}").status_code == 404  # pending runs are not published
    assert run.main(["--collect", str(run_id)], ibm=Late) == 0
    assert run.main(["--collect", str(run_id)], ibm=Late) == 2
    with store.connect() as conn:
        assert probe_store.run(conn, run_id)["status"] == "done"


def test_api_reads(db, toy_device):
    from app.main import app
    from app.probes import api, run

    assert run.main(["--device", "ibm_toy", "--shots", "100", "--seed", "1"]) == 0
    assert run.main(["--device", "ibm_toy", "--shots", "100", "--seed", "2"]) == 0
    api._cache.clear()
    client = TestClient(app)
    d = client.get("/api/probes/devices").json()
    assert d["devices"][0]["device"] == "ibm_toy" and d["devices"][0]["runs"] == 2 and "ESP" in d["model"]
    runs = client.get("/api/probes/devices/ibm_toy/runs?limit=1").json()["runs"]
    assert len(runs) == 1 and len(runs[0]["results"]) == 15 and "counts" not in runs[0]["results"][0]
    latest = client.get("/api/probes/devices/ibm_toy/latest").json()["run"]
    assert latest["id"] == runs[0]["id"] and latest["results"][0]["counts"] and "error" not in latest
    assert client.get(f"/api/probes/runs/{latest['id']}").json()["run"]["source"] == "simulated"
    assert client.get("/api/probes/devices/ibm_none/latest").status_code == 404
    assert client.get("/api/probes/runs/999999").status_code == 404
