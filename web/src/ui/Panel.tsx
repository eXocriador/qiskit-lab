import { cn } from './kit';
import type { ComponentProps } from 'react';

/** A quiet surface that groups one thing. Split it with hairlines, never nest another Panel in it. */
export function Panel({ className, ...rest }: ComponentProps<'div'>) {
  return <div className={cn('panel min-w-0', className)} {...rest} />;
}

/** The instrument screen: the circuit and its live meters. Dark in both themes. */
export function Screen({ className, ...rest }: ComponentProps<'div'>) {
  return <div className={cn('screen min-w-0', className)} {...rest} />;
}
