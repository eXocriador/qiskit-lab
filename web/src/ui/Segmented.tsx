import { cn } from './kit';

/** A choice of a few named values; the label is always there for screen readers. */
export function Segmented<V extends string | number>({
  label,
  hideLabel,
  value,
  options,
  onChange,
  mono,
  className,
}: {
  label: string;
  hideLabel?: boolean;
  value: V | null;
  options: readonly (readonly [V, string])[];
  onChange: (v: V) => void;
  /** Values are numbers or identifiers. */
  mono?: boolean;
  className?: string;
}) {
  return (
    <div className={cn('grid min-w-0 justify-items-start gap-1.5', className)}>
      {!hideLabel && <span className="cap">{label}</span>}
      <div role="radiogroup" aria-label={label} className="inline-flex max-w-full flex-wrap rounded-[0.625rem] bg-sunken p-[3px] shadow-[inset_0_0_0_1px_var(--line)]">
        {options.map(([v, text]) => (
          <button
            key={String(v)}
            type="button"
            role="radio"
            aria-checked={v === value}
            onClick={() => onChange(v)}
            className={cn(
              // The pseudo-element stretches the hit area to the full height of the track.
              'relative min-h-[2.125rem] rounded-[0.4375rem] px-3 text-sm whitespace-nowrap transition-colors before:absolute before:inset-x-0 before:-inset-y-[3px] focus-visible:outline-2 focus-visible:outline-focus',
              mono && 'num text-[0.8125rem]',
              v === value ? 'bg-key font-medium text-ink shadow-[inset_0_0_0_1px_var(--line)]' : 'text-ink-secondary hover:text-ink',
            )}
          >
            {text}
          </button>
        ))}
      </div>
    </div>
  );
}
