"""HTTP service: runs circuits on the local Aer simulator."""

import json
import logging
import os
import re
import time
from pathlib import Path

from fastapi import FastAPI, HTTPException, Query
from pydantic import BaseModel
from qiskit import QuantumCircuit

from app.bodylimit import BodyLimit
from app.circuits import MAX_QUBITS, MAX_SHOTS, SIM_LOCK, bell, ghz, run_local
from app.extras import mount_extras
from app.lab.routes import router as lab_router
from app.observability import init_sentry
from app.observatory.api import router as observatory_router
from app.probes.api import router as probes_router
from app.web import mount_web

init_sentry()
log = logging.getLogger(__name__)

VERSION = os.environ.get("APP_VERSION", "dev")
ROOT = Path(__file__).resolve().parent.parent
RESULTS = Path(os.environ.get("RESULTS_DIR", ROOT / "results"))
WEB_DIST = ROOT / "web" / "dist"
RESULT_ID = re.compile(r"^\d{8}T\d{6}Z-[a-z]+$")

# Interactive docs and the schema list every route, extras included: off unless API_DOCS=1 (for development).
API_DOCS = os.environ.get("API_DOCS", "").strip() == "1"

app = FastAPI(
    title="Quantum Lab",
    version=VERSION,
    docs_url="/docs" if API_DOCS else None,
    redoc_url="/redoc" if API_DOCS else None,
    openapi_url="/openapi.json" if API_DOCS else None,
)
app.add_middleware(BodyLimit)


class RunResult(BaseModel):
    circuit: str
    shots: int
    counts: dict[str, int]


@app.get("/health/live")
def live() -> dict:
    return {"status": "ok", "version": VERSION, "checks": {}}


# A Bell run per GET is CPU anyone can spend; a pass is kept for 30 s. It is 16 shots on 2 qubits, so it does not
# take SIM_LOCK: a busy simulator must not make the service look unready.
_ready = {"until": 0.0}


@app.get("/health/ready")
def ready() -> dict:
    if time.monotonic() < _ready["until"]:
        return {"status": "ok", "version": VERSION, "checks": {"aer": "ok"}}
    try:
        ok = set(run_local(bell(), shots=16)) <= {"00", "11"}
    except Exception:
        log.exception("readiness: Aer failed")
        ok = False
    if not ok:
        raise HTTPException(503, {"status": "error", "version": VERSION, "checks": {"aer": "failed"}})
    _ready["until"] = time.monotonic() + 30
    return {"status": "ok", "version": VERSION, "checks": {"aer": "ok"}}


@app.post("/run/bell", response_model=RunResult)
def run_bell(shots: int = Query(1024, ge=1, le=MAX_SHOTS)) -> RunResult:
    return RunResult(circuit="bell", shots=shots, counts=_simulate(bell(), shots))


@app.post("/run/ghz", response_model=RunResult)
def run_ghz(
    qubits: int = Query(3, ge=2, le=MAX_QUBITS),
    shots: int = Query(1024, ge=1, le=MAX_SHOTS),
) -> RunResult:
    return RunResult(circuit=f"ghz{qubits}", shots=shots, counts=_simulate(ghz(qubits), shots))


def _simulate(qc: QuantumCircuit, shots: int) -> dict[str, int]:
    if not SIM_LOCK.acquire(blocking=False):
        raise HTTPException(429, "simulator busy, try again")
    try:
        return run_local(qc, shots)
    finally:
        SIM_LOCK.release()


def _load(path: Path) -> dict:
    data = json.loads(path.read_text())
    data["id"] = path.stem
    return data


@app.get("/api/results")
def list_results() -> list[dict]:
    """Experiment runs from results/*.json, newest first, without the bulky history."""
    runs = [_load(p) for p in sorted(RESULTS.glob("*.json"), reverse=True)] if RESULTS.is_dir() else []
    for r in runs:
        r.pop("sqd_history", None)
    return runs


@app.get("/api/results/{run_id}")
def get_result(run_id: str) -> dict:
    path = RESULTS / f"{run_id}.json"
    if not RESULT_ID.match(run_id) or not path.is_file():
        raise HTTPException(404, "no such run")
    return _load(path)


app.include_router(observatory_router)
app.include_router(lab_router)
app.include_router(probes_router)
# Deployment-specific routers from EXTRA_ROUTERS_DIR (app/extras.py).
mount_extras(app)

# The SPA, when it was built (Docker web stage or `npm run build`). Mounted last,
# so the API routes above win.
if WEB_DIST.is_dir():
    mount_web(app, WEB_DIST)
