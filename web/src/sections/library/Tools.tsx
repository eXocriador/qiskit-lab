import { cn } from '../../ui/kit';
import { useId, useMemo, useState } from 'react';
import { LOCALE, useLang } from '../../i18n';
import { bitsFor, drawNumber, MAX_RANDOM, randomCircuit, type Draw } from '../../quantum/library';
import { encode } from '../../quantum/share';
import { sample } from '../../quantum/simulate';
import { shareHash } from '../../shell';
import { Button, ButtonLink, Meter, NumberField, Screen } from '../../ui';
import { CircuitView } from '../build/CircuitView';
import { useLibraryT } from './i18n';

const COIN = randomCircuit(1);

const seed = () => crypto.getRandomValues(new Uint32Array(1))[0]!;

/** The latest result, in a box that keeps its size before the first one. */
function Readout({ value, turn, label }: { value: string | null; turn: number; label: string }) {
  return (
    <output
      aria-live="polite"
      aria-label={label}
      className="num grid h-20 min-w-20 shrink-0 place-items-center rounded-tile px-3 text-[2.75rem] leading-none font-semibold tracking-[-0.04em] shadow-[inset_0_0_0_1px_var(--line-strong)]"
    >
      {value === null ? <span className="text-ink-muted">–</span> : <span key={turn} className="fade-in text-signal-text">{value}</span>}
    </output>
  );
}

function Coin() {
  const t = useLibraryT();
  const pct = new Intl.NumberFormat(LOCALE[useLang()], { style: 'percent', maximumFractionDigits: 0 });
  const [tally, setTally] = useState({ last: null as string | null, counts: [0, 0] as [number, number] });
  const total = tally.counts[0] + tally.counts[1];

  function toss() {
    const bit = Object.keys(sample(COIN, 1, seed()))[0]!;
    setTally(({ counts }) => ({ last: bit, counts: bit === '1' ? [counts[0], counts[1] + 1] : [counts[0] + 1, counts[1]] }));
  }

  return (
    <Screen className="grid content-start gap-5 p-4 sm:p-6">
      <h3 className="text-[0.9375rem] font-medium">{t.coin}</h3>
      <div className="flex items-center gap-4">
        <CircuitView circuit={COIN} label={t.drawing(t.coin)} className="flex-1" />
        <Readout value={tally.last} turn={total} label={t.result} />
      </div>
      <ul className="grid gap-2.5 border-t border-line pt-4">
        {tally.counts.map((c, bit) => (
          <li key={bit} className="num grid grid-cols-[auto_1fr_2.75rem_3rem] items-center gap-x-3 text-[0.8125rem]">
            <span>{bit}</span>
            <Meter value={total ? c / total : 0} size="lg" />
            <span className="text-right">{total ? pct.format(c / total) : ''}</span>
            <span className="text-right text-xs text-ink-tertiary">{c > 0 && `×${c}`}</span>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center gap-2">
        <Button onClick={toss}>{t.toss}</Button>
        <ButtonLink variant="ghost" href={shareHash(encode(COIN))}>{t.open}</ButtonLink>
        <span className="num ml-auto text-xs text-ink-tertiary" aria-live="polite">{total > 0 && t.tosses(total)}</span>
      </div>
    </Screen>
  );
}

function Pick() {
  const t = useLibraryT();
  const id = useId();
  const [n, setN] = useState(6);
  const [text, setText] = useState('6');
  const [draw, setDraw] = useState<{ n: number; d: Draw; turn: number } | null>(null);
  const bits = bitsFor(n);
  const circuit = useMemo(() => randomCircuit(bits), [bits]);
  const valid = String(n) === text.trim();

  function edit(v: string) {
    setText(v);
    const k = Number(v);
    if (Number.isInteger(k) && k >= 2 && k <= MAX_RANDOM) setN(k);
  }

  const shown = draw?.n === n ? draw : null;

  return (
    <Screen className="grid content-start gap-5 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h3 className="text-[0.9375rem] font-medium">{t.pick}</h3>
        <span className="flex items-center gap-2.5 text-sm text-ink-secondary">
          <label htmlFor={id}>{t.upTo}</label>
          <NumberField
            id={id}
            min={2}
            max={MAX_RANDOM}
            step={1}
            value={text}
            aria-invalid={!valid || undefined}
            onChange={(e) => edit(e.target.value)}
            onBlur={() => setText(String(n))}
          />
        </span>
      </div>
      <div className="flex items-center gap-4">
        <CircuitView circuit={circuit} label={t.drawing(t.pick)} row={bits > 4 ? 40 : 52} className="flex-1" />
        <Readout value={shown ? String(shown.d.value) : null} turn={shown?.turn ?? 0} label={t.result} />
      </div>
      <div className="grid gap-2 border-t border-line pt-4">
        <p className="cap">{t.readings}</p>
        <ol className="grid min-h-[1lh] gap-1 text-[0.8125rem]" aria-live="polite">
          {shown?.d.readings.map((r, i) => {
            const v = parseInt(r, 2) + 1;
            const kept = i === shown.d.readings.length - 1;
            return (
              <li key={`${shown.turn}:${i}`} className={cn('flex flex-wrap gap-x-3', !kept && 'text-ink-tertiary')}>
                <span className="num">{r}</span>
                {kept ? <span className="num font-medium text-ink">→ {v}</span> : <span>{t.past(v, n)}</span>}
              </li>
            );
          })}
        </ol>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button disabled={!valid} onClick={() => setDraw((p) => ({ n, d: drawNumber(n, seed), turn: (p?.turn ?? 0) + 1 }))}>{t.draw}</Button>
        <ButtonLink variant="ghost" href={shareHash(encode(circuit))}>{t.open}</ButtonLink>
        <span className="num ml-auto text-xs text-ink-tertiary">{t.qubits(bits)}</span>
      </div>
    </Screen>
  );
}

export function Tools() {
  const t = useLibraryT();
  return (
    <div className="grid gap-4">
      <div className="grid items-start gap-3 md:grid-cols-2">
        <Coin />
        <Pick />
      </div>
      <p className="max-w-[80ch] px-1 text-[0.9375rem] leading-normal text-pretty text-ink-secondary sm:px-2">{t.honest}</p>
    </div>
  );
}
