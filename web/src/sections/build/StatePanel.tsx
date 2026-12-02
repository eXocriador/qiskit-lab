import { cn } from '../../ui/kit';
import { useMemo } from 'react';
import { LOCALE, useLang } from '../../i18n';
import type { Circuit } from '../../quantum/circuit';
import { label, run, type QubitView } from '../../quantum/simulate';
import { Meter } from '../../ui';
import { useLabT } from './i18n';

const SHOWN = 8;

/** One qubit as a circle seen from the side: top is 0, bottom is 1; the dot moves to the centre as the qubit entangles. */
function Dial({ view }: { view: QubitView }) {
  const R = 20;
  const x = R * (view.y - 0.42 * view.x);
  const y = R * (-view.z + 0.3 * view.x);
  return (
    <svg viewBox="-25 -25 50 50" className="size-12" aria-hidden>
      <circle r={R} fill="none" stroke="var(--line-heavy)" strokeWidth={1} />
      <path d={`M${-R} 0H${R}`} stroke="var(--line-strong)" strokeWidth={1} strokeDasharray="2 3" />
      <circle cx={x} cy={y} r={3.75} fill="var(--signal-mark)" className="dial-arm" />
    </svg>
  );
}

export function StatePanel({ circuit, step }: { circuit: Circuit; step: number | null }) {
  const t = useLabT();
  const locale = LOCALE[useLang()];
  const result = useMemo(() => run(circuit, step === null ? undefined : step), [circuit, step]);
  const n = circuit.qubits;
  const pct = new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 1 });
  const whole = new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 0 });

  const all = result.probs.map((p, i) => ({ i, p }));
  // Few outcomes keep their places, so meters grow and shrink instead of reshuffling.
  const rows = all.length <= SHOWN ? all : all.filter((r) => r.p > 1e-9).sort((a, b) => b.p - a.p || a.i - b.i).slice(0, SHOWN);
  const hidden = all.filter((r) => r.p > 1e-9).length - rows.filter((r) => r.p > 1e-9).length;

  return (
    <div className="grid content-start">
      <section className="grid gap-3.5 p-4 sm:p-6" aria-labelledby="build-state">
        <div className="grid gap-0.5">
          <h2 id="build-state" className="text-[0.9375rem] font-semibold tracking-[-0.01em]">{t.state}</h2>
          {n > 1 && <p className="cap">{t.bitOrder}</p>}
        </div>
        <ul className="grid gap-2" style={{ minHeight: `${Math.min(all.length, SHOWN) * 1.75 - 0.5}rem` }}>
          {rows.map(({ i, p }) => (
            <li key={i} className={cn('num grid h-5 grid-cols-[auto_1fr_3.25rem] items-center gap-x-3 text-[0.8125rem]', p < 1e-9 && 'text-ink-tertiary')}>
              <span>{label(i, n)}</span>
              <Meter value={p} />
              <span className="text-right">{pct.format(p)}</span>
            </li>
          ))}
        </ul>
        {hidden > 0 && <p className="cap">{t.moreOutcomes(hidden)}</p>}
      </section>

      <section className="grid gap-3.5 border-t border-line p-4 sm:p-6" aria-labelledby="build-qubits">
        <div className="grid gap-0.5">
          <h2 id="build-qubits" className="text-[0.9375rem] font-semibold tracking-[-0.01em]">{t.eachQubit}</h2>
          <p className="cap">{t.dialKey}</p>
        </div>
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(4.75rem,1fr))] gap-x-2 gap-y-3">
          {result.qubits.map((v, q) => (
            <li key={q} className="num grid justify-items-start gap-1 text-xs">
              <Dial view={v} />
              <span aria-hidden>q{q}</span>
              <span className="text-ink-tertiary" aria-hidden>{t.reads1(whole.format(v.p1))}</span>
              <span className="sr-only">{t.dial(q, pct.format(v.p1))}</span>
            </li>
          ))}
        </ul>
        <p className="text-[0.84375rem] leading-snug text-pretty text-ink-secondary">{t.dialNote}</p>
      </section>
    </div>
  );
}
