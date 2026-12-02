"""A lab run, from parsing the visitor's OpenQASM to both simulations, happens in a child process with CPU,
wall-clock and address-space ceilings, and is killed on overrun. The app process never parses a visitor circuit.

Aer cannot be interrupted from Python, so a thread with a timeout would not stop it. Children come
from a forkserver, not a fork of the app: once /run/* has used Aer, its OpenMP pool makes a forked
child hang (even with Aer single-threaded in the app).

The address-space ceiling needs Linux (`/proc/self/status`); elsewhere a run's memory is not capped, so a public
deployment runs in a Linux container with its own memory limit.
"""

import multiprocessing as mp
import resource
import signal
from multiprocessing.connection import Connection
from typing import TYPE_CHECKING, Any

if TYPE_CHECKING:
    from qiskit.transpiler import Target

CPU_SECONDS = 15
WALL_SECONDS = 30
# Address space a run may add over what the forkserver child already maps (~1.6 GB of it is
# reserved, not used). The heaviest run peaks at 344 MiB of cgroup memory.
EXTRA_MEMORY = 512 * 1024 * 1024

_ctx = mp.get_context("forkserver")
_ctx.set_forkserver_preload(["app.lab.child"])


class Overrun(Exception):
    pass


def _child(conn: Connection, request: dict, cpu: int, memory: int) -> None:
    resource.setrlimit(resource.RLIMIT_CPU, (cpu, cpu + 1))  # a forked child starts at zero CPU time
    mapped = _mapped_bytes()
    if mapped:
        resource.setrlimit(resource.RLIMIT_AS, (mapped + memory, mapped + memory))
    from app.lab.child import lab_run
    from app.lab.sim import Rejected

    try:
        conn.send(("ok", lab_run(request)))
    except Rejected as e:
        conn.send(("rejected", (e.code, e.detail)))
    except MemoryError:
        conn.send(("overrun", "memory"))
    except RuntimeError as e:
        # Out of address space for a thread's stack: the memory ceiling, not a bug.
        conn.send(
            ("overrun", "memory") if "can't start new thread" in str(e) else ("error", f"RuntimeError: {e}"[:400])
        )
    except Exception as e:  # noqa: BLE001 — reported to the parent, the child exits anyway
        conn.send(("error", f"{type(e).__name__}: {e}"[:400]))
    finally:
        conn.close()


def _mapped_bytes() -> int:
    try:
        with open("/proc/self/status") as f:
            for line in f:
                if line.startswith("VmSize:"):
                    return int(line.split()[1]) * 1024
    except OSError:
        pass
    return 0


def lab_request(
    qasm: str, target: Target, shots: int, seed: int | None = None, layout: list[int] | None = None
) -> dict:
    return {"qasm": qasm, "target": target, "shots": shots, "seed": seed, "layout": layout}


def run(request: dict, cpu: int = CPU_SECONDS, wall: int = WALL_SECONDS, memory: int = EXTRA_MEMORY) -> tuple[str, Any]:
    """("ok", (report, ideal, noisy)), ("rejected", (code, detail)), ("overrun", "memory") or ("error", text);
    raises Overrun("time" | "cpu" | "memory") when the child was killed or died without an answer."""
    parent, child = _ctx.Pipe(duplex=False)
    p = _ctx.Process(target=_child, args=(child, request, cpu, memory), daemon=True)
    p.start()
    child.close()
    try:
        if not parent.poll(wall):
            raise Overrun("time")
        try:
            return parent.recv()
        except EOFError:
            # Died without an answer: SIGXCPU (or SIGKILL at the hard limit) is the CPU ceiling; anything else under
            # these limits is a native library that could not allocate (OpenBLAS, a Rust thread pool) and aborted.
            p.join(1)
            cpu_signals = (-signal.SIGXCPU, -signal.SIGKILL)
            raise Overrun("cpu" if p.exitcode in cpu_signals else "memory") from None
    finally:
        parent.close()
        if p.is_alive():
            p.kill()
        p.join(1)
