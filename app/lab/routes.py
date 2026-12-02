"""HTTP routes of the circuit lab: /api/lab/*."""

import logging
from multiprocessing import forkserver

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from app.circuits import SIM_LOCK
from app.lab import runner
from app.lab.sim import MAX_CLBITS, MAX_GATES, MAX_QUBITS, MAX_SHOTS, MAX_SOURCE
from app.observatory import devices

router = APIRouter(prefix="/api/lab")
log = logging.getLogger(__name__)
# Started here, not in runner.py: a child imports runner to unpickle _child and must not start one.
forkserver.ensure_running()


class RunRequest(BaseModel):
    qasm: str = Field(max_length=MAX_SOURCE)
    device: str = Field(pattern=r"^[a-z0-9_]{1,40}$")
    shots: int = Field(1024, ge=1, le=MAX_SHOTS)
    seed: int | None = Field(None, ge=0, lt=2**31)
    # Physical qubit per circuit qubit, in order; checked against the circuit and device in sim.prepare.
    layout: list[int] | None = Field(None, min_length=1, max_length=MAX_QUBITS)


@router.get("/devices")
def get_devices() -> dict:
    return {
        "devices": devices.list_devices(),
        "limits": {
            "qubits": MAX_QUBITS,
            "clbits": MAX_CLBITS,
            "gates": MAX_GATES,
            "shots": MAX_SHOTS,
            "source": MAX_SOURCE,
            "cpu_seconds": runner.CPU_SECONDS,
        },
    }


@router.post("/run")
def run(req: RunRequest) -> dict:
    try:
        target = devices.backend(req.device).target
    except KeyError:
        raise HTTPException(404, {"code": "device", "detail": f"no device '{req.device}'"}) from None
    if not SIM_LOCK.acquire(blocking=False):
        raise HTTPException(429, {"code": "busy", "detail": "simulator busy, try again"})
    try:
        # Parsing, checks and transpiling run in the sandboxed child too: the source is untrusted.
        status, body = runner.run(runner.lab_request(req.qasm, target, req.shots, req.seed, req.layout))
    except runner.Overrun as e:
        raise HTTPException(422, {"code": "limit", "detail": f"over the {e} limit of one run"}) from None
    finally:
        SIM_LOCK.release()
    if status == "rejected":
        code, detail = body
        raise HTTPException(422, {"code": code, "detail": detail})
    if status == "overrun":
        raise HTTPException(422, {"code": "limit", "detail": f"over the {body} limit of one run"})
    if status == "error":
        log.error("lab run failed: %s", body)
        raise HTTPException(500, {"code": "error", "detail": "simulation failed"})
    report, ideal, noisy = body
    return {"device": req.device, **report, "ideal": ideal, "noisy": noisy}
