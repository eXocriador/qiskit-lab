import type { ReactNode } from 'react';

/** A hover card positioned in the chart's own box (the parent is `relative`). */
export function ChartTooltip({ x, y, children }: { x: number; y: number; children: ReactNode }) {
  return (
    <div
      role="tooltip"
      className="pointer-events-none absolute z-10 w-max max-w-64 -translate-x-1/2 -translate-y-full rounded-control bg-raised px-3 py-2 text-xs text-ink shadow-float ring-1 ring-line"
      style={{ left: x, top: y - 8 }}
    >
      {children}
    </div>
  );
}
