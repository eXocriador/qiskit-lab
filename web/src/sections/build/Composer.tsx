import { cn } from '../../ui/kit';
import { Tooltip } from '../../ui/tooltip';
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import {
  addOp,
  depth,
  GATES,
  keeps,
  MAX_COLS,
  MAX_QUBITS,
  MIN_QUBITS,
  moveOp,
  opAt,
  removeOp,
  sameOp,
  setQubits,
  setTheta,
  span,
  type Circuit,
  type CircuitError,
  type Edit,
  type GateId,
  type Op,
} from '../../quantum/circuit';
import { Button, GateTile, Screen, Stepper } from '../../ui';
import { useLabT } from './i18n';
import { CELL, Face, Link, ROW } from './gates';
import { FAMILIES, fmtAngle, GLYPH } from './presets';

const LABEL = 36;
const TILE = 40;
const RULER = 28;
const TWELFTH = Math.PI / 12;

type Cell = { q: number; col: number };
type Drag = { gate: GateId; index: number | null; x: number; y: number; cell: Cell | null };
type Press = { id: number; x: number; y: number; gate: GateId; index: number | null; grabQ: number; moved: boolean };

function PaletteFace({ gate }: { gate: GateId }) {
  const arity = GATES[gate].arity;
  if (arity === 1) return <Face gate={gate} />;
  const qubits = Array.from({ length: arity }, (_, i) => i);
  return <Link op={{ gate, qubits, col: 0 }} row={arity === 2 ? 17 : 12} w={TILE} k={arity === 2 ? 0.52 : 0.42} under="var(--surface-lift)" />;
}

function Padlock() {
  return (
    <svg viewBox="0 0 10 10" className="size-2.5" fill="none" stroke="currentColor" strokeWidth={1.3} aria-hidden>
      <rect x="1.75" y="4.5" width="6.5" height="4.5" rx="1" fill="currentColor" stroke="none" />
      <path d="M3.25 4.5V3.25a1.75 1.75 0 0 1 3.5 0V4.5" />
    </svg>
  );
}

function Arrow({ turn }: { turn: number }) {
  return (
    <svg viewBox="0 0 16 16" className="size-4" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" style={{ rotate: `${turn}deg` }} aria-hidden>
      <path d="M13 8H3m4-4L3 8l4 4" />
    </svg>
  );
}

/** The mark of a given gate: a small padlock on the screen's ground, at the tile's corner. */
function Given({ className, style }: { className?: string; style?: CSSProperties }) {
  return (
    <span aria-hidden className={cn('absolute grid size-4 place-items-center rounded-full bg-screen text-ink-secondary shadow-[0_0_0_1px_var(--line-strong)]', className)} style={style}>
      <Padlock />
    </span>
  );
}

const iconButton =
  'relative grid size-9 shrink-0 place-items-center rounded-control text-ink-secondary transition-colors before:absolute before:-inset-0.5 hover:bg-lift hover:text-ink focus-visible:outline-2 focus-visible:outline-focus disabled:pointer-events-none disabled:opacity-35';

export function Composer({
  circuit,
  step,
  onStep,
  onEdit,
  gates,
  fixedQubits,
  locked,
}: {
  /**
   * Given gates: they cannot be moved, removed or turned. Matched by value, not index, so they stay
   * recognised while other gates come and go (a locked op never changes, so its value is stable).
   */
  locked?: readonly Op[];
  /** The palette shows only these; all gates when omitted. */
  gates?: readonly GateId[];
  fixedQubits?: boolean;
  circuit: Circuit;
  /** Columns before this one are applied; null means all of them. */
  step: number | null;
  onStep: (step: number | null) => void;
  onEdit: (c: Circuit, tag?: string) => void;
}) {
  const t = useLabT();
  const n = circuit.qubits;
  const [armed, setArmed] = useState<GateId | null>(null);
  const [pending, setPending] = useState<{ col: number; qubits: number[] } | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [cursor, setCursor] = useState<Cell>({ q: 0, col: 0 });
  const [room, setRoom] = useState(8);
  const press = useRef<Press | null>(null);
  const own = useRef(circuit);
  const scroller = useRef<HTMLDivElement>(null);
  const grid = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const fit = () => setRoom(Math.max(4, Math.floor((el.clientWidth - LABEL - 32) / CELL)));
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // A circuit that arrives from outside (preset, undo, QASM) leaves no gate of ours selected.
  useEffect(() => {
    if (own.current === circuit) return;
    own.current = circuit;
    setSelected(null);
    setPending(null);
  }, [circuit]);
  useEffect(() => {
    if (!notice) return;
    const h = setTimeout(() => setNotice(null), 2600);
    return () => clearTimeout(h);
  }, [notice]);

  const d = depth(circuit);
  const at = step === null ? d : Math.min(step, d);
  const setStep = (k: number) => onStep(k >= d ? null : Math.max(0, k));
  const cols = Math.min(MAX_COLS, Math.max(room, d + 2));
  const sel = selected !== null ? circuit.ops[selected] : undefined;
  const cur: Cell = { q: Math.min(n - 1, cursor.q), col: Math.min(cols - 1, cursor.col) };

  const given = (i: number) => {
    const o = circuit.ops[i];
    return !!o && !!locked?.some((l) => sameOp(l, o));
  };

  const say = (e: CircuitError): string =>
    e === 'occupied' ? t.err_occupied : e === 'after_measure' ? t.err_after_measure : e === 'column' || e === 'too_many_ops' ? t.err_full : t.err_fit;

  function apply(edit: Edit, tag?: string): boolean {
    if (!edit.ok) {
      setNotice(say(edit.error));
      return false;
    }
    // The controls already hide every way to touch a given gate; this catches any path they miss.
    if (locked && !keeps(edit.circuit, locked.filter((l) => circuit.ops.some((o) => sameOp(o, l))))) {
      setNotice(t.lockedGate);
      return false;
    }
    setNotice(null);
    own.current = edit.circuit;
    onEdit(edit.circuit, tag);
    return true;
  }

  function place(gate: GateId, qubits: number[], col: number) {
    const op: Op = GATES[gate].angle ? { gate, qubits, col, theta: Math.PI / 2 } : { gate, qubits, col };
    if (apply(addOp(circuit, op))) setSelected(circuit.ops.length);
  }

  function arm(gate: GateId) {
    setSelected(null);
    setPending(null);
    if (GATES[gate].arity > n) {
      setArmed(null);
      setNotice(t.needWires(GATES[gate].arity));
      return;
    }
    setArmed((a) => (a === gate ? null : gate));
  }

  function tapCell({ q, col }: Cell) {
    setCursor({ q, col });
    if (!armed) {
      setSelected(null);
      return;
    }
    const arity = GATES[armed].arity;
    if (arity === 1) return place(armed, [q], col);
    const chosen = pending && pending.col === col ? pending.qubits : [];
    if (chosen.includes(q)) return;
    const next = [...chosen, q];
    if (next.length < arity) return setPending({ col, qubits: next });
    setPending(null);
    place(armed, next, col);
  }

  function tapOp(index: number) {
    setArmed(null);
    setPending(null);
    setSelected((s) => (s === index ? null : index));
  }

  function drop(p: Press, cell: Cell) {
    if (p.index === null) {
      const a = GATES[p.gate].arity;
      if (a > n) return setNotice(t.needWires(a));
      const down = cell.q + a - 1 < n;
      place(p.gate, Array.from({ length: a }, (_, i) => (down ? cell.q + i : cell.q - i)), cell.col);
      return;
    }
    const op = circuit.ops[p.index];
    if (!op || given(p.index)) return;
    const dq = cell.q - p.grabQ;
    if (dq === 0 && cell.col === op.col) return;
    if (apply(moveOp(circuit, p.index, { col: cell.col, qubits: op.qubits.map((q) => q + dq) }))) setSelected(p.index);
  }

  function cellAt(x: number, y: number): Cell | null {
    const g = grid.current?.getBoundingClientRect();
    const s = scroller.current?.getBoundingClientRect();
    if (!g || !s || x < s.left || x > s.right || y < s.top || y > s.bottom) return null;
    const col = Math.floor((x - g.left - LABEL) / CELL);
    const q = Math.floor((y - g.top) / ROW);
    return col >= 0 && col < cols && q >= 0 && q < n ? { q, col } : null;
  }

  const pressStart = (gate: GateId, index: number | null) => (e: PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    press.current = { id: e.pointerId, x: e.clientX, y: e.clientY, gate, index, grabQ: cellAt(e.clientX, e.clientY)?.q ?? 0, moved: false };
  };
  const pressMove = (e: PointerEvent) => {
    const p = press.current;
    if (!p || p.id !== e.pointerId || (p.index !== null && given(p.index))) return;
    if (!p.moved && Math.hypot(e.clientX - p.x, e.clientY - p.y) < 6) return;
    p.moved = true;
    setDrag({ gate: p.gate, index: p.index, x: e.clientX, y: e.clientY, cell: cellAt(e.clientX, e.clientY) });
  };
  const pressEnd = (e: PointerEvent) => {
    const p = press.current;
    press.current = null;
    if (!p || p.id !== e.pointerId) return;
    setDrag(null);
    if (!p.moved) return p.index === null ? arm(p.gate) : tapOp(p.index);
    const cell = cellAt(e.clientX, e.clientY);
    if (cell) drop(p, cell);
  };
  const pressCancel = () => {
    press.current = null;
    setDrag(null);
  };
  // Pointer taps are handled on release; a click with no pointer behind it is the keyboard.
  const keyClick = (run: () => void) => (e: { detail: number }) => {
    if (e.detail === 0) run();
  };
  const hold = { onPointerMove: pressMove, onPointerUp: pressEnd, onPointerCancel: pressCancel };

  function focusCell(c: Cell) {
    setCursor(c);
    requestAnimationFrame(() => {
      const i = opAt(circuit, c.q, c.col);
      const el = grid.current?.querySelector<HTMLElement>(i >= 0 ? `[data-op="${i}"]` : `[data-cell="${c.q}:${c.col}"]`);
      el?.focus();
    });
  }

  function onGridKey(e: KeyboardEvent, at: Cell, index: number | null) {
    const move: Record<string, [number, number]> = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] };
    const d = move[e.key];
    if (d) {
      e.preventDefault();
      const q = Math.min(n - 1, Math.max(0, at.q + d[0]));
      const col = Math.min(cols - 1, Math.max(0, at.col + d[1]));
      focusCell({ q, col });
    } else if ((e.key === 'Delete' || e.key === 'Backspace') && index !== null) {
      e.preventDefault();
      if (given(index)) {
        setArmed(null);
        setSelected(index);
      } else if (apply(removeOp(circuit, index))) {
        setSelected(null);
        focusCell(at);
      }
    } else if (e.key === 'Escape') {
      setArmed(null);
      setPending(null);
      setSelected(null);
    }
  }

  const shift = (dq: number, dc: number) => {
    if (selected === null || !sel) return;
    apply(moveOp(circuit, selected, { col: sel.col + dc, qubits: sel.qubits.map((q) => q + dq) }));
  };
  const resize = (to: number) => {
    setSelected(null);
    setPending(null);
    apply(setQubits(circuit, to));
  };

  // Each description starts with the gate's name, so "on q0" slots in right after it.
  const describe = (gate: GateId, wires?: string): ReactNode => {
    const text = t[`g_${gate}`];
    const cut = text.indexOf(' ');
    const name = text.slice(0, cut);
    return (
      <>
        <b className="mr-1.5 font-medium text-ink">{wires ? t.gateOn(name, wires) : name}</b>
        {text.slice(cut + 1).replace(/\.$/, '')}
      </>
    );
  };

  let bar: ReactNode;
  if (notice) {
    bar = <p className="font-medium text-critical">{notice}</p>;
  } else if (sel && selected !== null && given(selected)) {
    bar = (
      <>
        <p className="min-w-0 flex-1 basis-52 text-pretty">{describe(sel.gate, sel.qubits.map((q) => `q${q}`).join(', '))}</p>
        <p className="flex items-center gap-2 text-ink">
          <Padlock />
          {t.lockedGate}
        </p>
      </>
    );
  } else if (sel && selected !== null) {
    const [lo, hi] = span(sel);
    const k = sel.theta === undefined ? 0 : Math.round(sel.theta / TWELFTH);
    const turn = (to: number) => apply(setTheta(circuit, selected, to * TWELFTH), `angle:${selected}`);
    bar = (
      <>
        <p className="min-w-0 flex-1 basis-52 text-pretty">{describe(sel.gate, sel.qubits.map((q) => `q${q}`).join(', '))}</p>
        <div className="flex flex-wrap items-center gap-x-1 gap-y-1.5">
          {sel.theta !== undefined && (
            <Stepper
              wide
              className="mr-1.5"
              value={fmtAngle(sel.theta)}
              dec={{ label: `${t.angle} −π/12`, onClick: () => turn(k - 1), disabled: k <= -12 }}
              inc={{ label: `${t.angle} +π/12`, onClick: () => turn(k + 1), disabled: k >= 12 }}
            />
          )}
          <Tooltip text={t.moveLeft}><button type="button" className={iconButton} aria-label={t.moveLeft} disabled={sel.col === 0} onClick={() => shift(0, -1)}><Arrow turn={0} /></button></Tooltip>
          <Tooltip text={t.moveRight}><button type="button" className={iconButton} aria-label={t.moveRight} disabled={sel.col >= MAX_COLS - 1} onClick={() => shift(0, 1)}><Arrow turn={180} /></button></Tooltip>
          <Tooltip text={t.moveUp}><button type="button" className={iconButton} aria-label={t.moveUp} disabled={lo === 0} onClick={() => shift(-1, 0)}><Arrow turn={90} /></button></Tooltip>
          <Tooltip text={t.moveDown}><button type="button" className={iconButton} aria-label={t.moveDown} disabled={hi >= n - 1} onClick={() => shift(1, 0)}><Arrow turn={270} /></button></Tooltip>
          {sel.gate === 'cx' && (
            <Tooltip text={t.flip}>
              <button
                type="button"
                className={iconButton}
                aria-label={t.flip}
                onClick={() => apply(moveOp(circuit, selected, { col: sel.col, qubits: [...sel.qubits].reverse() }))}
              >
                <svg viewBox="0 0 16 16" className="size-4" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M5 13V3m-3 3 3-3 3 3m3-3v10m-3-3 3 3 3-3" />
                </svg>
              </button>
            </Tooltip>
          )}
          <Button variant="ghost" size="sm" onClick={() => apply(removeOp(circuit, selected)) && setSelected(null)}>{t.remove}</Button>
        </div>
      </>
    );
  } else if (armed) {
    const left = GATES[armed].arity - (pending?.qubits.length ?? 0);
    bar = (
      <p className="text-pretty">
        {describe(armed)}. <span className="text-signal-text">{!pending ? t.armedHint : left > 1 ? t.pendingControl : t.pendingTarget}</span>
      </p>
    );
  } else {
    bar = <p>{t.lead}</p>;
  }

  const palette = gates ? FAMILIES.map((f) => ({ ...f, gates: f.gates.filter((g) => gates.includes(g)) })).filter((f) => f.gates.length > 0) : FAMILIES;

  return (
    <div className="grid min-w-0 content-start xl:grid-cols-[15rem_minmax(0,1fr)]">
      <div role="toolbar" aria-label={t.palette} className="flex flex-wrap content-start gap-x-6 gap-y-4 border-b border-line p-4 sm:p-5 xl:grid xl:gap-4 xl:border-r xl:border-b-0">
        {palette.map((f) => (
          <div key={f.id} className="grid content-start gap-2">
            <p className="text-[0.8125rem] leading-tight text-ink-tertiary">
              <span className="mr-1.5 font-medium text-ink">{t[`fam_${f.id}`]}</span>
              {t[`famGloss_${f.id}`]}
            </p>
            <div className="flex flex-wrap gap-1.5">
              {f.gates.map((g) => (
                <Tooltip key={g} text={t[`g_${g}`]}>
                  <button
                    type="button"
                    aria-pressed={armed === g}
                    aria-label={t[`g_${g}`]}
                    onPointerDown={pressStart(g, null)}
                    {...hold}
                    onClick={keyClick(() => arm(g))}
                    className="touch-none rounded-tile transition-transform active:scale-[0.95] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                  >
                    <GateTile family={f.id} selected={armed === g}>
                      <PaletteFace gate={g} />
                    </GateTile>
                  </button>
                </Tooltip>
              ))}
            </div>
          </div>
        ))}
      </div>

      <div className="flex min-w-0 flex-col gap-3.5 p-3 sm:p-5">
        <Screen ref={scroller} className="overflow-x-auto px-3 pb-3 [scrollbar-color:var(--line-strong)_transparent] [scrollbar-width:thin] sm:px-4">
          <div style={{ width: LABEL + cols * CELL }}>
            <div className="num grid items-center text-center text-[0.6875rem] text-ink-tertiary" style={{ gridTemplateColumns: `${LABEL}px repeat(${cols}, ${CELL}px)`, height: RULER }} aria-hidden>
              <span />
              {Array.from({ length: cols }, (_, c) => (
                <span key={c} className={cn(step !== null && c >= step && 'opacity-40')}>{c + 1}</span>
              ))}
            </div>
            <div
              ref={grid}
              role="group"
              aria-label={t.canvas}
              className="relative grid pb-2"
              style={{ gridTemplateColumns: `${LABEL}px repeat(${cols}, ${CELL}px)`, gridTemplateRows: `repeat(${n}, ${ROW}px)` }}
            >
              {Array.from({ length: n }, (_, q) => (
                <div key={`w${q}`} className="pointer-events-none flex items-center" style={{ gridRow: q + 1, gridColumn: `1 / ${cols + 2}` }} aria-hidden>
                  <span className="num shrink-0 text-xs text-ink-tertiary" style={{ width: LABEL }}>q{q}</span>
                  <span className="h-px flex-1 bg-wire" />
                </div>
              ))}
              {Array.from({ length: n * cols }, (_, k) => {
                const q = Math.floor(k / cols);
                const col = k % cols;
                if (opAt(circuit, q, col) >= 0) return null;
                const picked = pending?.col === col && pending.qubits.includes(q);
                const candidate = pending?.col === col && !picked;
                const over = drag?.cell?.q === q && drag.cell.col === col;
                return (
                  <button
                    key={`c${k}`}
                    type="button"
                    data-cell={`${q}:${col}`}
                    tabIndex={cur.q === q && cur.col === col ? 0 : -1}
                    aria-label={t.cellEmpty(q, col)}
                    onClick={() => tapCell({ q, col })}
                    onKeyDown={(e) => onGridKey(e, { q, col }, null)}
                    className="group relative grid place-items-center focus-visible:outline-0"
                    style={{ gridRow: q + 1, gridColumn: col + 2 }}
                  >
                    <span
                      className={cn(
                        'size-10 rounded-tile border-[1.5px] border-dashed border-transparent transition-colors group-focus-visible:border-ink',
                        armed && 'group-hover:border-line-heavy',
                        candidate && 'border-line-strong',
                        over && 'border-signal-mark bg-white/6',
                      )}
                    />
                    {picked && <span className="absolute size-2.5 rounded-full bg-signal-mark" />}
                  </button>
                );
              })}
              {circuit.ops.map((op, i) => {
                const [lo, hi] = span(op);
                const single = GATES[op.gate].arity === 1;
                const name = GLYPH[op.gate] === 'M' ? t.g_measure : `${GLYPH[op.gate]}${op.theta !== undefined ? ` ${fmtAngle(op.theta)}` : ''}`;
                const here = cur.col === op.col && cur.q >= lo && cur.q <= hi;
                const fixed = given(i);
                return (
                  <Tooltip key={`o${i}`} text={fixed ? `${t[`g_${op.gate}`]} ${t.lockedGate}` : t[`g_${op.gate}`]}>
                    <button
                      type="button"
                      data-op={i}
                      tabIndex={here ? 0 : -1}
                      aria-pressed={selected === i}
                      aria-label={`${t.cellGate(name, op.qubits[op.qubits.length - 1]!, op.col)}${fixed ? `. ${t.lockedGate}` : ''}`}
                      data-locked={fixed || undefined}
                      onPointerDown={pressStart(op.gate, i)}
                      {...hold}
                      onClick={keyClick(() => tapOp(i))}
                      onFocus={() => setCursor({ q: here ? cur.q : lo, col: op.col })}
                      onKeyDown={(e) => onGridKey(e, { q: here ? cur.q : lo, col: op.col }, i)}
                      className={cn(
                        'relative z-10 grid place-items-center rounded-tile transition-opacity focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus',
                        fixed ? 'touch-manipulation' : 'touch-none',
                        step !== null && op.col >= step && 'opacity-35',
                        drag?.index === i && 'opacity-30',
                        !single && selected === i && 'outline-[1.5px] -outline-offset-4 outline-signal-mark',
                      )}
                      style={{ gridColumn: op.col + 2, gridRow: `${lo + 1} / ${hi + 2}` }}
                    >
                      {single ? (
                        <GateTile family={GATES[op.gate].family} selected={selected === i}>
                          <Face gate={op.gate} />
                          {op.theta !== undefined && (
                            <small className="absolute top-[calc(100%+4px)] left-1/2 -translate-x-1/2 text-[0.625rem] font-medium whitespace-nowrap text-ink-tertiary">{fmtAngle(op.theta)}</small>
                          )}
                          {fixed && <Given className="-top-1.5 -right-1.5" />}
                        </GateTile>
                      ) : (
                        <>
                          <Link op={op} />
                          {fixed && <Given style={{ top: ROW / 2 - 15, left: CELL / 2 + 5 }} />}
                        </>
                      )}
                    </button>
                  </Tooltip>
                );
              })}
              {step !== null && (
                <div
                  aria-hidden
                  className="pointer-events-none absolute -top-2 bottom-0 left-0 z-20 w-px bg-signal-mark transition-transform duration-(--motion-panel) ease-in-out"
                  style={{ transform: `translateX(${LABEL + step * CELL}px)` }}
                />
              )}
            </div>
          </div>
        </Screen>

        <div role="status" className="flex min-h-[3.25rem] min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5 rounded-control px-3.5 py-2 text-sm leading-snug text-ink-secondary shadow-[inset_0_0_0_1px_var(--line)]">
          {bar}
        </div>

        <div className="mt-auto flex flex-wrap items-center gap-x-6 gap-y-2.5 text-sm text-ink-secondary">
          {!fixedQubits && (
            <div className="flex items-center gap-2.5">
              <span>{t.qubits}</span>
              <Stepper
                value={n}
                dec={{ label: t.removeQubit, onClick: () => resize(n - 1), disabled: n <= MIN_QUBITS }}
                inc={{ label: t.addQubit, onClick: () => resize(n + 1), disabled: n >= MAX_QUBITS }}
              />
            </div>
          )}
          <div className="flex min-w-0 flex-1 basis-64 items-center gap-1">
            <span id="build-steps" className="mr-1.5 shrink-0">{t.steps}</span>
            <Tooltip text={t.prev}><button type="button" className={iconButton} aria-label={t.prev} disabled={at <= 0} onClick={() => setStep(at - 1)}><Arrow turn={0} /></button></Tooltip>
            <input
              type="range"
              min={0}
              max={Math.max(1, d)}
              value={d === 0 ? 1 : at}
              disabled={d === 0}
              aria-labelledby="build-steps"
              onChange={(e) => setStep(Number(e.target.value))}
              className="h-10 min-w-16 flex-1 accent-[var(--signal-mark)]"
            />
            <Tooltip text={t.next}><button type="button" className={iconButton} aria-label={t.next} disabled={at >= d} onClick={() => setStep(at + 1)}><Arrow turn={180} /></button></Tooltip>
            <span className="num ml-1.5 shrink-0 text-xs text-ink" aria-live="polite">
              {step === null || d === 0 ? t.stepAll : at === 0 ? t.stepStart : t.stepOf(at, d)}
            </span>
          </div>
        </div>
      </div>

      {drag && (
        <GateTile aria-hidden family={GATES[drag.gate].family} className="pointer-events-none fixed z-50 opacity-90" style={{ left: drag.x - TILE / 2, top: drag.y - TILE / 2 }}>
          <PaletteFace gate={drag.gate} />
        </GateTile>
      )}
    </div>
  );
}
