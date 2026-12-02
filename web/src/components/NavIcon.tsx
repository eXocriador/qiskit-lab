import type { Section } from '../shell';

const PATHS: Record<Section, string> = {
  home: 'M4.5 10.5 12 4l7.5 6.5V19a1 1 0 0 1-1 1h-13a1 1 0 0 1-1-1ZM9.5 20v-6h5v6',
  learn: 'M12 6.5C9.5 5 6.5 5 4 6v12.5c2.5-1 5.5-1 8 .5 2.5-1.5 5.5-1.5 8-.5V6c-2.5-1-5.5-1-8 .5Zm0 0V19',
  build: 'M3 8h18M3 16h18M6.5 5.5h5v5h-5ZM16 8v8m-2.25 0a2.25 2.25 0 1 0 4.5 0 2.25 2.25 0 1 0-4.5 0',
  machines: 'M6.5 6.5h11v11h-11ZM9.75 3.5v3m4.5-3v3m-4.5 11v3m4.5-3v3M3.5 9.75h3m-3 4.5h3m11-4.5h3m-3 4.5h3M10 10h4v4h-4Z',
  research: 'M4 19.5h16M7 16V11m5 5V5.5m5 10.5V8.5',
};

export function NavIcon({ section, className }: { section: Section; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={PATHS[section]} />
    </svg>
  );
}
