"""Run the Bell circuit on a real IBM quantum computer.

Needs IBM_QUANTUM_TOKEN (and optionally IBM_QUANTUM_INSTANCE) in the environment:
    set -a; . ./.env; set +a; uv run scripts/bell_ibm.py
"""

import os

from qiskit.transpiler.preset_passmanagers import generate_preset_pass_manager
from qiskit_ibm_runtime import QiskitRuntimeService
from qiskit_ibm_runtime import SamplerV2 as Sampler

from app.circuits import bell

service = QiskitRuntimeService(
    channel="ibm_quantum_platform",
    token=os.environ["IBM_QUANTUM_TOKEN"],
    instance=os.environ.get("IBM_QUANTUM_INSTANCE") or None,
)
backend = service.least_busy(operational=True, simulator=False)
print("backend:", backend.name)

isa = generate_preset_pass_manager(backend=backend, optimization_level=1).run(bell())
job = Sampler(mode=backend).run([isa], shots=1024)
print("job id:", job.job_id(), "- waiting in queue...")
print("counts:", job.result()[0].data.meas.get_counts())
