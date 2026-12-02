import { cn } from './kit';
import type { CSSProperties } from 'react';

/**
 * A 20-segment meter. `value` is 0…1. Decorative by default: put the number next to it as text.
 * `tone="ref"` is the comparison series (the ideal run next to the noisy one).
 */
export function Meter({
  value,
  tone = 'signal',
  size = 'md',
  label,
  className,
}: {
  value: number;
  tone?: 'signal' | 'ref';
  size?: 'sm' | 'md' | 'lg';
  /** Makes it a real `meter` for screen readers; leave out when the value is already in the text. */
  label?: string;
  className?: string;
}) {
  const v = Math.min(100, Math.max(0, value * 100));
  return (
    <span
      role={label ? 'meter' : undefined}
      aria-label={label}
      aria-valuemin={label ? 0 : undefined}
      aria-valuemax={label ? 100 : undefined}
      aria-valuenow={label ? Math.round(v) : undefined}
      aria-hidden={label ? undefined : true}
      data-tone={tone}
      data-size={size}
      className={cn('meter block min-w-0', className)}
      style={{ '--v': v } as CSSProperties}
    />
  );
}
