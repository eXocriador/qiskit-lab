import { cn } from '../../ui/kit';
import { Tooltip } from '../../ui/tooltip';
import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { LOCALE, useLang } from '../../i18n';
import type { Circuit } from '../../quantum/circuit';
import { toQasm } from '../../quantum/qasm';
import type { Pin } from '../../shell';
import { Button, Panel, Segmented, Stat } from '../../ui';
import { paths } from '../observatory/api';
import { load } from '../observatory/useData';
import { labApi, LabError, type Device, type LabRun, type Limits } from './api';
import { bandText, useLabT } from './i18n';
import { band, compare, pinnedLayout, share } from './logic';
import { OutcomeChart } from './OutcomeChart';
import { measured } from './presets';
import { RunMap } from './RunMap';

const SHOTS = [1000, 4000, 10000] as const;
const DEVICE = 'qiskit-lab.build.device';

const saved = () => {
  try {
    return localStorage.getItem(DEVICE);
  } catch {
    return null;
  }
};

/** The composer's circuit on the server: ideal and with a chip's measured noise. */
export function RunPanel({
  circuit,
  pin = null,
  onPin = () => {},
  onResult,
  note,
}: {
  circuit: Circuit;
  pin?: Pin | null;
  onPin?: (pin: Pin | null) => void;
  onResult?: (run: LabRun) => void;
  /** Replaces the generic line under the big number when it returns something: the caller's reading of this run. */
  note?: (run: LabRun) => ReactNode;
}) {
  const t = useLabT();
  const ids = useId();
  const locale = LOCALE[useLang()];
  const [catalog, setCatalog] = useState<{ devices: Device[]; limits: Limits } | null>(null);
  const [catalogError, setCatalogError] = useState(false);
  const [device, setDevice] = useState(() => pin?.device ?? saved() ?? 'ibm_kingston');
  const [shots, setShots] = useState<number>(4000);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<LabRun | null>(null);
  const [error, setError] = useState<string | null>(null);
  const runId = useRef(0);
  const resultRef = useRef<HTMLDivElement>(null);

  const loadCatalog = useCallback(() => {
    setCatalogError(false);
    labApi
      .devices()
      .then((c) => {
        setCatalog(c);
        setDevice((d) => (c.devices.some((x) => x.name === d) ? d : (c.devices[0]?.name ?? d)));
      })
      .catch(() => setCatalogError(true));
  }, []);
  useEffect(loadCatalog, [loadCatalog]);
  useEffect(() => {
    try {
      localStorage.setItem(DEVICE, device);
    } catch {
      /* private mode */
    }
    load(paths.device(device)).catch(() => {});
  }, [device]);

  // A new pin (even on the same device, after the visitor picked another) brings its device back.
  const pinKey = pin ? `${pin.device}:${pin.layout.join(',')}` : '';
  const pinDevice = pin?.device;
  useEffect(() => {
    if (pinDevice) setDevice(pinDevice);
  }, [pinKey, pinDevice]);

  const layout = pin && pin.device === device ? pinnedLayout(pin.layout, circuit.qubits) : null;
  const pickDevice = (name: string) => {
    setDevice(name);
    if (pin && name !== pin.device) onPin(null);
  };

  const limits = catalog?.limits;
  const tooBig = !!limits && (circuit.qubits > limits.qubits || circuit.ops.length > limits.gates);
  const empty = circuit.ops.length === 0;

  async function run() {
    if (busy) return;
    const id = ++runId.current;
    setBusy(true);
    setError(null);
    try {
      const r = await labApi.run(toQasm(measured(circuit)), device, shots, layout);
      if (id === runId.current) {
        setResult(r);
        onResult?.(r);
        requestAnimationFrame(() => {
          const el = resultRef.current;
          if (el && el.getBoundingClientRect().top > innerHeight * 0.6) {
            const smooth = !matchMedia('(prefers-reduced-motion: reduce)').matches;
            el.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'start' });
          }
        });
      }
    } catch (e) {
      if (id === runId.current) setError(describe(e, t));
    } finally {
      if (id === runId.current) setBusy(false);
    }
  }

  const selected = catalog?.devices.find((d) => d.name === device);
  const cmp = useMemo(() => (result ? compare(result.ideal, result.noisy) : null), [result]);
  const fmtDate = (iso: string) => new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(new Date(iso));

  const said = result ? note?.(result) : null;
  const ranOn = result ? catalog?.devices.find((d) => d.name === result.device) : undefined;

  return (
    <Panel className="grid" role="region" aria-labelledby={`${ids}run`}>
      <div className="grid gap-x-8 gap-y-4 p-4 sm:p-6 xl:grid-cols-[minmax(0,1fr)_auto] xl:items-end">
        <div className="grid gap-1">
          <h2 id={`${ids}run`} className="title">{t.runTitle}</h2>
          <p className="text-sm text-pretty text-ink-tertiary">{t.runLead}</p>
        </div>
        <div className="flex flex-wrap items-end gap-x-4 gap-y-3">
          <div className="grid min-w-0 gap-1.5">
            <span id={`${ids}device`} className="cap">{t.device}</span>
            {catalogError ? (
              <div className="flex min-h-10 items-center gap-3 text-sm">
                <span className="text-critical">{t.loadFailed}</span>
                <Button size="sm" onClick={loadCatalog}>{t.retry}</Button>
              </div>
            ) : (
              <div role="radiogroup" aria-labelledby={`${ids}device`} className="flex min-h-10 flex-wrap gap-1.5">
                {catalog?.devices.map((d) => (
                  <Tooltip key={d.name} text={t.deviceLine(d.processor, d.num_qubits)}>
                    <button
                      type="button"
                      role="radio"
                      aria-checked={d.name === device}
                      onClick={() => pickDevice(d.name)}
                      className={cn(
                        'fade-in num h-10 rounded-control px-3 text-[0.8125rem] transition-colors focus-visible:outline-2 focus-visible:outline-focus',
                        // The picked chip wears the signal: it is the active state of this panel.
                        d.name === device ? 'bg-key text-ink shadow-[inset_0_0_0_1.5px_var(--signal-mark)]' : 'text-ink-secondary shadow-[inset_0_0_0_1px_var(--line-strong)] hover:text-ink',
                      )}
                    >
                      {d.name}
                    </button>
                  </Tooltip>
                ))}
              </div>
            )}
          </div>
          <Segmented mono label={t.shots} value={shots} options={SHOTS.map((s) => [s, new Intl.NumberFormat(locale).format(s)] as const)} onChange={setShots} />
          <Button variant="primary" onClick={run} disabled={busy || !catalog || tooBig || empty} className="max-sm:flex-1">
            {busy ? t.running : t.run}
          </Button>
        </div>
        <p className="cap min-h-[1lh] xl:col-span-2">
          {tooBig || empty ? (
            <span className="text-ink-secondary">{empty ? t.emptyRun : t.tooBig(limits!.qubits, limits!.gates)}</span>
          ) : (
            selected && `${t.deviceLine(selected.processor, selected.num_qubits)}${selected.calibrated_at ? `. ${t.calibrated(fmtDate(selected.calibrated_at))}` : ''}`
          )}
        </p>
      </div>

      {pin && (
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-line py-2 pr-3 pl-4 sm:pl-6">
          <div className="grid min-w-0 gap-0.5 py-1.5">
            <span className="flex items-center gap-2.5 text-[0.9375rem] font-medium">
              <span aria-hidden className="size-2 shrink-0 rounded-full bg-signal-mark" />
              {t.pinned(pin.device, pin.layout.join(', '))}
            </span>
            {pin.device === device && layout && layout.length < pin.layout.length && (
              <span className="text-sm text-ink-secondary">{t.pinnedPart(layout.length, pin.layout.length)}</span>
            )}
            {pin.device === device && !layout && <span className="text-sm text-ink-secondary">{t.pinTooShort(pin.layout.length, circuit.qubits)}</span>}
          </div>
          <Button variant="ghost" size="sm" onClick={() => onPin(null)}>{t.unpin}</Button>
        </div>
      )}

      <div ref={resultRef} aria-live="polite" className="scroll-mt-20">
        {error && (
          <p role="alert" className="max-w-prose border-t border-line px-4 py-4 text-sm whitespace-pre-wrap text-critical sm:px-6">
            {error}
          </p>
        )}
        {result && cmp && (
          <div
            className={cn(
              'fade-in grid border-t border-line transition-opacity duration-(--motion-panel) md:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)_19rem]',
              busy && 'opacity-60 delay-300',
            )}
          >
            <div className="grid content-start gap-5 p-4 sm:p-7">
              <div>
                <Tooltip text={t.overlapHint}>
                  <p className="text-[3.5rem] leading-none font-semibold tracking-[-0.04em] tabular-nums sm:text-[3.75rem]">
                    {share(cmp.overlap, locale)}
                  </p>
                </Tooltip>
                <p className="mt-3 max-w-[34ch] text-[0.96875rem] leading-normal text-pretty">
                  {t.survives(result.device)} {bandText(t, band(cmp.overlap))}
                </p>
                {said ? (
                  <p className="mt-2 max-w-[36ch] text-sm text-pretty text-ink-secondary">{said}</p>
                ) : (
                  cmp.sharp && cmp.leaked > 0 && <p className="mt-2 max-w-[36ch] text-sm text-pretty text-ink-secondary">{t.leaked(share(cmp.leaked, locale))}</p>
                )}
              </div>
              <dl className="grid gap-2.5 border-t border-line pt-4">
                <Stat label={t.depth} value={result.transpiled.depth} />
                <Stat label={t.twoQubit} value={result.transpiled.two_qubit} />
                <Stat label={t.gates} value={result.transpiled.gates} />
                {result.transpiled.duration_us !== null && <Stat label={t.duration} value={result.transpiled.duration_us.toLocaleString(locale)} unit={t.us} />}
                <Stat label={t.forecastLabel} value={share(result.success_estimate, locale)} />
              </dl>
            </div>
            <div className="border-t border-line p-4 sm:p-7 md:border-t-0 md:border-l">
              <OutcomeChart
                cmp={cmp}
                locale={locale}
                labels={{ ideal: t.ideal, noisy: t.noisy(result.device), noiseOnly: t.noiseOnly, rest: t.rest, restNoise: t.restNoise }}
              />
            </div>
            <div className="grid content-start gap-2 border-t border-line p-4 sm:p-7 md:col-span-2 xl:col-span-1 xl:border-t-0 xl:border-l">
              <div className="mx-auto w-full max-w-80">
                <RunMap device={result.device} physical={result.transpiled.physical} layout={result.transpiled.layout} />
              </div>
              {ranOn?.calibrated_at && <p className="cap mx-auto w-full max-w-80">{t.calibrated(fmtDate(ranOn.calibrated_at))}</p>}
            </div>
          </div>
        )}
      </div>
    </Panel>
  );
}

function describe(e: unknown, t: ReturnType<typeof useLabT>): string {
  if (!(e instanceof LabError)) return t.err_failed;
  switch (e.code) {
    case 'busy':
      return t.err_busy;
    case 'limit':
      return t.err_limit;
    case 'cost':
      return t.err_cost;
    case 'network':
      return t.err_network;
    case 'error':
      return t.err_failed;
    case 'layout':
      return e.detail ? `${t.err_layout}: ${e.detail}` : t.err_layout;
    default:
      return e.status === 429 ? t.err_busy : e.detail ? `${t.err_qasm}: ${e.detail}` : t.err_qasm;
  }
}
