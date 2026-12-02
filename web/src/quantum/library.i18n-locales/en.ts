import type { LibraryTexts } from '../library.i18n';

const en: LibraryTexts = {
  'group.basics': 'Basics',
  'group.entanglement': 'Entanglement',
  'group.communication': 'Communication',
  'group.algorithms': 'Algorithms',
  'group.blocks': 'Building blocks',
  'group.random': 'Random numbers',

  'superposition.name': 'Superposition',
  'superposition.what': 'One qubit turned into an even mix of 0 and 1.',
  'superposition.look': '0 and 1 come up half the time each.',
  'superposition.idea': 'Every qubit starts at 0. The H gate turns it into a mix of 0 and 1, and measuring it picks one of the two at random. The answer is not hidden until you look: it is not decided at all.',
  'superposition.used': 'Nearly every quantum algorithm opens with it: a mix lets one circuit work on many inputs at once.',

  'interference.name': 'Interference',
  'interference.what': 'Two H gates in a row bring the qubit back to 0.',
  'interference.look': '0 every time, although one H alone gives 0 or 1 at random.',
  'interference.idea': 'A qubit’s odds carry a sign, like the crests and troughs of waves. After the second H the two routes to 1 have opposite signs and cancel; the two routes to 0 add up.',
  'interference.used': 'This is how every quantum algorithm wins: it arranges cancellations so wrong answers fade and the right one grows.',

  'bell.name': 'Bell pair',
  'bell.what': 'Two qubits linked so that their readings always match.',
  'bell.look': '00 and 11 half the time each; 01 and 10 never.',
  'bell.idea': 'H makes q0 random. CX (a controlled flip: it flips q1 only when q0 is 1) passes that randomness on to q1. Neither qubit has a value of its own, yet the two always agree; this link is called entanglement.',
  'bell.used': 'The basic resource of quantum networks, teleportation and quantum key exchange.',

  'ghz.name': 'GHZ state',
  'ghz.what': 'Three qubits that always agree, named after Greenberger, Horne and Zeilinger.',
  'ghz.look': '000 and 111 half the time each, nothing in between.',
  'ghz.idea': 'A Bell pair grown by one more CX. Read any one of the three and you know the other two. Each further qubit costs one more CX, so the same chain works for all eight.',
  'ghz.used': 'A standard test of how well a chip holds many qubits entangled, and a part of error-correcting codes.',

  'w.name': 'W state',
  'w.what': 'Three qubits that share a single 1.',
  'w.look': '001, 010 and 100 a third of the time each.',
  'w.idea': 'Exactly one qubit is 1, and none of them knows which. Read one and find 0, and the other two stay linked; in the GHZ state that one reading would end the link for all.',
  'w.used': 'Its link survives losing a qubit, which makes it a candidate for sending quantum states over lossy lines.',

  'superdense.name': 'Superdense coding',
  'superdense.what': 'Two bits of a message delivered by sending one qubit.',
  'superdense.look': '11 every time: the message arrived. Remove the X or the Z and it reads 01 or 10.',
  'superdense.idea': 'Alice and Bob share a Bell pair in advance. Alice writes her two bits onto her qubit, X for one and Z (a sign change) for the other, and sends only that qubit. Bob undoes the pair with CX and H and reads both bits.',
  'superdense.used': 'It shows that shared entanglement doubles what one qubit can carry; it is studied for quantum networks.',

  'teleport.name': 'Teleportation',
  'teleport.what': 'The state of q0 rebuilt on q2 through one entangled pair.',
  'teleport.look': 'q2, the first digit, is 0 in every reading: the state arrived.',
  'teleport.idea': 'q0 holds a tilted state, and q1 and q2 share a Bell pair. Combining q0 with q1 and passing two results on to q2 rebuilds the state there, and the original is used up. The last gate tilts q2 back, so a 0 proves the right state arrived.',
  'teleport.used': 'How quantum networks will move qubits between machines, and a step inside many error-correction schemes.',

  'deutsch.name': 'Deutsch',
  'deutsch.what': 'Learns whether a hidden rule gives the same answer for 0 and for 1, asking it once.',
  'deutsch.look': 'q0 reads 1 every time: the two answers differ. A 0 would mean they match.',
  'deutsch.idea': 'The rule is a box that turns one bit into another; here it is the CX, which passes its input through. An ordinary computer must try both 0 and 1. Here q0 goes in as a mix of both, and interference leaves one reading that answers the question.',
  'deutsch.used': 'The first proof, in 1985, that a quantum computer can need fewer questions than any ordinary one.',

  'dj.name': 'Deutsch–Jozsa',
  'dj.what': 'Learns whether a rule on three bits is constant or balanced, in one run.',
  'dj.look': 'Never 000, so the rule is balanced. A constant rule would read 000 every time.',
  'dj.idea': 'A constant rule gives the same answer for all eight inputs; a balanced one gives 0 for half of them and 1 for the rest. An ordinary computer may need five tries to be sure, while one run suffices here because all eight inputs go in as one mix. This rule copies x2 and flips it when x0 and x1 are both 1.',
  'dj.used': 'A textbook case of a quantum speed-up; its trick of asking about the whole rule at once returns in real algorithms.',

  'bv.name': 'Bernstein–Vazirani',
  'bv.what': 'Finds a hidden three-bit string in one run.',
  'bv.look': '101 every time: that is the hidden string.',
  'bv.idea': 'The rule compares your input with a secret string and says only whether they share an odd number of 1s. Ordinarily that takes one question per bit; here one run returns the whole string. The secret is in the CX gates: one from each position that is 1.',
  'bv.used': 'It shows a quantum computer reading a whole hidden pattern at once, a trick reused inside larger algorithms.',

  'grover2.name': 'Search among four',
  'grover2.what': 'Finds the marked one of four items with a single look.',
  'grover2.look': '11 every time: the marked item.',
  'grover2.idea': 'The first CZ marks 11 by flipping its sign. The gates after it grow whatever is marked and shrink the rest. With four items one round lands exactly on the answer.',
  'grover2.used': 'Grover’s search checks an unsorted list of N items in about √N looks instead of N, speeding up many trial-and-error problems.',

  'grover3.name': 'Search among eight',
  'grover3.what': 'Finds the marked one of eight items in two rounds.',
  'grover3.look': '101 about 95 times in 100; every other item less than 1 time in 100.',
  'grover3.idea': 'The same two steps, mark and grow, done twice. With eight items the odds cannot reach exactly 100; a third round would overshoot and lower them again.',
  'grover3.used': 'Any problem where checking an answer is easy but finding one means trying them all: schedules, codes, puzzles. The rounds needed grow like √N, about 25 for a thousand items.',

  'qft.name': 'Quantum Fourier transform',
  'qft.what': 'Finds the rhythm in a pattern of numbers.',
  'qft.look': '000 and 100 half the time each: a pattern that repeats every 2 steps.',
  'qft.idea': 'The input holds 0, 2, 4 and 6 at once, every second number. The transform turns “repeats every 2” into readings that are multiples of 8 ÷ 2 = 4. It is made of H gates and controlled turns of the phase, the hidden angle of each state; each turn is drawn here as P and CX gates.',
  'qft.used': 'The heart of Shor’s algorithm for factoring large numbers, the one that threatens today’s internet encryption.',

  'phase.name': 'Phase estimation',
  'phase.what': 'Measures how far a gate turns a qubit, as a binary fraction.',
  'phase.look': '01 every time: one quarter of a full turn.',
  'phase.idea': 'S turns the hidden angle of state 1 by a quarter, and no reading of that qubit alone can show it. Two counting qubits apply S once and twice under their control, and an inverse Fourier transform turns the turns they collected into a number you can read.',
  'phase.used': 'The engine of quantum chemistry and of Shor’s algorithm: it reads energies and periods out as numbers.',

  'swaptest.name': 'Swap test',
  'swaptest.what': 'Measures how alike two qubit states are without reading either of them.',
  'swaptest.look': '0 three times in four: the states are half alike. Identical states would always give 0, opposite ones 0 half the time.',
  'swaptest.idea': 'q1 is an even mix and q2 is 0. A swap of the two, controlled by q0 and set between two H gates, makes q0 read 0 more often the more alike they are: half the time, plus half of their likeness.',
  'swaptest.used': 'A building block of quantum machine learning, where comparing states is the basic step.',

  'random.name': 'Coin and number',
  'random.what': 'A qubit read as a coin, or several read as a number.',
  'random.look': '0 and 1 come up half the time each.',
  'random.idea': 'H on each qubit, then a reading: each qubit gives one fair random bit, and k qubits give a number from 0 to 2ᵏ − 1. A reading past the range you asked for is thrown away and taken again, so every number keeps equal odds.',
  'random.used': 'Quantum random number generators built on this effect supply keys for encryption and draws for lotteries.',
};

export default en;
