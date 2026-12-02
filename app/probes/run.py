"""Run the probe set on one device.

  python -m app.probes.run --device ibm_kingston            # Aer with the calibration's noise, stored as simulated
  python -m app.probes.run --device ibm_kingston --dry-run  # plan and QPU-time estimate, nothing else
  python -m app.probes.run --device ibm_kingston --live     # one SamplerV2 job on the QPU, within the budget
  python -m app.probes.run --collect 12                     # results of a live run whose wait was interrupted

Nothing schedules this and the worker never calls it: QPU time is spent only on an explicit --live.
"""

import argparse
import contextlib
import logging
import os
import random
import re
import sys
import warnings
from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from typing import Any, Protocol

from app import redact
from app.observatory import devices, store
from app.probes import plan as planning
from app.probes import store as probe_store

DEVICE = re.compile(r"^[a-z][a-z0-9_]{0,63}$")
MAX_CALIBRATION_AGE = timedelta(hours=36)
IBM_DRY_RUN_TIMEOUT = 180


class Refused(Exception):
    pass


def simulate(p: planning.Plan, seed: int | None = None) -> dict[str, tuple[float, dict]]:
    from qiskit_aer import AerSimulator
    from qiskit_aer.noise import NoiseModel

    from app.lab.child import _Sub

    seed = random.randrange(2**31) if seed is None else seed
    out = {}
    for i, pr in enumerate(p.probes):
        with warnings.catch_warnings():
            warnings.simplefilter("ignore")
            noise = NoiseModel.from_backend(_Sub(pr.sim_target))
        sim = AerSimulator(method="density_matrix", noise_model=noise, max_parallel_threads=1, seed_simulator=seed + i)
        counts = dict(sim.run(pr.sim, shots=p.shots).result().get_counts())
        out[pr.spec.name] = (planning.success(counts, pr.expected), planning.top_counts(counts, pr.expected))
    return out


def check_live(p: planning.Plan, spent: float, now: datetime | None = None) -> None:
    s = p.snapshot
    now = now or datetime.now(UTC)
    if s.source != "ibm":
        raise Refused(
            f"calibration of {s.device} is a shipped snapshot ({s.source}); run the collector with the IBM key first"
        )
    if now - s.calibrated_at > MAX_CALIBRATION_AGE:
        raise Refused(
            f"calibration of {s.device} is from {s.calibrated_at.isoformat()}, older than {MAX_CALIBRATION_AGE}"
        )
    if not p.probes:
        raise Refused("no probe fits this device")
    check_budget(p.seconds, spent)


def check_budget(seconds: float, spent: float) -> None:
    per_set, monthly = planning.budget_seconds(), planning.monthly_seconds()
    if seconds > per_set:
        raise Refused(f"estimated {seconds:.1f} s is over PROBES_BUDGET_SECONDS={per_set:.0f}")
    if spent + seconds > monthly:
        raise Refused(
            f"{spent:.1f} s spent in {planning.WINDOW_DAYS} days + {seconds:.1f} s "
            f"is over PROBES_MONTHLY_SECONDS={monthly:.0f}"
        )


class Ibm(Protocol):
    """What `live` and `--collect` need from IBM; tests pass a fake."""

    def sampler(self, device: str) -> Any: ...

    def job(self, job_id: str) -> Any: ...


class IbmClient:
    """The only path to the QPU. Tests pass their own object with the same two methods."""

    def __init__(self) -> None:
        from qiskit_ibm_runtime import QiskitRuntimeService

        self._service = QiskitRuntimeService(
            channel="ibm_quantum_platform",
            token=os.environ["IBM_QUANTUM_TOKEN"].strip(),
            instance=os.environ.get("IBM_QUANTUM_INSTANCE", "").strip() or None,
        )

    def sampler(self, device: str) -> Any:
        from qiskit_ibm_runtime import SamplerV2

        return SamplerV2(mode=self._service.backend(device))

    def job(self, job_id: str) -> Any:
        return self._service.job(job_id)


def _usage(job: Any) -> float | None:
    # Usage is bookkeeping for the monthly budget: an IBM client that cannot report it must not lose the result.
    with contextlib.suppress(Exception):
        u = job.usage()
        if u:
            return float(u)
    try:
        q = (job.metrics() or {}).get("usage", {}).get("quantum_seconds")
        return None if q is None else float(q)
    except Exception:  # noqa: BLE001
        return None


def score(job_result: Any, results: list[dict]) -> dict[str, tuple[float, dict]]:
    out = {}
    for i, r in enumerate(results):
        data = job_result[i].data
        counts = dict(data.meas.get_counts())
        out[r["name"]] = (planning.success(counts, r["expected"]), planning.top_counts(counts, r["expected"]))
    return out


def ibm_estimate(sampler: Any, pubs: list[Any], shots: int) -> float | None:
    """IBM's own estimate from a server-side dry run: no QPU time; None when IBM does not give one."""
    try:
        job = sampler.run(pubs, shots=shots, dry_run=True)
        job.wait_for_final_state(timeout=IBM_DRY_RUN_TIMEOUT)
        q = job.usage_estimation().get("quantum_seconds")
        return None if q is None else float(q)
    except Exception as e:  # noqa: BLE001 — the local estimate stands in
        print(f"IBM dry run gave no estimate ({type(e).__name__}); using the local one", file=sys.stderr)
        return None


def _spent() -> float:
    with store.connect() as conn:
        return probe_store.spent(conn)


def live(p: planning.Plan, ibm: Callable[[], Ibm]) -> int:
    """Short connections only: the wait for a queued job can take hours and must not hold a transaction."""
    check_live(p, _spent())
    sampler = ibm().sampler(p.snapshot.device)
    pubs = [pr.isa for pr in p.probes]
    theirs = ibm_estimate(sampler, pubs, p.shots)
    if theirs is not None:
        print(f"IBM estimate: {theirs:.1f} s")
        check_budget(max(theirs, p.seconds), _spent())
    job = sampler.run(pubs, shots=p.shots)
    print(f"submitted job {job.job_id()}", flush=True)
    with store.connect() as conn:
        run_id = probe_store.save_run(conn, p, "ibm", job_id=job.job_id())
    print(f"stored as probe run {run_id}; waiting (Ctrl-C keeps it: --collect {run_id})", flush=True)
    return wait(run_id, job, [{"name": pr.spec.name, "expected": pr.expected} for pr in p.probes])


def wait(run_id: int, job: Any, results: list[dict]) -> int:
    try:
        measured, error = score(job.result(), results), None
    except KeyboardInterrupt:
        raise
    except Exception as e:  # noqa: BLE001 — a failed job is recorded as failed, not lost
        measured, error = None, f"{type(e).__name__}: {e}"
    with store.connect() as conn:
        probe_store.finish_run(conn, run_id, measured, _usage(job), error=error)
    if error or measured is None:
        print(f"job failed: {redact.redact(error or 'no result')}", file=sys.stderr)
        return 1
    _print(results, measured)
    return 0


def _print(
    results: list[dict], measured: dict[str, tuple[float, dict]], predicted: dict[str, float] | None = None
) -> None:
    for r in results:
        m = measured[r["name"]][0]
        pr = "" if predicted is None else f"  predicted {predicted[r['name']]:.3f}"
        print(f"{r['name']:<20} measured {m:.3f}{pr}")


def main(argv: list[str] | None = None, ibm: Callable[[], Ibm] | None = None) -> int:
    logging.basicConfig(level=logging.WARNING, format="%(levelname)s %(name)s %(message)s")
    redact.install()
    try:
        return _main(argv, ibm)
    except Exception as e:  # noqa: BLE001 — an IBM or database failure, printed without its traceback or secrets
        print(f"failed: {redact.redact(f'{type(e).__name__}: {e}')}", file=sys.stderr)
        return 1


def _main(argv: list[str] | None, ibm: Callable[[], Ibm] | None) -> int:
    ap = argparse.ArgumentParser(prog="python -m app.probes.run", description=__doc__.split("\n")[0])
    ap.add_argument("--device")
    ap.add_argument("--shots", type=int, default=planning.DEFAULT_SHOTS)
    ap.add_argument("--live", action="store_true", help="submit to the QPU (needs IBM_QUANTUM_TOKEN)")
    ap.add_argument("--dry-run", action="store_true", help="print the plan and the QPU-time estimate only")
    ap.add_argument("--collect", type=int, metavar="RUN_ID", help="fetch the job of a pending live run")
    ap.add_argument("--seed", type=int, help="simulator seed")
    a = ap.parse_args(argv)
    token = bool(os.environ.get("IBM_QUANTUM_TOKEN", "").strip())
    ibm = ibm or IbmClient

    if a.collect is not None:
        if not token:
            print("IBM_QUANTUM_TOKEN is not set", file=sys.stderr)
            return 2
        with store.connect() as conn:
            pend = probe_store.pending(conn, a.collect)
        if pend is None:
            print(f"no pending live run {a.collect}", file=sys.stderr)
            return 2
        return wait(a.collect, ibm().job(pend["job_id"]), pend["results"])

    if not a.device or not DEVICE.match(a.device):
        ap.error("--device is required, like ibm_kingston")
    if a.live and a.dry_run:
        ap.error("--live and --dry-run exclude each other")
    try:
        b = devices.backend(a.device)
    except KeyError:
        print(f"unknown device {a.device}", file=sys.stderr)
        return 2
    try:
        p = planning.plan(b.snapshot, b.target, a.shots)
    except ValueError as e:
        print(e, file=sys.stderr)
        return 2
    print(planning.describe(p))
    if a.dry_run:
        return 0

    if a.live:
        if not token:
            print("refused: IBM_QUANTUM_TOKEN is not set", file=sys.stderr)
            return 2
        if not store.configured():
            print("refused: DATABASE_URL is not set; live runs are always recorded", file=sys.stderr)
            return 2
        try:
            return live(p, ibm)
        except Refused as e:
            print(f"refused: {redact.redact(str(e))}", file=sys.stderr)
            return 2

    measured = simulate(p, a.seed)
    results = [{"name": pr.spec.name, "expected": pr.expected} for pr in p.probes]
    _print(results, measured, {pr.spec.name: pr.predicted for pr in p.probes})
    if not store.configured():
        print("not stored: DATABASE_URL is not set")
        return 0
    with store.connect() as conn:
        run_id = probe_store.save_run(conn, p, "simulated")
        probe_store.finish_run(conn, run_id, measured)
    print(f"stored as simulated probe run {run_id}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
