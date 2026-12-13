import { cn } from './kit';
import type { ComponentProps } from 'react';

/** A typed whole number in a sunken well, the Stepper's surface. Give it a `<label>`. */
export function NumberField({ className, ...rest }: Omit<ComponentProps<'input'>, 'type'>) {
  return (
    <input
      type="number"
      inputMode="numeric"
      className={cn(
        'num h-10 w-20 rounded-control bg-sunken px-3 text-sm font-medium text-ink shadow-[inset_0_0_0_1px_var(--line-field)] transition-shadow hover:shadow-[inset_0_0_0_1px_var(--text-tertiary)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus aria-invalid:shadow-[inset_0_0_0_1.5px_var(--critical)]',
        className,
      )}
      {...rest}
    />
  );
}
