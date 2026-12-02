import { useState } from 'react';
import { Segmented } from '../../ui';
import type { MachinesView } from '../../shell';
import { Observatory } from '../observatory';
import { Probes } from '../probes';
import { useMachinesT } from './i18n';

const VIEWS = ['chips', 'forecast'] as const;

export function Machines({
  device,
  view,
  onDeviceChange,
  onViewChange,
}: {
  device: string | null;
  view: MachinesView;
  onDeviceChange: (name: string | null) => void;
  onViewChange: (view: MachinesView) => void;
}) {
  const t = useMachinesT();
  const [seenForecast, setSeenForecast] = useState(view === 'forecast');
  if (view === 'forecast' && !seenForecast) setSeenForecast(true);
  return (
    <section className="grid min-w-0 gap-8" aria-labelledby="machines-title">
      {!device && (
        <div className="grid gap-5">
          <div className="grid gap-3">
            <h1 id="machines-title" className="heading">{t.title}</h1>
            <p className="lead text-ink-secondary">{view === 'forecast' ? t.forecastLead : t.lead}</p>
          </div>
          <Segmented label={t.views} hideLabel value={view} options={VIEWS.map((v) => [v, t[`view_${v}`]] as const)} onChange={onViewChange} />
        </div>
      )}
      {/* Both stay mounted once seen, so switching back does not refetch or blink. */}
      <div hidden={!device && view !== 'chips'} className="min-w-0">
        <Observatory device={device} onDeviceChange={onDeviceChange} />
      </div>
      <div hidden={!!device || view !== 'forecast'} className="min-w-0">
        {seenForecast && <Probes />}
      </div>
    </section>
  );
}
