"""Against a throwaway Postgres only: TEST_DATABASE_URL, never DATABASE_URL, so a real database is never wiped.

The image build has no such variable and skips the module.
"""

import os
import re
from dataclasses import replace
from datetime import timedelta
from pathlib import Path

import pytest

from app.observatory.model import Snapshot

URL = os.environ.get("TEST_DATABASE_URL", "").strip()
if not URL and os.environ.get("CI"):
    # `deploy.sh test` (DB_TESTS) and CI set CI: a missing database there is a failure, not a skip.
    raise RuntimeError("TEST_DATABASE_URL is not set, and CI is: the Postgres tests would skip silently")
pytestmark = pytest.mark.skipif(not URL, reason="TEST_DATABASE_URL is not set")

MIGRATION = next((Path(__file__).parent.parent / "db" / "migrations").glob("*_observatory.sql"))


def _part(name: str) -> str:
    text = MIGRATION.read_text()
    return re.split(r"^-- migrate:(?:up|down)\s*$", text, flags=re.M)[1 if name == "up" else 2]


@pytest.fixture
def db(monkeypatch):
    import psycopg

    monkeypatch.setenv("DATABASE_URL", URL)
    with psycopg.connect(URL, autocommit=True) as conn:
        conn.execute("DROP TABLE IF EXISTS obs_collect_run, obs_edge, obs_qubit, obs_snapshot, obs_device")
        conn.execute(_part("up"))
    from app.observatory import api, devices

    api._chains.clear()
    api._cache.clear()
    devices._cache.clear()
    yield URL
    with psycopg.connect(URL, autocommit=True) as conn:
        conn.execute(_part("down"))


def test_migration_down_then_up(db):
    import psycopg

    with psycopg.connect(db, autocommit=True) as conn:
        conn.execute(_part("down"))
        conn.execute(_part("up"))
        assert conn.execute("SELECT count(*) FROM obs_device").fetchone()[0] == 0


def test_collect_is_idempotent(db):
    from app.observatory import collect, store

    assert collect.collect_once("fake") == (4, 4, 0)
    assert collect.collect_once("fake") == (4, 0, 0)
    with store.connect() as conn:
        assert conn.execute("SELECT count(*) FROM obs_snapshot").fetchone()[0] == 4
        assert conn.execute("SELECT count(*) FROM obs_qubit").fetchone()[0] == 156 * 3 + 133
        run = store.last_run(conn)
        assert run["inserted"] == 0 and run["finished_at"] is not None and run["error"] is None


def test_round_trip_and_backend_from_db(db):
    from app.observatory import collect, devices, sources, store

    collect.collect_once("fake")
    want = sources.fake_snapshot("ibm_fez")
    with store.connect() as conn:
        got = store.latest(conn, "ibm_fez")
    assert got.calibrated_at == want.calibrated_at and got.source == "fake" and got.id
    assert got.qubits == want.qubits and sorted(got.edges, key=str) == sorted(want.edges, key=str)
    b = devices.backend("ibm_fez")
    assert b.snapshot.id == got.id and got.dt_ns == pytest.approx(4.0) and b.target.dt == pytest.approx(4e-9)
    assert devices.list_devices()[0]["name"] == "ibm_fez"


def _newer(snap: Snapshot, hours: int, scale: float) -> Snapshot:
    return replace(
        snap,
        id=None,
        source="ibm",
        calibrated_at=snap.calibrated_at + timedelta(hours=hours),
        qubits=[replace(q, t1_us=q.t1_us * scale if q.t1_us else None) for q in snap.qubits],
        edges=[
            replace(e, error=e.error * scale if e.error is not None and e.error < 1 else e.error) for e in snap.edges
        ],
    )


def test_api_over_history(db):
    from fastapi.testclient import TestClient

    from app.main import app
    from app.observatory import collect, sources, store

    collect.collect_once("fake")
    base = sources.fake_snapshot("ibm_kingston")
    with store.connect() as conn:
        assert store.save(conn, _newer(base, 24, 0.5))
        assert store.save(conn, _newer(base, 48, 0.8))
        assert not store.save(conn, _newer(base, 48, 0.9))

    c = TestClient(app)
    r = c.get("/api/observatory/devices")
    assert r.status_code == 200 and r.headers["cache-control"].startswith("public")
    body = r.json()
    assert [d["name"] for d in body["devices"]] == sorted(sources.FAKES)
    king = next(d for d in body["devices"] if d["name"] == "ibm_kingston")
    assert king["snapshots"] == 3 and king["source"] == "ibm"
    assert 0 < king["summary"]["two_q_error"] < 0.05 and king["summary"]["qubits_ok"] == 156
    assert king["health"]["grade"] == "good" and 75 <= king["health"]["score"] <= 100
    assert all(set(d["health"]) == {"score", "grade"} for d in body["devices"])
    assert body["last_collect"]["ok"] is True

    d = c.get("/api/observatory/devices/ibm_kingston").json()
    assert len(d["qubits"]) == 156 and len(d["edges"]) == 176
    assert all(e["q"][0] < e["q"][1] for e in d["edges"])

    s = c.get("/api/observatory/devices/ibm_kingston/summary", params={"days": 30}).json()["points"]
    assert len(s) == 3 and s[0]["calibrated_at"] < s[-1]["calibrated_at"]
    assert s[1]["t1_us"] == pytest.approx(s[0]["t1_us"] * 0.5)

    h = c.get("/api/observatory/devices/ibm_kingston/history", params={"metric": "t1_us", "qubit": 3}).json()
    assert [p["source"] for p in h["points"]] == ["fake", "ibm", "ibm"]
    assert h["points"][2]["value"] == pytest.approx(base.qubits[3].t1_us * 0.8)
    one = c.get("/api/observatory/devices/ibm_kingston/history", params={"metric": "t1_us", "qubit": 3, "days": 1})
    assert len(one.json()["points"]) == 2

    e = c.get("/api/observatory/devices/ibm_kingston/history", params={"metric": "error", "edge": "73-72"}).json()
    assert len(e["points"]) == 3 and e["edge"] == [73, 72]

    ch = c.get("/api/observatory/devices/ibm_kingston/chain", params={"n": 8}).json()
    assert len(ch["initial_layout"]) == 8 and ch["device"]["source"] == "ibm" and 0 < ch["fidelity"] < 1
    edges = {tuple(x["q"]) for x in d["edges"]}
    assert all(tuple(sorted(p)) in edges for p in zip(ch["qubits"], ch["qubits"][1:], strict=False))

    assert c.get("/api/observatory/devices/ibm_nowhere").status_code == 404
    assert c.get("/api/observatory/devices/ibm_nowhere/summary").status_code == 404
    assert c.get("/api/observatory/devices/ibm_nowhere/chain").status_code == 404


def test_tables_missing_answers_503(db):
    import psycopg
    from fastapi.testclient import TestClient

    from app.main import app

    with psycopg.connect(db, autocommit=True) as conn:
        conn.execute(_part("down"))
    from app.observatory import api

    api._cache.clear()
    assert TestClient(app).get("/api/observatory/devices").status_code == 503
    with psycopg.connect(db, autocommit=True) as conn:
        conn.execute(_part("up"))
