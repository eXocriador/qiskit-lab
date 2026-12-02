"""Public read-only observatory API. No database → 503, the rest of the app keeps working."""

import re
import threading
from collections import OrderedDict
from typing import Annotated

from fastapi import APIRouter, HTTPException, Path, Query, Response

from app.dbcache import DbCache
from app.observatory import store
from app.observatory.chain import MAX_CHAIN, best_chain
from app.observatory.model import EDGE_METRICS, QUBIT_METRICS, Snapshot

router = APIRouter(prefix="/api/observatory", tags=["observatory"])
DeviceName = Annotated[str, Path(pattern=r"^[a-z][a-z0-9_]{0,63}$")]
Days = Annotated[int, Query(ge=1, le=store.MAX_DAYS)]
EDGE = re.compile(r"^(\d{1,4})-(\d{1,4})$")
CACHE = "public, max-age=300"

_chains: OrderedDict[tuple[int, int], dict | None] = OrderedDict()
_chains_lock = threading.Lock()
# One search at a time: n=64 costs a fraction of a second of CPU, and the endpoint is public.
_search_lock = threading.Lock()

_cache = DbCache(ttl=300.0, size=512, connections=4, name="observatory")
_db = _cache.read


def _latest(name: str) -> Snapshot:
    snap = _db(("latest", name), lambda c: store.latest(c, name))
    if snap is None:
        raise HTTPException(404, "no such device")
    return snap


def _meta(snap: Snapshot) -> dict:
    return {
        "name": snap.device,
        "provider": snap.provider,
        "num_qubits": snap.num_qubits,
        "processor": snap.processor,
        "two_q_gate": snap.two_q_gate,
        "source": snap.source,
        "calibrated_at": snap.calibrated_at,
        "fetched_at": snap.fetched_at,
    }


@router.get("/devices")
def devices(response: Response) -> dict:
    rows, run = _db(("devices",), lambda c: (store.devices(c), store.last_run(c)))
    response.headers["Cache-Control"] = CACHE
    collected = (
        None
        if run is None
        else {
            "source": run["source"],
            "finished_at": run["finished_at"],
            "ok": run["finished_at"] is not None and not run["error"],
        }
    )
    return {"devices": rows, "last_collect": collected}


@router.get("/devices/{name}")
def device(name: DeviceName, response: Response) -> dict:
    snap = _latest(name)
    edges: dict[tuple[int, int], dict] = {}
    for e in snap.edges:
        if e.gate != snap.two_q_gate:
            continue
        key = (min(e.q0, e.q1), max(e.q0, e.q1))
        cur = edges.get(key)
        if cur is None or (e.error or 0) > (cur["error"] or 0):
            edges[key] = {"q": list(key), "operational": e.operational, "error": e.error, "duration_ns": e.duration_ns}
    response.headers["Cache-Control"] = CACHE
    return {
        **_meta(snap),
        "qubits": [q.__dict__ for q in snap.qubits],
        "edges": [edges[k] for k in sorted(edges)],
    }


@router.get("/devices/{name}/summary")
def summary(name: DeviceName, response: Response, days: Days = 90) -> dict:
    points = _db(("summary", name, days), lambda c: store.summary_history(c, name, days))
    if points is None:
        raise HTTPException(404, "no such device")
    response.headers["Cache-Control"] = CACHE
    return {"name": name, "days": days, "points": points}


@router.get("/devices/{name}/history")
def history(
    name: DeviceName,
    response: Response,
    metric: Annotated[str, Query(pattern=r"^[a-z0-9_]{1,32}$")],
    qubit: Annotated[int | None, Query(ge=0, le=9999)] = None,
    edge: Annotated[str | None, Query(max_length=9)] = None,
    days: Days = 90,
) -> dict:
    if (qubit is None) == (edge is None):
        raise HTTPException(422, "give exactly one of qubit or edge")
    pair = None
    if edge is not None:
        m = EDGE.match(edge)
        if not m:
            raise HTTPException(422, "edge looks like 12-13")
        pair = (int(m[1]), int(m[2]))
    allowed = QUBIT_METRICS if qubit is not None else EDGE_METRICS
    if metric not in allowed:
        raise HTTPException(422, f"metric must be one of {', '.join(allowed)}")
    points = _db(
        ("history", name, metric, days, qubit, pair),
        lambda c: store.metric_history(c, name, metric, days, qubit=qubit, edge=pair),
    )
    if points is None:
        raise HTTPException(404, "no such device")
    response.headers["Cache-Control"] = CACHE
    return {"name": name, "metric": metric, "qubit": qubit, "edge": list(pair) if pair else None, "points": points}


@router.get("/devices/{name}/chain")
def chain(name: DeviceName, response: Response, n: Annotated[int, Query(ge=2, le=MAX_CHAIN)] = 5) -> dict:
    snap = _latest(name)
    key = (snap.id or 0, n)
    with _chains_lock:
        hit = key in _chains
        found = _chains.get(key)
    if not hit:
        with _search_lock:
            c = best_chain(snap, n)
        found = (
            None
            if c is None
            else {
                "qubits": list(c.qubits),
                "initial_layout": list(c.qubits),
                "fidelity": c.fidelity,
                "two_q_errors": list(c.two_q_errors),
                "readout_errors": list(c.readout_errors),
            }
        )
        with _chains_lock:
            _chains[key] = found
            while len(_chains) > 256:
                _chains.popitem(last=False)
    if found is None:
        raise HTTPException(404, f"no connected chain of {n} usable qubits")
    response.headers["Cache-Control"] = CACHE
    return {
        "device": _meta(snap),
        "n": n,
        "model": "product of (1 - error) over one 2q gate per link, one sx and one readout per qubit",
        **found,
    }
