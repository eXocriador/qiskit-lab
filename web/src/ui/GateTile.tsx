import { cn } from './kit';
import type { ComponentProps } from 'react';
import type { Family } from '../quantum/circuit';

/**
 * A gate's face. The family is told by the surface: superpose is the signal fill, flip is inverse,
 * phase an outline, rotate an outline with a hatch, entangle and measure a neutral key.
 * It is a span: wrap it in a button when it acts.
 */
export function GateTile({
  family,
  off,
  selected,
  size = 'md',
  className,
  ...rest
}: {
  family: Family;
  /** A gate that is switched off: dashed, no fill. */
  off?: boolean;
  selected?: boolean;
  size?: 'sm' | 'md' | 'lg';
} & ComponentProps<'span'>) {
  return (
    <span
      className={cn('tile', className)}
      data-family={family}
      data-size={size}
      data-off={off || undefined}
      data-selected={selected || undefined}
      {...rest}
    />
  );
}
