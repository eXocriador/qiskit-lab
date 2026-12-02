"""Calibration collector: `python -m app.observatory.collect [--source auto|fake|ibm] [--every 6h]`.

`auto` reads IBM when IBM_QUANTUM_TOKEN is set, else the shipped fake snapshots. Re-running is
safe: a calibration timestamp already stored is skipped.
"""

import argparse
import contextlib
import logging
import os
import re
import signal
import sys
import threading
import urllib.request
from collections.abc import Iterator
from pathlib import Path

from app import redact
from app.observatory import sources, store
from app.observatory.model import Snapshot

log = logging.getLogger("observatory.collect")
# In the container's own /tmp; the compose healthcheck reads its age.
HEARTBEAT = Path(os.environ.get("OBSERVATORY_HEARTBEAT", "/tmp/observatory-heartbeat"))  # noqa: S108
_stop = threading.Event()


def pick_source(choice: str) -> str:
    if choice != "auto":
        return choice
    return "ibm" if sources.ibm_token() else "fake"


def snapshots(source: str) -> Iterator[Snapshot | Exception]:
    if source == "fake":
        return sources.fake_snapshots()
    token = sources.ibm_token()
    if not token:
        raise SystemExit("IBM_QUANTUM_TOKEN is not set")
    return sources.ibm_snapshots(token, os.environ.get("IBM_QUANTUM_INSTANCE", "").strip() or None)


def collect_once(source: str) -> tuple[int, int, int]:
    """(devices seen, snapshots inserted, devices failed)."""
    seen = inserted = failed = 0
    with store.connect(statement_timeout_ms=60_000) as conn:
        run_id = store.start_run(conn, source)
        error = None
        try:
            for snap in snapshots(source):
                if isinstance(snap, Exception):
                    failed += 1
                    continue
                seen += 1
                if store.save(conn, snap):
                    inserted += 1
                    log.info("stored %s calibrated %s", snap.device, snap.calibrated_at.isoformat())
        except Exception as e:
            error = f"{type(e).__name__}: {e}"
            raise
        finally:
            if failed and not error:
                error = f"{failed} device(s) failed"
            store.finish_run(conn, run_id, seen, inserted, error)
    return seen, inserted, failed


def _interval(text: str) -> int:
    m = re.fullmatch(r"(\d+)([smh]?)", text.strip())
    if not m:
        raise argparse.ArgumentTypeError("like 6h, 30m or 0")
    return int(m[1]) * {"": 1, "s": 1, "m": 60, "h": 3600}[m[2]]


def _beat() -> None:
    with contextlib.suppress(OSError):
        HEARTBEAT.touch()


def _heartbeat() -> None:
    # Liveness only, so a long IBM read does not look like a hang; a stuck cycle shows as a missed ping.
    while not _stop.wait(30):
        _beat()


def _ping() -> None:
    url = os.environ.get("OBSERVATORY_PING_URL", "").strip()
    if not url.startswith("https://"):
        return
    try:
        urllib.request.urlopen(url, timeout=10).close()  # noqa: S310 — https only, checked above
    except OSError as e:
        log.warning("ping failed: %s", type(e).__name__)


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(prog="python -m app.observatory.collect")
    ap.add_argument("--source", choices=("auto", "fake", "ibm"), default="auto")
    ap.add_argument("--every", type=_interval, default=0, help="repeat interval (6h, 30m); 0 runs once")
    args = ap.parse_args(argv)
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
    redact.install()
    logging.getLogger("qiskit").setLevel(logging.WARNING)
    logging.getLogger("qiskit_ibm_runtime").setLevel(logging.WARNING)

    from app.observability import init_sentry

    init_sentry()
    for sig in (signal.SIGTERM, signal.SIGINT):
        signal.signal(sig, lambda *_: _stop.set())

    if args.every:
        _beat()
        threading.Thread(target=_heartbeat, daemon=True).start()
    while True:
        source = pick_source(args.source)
        try:
            seen, inserted, failed = collect_once(source)
            log.info("source=%s devices=%d inserted=%d failed=%d", source, seen, inserted, failed)
            if not failed:
                _ping()
        except Exception as e:
            if not args.every:
                raise
            log.exception("collect failed: %s", type(e).__name__)
            try:
                import sentry_sdk

                sentry_sdk.capture_exception(e)
            except ImportError:
                pass
        if not args.every:
            return 0
        if _stop.wait(args.every):
            return 0


if __name__ == "__main__":
    sys.exit(main())
