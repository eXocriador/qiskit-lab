import { cn } from '../../ui/kit';
import { Tag } from '../../ui';
import { useState } from 'react';
import { LOCALE, useLang } from '../../i18n';
import { useT } from './i18n';
import { formatNumber } from '../../ui/format';
import { CHEM_ACCURACY, decades, errorDomain, fmtMha, logScale, pct, type MethodKey, type Row } from './logic';

/** Methods told apart by form: classical baselines are squares, SQD sources circles; the real chip is the signal. */
export function Mark({ method, hollow, className }: { method: MethodKey; hollow?: boolean; className?: string }) {
  const square = method === 'hf' || method === 'ccsd';
  const look: Record<MethodKey, string> = {
    hf: 'border-[1.5px] border-ref bg-raised',
    ccsd: 'bg-ref',
    random: 'border-[1.5px] border-ink-secondary bg-raised',
    ideal: 'bg-ink',
    ibm: 'bg-signal-mark',
  };
  return (
    <span
      aria-hidden
      className={cn(
        'inline-block size-3 shrink-0',
        square ? 'rounded-[2px]' : 'rounded-full',
        hollow ? 'border-[1.5px] border-dashed border-ink bg-raised' : look[method],
        className,
      )}
    />
  );
}

/**
 * Dot plot of |error| on a log axis — bars would lie on a log scale, and the
 * errors span four decades (HF ~500 mHa, SQD ~1 mHa). A negative error (below
 * the exact energy) is a hollow ring plus a caution note: that is a broken
 * method, not a good one.
 */
export function ErrorChart({ rows }: { rows: Row[] }) {
  const t = useT();
  const locale = LOCALE[useLang()];
  const [lo, hi] = errorDomain(rows.flatMap((r) => (r.error === null ? [] : [r.error])));
  const x = logScale(lo, hi);
  const ticks = decades(lo, hi);
  const [hover, setHover] = useState<MethodKey | null>(null);

  return (
    <figure className="grid min-w-0 gap-2">
      <figcaption className="cap">{t.errorChart}</figcaption>
      <div className="grid gap-1">
        {rows.map((r) => {
          const pos = r.error === null ? null : x(Math.abs(r.error)) * 100;
          const negative = r.error !== null && r.error < 0;
          return (
            <div
              key={r.key}
              className={cn(
                'grid grid-cols-1 items-center gap-x-4 gap-y-1 rounded-control px-2 py-2 sm:grid-cols-[13rem_1fr]',
                hover === r.key && 'bg-lift',
              )}
              onMouseEnter={() => setHover(r.key)}
              onMouseLeave={() => setHover(null)}
            >
              <div className="min-w-0">
                <div className="text-sm font-medium text-ink">{t[`method_${r.key}`]}</div>
                <div className="cap">{t[`methodNote_${r.key}`]}</div>
              </div>
              <div className="relative h-8">
                {/* gridlines + chemical accuracy */}
                {ticks.map((v) => (
                  <span key={v} className="absolute inset-y-0 w-px bg-line" style={{ left: `${x(v) * 100}%` }} />
                ))}
                <span
                  className="absolute inset-y-0 border-l border-dashed border-line-heavy"
                  style={{ left: `${x(CHEM_ACCURACY) * 100}%` }}
                />
                {pos === null ? (
                  <span className="absolute inset-y-0 left-0 flex items-center text-xs text-ink-tertiary">{t.notYet}</span>
                ) : (
                  <>
                    <span className="absolute top-1/2 grid -translate-x-1/2 -translate-y-1/2 place-items-center" style={{ left: `${pos}%` }}>
                      <Mark method={r.key} hollow={negative} className="size-3.5 ring-2 ring-raised" />
                    </span>
                    <span
                      className={cn(
                        'num absolute top-1/2 -translate-y-1/2 text-xs font-medium whitespace-nowrap text-ink',
                        pos > 75 ? '-translate-x-full pr-3' : 'pl-3',
                      )}
                      style={{ left: `${pos}%` }}
                    >
                      {negative ? '−' : ''}
                      {fmtMha(r.error!)}
                    </span>
                  </>
                )}
                {hover === r.key && r.run && pos !== null && (
                  <TooltipBody pos={pos} lines={[
                    `${t.colSubspace}: ${formatNumber(r.run.subspace_dim)} (${pct(r.run.subspace_dim, r.run.fci_dim)}% ${t.ofFull})`,
                    `${t.colValid}: ${(100 * r.run.valid_fraction).toFixed(1)}%`,
                    `${t.energyHa}: ${r.run.energy.sqd.toFixed(6)}`,
                  ]} />
                )}
              </div>
              {negative && (
                <div className="sm:col-start-2">
                  <Tag>{t.below}</Tag>
                </div>
              )}
            </div>
          );
        })}
        {/* axis */}
        <div className="grid grid-cols-1 gap-x-4 px-2 sm:grid-cols-[13rem_1fr]">
          <div className="hidden sm:block" />
          <div className="num relative h-5 text-[0.7rem] text-ink-tertiary">
            {ticks.map((v) => (
              <span key={v} className="absolute -translate-x-1/2" style={{ left: `${x(v) * 100}%` }}>
                {v.toLocaleString(locale)}
              </span>
            ))}
          </div>
        </div>
        <div className="flex items-center gap-2 px-2 text-xs text-ink-secondary">
          <span className="inline-block h-3 border-l border-dashed border-line-heavy" />
          {t.chemAccuracy} = {CHEM_ACCURACY.toLocaleString(locale)} {t.unit}
        </div>
      </div>
    </figure>
  );
}

function TooltipBody({ pos, lines }: { pos: number; lines: string[] }) {
  return (
    <div
      role="tooltip"
      className="pointer-events-none absolute bottom-full z-10 mb-2 w-max max-w-72 -translate-x-1/2 rounded-control bg-raised px-3 py-2 text-xs text-ink shadow-float"
      style={{ left: `${Math.min(Math.max(pos, 20), 80)}%` }}
    >
      {lines.map((l) => (
        <div key={l} className="num">{l}</div>
      ))}
    </div>
  );
}
