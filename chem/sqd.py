"""Ground-state energy of a molecule with SQD (sample-based quantum diagonalization).

Pipeline, following IBM's SQD tutorial:
  PySCF builds the molecule → CCSD amplitudes seed an LUCJ circuit (ffsim) →
  bitstrings are sampled (uniform noise / ideal statevector / a real QPU) →
  qiskit-addon-sqd projects the Hamiltonian onto the sampled determinants and
  diagonalizes it classically.

The point of the experiment is the comparison of sample sources under the same
SQD budget: do quantum samples get closer to the exact energy than random ones?

Needs the `chem` dependency group: `uv sync --group chem`.
"""

from dataclasses import dataclass
from functools import partial
from math import comb
from typing import Any

import ffsim
import numpy as np
import pyscf
import pyscf.cc
from qiskit import QuantumCircuit, QuantumRegister
from qiskit.primitives import BitArray
from qiskit_addon_sqd.fermion import diagonalize_fermionic_hamiltonian, solve_sci_batch

# Above this many determinants, exact FCI on a laptop gets slow; skip it.
MAX_FCI_DIM = 20_000_000


@dataclass
class Problem:
    name: str
    mol_data: ffsim.MolecularData
    norb: int
    nelec: tuple[int, int]
    e_hf: float
    e_ccsd: float
    e_exact: float | None  # FCI in the active space, None if too large
    t1: np.ndarray
    t2: np.ndarray

    @property
    def qubits(self) -> int:
        return 2 * self.norb

    @property
    def fci_dim(self) -> int:
        return comb(self.norb, self.nelec[0]) * comb(self.norb, self.nelec[1])


def n2(basis: str = "sto-3g", bond: float = 1.09768, n_frozen: int = 2, ncas: int | None = None) -> Problem:
    """N2 at the given bond length (Å). Active space: drop `n_frozen` core orbitals, keep `ncas`."""
    mol = pyscf.gto.Mole()
    mol.build(atom=[["N", (0, 0, 0)], ["N", (0, 0, bond)]], basis=basis, symmetry="Dooh", verbose=0)
    mf = pyscf.scf.RHF(mol).run()
    stop = mol.nao_nr() if ncas is None else n_frozen + ncas
    active = range(n_frozen, stop)
    mol_data = ffsim.MolecularData.from_scf(mf, active_space=active)
    # CCSD on the real RHF, with everything outside the active space frozen.
    frozen = [i for i in range(mol.nao_nr()) if i not in active]
    ccsd = pyscf.cc.CCSD(mf, frozen=frozen).run()
    p = Problem(
        name=f"N2/{basis}/({mol_data.nelec[0] + mol_data.nelec[1]}e,{mol_data.norb}o)",
        mol_data=mol_data,
        norb=mol_data.norb,
        nelec=mol_data.nelec,
        e_hf=mol_data.hf_energy,
        e_ccsd=ccsd.e_tot,
        e_exact=None,
        t1=ccsd.t1,
        t2=ccsd.t2,
    )
    if p.fci_dim <= MAX_FCI_DIM:
        mol_data.run_fci()
        p.e_exact = mol_data.fci_energy
    return p


def lucj(p: Problem, n_reps: int = 1, optimize: bool = False) -> ffsim.UCJOpSpinBalanced:
    """LUCJ ansatz from CCSD amplitudes; heavy-hex friendly pairs (as in the IBM tutorial).

    `optimize=True` fits the compressed factorization of t2 (IBM's hardware run uses it).
    """
    pairs_aa = [(i, i + 1) for i in range(p.norb - 1)]
    pairs_ab = [(i, i) for i in range(0, p.norb, 4)]
    return ffsim.UCJOpSpinBalanced.from_t_amplitudes(
        p.t2, t1=p.t1, n_reps=n_reps, interaction_pairs=(pairs_aa, pairs_ab), optimize=optimize
    )


def circuit(p: Problem, op: ffsim.UCJOpSpinBalanced) -> QuantumCircuit:
    q = QuantumRegister(p.qubits)
    qc = QuantumCircuit(q)
    qc.append(ffsim.qiskit.PrepareHartreeFockJW(p.norb, p.nelec), q)
    qc.append(ffsim.qiskit.UCJOpSpinBalancedJW(op), q)
    qc.measure_all()
    return qc


def samples_random(p: Problem, shots: int, seed: int = 0) -> BitArray:
    """Uniform random bitstrings: the 'no quantum computer' baseline."""
    rng = np.random.default_rng(seed)
    bits = rng.integers(0, 2, size=(shots, p.qubits), dtype=np.uint8)
    return BitArray.from_bool_array(bits.astype(bool))


def samples_ideal(p: Problem, op: ffsim.UCJOpSpinBalanced, shots: int, seed: int = 0) -> BitArray:
    """Noise-free samples of the LUCJ state (exact statevector, what a perfect QPU would give)."""
    vec = ffsim.apply_unitary(ffsim.hartree_fock_state(p.norb, p.nelec), op, norb=p.norb, nelec=p.nelec)
    strings = ffsim.sample_state_vector(vec, norb=p.norb, nelec=p.nelec, shots=shots, seed=seed)
    return BitArray.from_samples(strings, num_bits=p.qubits)


def valid_fraction(p: Problem, bits: BitArray) -> float:
    """Share of samples with the right number of alpha and beta electrons."""
    b = bits.to_bool_array(order="little")  # column i = qubit i; alpha = 0..norb-1
    n_a, n_b = b[:, : p.norb].sum(1), b[:, p.norb :].sum(1)
    return float(((n_a == p.nelec[0]) & (n_b == p.nelec[1])).mean())


@dataclass
class SQDResult:
    energy: float
    subspace_dim: int
    history: list[float]


def run_sqd(
    p: Problem,
    bits: BitArray,
    *,
    samples_per_batch: int = 300,
    num_batches: int = 3,
    max_iterations: int = 5,
    max_dim: int | None = None,
    seed: int = 0,
) -> SQDResult:
    h = p.mol_data.hamiltonian
    history: list[float] = []

    def cb(results: list[Any]) -> None:
        history.append(min(r.energy for r in results) + h.constant)

    res = diagonalize_fermionic_hamiltonian(
        h.one_body_tensor,
        h.two_body_tensor,
        bits,
        samples_per_batch=samples_per_batch,
        norb=p.norb,
        nelec=p.nelec,
        num_batches=num_batches,
        max_iterations=max_iterations,
        max_dim=max_dim,
        energy_tol=1e-6,
        occupancies_tol=1e-4,
        sci_solver=partial(solve_sci_batch, spin_sq=0.0, max_cycle=200),
        symmetrize_spin=True,
        carryover_threshold=1e-4,
        callback=cb,
        seed=seed,
    )
    dim = int(np.prod(res.sci_state.amplitudes.shape))
    return SQDResult(energy=res.energy + h.constant, subspace_dim=dim, history=history)
