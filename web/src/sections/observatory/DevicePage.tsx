import { cn } from '../../ui/kit';
import { Tooltip } from '../../ui/tooltip';
import { useCallback, useId, useMemo, useState } from 'react';
import { Button, Meter, Panel, Segmented, Stat } from '../../ui';
import { rich, useMachinesT } from '../machines/i18n';
import { paths, type Device, type DeviceRow, type MetricPoint, type SummaryPoint } from './api';
import { ChainFinder } from './ChainFinder';
import { ChipMap, type Selection } from './ChipMap';
import { SourceTag } from './DeviceList';
import { Drift, type DriftPoint } from './Drift';
import { useLocale, useObsT } from './i18n';
import { chipLayout } from './layout';
import { DAYS, FIRST_DAYS, fmtError, fmtUs, maxChain, oneIn, QUBIT_METRICS, type QubitMetric } from './logic';
import { useData } from './useData';
import { formatDateTime } from '../../ui/format';

export function DevicePage({
  device,
  summary,
  row,
  onBack,
}: {
  device: Device;
  summary: SummaryPoint[];
  row?: DeviceRow;
  onBack: () => void;
}) {
  const t = useObsT();
  const m = useMachinesT();
  const locale = useLocale();
  const id = useId();
  const [metric, setMetric] = useState<QubitMetric>('readout_error');
  const [selected, setSelected] = useState<Selection>(null);
  const [chain, setChain] = useState<number[] | null>(null);
  const [n, setN] = useState(5);
  const [days, setDays] = useState<number>(FIRST_DAYS);
  const onChain = useCallback((q: number[] | null) => setChain(q), []);

  const layout = useMemo(() => chipLayout(device.num_qubits, device.edges.map((e) => e.q)), [device]);
  const s = summary[summary.length - 1] ?? null;
  const total = device.qubits.length;

  const sum = useData<{ points: SummaryPoint[] }>(days === FIRST_DAYS ? null : paths.summary(device.name, days));
  const points = days === FIRST_DAYS ? summary : (sum.data?.points ?? summary);

  const stats: [string, string][] = [
    [t.statT1, fmtUs(s?.t1_us ?? null, locale)],
    [t.statT2, fmtUs(s?.t2_us ?? null, locale)],
    [t.statReadout, fmtError(s?.readout_error ?? null, locale)],
    [t.statTwoQ(device.two_q_gate), fmtError(s?.two_q_error ?? null, locale)],
    [t.statWorking, s ? `${s.qubits_ok} / ${total}` : '—'],
    [t.statBroken, s ? String(s.edges_broken) : '—'],
  ];

  const twoQ = oneIn(s?.two_q_error ?? null);
  const readout = oneIn(s?.readout_error ?? null);
  const say = [twoQ && rich(m.failsTwoQ, { n: <b className="num font-medium">{twoQ}</b> }), readout && rich(m.failsReadout, { n: <b className="num font-medium">{readout}</b> })].filter(
    (x) => !!x,
  );

  const series = (key: 't1_us' | 't2_us' | 'readout_error' | 'two_q_error'): DriftPoint[] =>
    points.map((p) => ({ at: p.calibrated_at, source: p.source, value: p[key] }));

  return (
    <div className="grid min-w-0 gap-10">
      <div className="grid gap-4">
        <Button variant="ghost" size="sm" className="-ml-3 justify-self-start" onClick={onBack}>
          <span aria-hidden>←</span>
          {t.allDevices}
        </Button>
        <div className="grid gap-x-12 gap-y-6 md:grid-cols-[minmax(0,1fr)_minmax(16rem,22rem)] md:items-end">
          <div className="grid gap-3">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <h1 className="heading num">{device.name}</h1>
              <SourceTag source={device.source} />
            </div>
            <p className="cap">
              {[device.processor, `${device.num_qubits} ${t.colQubits.toLowerCase()}`].filter(Boolean).join(', ')} · {t.calibrated(formatDateTime(device.calibrated_at))}
            </p>
            {say.length > 0 && (
              <ul className="grid gap-1 text-[1.0625rem] leading-snug text-ink">
                {say.map((x, i) => (
                  <li key={i}>{x}</li>
                ))}
              </ul>
            )}
          </div>
          {row?.health && (
            <Tooltip text={m.healthHint}>
              <div className="grid gap-3">
                <div className="flex items-baseline gap-2.5">
                  <span className="cap">{m.health}</span>
                  <span className="num ml-auto text-[3rem] leading-[0.9] font-semibold tracking-[-0.05em] text-ink">{Math.round(row.health.score)}</span>
                  <span className="cap">{m.outOf}</span>
                </div>
                <Meter value={row.health.score / 100} size="lg" />
              </div>
            </Tooltip>
          )}
        </div>
      </div>

      <Panel className="grid min-w-0">
        <section className="grid min-w-0 gap-5 p-4 sm:p-6" aria-labelledby={`${id}-map`}>
          <div className="flex flex-wrap items-end justify-between gap-3">
            <h2 id={`${id}-map`} className="title">
              {t.mapTitle}
            </h2>
            <Segmented label={t.colourBy} hideLabel value={metric} options={QUBIT_METRICS.map((k) => [k, t[`metric_${k}`]] as const)} onChange={setMetric} />
          </div>
          {layout ? (
            <ChipMap device={device} layout={layout} metric={metric} chain={chain} selected={selected} onSelect={setSelected} />
          ) : (
            <p className="text-sm text-ink-secondary">{t.noMap}</p>
          )}
        </section>
        <ChainFinder device={device.name} max={maxChain(device)} n={n} onN={setN} onChain={onChain} />
      </Panel>

      <section className="grid gap-4" aria-labelledby={`${id}-num`}>
        <h2 id={`${id}-num`} className="title">
          {m.deviceNumbers}
        </h2>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-6 border-y border-line py-6 sm:grid-cols-3 lg:grid-cols-6">
          {stats.map(([k, v]) => (
            <Stat key={k} label={k} value={v} layout="stack" />
          ))}
        </dl>
      </section>

      <section className="grid min-w-0 gap-4" aria-labelledby={`${id}-drift`}>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 id={`${id}-drift`} className="title">
            {t.driftTitle}
          </h2>
          <Segmented label={t.window} hideLabel mono value={days} options={DAYS.map((d) => [d, t.days(d)] as const)} onChange={setDays} />
        </div>
        <Panel className="grid min-w-0 gap-6 p-4 sm:p-6">
          {points.length < 2 && <p className="text-sm text-ink-secondary">{t.driftOne}</p>}
          <div className={cn('grid grid-cols-1 gap-x-10 gap-y-6 transition-opacity sm:grid-cols-2', sum.stale && 'opacity-60')}>
            <Drift label={t.statT1} points={series('t1_us')} format={(v) => fmtUs(v, locale)} />
            <Drift label={t.statT2} points={series('t2_us')} format={(v) => fmtUs(v, locale)} />
            <Drift label={t.statReadout} points={series('readout_error')} format={(v) => fmtError(v, locale)} />
            <Drift label={t.statTwoQ(device.two_q_gate)} points={series('two_q_error')} format={(v) => fmtError(v, locale)} />
          </div>
          <SelectedHistory device={device} days={days} selected={selected} onSelect={setSelected} />
        </Panel>
      </section>
    </div>
  );
}

function SelectedHistory({
  device,
  days,
  selected,
  onSelect,
}: {
  device: Device;
  days: number;
  selected: Selection;
  onSelect: (s: Selection) => void;
}) {
  const t = useObsT();
  const locale = useLocale();
  const id = useId();
  const q = selected?.kind === 'qubit' ? selected.q : null;
  const e = selected?.kind === 'edge' ? selected : null;
  const t1 = useData<{ points: MetricPoint[] }>(q === null ? null : paths.qubitHistory(device.name, 't1_us', q, days));
  const ro = useData<{ points: MetricPoint[] }>(q === null ? null : paths.qubitHistory(device.name, 'readout_error', q, days));
  const er = useData<{ points: MetricPoint[] }>(e === null ? null : paths.edgeHistory(device.name, 'error', e.a, e.b, days));
  const pts = (d: { points: MetricPoint[] } | undefined): DriftPoint[] =>
    (d?.points ?? []).map((p) => ({ at: p.calibrated_at, source: p.source, value: p.value }));

  return (
    <div className="grid gap-4 border-t border-line pt-5">
      <div className="flex flex-wrap items-center gap-3">
        <label htmlFor={`${id}-q`} className="text-sm text-ink-secondary">
          {t.qubitField}
        </label>
        <input
          id={`${id}-q`}
          type="number"
          min={0}
          max={device.num_qubits - 1}
          value={q ?? ''}
          onChange={(ev) => {
            const v = ev.target.value === '' ? null : Math.round(Number(ev.target.value));
            onSelect(v === null || !(v >= 0 && v < device.num_qubits) ? null : { kind: 'qubit', q: v });
          }}
          className="num h-10 w-20 rounded-control bg-sunken px-3 text-sm text-ink shadow-[inset_0_0_0_1px_var(--line-field)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus"
        />
        {selected && (
          <>
            <span className="num text-sm font-medium text-ink">{e ? t.coupler(e.a, e.b) : t.qubit(q!)}</span>
            <Button variant="ghost" size="sm" onClick={() => onSelect(null)}>
              {t.clear}
            </Button>
          </>
        )}
      </div>
      {!selected && <p className="cap">{t.pickOnMap}</p>}
      {q !== null && (
        <div className="grid grid-cols-1 gap-x-10 gap-y-6 sm:grid-cols-2">
          <Drift label={`${t.qubit(q)}: T1`} points={pts(t1.data)} format={(v) => fmtUs(v, locale)} />
          <Drift label={`${t.qubit(q)}: ${t.metric_readout_error}`} points={pts(ro.data)} format={(v) => fmtError(v, locale)} />
        </div>
      )}
      {e && (
        <div className="grid grid-cols-1 gap-x-10 gap-y-6 sm:grid-cols-2">
          <Drift label={`${t.coupler(e.a, e.b)}: ${t.metric_error}`} points={pts(er.data)} format={(v) => fmtError(v, locale)} />
        </div>
      )}
    </div>
  );
}
