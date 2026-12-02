"""A whole lab run, in a forkserver child under the runner's limits: parse, check and transpile the visitor's
circuit (`sim.prepare`), then the noise model and both Aer runs.

Imports only qiskit, Aer and `app.lab.sim`, so the forkserver stays small next to the app under mem_limit.
"""

import os
import warnings

# Imported first in the forkserver (its preload), before numpy and qiskit start their thread pools. Under the run's
# address-space ceiling every thread's stack counts, and a pool that cannot start its threads aborts the process
# instead of raising MemoryError. A run is single-threaded anyway (`max_parallel_threads=1`).
for _pool in ("OPENBLAS_NUM_THREADS", "OMP_NUM_THREADS", "RAYON_NUM_THREADS"):
    os.environ.setdefault(_pool, "1")

from qiskit.providers import BackendV2, Options
from qiskit.transpiler import Target
from qiskit_aer import AerSimulator
from qiskit_aer.noise import NoiseModel

from app.lab import sim


class _Sub(BackendV2):
    """The device cut down to the qubits a circuit uses; NoiseModel.from_backend reads only `target`."""

    def __init__(self, target: Target):
        super().__init__(name="sub")
        self._target = target

    @property
    def target(self) -> Target:
        return self._target

    @property
    def max_circuits(self) -> None:
        return None

    @classmethod
    def _default_options(cls) -> Options:
        return Options()

    def run(self, *args: object, **kwargs: object) -> None:
        raise NotImplementedError


def simulate(job: dict) -> tuple[dict, dict]:
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        noise = NoiseModel.from_backend(_Sub(job["target"]))
    opts = {"max_parallel_threads": 1, "max_memory_mb": 256, "seed_simulator": job["seed"]}
    ideal = AerSimulator(**opts).run(job["ideal"], shots=job["shots"]).result().get_counts()
    noisy = (
        AerSimulator(method="density_matrix", noise_model=noise, **opts).run(job["noisy"], shots=job["shots"]).result()
    )
    return dict(ideal), dict(noisy.get_counts())


def lab_run(request: dict) -> tuple[dict, dict, dict]:
    """(report, ideal counts, noisy counts) for one visitor circuit; raises `sim.Rejected` on a limit."""
    job, report = sim.prepare(
        request["qasm"], request["target"], request["shots"], request.get("seed"), request.get("layout")
    )
    ideal, noisy = simulate(job)
    return report, ideal, noisy
