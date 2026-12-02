import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { GATES, keeps, moveOp, removeOp, setTheta, type Circuit, type GateId, type Op } from '../../quantum/circuit';
import { MISSIONS, check, startCircuit } from '../../quantum/missions';
import { SOLUTIONS } from '../../quantum/solutions.fixture';
import { Composer } from './Composer';
import { LAB as LAB_LOADER } from './i18n';

const LAB = await LAB_LOADER.every();

const t = LAB.uk;
const CELL = 52;
const ROW = 72;
const LABEL = 36;

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  Element.prototype.setPointerCapture ??= () => {};
  // Every box covers the page, so a cell's pixel position is its grid position.
  Element.prototype.getBoundingClientRect = () => ({ left: 0, top: 0, right: 4000, bottom: 4000, width: 4000, height: 4000, x: 0, y: 0, toJSON: () => ({}) });
});

let root: Root | null = null;
let host: HTMLElement | null = null;
afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
});

function mount(start: Circuit, locked?: readonly Op[]) {
  const seen: { now: Circuit; edits: number } = { now: start, edits: 0 };
  function Harness() {
    const [c, setC] = useState(start);
    return (
      <Composer
        circuit={c}
        step={null}
        onStep={() => {}}
        locked={locked}
        onEdit={(next) => {
          seen.now = next;
          seen.edits++;
          setC(next);
        }}
      />
    );
  }
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  act(() => root!.render(<Harness />));
  return seen;
}

const opButton = (i: number) => host!.querySelector<HTMLButtonElement>(`[data-op="${i}"]`)!;
const status = () => host!.querySelector('[role="status"]')!.textContent ?? '';
const key = (el: Element, k: string) => act(() => void el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true })));
const keyClick = (el: Element) => act(() => void el.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 0 })));

function pointer(el: Element, type: string, x: number, y: number) {
  const e = new MouseEvent(type, { bubbles: true, button: 0, clientX: x, clientY: y });
  Object.defineProperty(e, 'pointerId', { value: 1 });
  act(() => void el.dispatchEvent(e));
}
const at = (q: number, col: number): [number, number] => [LABEL + col * CELL + CELL / 2, q * ROW + ROW / 2];
function drag(el: Element, from: [number, number], to: [number, number]) {
  pointer(el, 'pointerdown', ...from);
  pointer(el, 'pointermove', ...to);
  pointer(el, 'pointerup', ...to);
}

const H: Op = { gate: 'h', qubits: [0], col: 0 };
const RY: Op = { gate: 'ry', qubits: [1], col: 1, theta: 1.2 };
const X: Op = { gate: 'x', qubits: [1], col: 0 };
const start: Circuit = { qubits: 2, ops: [H, RY, X] };

describe('locked gates in the composer', () => {
  it('refuses to remove a given gate and says why; removes a free one', () => {
    const seen = mount(start, [H, RY]);
    key(opButton(0), 'Delete');
    expect(seen.edits).toBe(0);
    expect(status()).toContain(t.lockedGate);
    key(opButton(2), 'Delete');
    expect(seen.now.ops).toEqual([H, RY]);
  });

  it('does not drag a given gate; drags a free one', () => {
    const seen = mount(start, [H, RY]);
    drag(opButton(0), at(0, 0), at(0, 3));
    expect(seen.edits).toBe(0);
    drag(opButton(2), at(1, 0), at(1, 3));
    expect(seen.now.ops).toEqual([H, RY, { ...X, col: 3 }]);
  });

  it('shows no move, remove or angle controls for a given gate', () => {
    mount(start, [H, RY]);
    keyClick(opButton(1));
    expect(status()).toContain(t.lockedGate);
    const labels = [...host!.querySelectorAll('[role="status"] button')].map((b) => b.getAttribute('aria-label') ?? b.textContent);
    expect(labels).toEqual([]);
    keyClick(opButton(2));
    expect(host!.querySelector('[role="status"]')!.textContent).toContain(t.remove);
    expect(host!.querySelectorAll('[data-locked]')).toHaveLength(2);
  });

  it('leaves Build alone without the prop', () => {
    const seen = mount(start);
    expect(host!.querySelectorAll('[data-locked]')).toHaveLength(0);
    key(opButton(0), 'Delete');
    expect(seen.now.ops).toEqual([RY, X]);
  });

  it('the guard catches move, remove and angle edits of a given gate', () => {
    const locked = [H, RY];
    const ok = (e: ReturnType<typeof moveOp>) => e.ok && keeps(e.circuit, locked);
    expect(ok(moveOp(start, 0, { col: 4 }))).toBe(false);
    expect(ok(removeOp(start, 1))).toBe(false);
    expect(ok(setTheta(start, 1, 0.5))).toBe(false);
    expect(ok(moveOp(start, 2, { col: 4 }))).toBe(true);
    expect(ok(removeOp(start, 2))).toBe(true);
  });
});

describe('every mission solved through the composer with its given gates locked', () => {
  for (const m of MISSIONS) {
    const solution = (SOLUTIONS as Partial<Record<string, Op[]>>)[m.id];
    if (!solution) continue;
    it(m.id, () => {
      const seen = mount(startCircuit(m), m.start);
      let armed: GateId | null = null;
      for (const o of solution) {
        if (armed !== o.gate) {
          keyClick(host!.querySelector(`[role="toolbar"] button[aria-label="${t[`g_${o.gate}`]}"]`)!);
          armed = o.gate;
        }
        for (const q of o.qubits) {
          const cell = host!.querySelector(`[data-cell="${q}:${o.col}"]`);
          expect(cell, `${m.id}: ${o.gate} q${q} step ${o.col + 1}`).not.toBeNull();
          act(() => (cell as HTMLButtonElement).click());
        }
        expect(GATES[o.gate].arity).toBe(o.qubits.length);
      }
      expect(keeps(seen.now, m.start)).toBe(true);
      expect(check(m, seen.now).done).toBe(true);
    });
  }
});
