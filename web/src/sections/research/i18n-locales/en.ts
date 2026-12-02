import type UK from './uk';

type Shape = typeof UK;

const en: Shape = {
  title: 'Can a quantum computer help find a molecule’s energy?',
  lead: 'We test it on nitrogen, N₂. Each dot is one way to compute its energy; the further left, the closer to the truth.',
  verdict: 'What the numbers say',
  methodTitle: 'How it was done',
  unit: 'mHa',
  loading: 'Loading…',
  loadFailed: 'Failed to load',
  retry: 'Retry',

  sqdLead:
    'SQD (sample-based quantum diagonalization) is IBM’s hybrid method: a quantum circuit proposes electron configurations, and a classical computer searches for the energy among them only. The question: are the quantum circuit’s proposals better than random noise on the same budget?',
  sqdSetup: (molecule, qubits, dim, maxDim) =>
    `${molecule}, ${qubits} qubits, full space of ${dim} configurations. The SQD budget is the same for every source: up to ${maxDim}×${maxDim} configurations.`,
  bond: 'Bond length',
  bondEq: 'equilibrium',
  bondStretched: 'stretched',
  bondHint:
    'At equilibrium classical chemistry does well. Stretch the bond and the electrons become strongly correlated — that is where approximate classical methods break, and where quantum proposals make sense.',
  errorChart: 'Error vs the exact energy, mHa (lower is better, log scale)',
  chemAccuracy: 'chemical accuracy',
  below: 'below exact: the method “found” an impossible energy',
  notYet: 'not run yet',
  method_hf: 'Hartree–Fock',
  method_ccsd: 'CCSD (classical)',
  method_random: 'Random guesses',
  method_ideal: 'Ideal quantum circuit',
  method_ibm: 'Real IBM chip',
  methodNote_hf: 'the simplest classical approximation',
  methodNote_ccsd: 'gold standard of classical chemistry',
  methodNote_random: 'SQD with no quantum computer',
  methodNote_ideal: 'SQD on a noise-free simulation',
  methodNote_ibm: 'SQD on a real processor',
  convergence: 'SQD convergence by iteration, mHa',
  iteration: 'iteration',
  runs: 'Runs',
  colDate: 'Date',
  colSource: 'Source',
  colQubits: 'Qubits',
  colSubspace: 'Subspace',
  colError: 'Error, mHa',
  colRaw: 'Raw data',
  colValid: 'Valid samples',
  ofFull: 'of full',
  rawJson: 'JSON',
  energyHa: 'Energy, Ha',
  take_ccsdBest: 'Classical CCSD beats every SQD variant here — no quantum computer needed.',
  take_ccsdBroken: 'CCSD breaks: its energy drops below exact, which an honest method cannot do.',
  take_quantumBetter: 'The ideal quantum circuit’s proposals give a smaller error than noise on the same budget.',
  take_noiseBetter: 'Random noise does no worse than the quantum circuit here — the space is too small for the circuit to help.',
};

export default en;
