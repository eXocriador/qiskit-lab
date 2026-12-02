"""Probe runs in Postgres (tables probe_*). Connections come from the observatory store."""

from datetime import timedelta
from typing import TYPE_CHECKING, Any

from app.observatory.store import first
from app.probes.plan import WINDOW_DAYS, Plan
from app.redact import redact

if TYPE_CHECKING:
    from psycopg import Connection as _Connection

    Connection = _Connection[Any]

MAX_RUNS = 50
_RUN = (
    "id",
    "device",
    "snapshot_id",
    "calibrated_at",
    "calibration_source",
    "source",
    "status",
    "job_id",
    "shots",
    "seconds_estimated",
    "seconds_used",
    "error",
    "created_at",
    "finished_at",
)
_RESULT = (
    "position",
    "name",
    "family",
    "width",
    "depth",
    "seed",
    "qubits",
    "two_q_gates",
    "duration_us",
    "expected",
    "predicted",
    "measured",
    "counts",
)
_BRIEF = ("name", "family", "width", "depth", "seed", "predicted", "measured")


def _snapshot_id(conn: Connection, plan: Plan) -> int | None:
    s = plan.snapshot
    if s.id is not None:
        return s.id
    row = conn.execute(
        "SELECT s.id FROM obs_snapshot s JOIN obs_device d ON d.id = s.device_id "
        "WHERE d.name = %s AND s.calibrated_at = %s LIMIT 1",
        (s.device, s.calibrated_at),
    ).fetchone()
    return None if row is None else row[0]


def save_run(conn: Connection, plan: Plan, source: str, job_id: str | None = None) -> int:
    """Insert a pending run with every prediction; measurements come in finish_run."""
    s = plan.snapshot
    with conn.transaction():
        run_id = first(
            conn.execute(
                """INSERT INTO probe_run (device, snapshot_id, calibrated_at, calibration_source, source, status,
                                      job_id, shots, seconds_estimated)
               VALUES (%s, %s, %s, %s, %s, 'pending', %s, %s, %s) RETURNING id""",
                (
                    s.device,
                    _snapshot_id(conn, plan),
                    s.calibrated_at,
                    s.source,
                    source,
                    job_id,
                    plan.shots,
                    plan.seconds,
                ),
            ).fetchone()
        )
        with conn.cursor() as cur:
            cur.executemany(
                """INSERT INTO probe_result (run_id, position, name, family, width, depth, seed, qubits,
                                             two_q_gates, duration_us, expected, predicted)
                   VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)""",
                [
                    (
                        run_id,
                        i,
                        p.spec.name,
                        p.spec.family,
                        p.spec.width,
                        p.spec.depth,
                        p.spec.seed,
                        list(p.qubits),
                        p.two_q,
                        None if p.duration_s is None else p.duration_s * 1e6,
                        p.expected,
                        p.predicted,
                    )
                    for i, p in enumerate(plan.probes)
                ],
            )
    return run_id


def finish_run(
    conn: Connection,
    run_id: int,
    measured: dict[str, tuple[float, dict]] | None,
    seconds_used: float | None = None,
    error: str | None = None,
) -> None:
    from psycopg.types.json import Jsonb

    with conn.transaction(), conn.cursor() as cur:
        if measured:
            cur.executemany(
                "UPDATE probe_result SET measured = %s, counts = %s WHERE run_id = %s AND name = %s",
                [(m, Jsonb(c), run_id, name) for name, (m, c) in measured.items()],
            )
        cur.execute(
            "UPDATE probe_run SET status = %s, seconds_used = COALESCE(%s, seconds_used), error = %s, "
            "finished_at = now() WHERE id = %s",
            ("failed" if error else "done", seconds_used, redact(error)[:500] if error else None, run_id),
        )


def pending(conn: Connection, run_id: int) -> dict | None:
    """A live run still waiting for its job, with what is needed to score it."""
    r = conn.execute(
        "SELECT job_id, device FROM probe_run WHERE id = %s AND source = 'ibm' AND status = 'pending'", (run_id,)
    ).fetchone()
    if r is None:
        return None
    rows = conn.execute(
        "SELECT name, expected FROM probe_result WHERE run_id = %s ORDER BY position", (run_id,)
    ).fetchall()
    return {"job_id": r[0], "device": r[1], "results": [{"name": n, "expected": e} for n, e in rows]}


def spent(conn: Connection, days: int = WINDOW_DAYS) -> float:
    """QPU seconds of live probe runs in IBM's rolling window; a run without a usage report counts its estimate."""
    total = first(
        conn.execute(
            "SELECT COALESCE(sum(COALESCE(seconds_used, seconds_estimated)), 0) FROM probe_run "
            "WHERE source = 'ibm' AND created_at >= now() - %s",
            (timedelta(days=days),),
        ).fetchone()
    )
    return float(total)


def _results(conn: Connection, run_ids: list[int], fields: tuple[str, ...]) -> dict[int, list[dict]]:
    out: dict[int, list[dict]] = {i: [] for i in run_ids}
    if not run_ids:
        return out
    rows = conn.execute(
        f"SELECT run_id, {', '.join(fields)} FROM probe_result WHERE run_id = ANY(%s) ORDER BY run_id, position",
        (run_ids,),
    ).fetchall()
    for r in rows:
        out[r[0]].append(dict(zip(fields, r[1:], strict=True)))
    return out


def devices(conn: Connection) -> list[dict]:
    rows = conn.execute(
        """SELECT device, count(*), max(created_at),
                  count(*) FILTER (WHERE source = 'ibm' AND status = 'done')
           FROM probe_run WHERE status = 'done' GROUP BY device ORDER BY device"""
    ).fetchall()
    return [{"device": r[0], "runs": r[1], "last_run_at": r[2], "ibm_runs": r[3]} for r in rows]


def runs(conn: Connection, device: str, limit: int) -> list[dict]:
    """Finished runs of one device, newest first, each with predicted and measured per probe."""
    rows = conn.execute(
        f"SELECT {', '.join(_RUN)} FROM probe_run WHERE device = %s AND status = 'done' "
        "ORDER BY created_at DESC, id DESC LIMIT %s",
        (device, min(limit, MAX_RUNS)),
    ).fetchall()
    found = [dict(zip(_RUN, r, strict=True)) for r in rows]
    results = _results(conn, [r["id"] for r in found], _BRIEF)
    for r in found:
        r["results"] = results[r["id"]]
    return found


def run(conn: Connection, run_id: int) -> dict | None:
    row = conn.execute(f"SELECT {', '.join(_RUN)} FROM probe_run WHERE id = %s", (run_id,)).fetchone()
    if row is None:
        return None
    r = dict(zip(_RUN, row, strict=True))
    r["results"] = _results(conn, [run_id], _RESULT)[run_id]
    return r


def latest(conn: Connection, device: str) -> dict | None:
    row = conn.execute(
        "SELECT id FROM probe_run WHERE device = %s AND status = 'done' ORDER BY created_at DESC, id DESC LIMIT 1",
        (device,),
    ).fetchone()
    return None if row is None else run(conn, row[0])
