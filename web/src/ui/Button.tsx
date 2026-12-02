import { cn } from './kit';
import type { ComponentProps } from 'react';

type Variant = 'primary' | 'line' | 'ghost';

const BASE =
  'inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 rounded-control font-medium whitespace-nowrap transition-press active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:pointer-events-none disabled:opacity-45';
const SIZE = { md: 'h-10 px-4 text-[0.9375rem]', sm: 'h-9 px-3 text-sm pointer-coarse:h-10' };
const VARIANT: Record<Variant, string> = {
  primary: 'bg-accent text-on-accent hover:bg-accent-bright',
  line: 'text-ink shadow-[inset_0_0_0_1px_var(--line-strong)] hover:bg-lift hover:shadow-[inset_0_0_0_1px_var(--line-heavy)]',
  ghost: 'text-ink-secondary hover:bg-lift hover:text-ink',
};

export const buttonClass = (variant: Variant = 'line', size: 'md' | 'sm' = 'md', className?: string) =>
  cn(BASE, SIZE[size], VARIANT[variant], className);

type Common = { variant?: Variant; size?: 'md' | 'sm' };

/** One `primary` per view; everything else is `line` or `ghost`. */
export function Button({ variant, size, className, ...rest }: Common & ComponentProps<'button'>) {
  return <button type="button" className={buttonClass(variant, size, className)} {...rest} />;
}

export function ButtonLink({ variant, size, className, children, ...rest }: Common & ComponentProps<'a'>) {
  return (
    <a className={buttonClass(variant, size, className)} {...rest}>
      {children}
    </a>
  );
}
