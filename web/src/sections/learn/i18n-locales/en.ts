import { list } from '../i18n-helpers';

const en = {
  title: 'Learn quantum computing',
  lead: 'Ten short experiments on the circuit, from one qubit to teleportation and search. No physics needed; progress stays in this browser.',
  path: 'Experiments',
  progress: (done: number, total: number) => `${done} of ${total} done`,
  start: (title: string) => `Start: ${title}`,
  resume: (title: string) => `Continue: ${title}`,
  allDone: 'Every experiment is done. Each one stays open to try again.',
  done: 'Done',
  next: 'Next',
  locked: 'Locked',
  opensAfter: (titles: string[]) => `Opens after ${list(titles, 'or')}`,
  back: 'All experiments',
  step: (n: number, total: number) => `${n} of ${total}`,
  goal: 'Goal.',
  uses: (gates: string[]) => `Gates: ${gates.join(', ')}`,
  match: 'Match with the goal',
  hint: 'Hint',
  moreHint: 'Another hint',
  showHow: 'Show how',
  reset: 'Reset',
  notHere: (gate: string, gates: string[]) => `${gate} is not part of this experiment. Use ${list(gates, 'or')}.`,
  fixedQubits: 'This experiment has a fixed number of qubits.',
  reached: 'Goal reached',
  goNext: (title: string) => `Next: ${title}`,
  toPath: 'Back to all experiments',
  openInBuild: 'Open this circuit in Build',
  lockedLead: 'Finish one of these first:',
  leaked: (pct: string) => `${pct} of runs gave 01 or 10, which an ideal pair never gives: those are the chip’s errors.`,
};

export default en;
