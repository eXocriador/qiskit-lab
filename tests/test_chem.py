import pytest

pytest.importorskip("pyscf", reason="needs the chem group: uv sync --group chem")

from chem import sqd


@pytest.fixture(scope="module")
def small():
    # N2/STO-3G, (6e,6o): 12 qubits, 400 determinants — seconds on a laptop.
    return sqd.n2("sto-3g", n_frozen=4, ncas=6)


def test_problem_sane(small):
    assert small.qubits == 12 and small.fci_dim == 400
    assert small.e_exact < small.e_ccsd < small.e_hf


def test_ideal_samples_conserve_particles(small):
    bits = sqd.samples_ideal(small, sqd.lucj(small), shots=500)
    assert sqd.valid_fraction(small, bits) == 1.0


def test_sqd_full_space_is_exact(small):
    # Random samples cover the whole tiny space, so SQD must reproduce FCI.
    r = sqd.run_sqd(small, sqd.samples_random(small, 5000), samples_per_batch=200)
    assert abs(r.energy - small.e_exact) < 1e-6


def test_circuit_shape(small):
    qc = sqd.circuit(small, sqd.lucj(small))
    assert qc.num_qubits == 12 and qc.count_ops()["measure"] == 12
