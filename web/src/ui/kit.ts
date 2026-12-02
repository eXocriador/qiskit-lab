import { clsx, type ClassValue } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

// tailwind-merge only knows Tailwind's own scales; teach it the product's radius and shadow names.
const merge = extendTailwindMerge({
  extend: { theme: { radius: ['control', 'surface', 'tile', 'screen'], shadow: ['raised', 'float', 'modal'] } },
});

export function cn(...inputs: ClassValue[]): string {
  return merge(clsx(inputs));
}
