"""Postgres access. psycopg is imported lazily so the web app starts without a database."""

import os
from collections.abc import Iterator, Sequence
from contextlib import contextmanager
from datetime import datetime, timedelta
from typing import TYPE_CHECKING, Any

from app.observatory.health import health
from app.observatory.model import EDGE_COLUMNS, EDGE_METRICS, QUBIT_COLUMNS, QUBIT_METRICS, Edge, Qubit, Snapshot
from app.redact import redact

if TYPE_CHECKING:
    from psycopg import Connection as _Connection

    Connection = _Connection[Any]

MAX_DAYS = 365
MAX_POINTS = 400


def first(row: Sequence[Any] | None) -> Any:
    """The first column of a row a query must return (an aggregate, `RETURNING id`)."""
    if row is None:
        raise RuntimeError("the query returned no row")
    return row[0]


class Unavailable(Exception):
    pass


def configured() -> bool:
    return bool(os.environ.get("DATABASE_URL", "").strip())


@contextmanager
def connect(statement_timeout_ms: int = 5000) -> Iterator[Connection]:
    url = os.environ.get("DATABASE_URL", "").strip()
    if not url:
        raise Unavailable("DATABASE_URL is not set")
    import psycopg

    try:
        conn = psycopg.connect(url, connect_timeout=3, options=f"-c statement_timeout={statement_timeout_ms}")
    except psycopg.Error as e:
        raise Unavailable(type(e).__name__) from e
    try:
        with conn:
            yield conn
    except psycopg.OperationalError as e:
        raise Unavailable(type(e).__name__) from e


def save(conn: Connection, snap: Snapshot) -> bool:
    """Insert one snapshot; False if this device already has this calibration timestamp."""
    with conn.transaction(), conn.cursor() as cur:
        cur.execute(
            """INSERT INTO obs_device (provider, name, num_qubits, processor, two_q_gate, dt_ns)
               VALUES (%s, %s, %s, %s, %s, %s)
               ON CONFLICT (provider, name) DO UPDATE
                 SET num_qubits = EXCLUDED.num_qubits,
                     processor = COALESCE(EXCLUDED.processor, obs_device.processor),
                     two_q_gate = EXCLUDED.two_q_gate,
                     dt_ns = COALESCE(EXCLUDED.dt_ns, obs_device.dt_ns)
               RETURNING id""",
            (snap.provider, snap.device, snap.num_qubits, snap.processor, snap.two_q_gate, snap.dt_ns),
        )
        device_id = first(cur.fetchone())
        cur.execute(
            """INSERT INTO obs_snapshot (device_id, source, calibrated_at, fetched_at)
               VALUES (%s, %s, %s, %s)
               ON CONFLICT (device_id, calibrated_at) DO NOTHING
               RETURNING id""",
            (device_id, snap.source, snap.calibrated_at, snap.fetched_at),
        )
        row = cur.fetchone()
        if row is None:
            return False
        snap.id = row[0]
        with cur.copy(f"COPY obs_qubit (snapshot_id, {', '.join(QUBIT_COLUMNS)}) FROM STDIN") as cp:
            for q in snap.qubits:
                cp.write_row((snap.id, *(getattr(q, c) for c in QUBIT_COLUMNS)))
        with cur.copy(f"COPY obs_edge (snapshot_id, {', '.join(EDGE_COLUMNS)}) FROM STDIN") as cp:
            for e in snap.edges:
                cp.write_row((snap.id, *(getattr(e, c) for c in EDGE_COLUMNS)))
    return True


def start_run(conn: Connection, source: str) -> int:
    with conn.transaction():
        return first(
            conn.execute("INSERT INTO obs_collect_run (source) VALUES (%s) RETURNING id", (source,)).fetchone()
        )


def finish_run(conn: Connection, run_id: int, devices: int, inserted: int, error: str | None) -> None:
    with conn.transaction():
        conn.execute(
            "UPDATE obs_collect_run SET finished_at = now(), devices = %s, inserted = %s, error = %s WHERE id = %s",
            (devices, inserted, redact(error)[:500] if error else None, run_id),
        )


_SUMMARY = """
  JOIN LATERAL (
    SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY t1_us) FILTER (WHERE operational) AS t1_us,
           percentile_cont(0.5) WITHIN GROUP (ORDER BY t2_us) FILTER (WHERE operational) AS t2_us,
           percentile_cont(0.5) WITHIN GROUP (ORDER BY readout_error) FILTER (WHERE operational) AS readout_error,
           percentile_cont(0.5) WITHIN GROUP (ORDER BY sx_error) FILTER (WHERE operational) AS sx_error,
           count(*) FILTER (WHERE operational) AS qubits_ok
    FROM obs_qubit WHERE snapshot_id = s.id) q ON true
  JOIN LATERAL (
    SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY error) AS two_q_error,
           count(*) FILTER (WHERE NOT operational OR error >= 1) AS edges_broken,
           count(*) AS edges
    FROM obs_edge WHERE snapshot_id = s.id AND gate = d.two_q_gate) e ON true
"""
_Q_FIELDS = ("t1_us", "t2_us", "readout_error", "sx_error", "qubits_ok")
_E_FIELDS = ("two_q_error", "edges_broken")
_SUMMARY_FIELDS = _Q_FIELDS + _E_FIELDS
_SUMMARY_SELECT = ", ".join([f"q.{f}" for f in _Q_FIELDS] + [f"e.{f}" for f in _E_FIELDS])


def _summary(row: Sequence[Any]) -> dict:
    return dict(zip(_SUMMARY_FIELDS, row, strict=True))


def devices(conn: Connection) -> list[dict]:
    rows = conn.execute(
        f"""SELECT d.provider, d.name, d.num_qubits, d.processor, d.two_q_gate,
                   s.source, s.calibrated_at, s.fetched_at, c.n, e.edges, {_SUMMARY_SELECT}
            FROM obs_device d
            JOIN LATERAL (SELECT * FROM obs_snapshot WHERE device_id = d.id
                          ORDER BY calibrated_at DESC LIMIT 1) s ON true
            JOIN LATERAL (SELECT count(*) AS n FROM obs_snapshot WHERE device_id = d.id) c ON true
            {_SUMMARY}
            ORDER BY d.provider, d.name"""
    ).fetchall()
    return [
        {
            "provider": r[0],
            "name": r[1],
            "num_qubits": r[2],
            "processor": r[3],
            "two_q_gate": r[4],
            "source": r[5],
            "calibrated_at": r[6],
            "fetched_at": r[7],
            "snapshots": r[8],
            "summary": (summary := _summary(r[10:])),
            "health": health(summary, r[2], r[9]),
        }
        for r in rows
    ]


def _device_row(conn: Connection, name: str) -> tuple[Any, ...] | None:
    return conn.execute(
        "SELECT id, provider, num_qubits, processor, two_q_gate, dt_ns FROM obs_device "
        "WHERE name = %s ORDER BY provider LIMIT 1",
        (name,),
    ).fetchone()


def latest(conn: Connection, name: str) -> Snapshot | None:
    d = _device_row(conn, name)
    if d is None:
        return None
    s = conn.execute(
        "SELECT id, source, calibrated_at, fetched_at FROM obs_snapshot WHERE device_id = %s "
        "ORDER BY calibrated_at DESC LIMIT 1",
        (d[0],),
    ).fetchone()
    if s is None:
        return None
    qubits = [
        Qubit(*r)
        for r in conn.execute(
            f"SELECT {', '.join(QUBIT_COLUMNS)} FROM obs_qubit WHERE snapshot_id = %s ORDER BY qubit", (s[0],)
        )
    ]
    edges = [
        Edge(*r)
        for r in conn.execute(
            f"SELECT {', '.join(EDGE_COLUMNS)} FROM obs_edge WHERE snapshot_id = %s ORDER BY q0, q1, gate", (s[0],)
        )
    ]
    return Snapshot(
        provider=d[1],
        device=name,
        num_qubits=d[2],
        processor=d[3],
        two_q_gate=d[4],
        source=s[1],
        calibrated_at=s[2],
        fetched_at=s[3],
        qubits=qubits,
        edges=edges,
        id=s[0],
        dt_ns=d[5],
    )


def _window(conn: Connection, device_id: int, days: int) -> datetime | None:
    """History windows count back from the newest calibration, not from now: fake snapshots are months old."""
    newest = first(
        conn.execute("SELECT max(calibrated_at) FROM obs_snapshot WHERE device_id = %s", (device_id,)).fetchone()
    )
    return None if newest is None else newest - timedelta(days=min(days, MAX_DAYS))


def summary_history(conn: Connection, name: str, days: int) -> list[dict] | None:
    d = _device_row(conn, name)
    if d is None:
        return None
    since = _window(conn, d[0], days)
    if since is None:
        return []
    rows = conn.execute(
        f"""SELECT s.calibrated_at, s.source, {_SUMMARY_SELECT}
            FROM obs_snapshot s JOIN obs_device d ON d.id = s.device_id
            {_SUMMARY}
            WHERE s.device_id = %s AND s.calibrated_at >= %s
            ORDER BY s.calibrated_at DESC LIMIT {MAX_POINTS}""",
        (d[0], since),
    ).fetchall()
    return [{"calibrated_at": r[0], "source": r[1], **_summary(r[2:])} for r in reversed(rows)]


def metric_history(
    conn: Connection, name: str, metric: str, days: int, qubit: int | None = None, edge: tuple[int, int] | None = None
) -> list[dict] | None:
    """One metric of one qubit or one edge (either direction) over time."""
    from psycopg import sql

    d = _device_row(conn, name)
    if d is None:
        return None
    since = _window(conn, d[0], days)
    if since is None:
        return []
    if qubit is not None:
        if metric not in QUBIT_METRICS:
            raise ValueError(metric)
        query = sql.SQL(
            "SELECT s.calibrated_at, s.source, x.{col} FROM obs_snapshot s "
            "JOIN obs_qubit x ON x.snapshot_id = s.id AND x.qubit = %s "
            "WHERE s.device_id = %s AND s.calibrated_at >= %s ORDER BY s.calibrated_at DESC LIMIT {lim}"
        ).format(col=sql.Identifier(metric), lim=sql.Literal(MAX_POINTS))
        params: tuple[Any, ...] = (qubit, d[0], since)
    elif edge is not None:
        if metric not in EDGE_METRICS:
            raise ValueError(metric)
        a, b = sorted(edge)
        query = sql.SQL(
            "SELECT s.calibrated_at, s.source, max(x.{col}) FROM obs_snapshot s "
            "JOIN obs_edge x ON x.snapshot_id = s.id AND x.gate = %s "
            " AND LEAST(x.q0, x.q1) = %s AND GREATEST(x.q0, x.q1) = %s "
            "WHERE s.device_id = %s AND s.calibrated_at >= %s "
            "GROUP BY s.id ORDER BY s.calibrated_at DESC LIMIT {lim}"
        ).format(col=sql.Identifier(metric), lim=sql.Literal(MAX_POINTS))
        params = (d[4], a, b, d[0], since)
    else:
        raise ValueError("qubit or edge")
    rows = conn.execute(query, params).fetchall()
    return [{"calibrated_at": r[0], "source": r[1], "value": r[2]} for r in reversed(rows)]


def last_run(conn: Connection) -> dict | None:
    r = conn.execute(
        "SELECT source, started_at, finished_at, devices, inserted, error FROM obs_collect_run ORDER BY id DESC LIMIT 1"
    ).fetchone()
    if r is None:
        return None
    return dict(zip(("source", "started_at", "finished_at", "devices", "inserted", "error"), r, strict=True))
