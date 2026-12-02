import { GATES, GATE_IDS, MAX_OPS, validate, type Circuit, type Op } from './circuit';

const VERSION = 1;
export const MAX_SHARE_LENGTH = 4096;
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const STEP = Math.PI / 256;

function toBase64Url(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const n = (bytes[i]! << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
    const chars = Math.min(4, Math.ceil(((bytes.length - i) * 8) / 6));
    for (let k = 0; k < chars; k++) out += ALPHABET[(n >> (18 - 6 * k)) & 63];
  }
  return out;
}

function fromBase64Url(text: string): Uint8Array | null {
  if (text.length % 4 === 1) return null;
  const out = new Uint8Array(Math.floor((text.length * 6) / 8));
  let acc = 0, bits = 0, o = 0;
  for (const ch of text) {
    const v = ALPHABET.indexOf(ch);
    if (v < 0) return null;
    acc = (acc << 6) | v;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out[o++] = (acc >> bits) & 255;
    }
  }
  return out;
}

/**
 * Layout v1: version, qubits, then per op: gate index | angle tag << 5, column, qubits at 3 bits
 * each (1 byte, 2 for ccx), and the angle — int16 multiple of π/256, or float64 when it is not one.
 */
export function encode(c: Circuit): string {
  const bytes: number[] = [VERSION, c.qubits];
  for (const op of c.ops) {
    const gi = GATE_IDS.indexOf(op.gate);
    let tag = 0;
    let k = 0;
    if (op.theta !== undefined) {
      k = Math.round(op.theta / STEP);
      tag = Math.abs(op.theta - k * STEP) < 1e-12 && Math.abs(k) < 32768 ? 1 : 2;
    }
    bytes.push(gi | (tag << 5), op.col);
    const packed = op.qubits.reduce((acc, q, i) => acc | (q << (3 * i)), 0);
    bytes.push(packed & 255);
    if (op.qubits.length > 2) bytes.push(packed >> 8);
    if (tag === 1) bytes.push(k & 255, (k >> 8) & 255);
    if (tag === 2) {
      const f = new Uint8Array(new Float64Array([op.theta!]).buffer);
      bytes.push(...f);
    }
  }
  return toBase64Url(Uint8Array.from(bytes));
}

export function decode(text: string): Circuit | null {
  if (typeof text !== 'string' || text.length < 3 || text.length > MAX_SHARE_LENGTH) return null;
  const b = fromBase64Url(text);
  if (!b || b[0] !== VERSION || b.length < 2) return null;
  const circuit: Circuit = { qubits: b[1]!, ops: [] };
  let i = 2;
  while (i < b.length) {
    if (circuit.ops.length >= MAX_OPS) return null;
    const head = b[i++]!;
    const gate = GATE_IDS[head & 31];
    const tag = head >> 5;
    if (!gate || tag > 2) return null;
    const spec = GATES[gate];
    if ((tag === 0) === spec.angle) return null;
    const col = b[i++];
    let packed = b[i++];
    if (col === undefined || packed === undefined) return null;
    if (spec.arity > 2) {
      const hi = b[i++];
      if (hi === undefined) return null;
      packed |= hi << 8;
    }
    const op: Op = { gate, qubits: Array.from({ length: spec.arity }, (_, k) => (packed! >> (3 * k)) & 7), col };
    if (tag === 1) {
      if (i + 2 > b.length) return null;
      op.theta = (((b[i]! | (b[i + 1]! << 8)) << 16) >> 16) * STEP;
      i += 2;
    } else if (tag === 2) {
      if (i + 8 > b.length) return null;
      op.theta = new Float64Array(b.slice(i, i + 8).buffer)[0]!;
      i += 8;
    }
    circuit.ops.push(op);
  }
  return validate(circuit) ? null : circuit;
}
