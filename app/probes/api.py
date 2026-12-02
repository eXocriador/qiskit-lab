"""Public read-only probe API: predicted from calibration vs measured. No database → 503."""

from typing import Annotated

from fastapi import APIRouter, HTTPException, Path, Query, Response

from app.dbcache import DbCache
from app.probes import store as probe_store
from app.probes.circuits import FAMILIES
from app.probes.plan import MODEL

router = APIRouter(prefix="/api/probes", tags=["probes"])
DeviceName = Annotated[str, Path(pattern=r"^[a-z][a-z0-9_]{0,63}$")]
CACHE = "public, max-age=120"
_cache = DbCache(ttl=60.0, size=256, connections=2, name="probes")
_db = _cache.read


def _public(run: dict) -> dict:
    # Exception text from IBM stays in the database.
    return {k: v for k, v in run.items() if k != "error"}


def _meta() -> dict:
    return {"model": MODEL, "families": list(FAMILIES)}


@router.get("/devices")
def devices(response: Response) -> dict:
    rows = _db(("devices",), probe_store.devices)
    response.headers["Cache-Control"] = CACHE
    return {**_meta(), "devices": rows}


@router.get("/devices/{name}/runs")
def runs(
    name: DeviceName, response: Response, limit: Annotated[int, Query(ge=1, le=probe_store.MAX_RUNS)] = 20
) -> dict:
    rows = _db(("runs", name, limit), lambda c: probe_store.runs(c, name, limit))
    response.headers["Cache-Control"] = CACHE
    return {**_meta(), "device": name, "runs": [_public(r) for r in rows]}


@router.get("/devices/{name}/latest")
def latest(name: DeviceName, response: Response) -> dict:
    run = _db(("latest", name), lambda c: probe_store.latest(c, name))
    if run is None:
        raise HTTPException(404, "no probe runs for this device")
    response.headers["Cache-Control"] = CACHE
    return {**_meta(), "run": _public(run)}


@router.get("/runs/{run_id}")
def run(run_id: Annotated[int, Path(ge=1, le=2**62)], response: Response) -> dict:
    found = _db(("run", run_id), lambda c: probe_store.run(c, run_id))
    if found is None or found["status"] == "pending":
        raise HTTPException(404, "no such run")
    response.headers["Cache-Control"] = CACHE
    return {**_meta(), "run": _public(found)}
