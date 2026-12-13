import { cn } from '../../ui/kit';
import { Tooltip } from '../../ui/tooltip';
import { useCallback, useEffect, useState } from 'react';
import { Button, Meter, Panel, Segmented } from '../../ui';
import { rich } from '../machines/i18n';
import { load, paths, peek, ProbeError, type Devices, type Latest, type ResultFull, type Run, type Runs } from './api';
import { GapChart } from './GapChart';
import { History } from './History';
import { useLocale, useProbeT } from './i18n';
import { fmtDate, ghzSeries, meanMiss, mirrorSeries, pct, pickDevice, pp } from './logic';
import './probes.css';
import { SourceBadge } from './SourceBadge';

const needs = (device: string) => [paths.runs(device), paths.latest(device)];

function Verdict({ run }: { run: Run<ResultFull> }) {
  const t = useProbeT();
  const locale = useLocale();
  const sim = run.source === 'simulated';
  const miss = meanMiss(run.results);
  const facts = [
    `${t.calibration(fmtDate(run.calibrated_at, locale))} (${t[`calibration_${run.calibration_source}`]})`,
    t.shots(run.shots),
    ...(run.seconds_used !== null ? [t.seconds(run.seconds_used.toFixed(1))] : []),
    ...(run.job_id ? [t.job(run.job_id)] : []),
  ];
  return (
    <div className="grid gap-4">
      {miss && (
        <Tooltip text={t.verdictHint}>
          <p className="max-w-[40ch] text-[1.375rem] leading-snug font-medium tracking-[-0.02em] text-balance text-ink">
            {rich(t.verdict, { n: <span className="num">{miss.n}</span>, pp: <><span className="num">{(miss.miss * 100).toFixed(1)}</span>&nbsp;{t.pp}</> })}
          </p>
        </Tooltip>
      )}
      <div
        className={cn(
          'flex overflow-hidden rounded-control',
          sim ? 'border border-dashed border-line-heavy bg-raised' : 'bg-sunken shadow-[inset_0_0_0_1px_var(--line)]',
        )}
      >
        {sim && <span aria-hidden className="probe-hatch w-3 shrink-0 border-r border-dashed border-line-heavy" />}
        <div className="grid min-w-0 gap-2 px-4 py-3">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <SourceBadge source={run.source} />
            <span className="text-sm font-medium text-ink">{sim ? t.simulatedBanner : t.ibmBanner(run.device)}</span>
          </div>
          <ul className="num flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-ink-secondary">
            {facts.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}

function Table({ run }: { run: Run<ResultFull> }) {
  const t = useProbeT();
  return (
    <section className="grid gap-4" aria-labelledby="probe-table">
      <h3 id="probe-table" className="title">
        {t.tableTitle}
      </h3>
      <Panel className="min-w-0 overflow-x-auto" data-sim={run.source === 'simulated' || undefined}>
        <table className="w-full text-sm">
          <thead className="cap">
            <tr className="text-left">
              <th className="px-2.5 py-3 sm:px-4 font-normal">{t.colProbe}</th>
              <th className="hidden px-2.5 py-3 sm:px-4 font-normal lg:table-cell">{t.colQubits}</th>
              <th className="hidden px-2.5 py-3 sm:px-4 text-right font-normal sm:table-cell">{t.colTwoQ}</th>
              <th className="hidden w-[22%] px-2.5 py-3 sm:px-4 font-normal md:table-cell" aria-hidden />
              <Tooltip text={t.modelHint}>
                <th className="px-2.5 py-3 sm:px-4 text-right font-normal">
                  {t.colPredicted}
                </th>
              </Tooltip>
              <th className="px-2.5 py-3 sm:px-4 text-right font-normal">{t.colMeasured}</th>
              <th className="px-2.5 py-3 sm:px-4 text-right font-normal">{t.colGap}</th>
            </tr>
          </thead>
          <tbody>
            {run.results.map((r) => (
              <tr key={r.name} className="border-t border-line">
                <td className="num px-2.5 py-2 sm:px-4 text-xs whitespace-nowrap text-ink">{r.name}</td>
                <Tooltip text={r.qubits.join(', ')}>
                  <td className="num hidden max-w-[14rem] truncate px-2.5 py-2 sm:px-4 text-xs text-ink-secondary lg:table-cell">
                    {r.qubits.join(' ')}
                  </td>
                </Tooltip>
                <td className="num hidden px-2.5 py-2 sm:px-4 text-right text-[0.8125rem] sm:table-cell">{r.two_q_gates}</td>
                <td className="hidden px-2.5 py-2 sm:px-4 md:table-cell">
                  <span className="grid gap-1">
                    <Meter value={r.predicted} tone="ref" size="sm" />
                    {r.measured !== null && <Meter value={r.measured} size="sm" />}
                  </span>
                </td>
                <td className="num px-2.5 py-2 sm:px-4 text-right text-[0.8125rem] text-ink-secondary">{pct(r.predicted)}</td>
                <td className="num px-2.5 py-2 sm:px-4 text-right text-[0.8125rem] font-medium text-ink">{r.measured === null ? '–' : pct(r.measured)}</td>
                <td className="num px-2.5 py-2 sm:px-4 text-right text-[0.8125rem] whitespace-nowrap">{r.measured === null ? '–' : pp(r.measured - r.predicted, t.pp)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Panel>
    </section>
  );
}

type Shown = { list: Devices; device: string | null };

/**
 * Probe sets: predicted from calibration vs measured, per device. Pass `device` / `onDeviceChange` to drive the
 * choice from the shell's router. Nothing is drawn until the first device's data is in; a switch keeps the old
 * view until the new one has loaded.
 */
export function Probes({ device, onDeviceChange }: { device?: string | null; onDeviceChange?: (name: string) => void }) {
  const t = useProbeT();
  const [own, setOwn] = useState<string | null>(null);
  const [shown, setShown] = useState<Shown | null>(null);
  const [error, setError] = useState<ProbeError | null>(null);
  const [pending, setPending] = useState(false);
  const [quiet, setQuiet] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const wanted = device ?? own;

  const go = useCallback(
    (name: string) => {
      onDeviceChange?.(name);
      if (device === undefined) setOwn(name);
    },
    [device, onDeviceChange],
  );

  useEffect(() => {
    let live = true;
    const slow = setTimeout(() => live && setPending(true), 150);
    const mark = setTimeout(() => live && setQuiet(true), 800);
    load<Devices>(paths.devices())
      .then(async (list) => {
        const names = list.devices.map((d) => d.device);
        const target = wanted && names.includes(wanted) ? wanted : pickDevice(list.devices);
        if (target) await Promise.all(needs(target).map((p) => load(p)));
        if (!live) return;
        setError(null);
        setShown({ list, device: target });
        for (const n of names) if (n !== target) for (const p of needs(n)) load(p).catch(() => {});
      })
      .catch((e: unknown) => live && setError(e instanceof ProbeError ? e : new ProbeError(0)))
      .finally(() => {
        clearTimeout(slow);
        clearTimeout(mark);
        if (live) {
          setPending(false);
          setQuiet(false);
        }
      });
    return () => {
      live = false;
      clearTimeout(slow);
      clearTimeout(mark);
    };
  }, [wanted, attempt]);

  const failure = error && (
    <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-surface border border-line px-4 py-3">
      <span className="text-sm text-critical">{error.status === 503 ? t.dbDown : t.loadFailed}</span>
      <Button variant="line" size="sm" onClick={() => setAttempt((a) => a + 1)}>
        {t.retry}
      </Button>
    </div>
  );

  const runs = shown?.device ? peek<Runs>(paths.runs(shown.device))?.runs : undefined;
  const latest = shown?.device ? peek<Latest>(paths.latest(shown.device))?.run : undefined;
  const names = shown?.list.devices.map((d) => d.device) ?? [];

  return (
    <div className="probes relative grid gap-6" aria-busy={pending}>
      {pending && shown && (
        <div aria-hidden className="absolute inset-x-0 -top-2 h-0.5 overflow-hidden">
          <div className="probe-progress h-full w-full bg-signal-mark" />
        </div>
      )}
      {failure}
      {!shown && !error && quiet && <div className="h-[34rem] animate-pulse rounded-surface bg-sunken" aria-hidden />}
      {shown && !shown.device && <p className="text-sm text-ink-secondary">{t.empty}</p>}
      {shown?.device && latest && runs && (
        <div key={shown.device} className={cn('fade-in grid gap-10 transition-opacity', pending && 'opacity-60')}>
          {names.length > 1 && <Segmented label={t.device} hideLabel mono value={shown.device} options={names.map((n) => [n, n] as const)} onChange={go} />}
          <Verdict run={latest} />
          <Panel className="grid gap-6 p-4 sm:p-6">
            <div className="flex flex-wrap items-center gap-x-6 gap-y-1 text-xs text-ink-secondary">
              <Tooltip text={t.modelHint}>
                <span className="inline-flex items-center gap-2">
                  <svg width="22" height="8" aria-hidden>
                    <line x1="0" x2="22" y1="4" y2="4" stroke="var(--probe-predicted)" strokeWidth="1.5" strokeDasharray="5 4" />
                  </svg>
                  {t.predicted}
                </span>
              </Tooltip>
              <span className="inline-flex items-center gap-2">
                <svg width="22" height="10" aria-hidden>
                  <line x1="0" x2="22" y1="5" y2="5" stroke={`var(--probe-${latest.source})`} strokeWidth="2" />
                  <circle
                    cx="11"
                    cy="5"
                    r="3.5"
                    fill={latest.source === 'simulated' ? 'var(--surface-raised)' : 'var(--probe-ibm)'}
                    stroke={`var(--probe-${latest.source})`}
                    strokeWidth="2"
                  />
                </svg>
                {t.measured} · {t[`source_${latest.source}`].toLowerCase()}
              </span>
            </div>
            <div className="grid gap-x-10 gap-y-8 md:grid-cols-2">
              <GapChart title={t.ghzTitle} hint={t.ghzHint} axis={t.ghzAxis} points={ghzSeries(latest.results)} source={latest.source} scale="linear" />
              <GapChart
                title={t.mirrorTitle}
                hint={t.mirrorHint}
                axis={t.mirrorAxis}
                points={mirrorSeries(latest.results)}
                source={latest.source}
                scale="log2"
              />
            </div>
          </Panel>
          <Table run={latest} />
          <History runs={runs} />
        </div>
      )}
    </div>
  );
}
