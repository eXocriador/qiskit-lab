import { cn } from './kit';
import { Tooltip } from './tooltip';
import type { ReactNode } from 'react';

const BTN =
  'relative grid size-9 place-items-center rounded-[0.4375rem] text-base leading-none text-ink-secondary transition-colors before:absolute before:-inset-0.5 hover:bg-lift hover:text-ink focus-visible:outline-2 focus-visible:outline-focus disabled:pointer-events-none disabled:opacity-35';

/** A value with − and + around it. */
export function Stepper({
  value,
  dec,
  inc,
  wide,
  className,
}: {
  value: ReactNode;
  dec: { label: string; onClick: () => void; disabled?: boolean };
  inc: { label: string; onClick: () => void; disabled?: boolean };
  wide?: boolean;
  className?: string;
}) {
  return (
    <span className={cn('inline-flex items-center rounded-control bg-sunken shadow-[inset_0_0_0_1px_var(--line)]', className)}>
      <Tooltip text={dec.label}><button type="button" className={BTN} aria-label={dec.label} disabled={dec.disabled} onClick={dec.onClick}>−</button></Tooltip>
      <output className={cn('num text-center text-sm font-medium text-ink', wide ? 'min-w-12' : 'min-w-6')}>{value}</output>
      <Tooltip text={inc.label}><button type="button" className={BTN} aria-label={inc.label} disabled={inc.disabled} onClick={inc.onClick}>+</button></Tooltip>
    </span>
  );
}
