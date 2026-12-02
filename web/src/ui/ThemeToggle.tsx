import { useTheme } from './theme';
import { Tooltip } from './tooltip';

export function ThemeToggle({ label }: { label: (next: 'light' | 'dark') => string }) {
  const [theme, toggle] = useTheme();
  const text = label(theme === 'dark' ? 'light' : 'dark');
  return (
    <Tooltip text={text}>
    <button
      type="button"
      onClick={toggle}
      aria-label={text}
      className="grid size-10 shrink-0 place-items-center rounded-control text-ink-secondary transition-colors hover:bg-lift hover:text-ink focus-visible:outline-2 focus-visible:outline-focus"
    >
      <svg viewBox="0 0 16 16" className="size-4" aria-hidden>
        <circle cx="8" cy="8" r="6.25" fill="none" stroke="currentColor" strokeWidth="1.5" />
        <path d="M8 1.75a6.25 6.25 0 0 1 0 12.5Z" fill="currentColor" />
      </svg>
    </button>
    </Tooltip>
  );
}
