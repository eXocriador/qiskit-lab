import { cn } from './kit';
import type { ReactNode } from 'react';

/** A short status word next to a name ("Soon", "Highest score"). `signal` only for something live or active. */
export function Tag({ tone = 'neutral', className, children }: { tone?: 'neutral' | 'signal'; className?: string; children: ReactNode }) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-tile px-1.5 py-0.5 text-[0.71875rem] leading-tight font-medium tracking-normal whitespace-nowrap',
        tone === 'signal' ? 'text-signal-text shadow-[inset_0_0_0_1px_var(--signal-mark)]' : 'text-ink-tertiary shadow-[inset_0_0_0_1px_var(--line-strong)]',
        className,
      )}
    >
      {children}
    </span>
  );
}
