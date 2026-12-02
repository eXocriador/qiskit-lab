import { ordered, type Circuit } from './circuit';
import { formatAngle } from './qasm';

/** Runnable Qiskit Python of the same circuit, for the code view. */
export function toQiskit(c: Circuit, shots = 1024): string {
  const measured = c.ops.some((op) => op.gate === 'measure');
  const body = ordered(c).map((op) => {
    if (op.gate === 'measure') return `qc.measure(${op.qubits[0]}, ${op.qubits[0]})`;
    const args = op.qubits.join(', ');
    return op.theta !== undefined ? `qc.${op.gate}(${formatAngle(op.theta)}, ${args})` : `qc.${op.gate}(${args})`;
  });
  const usesPi = c.ops.some((op) => op.theta !== undefined && formatAngle(op.theta).includes('pi'));
  return [
    ...(usesPi ? ['from math import pi', ''] : []),
    'from qiskit import QuantumCircuit',
    'from qiskit_aer.primitives import SamplerV2',
    '',
    measured ? `qc = QuantumCircuit(${c.qubits}, ${c.qubits})` : `qc = QuantumCircuit(${c.qubits})`,
    ...body,
    ...(measured ? [] : ['qc.measure_all()']),
    '',
    `result = SamplerV2().run([qc], shots=${shots}).result()`,
    `print(result[0].data.${measured ? 'c' : 'meas'}.get_counts())`,
    '',
  ].join('\n');
}
