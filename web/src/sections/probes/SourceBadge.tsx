import { cn } from '../../ui/kit';
import { Tag } from '../../ui';
import type { RunSource } from './api';
import { useProbeT } from './i18n';

/** Simulated: hatched with a dashed edge, never mistaken for a run. Processor: the live signal tag. */
export function SourceBadge({ source, className }: { source: RunSource; className?: string }) {
  const t = useProbeT();
  if (source === 'ibm') return <Tag tone="signal" className={className}>{t.source_ibm}</Tag>;
  return (
    <span
      className={cn(
        'probe-hatch inline-flex items-center rounded-tile border border-dashed border-line-heavy px-1.5 py-px text-[0.71875rem] leading-tight font-medium whitespace-nowrap text-ink',
        className,
      )}
    >
      {t.source_simulated}
    </span>
  );
}
