import { order } from '../i18n-helpers';

const en = {
  title: 'Circuit library',
  lead: 'Known circuits explained in plain words. Open any of them in Build to change it and run it.',
  all: 'All circuits',
  open: 'Open in Build',
  used: 'Where it is used',
  qubits: (n: number) => (n === 1 ? '1 qubit' : `${n} qubits`),
  odds: (qs: number[]) => `What you would measure, ${order(qs, 'then')}`,
  drawing: (name: string) => `Circuit: ${name}`,
  coin: 'Quantum coin',
  toss: 'Toss',
  tosses: (n: number) => (n === 1 ? '1 toss' : `${n} tosses`),
  pick: 'A number from 1 to N',
  upTo: 'From 1 to',
  draw: 'Draw',
  readings: 'Readings count from 0, so all zeros mean 1.',
  past: (v: number, n: number) => `${v}, more than ${n}: read again`,
  result: 'Result',
  honest:
    'This is a simulated qubit: your browser works out the odds and picks with a pseudo-random formula, as any app does. A real chip takes each bit from a physical measurement that no formula predicts, though its readings lean slightly toward 0 and need evening out.',
};

export default en;
