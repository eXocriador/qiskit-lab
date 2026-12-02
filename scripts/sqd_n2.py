"""N2 ground-state energy with SQD, from random, ideal or real-QPU samples.

    uv sync --group chem
    uv run --group chem python -m scripts.sqd_n2 --source random --bond 2.2
    uv run --group chem python -m scripts.sqd_n2 --source ideal  --bond 2.2
    set -a; . ./.env; set +a
    uv run --group chem python -m scripts.sqd_n2 --source ibm --bond 2.2 --dry-run   # transpile only, no quota
    uv run --group chem python -m scripts.sqd_n2 --source ibm --bond 2.2             # spends QPU time

Every run writes results/<timestamp>-<source>.json (energies, errors, settings);
ibm runs also keep the raw samples in results/<timestamp>-ibm.npz.
"""

import argparse
import json
import os
import time
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import numpy as np
from qiskit.primitives import BitArray

from chem import sqd

RESULTS = Path(__file__).resolve().parent.parent / "results"


def ibm_samples(p: sqd.Problem, op: Any, shots: int, dry_run: bool, stamp: str) -> tuple[BitArray | None, dict]:
    import ffsim
    from qiskit.transpiler.preset_passmanagers import generate_preset_pass_manager
    from qiskit_ibm_runtime import QiskitRuntimeService
    from qiskit_ibm_runtime import SamplerV2 as Sampler

    service = QiskitRuntimeService(
        channel="ibm_quantum_platform",
        token=os.environ["IBM_QUANTUM_TOKEN"],
        instance=os.environ.get("IBM_QUANTUM_INSTANCE") or None,
    )
    backend = (
        service.backend(os.environ["IBM_BACKEND"])
        if os.environ.get("IBM_BACKEND")
        else (service.least_busy(operational=True, simulator=False))
    )
    pm = generate_preset_pass_manager(optimization_level=3, backend=backend)
    pm.pre_init = ffsim.qiskit.PRE_INIT
    isa = pm.run(sqd.circuit(p, op))
    ops = dict(isa.count_ops())
    meta = {"backend": backend.name, "depth": isa.depth(), "ops": ops}
    print(f"backend {backend.name}: depth {meta['depth']}, 2q gates {ops.get('cz', 0) + ops.get('ecr', 0)}")
    if dry_run:
        return None, meta
    job = Sampler(mode=backend).run([isa], shots=shots)
    meta["job_id"] = job.job_id()
    print("job id:", meta["job_id"], "- waiting in queue...")
    result = job.result()
    meta["usage_s"] = job.usage()  # billed QPU seconds
    bits = result[0].data.meas
    np.savez_compressed(RESULTS / f"{stamp}-ibm.npz", array=bits.array, num_bits=bits.num_bits)
    return bits, meta


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--source", choices=["random", "ideal", "ibm"], required=True)
    ap.add_argument("--basis", default="6-31g")
    ap.add_argument("--ncas", type=int, default=12, help="active orbitals (qubits = 2*ncas)")
    ap.add_argument("--bond", type=float, default=1.09768, help="N-N distance, Å")
    ap.add_argument("--shots", type=int, default=100_000)
    ap.add_argument("--n-reps", type=int, default=1)
    ap.add_argument("--max-dim", type=int, default=100, help="cap on alpha/beta strings in the subspace")
    ap.add_argument("--samples-per-batch", type=int, default=1000)
    ap.add_argument("--dry-run", action="store_true", help="ibm: transpile and report, don't submit")
    args = ap.parse_args()

    stamp = datetime.now(UTC).strftime("%Y%m%dT%H%M%SZ")
    RESULTS.mkdir(exist_ok=True)

    p = sqd.n2(args.basis, bond=args.bond, ncas=args.ncas)
    op = sqd.lucj(p, n_reps=args.n_reps, optimize=True)
    print(f"{p.name}, bond {args.bond} Å, {p.qubits} qubits, full space {p.fci_dim:,} determinants")

    meta: dict = {}
    if args.source == "random":
        bits = sqd.samples_random(p, args.shots)
    elif args.source == "ideal":
        bits = sqd.samples_ideal(p, op, args.shots)
    else:
        bits, meta = ibm_samples(p, op, args.shots, args.dry_run, stamp)
        if bits is None:
            return

    t = time.time()
    r = sqd.run_sqd(p, bits, samples_per_batch=args.samples_per_batch, max_dim=args.max_dim)
    ref = p.e_exact

    def err(e: float) -> float | None:
        return None if ref is None else round(1000 * (e - ref), 3)

    out = {
        "molecule": p.name,
        "source": args.source,
        "args": vars(args),
        "qubits": p.qubits,
        "fci_dim": p.fci_dim,
        "valid_fraction": sqd.valid_fraction(p, bits),
        "energy": {"exact": ref, "hf": p.e_hf, "ccsd": p.e_ccsd, "sqd": r.energy},
        "error_mha": {"hf": err(p.e_hf), "ccsd": err(p.e_ccsd), "sqd": err(r.energy)},
        "subspace_dim": r.subspace_dim,
        "sqd_history": r.history,
        "sqd_seconds": round(time.time() - t, 1),
        **meta,
    }
    path = RESULTS / f"{stamp}-{args.source}.json"
    path.write_text(json.dumps(out, indent=2, default=str))
    print(json.dumps({k: out[k] for k in ("valid_fraction", "error_mha", "subspace_dim")}, indent=2))
    print("saved", path.relative_to(RESULTS.parent))


if __name__ == "__main__":
    main()
