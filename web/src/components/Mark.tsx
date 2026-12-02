/** A qubit on its circle: a ring and the one amber point on it. */
export function Mark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden>
      <circle cx="11" cy="13" r="7.25" fill="none" stroke="currentColor" strokeWidth="1.75" />
      <circle cx="17" cy="7" r="3.25" fill="var(--signal-mark)" stroke="var(--surface-page)" strokeWidth="1.5" />
    </svg>
  );
}
