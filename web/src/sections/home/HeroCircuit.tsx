import { cn } from '../../ui/kit';
import { Tooltip } from '../../ui/tooltip';
import { useMemo, useState } from 'react';
import { LOCALE, useLang } from '../../i18n';
import type { Circuit, Op } from '../../quantum/circuit';
import { encode } from '../../quantum/share';
import { label, run } from '../../quantum/simulate';
import { shareHash } from '../../shell';
import { Button, ButtonLink, GateTile, Meter, Screen } from '../../ui';
import { useHomeT, type HomeDict } from './i18n';

function circuitOf(h: boolean, x: boolean, cx: boolean): Circuit {
  const ops: Op[] = [];
  if (h) ops.push({ gate: 'h', qubits: [0], col: 0 });
  if (x) ops.push({ gate: 'x', qubits: [1], col: 0 });
  if (cx) ops.push({ gate: 'cx', qubits: [0, 1], col: 1 });
  return { qubits: 2, ops };
}

const toggle = 'grid place-items-center rounded-tile transition-transform active:scale-[0.96] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus';

/** Two wires and three gates you switch on and off; the meters follow at once. */
export function HeroCircuit() {
  const t = useHomeT();
  const locale = LOCALE[useLang()];
  const [h, setH] = useState(true);
  const [x, setX] = useState(false);
  const [cx, setCx] = useState(true);
  const [shots, setShots] = useState<{ key: string; counts: number[]; last: number | null }>({ key: '', counts: [0, 0, 0, 0], last: null });

  const circuit = useMemo(() => circuitOf(h, x, cx), [h, x, cx]);
  const probs = useMemo(() => run(circuit).probs, [circuit]);
  const key = `${+h}${+x}${+cx}`;
  const tally = shots.key === key ? shots : { key, counts: [0, 0, 0, 0], last: null };
  const total = tally.counts.reduce((a, b) => a + b, 0);
  const pct = new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 0 });

  function measure() {
    let r = Math.random();
    let i = 0;
    while (i < 3 && r >= (probs[i] ?? 0)) r -= probs[i++] ?? 0;
    const counts = [...tally.counts];
    counts[i] = (counts[i] ?? 0) + 1;
    setShots({ key, counts, last: i });
  }

  const ink = cx ? 'var(--text-primary)' : 'var(--text-tertiary)';

  return (
    <Screen className="grid gap-5 p-4 sm:p-7">
      <div className="relative grid grid-cols-[2rem_3.25rem_3.25rem_1fr_2.75rem] items-center grid-rows-[var(--row)_var(--row)] [--row:3.75rem]">
        {[0, 1].map((q) => (
          <div key={q} aria-hidden className="pointer-events-none absolute right-0 left-0 flex items-center" style={{ top: `calc(${q} * var(--row))`, height: 'var(--row)' }}>
            <span className="num w-8 text-xs text-ink-tertiary">q{q}</span>
            <span className="h-px flex-1 bg-wire" />
          </div>
        ))}
        <Tooltip text={t.gate_h}>
          <button type="button" aria-pressed={h} aria-label={t.gate_h} onClick={() => setH(!h)} className={cn(toggle, 'relative col-start-2 row-start-1 size-11 justify-self-center')}>
            <GateTile family="superpose" size="lg" off={!h}>H</GateTile>
          </button>
        </Tooltip>
        <Tooltip text={t.gate_x}>
          <button type="button" aria-pressed={x} aria-label={t.gate_x} onClick={() => setX(!x)} className={cn(toggle, 'relative col-start-2 row-start-2 size-11 justify-self-center')}>
            <GateTile family="flip" size="lg" off={!x}>X</GateTile>
          </button>
        </Tooltip>
        <Tooltip text={t.gate_cx}>
          <button
            type="button"
            aria-pressed={cx}
            aria-label={t.gate_cx}
            onClick={() => setCx(!cx)}
            className={cn(toggle, 'relative col-start-3 row-span-2 row-start-1 h-full w-11 justify-self-center')}
          >
            <svg viewBox="0 0 44 120" className="h-full w-11" aria-hidden>
              <line x1="22" y1="30" x2="22" y2="90" stroke={ink} strokeWidth="1.5" strokeDasharray={cx ? undefined : '3 4'} />
              <circle cx="22" cy="30" r="4.5" fill={ink} />
              <circle cx="22" cy="90" r="10.5" fill="var(--screen)" stroke={ink} strokeWidth="1.5" strokeDasharray={cx ? undefined : '3 4'} />
              <path d="M22 79.5v21M11.5 90h21" stroke={ink} strokeWidth="1.5" />
            </svg>
          </button>
        </Tooltip>
        {[0, 1].map((q) => (
          <Tooltip key={q} text={t.readout(q)}>
            <GateTile
              family="measure"
              size="lg"
              className={cn('col-start-5 justify-self-end', q === 0 ? 'row-start-1' : 'row-start-2', tally.last !== null && 'text-signal-text')}
            >
              <span className="sr-only">{t.readout(q)}: </span>
              {tally.last === null ? (
                <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" aria-hidden>
                  <path d="M4.5 16.5a7.5 7.5 0 0 1 15 0M12 16.5l4-6.5" />
                </svg>
              ) : (
                <span key={total} className="fade-in text-base">{(tally.last >> q) & 1}</span>
              )}
            </GateTile>
          </Tooltip>
        ))}
      </div>

      <div className="grid gap-3 border-t border-line pt-4">
        <p className="cap">{t.odds}</p>
        <ul className="grid gap-2.5">
          {probs.slice(0, 4).map((p, i) => (
            <li key={i} className={cn('num grid grid-cols-[auto_1fr_2.75rem_2.25rem] items-center gap-x-3 text-[0.8125rem]', p < 1e-9 && 'text-ink-tertiary')}>
              <span>{label(i, 2)}</span>
              <Meter value={p} size="lg" />
              <span className="text-right">{pct.format(p)}</span>
              <span className="text-right text-xs text-ink-tertiary">{(tally.counts[i] ?? 0) > 0 && `×${tally.counts[i]}`}</span>
            </li>
          ))}
        </ul>
      </div>

      <p aria-live="polite" className="min-h-[3lh] text-[0.9375rem] leading-snug text-pretty sm:min-h-[2lh]">
        {t[`say_${key}` as keyof HomeDict] as string}
      </p>

      <div className="flex flex-wrap items-center gap-x-2 gap-y-2">
        <Button onClick={measure}>{t.measure}</Button>
        <ButtonLink variant="ghost" href={shareHash(encode(circuit))}>{t.openInBuild}</ButtonLink>
        <span className="num ml-auto text-xs text-ink-tertiary" aria-live="polite">{total > 0 && t.measured(total)}</span>
      </div>
    </Screen>
  );
}
