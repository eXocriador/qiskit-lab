import { cn } from './kit';
import type { ReactNode } from 'react';

/**
 * A label and its value in mono. Lives inside a `<dl>`.
 * `row`: label left, value right (a list of facts). `stack`: small label over a larger value.
 */
export function Stat({
  label,
  value,
  unit,
  layout = 'row',
  className,
}: {
  label: ReactNode;
  value: ReactNode;
  unit?: string;
  layout?: 'row' | 'stack';
  className?: string;
}) {
  const row = layout === 'row';
  return (
    <div className={cn(row ? 'flex items-baseline justify-between gap-4 text-sm' : 'grid gap-1', className)}>
      <dt className={row ? 'text-ink-secondary' : 'cap'}>{label}</dt>
      <dd className={cn('num text-ink', row ? 'text-right text-[0.84375rem]' : 'text-xl leading-none font-medium tracking-tight')}>
        {value}
        {unit && <span className="ml-1 text-[0.8em] text-ink-tertiary">{unit}</span>}
      </dd>
    </div>
  );
}
