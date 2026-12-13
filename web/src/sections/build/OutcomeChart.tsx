import { Meter } from '../../ui';
import type { Comparison, Row } from './logic';
import { share } from './logic';
import { Tooltip } from '../../ui/tooltip';

interface Props {
  cmp: Comparison;
  locale: string;
  labels: { ideal: string; noisy: string; noiseOnly: string; rest: (n: number, ideal: string, noisy: string) => string; restNoise: (n: number, noisy: string) => string };
}

/** Paired meters per outcome: ideal over noisy, one scale for both. */
export function OutcomeChart({ cmp, locale, labels }: Props) {
  const max = Math.max(1e-9, ...[...cmp.ideal, ...cmp.noiseOnly].flatMap((r) => [r.ideal, r.noisy]));
  const row = (r: Row) => <OutcomeRow key={r.key} row={r} max={max} locale={locale} labels={labels} />;
  const noiseRow = (r: Row) => <OutcomeRow key={r.key} row={r} max={max} locale={locale} labels={labels} noiseOnly />;
  return (
    <figure className="grid content-start gap-3.5">
      <figcaption className="flex flex-wrap gap-x-5 gap-y-1 text-[0.8125rem] text-ink-secondary">
        <Swatch className="bg-ref" label={labels.ideal} />
        <Swatch className="bg-signal-mark" label={labels.noisy} />
      </figcaption>
      <div className="grid gap-3">{cmp.ideal.map(row)}</div>
      {cmp.noiseOnly.length > 0 && (
        <div className="grid gap-3 border-t border-line pt-3.5">
          <p className="cap">{labels.noiseOnly}</p>
          {cmp.noiseOnly.map(noiseRow)}
        </div>
      )}
      {cmp.rest.outcomes > 0 && (
        <p className="cap border-t border-line pt-3.5 tabular-nums">
          {cmp.rest.ideal > 0
            ? labels.rest(cmp.rest.outcomes, share(cmp.rest.ideal, locale), share(cmp.rest.noisy, locale))
            : labels.restNoise(cmp.rest.outcomes, share(cmp.rest.noisy, locale))}
        </p>
      )}
    </figure>
  );
}

function OutcomeRow({ row, max, locale, labels, noiseOnly }: { row: Row; max: number; locale: string; labels: Props['labels']; noiseOnly?: boolean }) {
  const tip = noiseOnly
    ? `${row.key}: ${labels.noisy} ${share(row.noisy, locale)}`
    : `${row.key}: ${labels.ideal} ${share(row.ideal, locale)}, ${labels.noisy} ${share(row.noisy, locale)}`;
  return (
    <Tooltip text={tip}>
      <div className="num grid grid-cols-[minmax(2.5rem,auto)_1fr_3.5rem] items-center gap-x-3 text-[0.78125rem]">
        <span aria-hidden className="max-w-[11ch] truncate sm:max-w-none">{row.key}</span>
        <div className="grid gap-1" aria-hidden>
          {!noiseOnly && <Meter value={row.ideal / max} tone="ref" className="h-2" />}
          <Meter value={row.noisy / max} className="h-2" />
        </div>
        <div aria-hidden className="grid text-right leading-[0.9375rem]">
          {!noiseOnly && <span className="text-ink-tertiary">{share(row.ideal, locale)}</span>}
          <span>{share(row.noisy, locale)}</span>
        </div>
        <span className="sr-only">{tip}</span>
      </div>
    </Tooltip>
  );
}

function Swatch({ className, label }: { className: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-2">
      <span className={`size-2.5 ${className}`} aria-hidden />
      {label}
    </span>
  );
}
