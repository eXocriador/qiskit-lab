import { cn } from '../../ui/kit';
import { Tooltip } from '../../ui/tooltip';
import { Button, Meter, Panel, Tag } from '../../ui';
import { rich, useMachinesT } from '../machines/i18n';
import { paths, type Device, type DeviceList as List, type DeviceRow } from './api';
import { useLocale, useObsT } from './i18n';
import { byHealth, fmtError, fmtUs, oneIn } from './logic';
import { MiniMap } from './MiniMap';
import { useData } from './useData';
import { formatDate } from '../../ui/format';

const N = ({ children }: { children: React.ReactNode }) => <b className="num font-medium text-ink">{children}</b>;

function useSpec() {
  const t = useObsT();
  return (d: DeviceRow) => [d.processor, `${d.num_qubits} ${t.colQubits.toLowerCase()}`].filter(Boolean).join(', ');
}

export function SourceTag({ source }: { source: DeviceRow['source'] }) {
  const t = useObsT();
  return (
    <Tooltip text={t[`sourceHint_${source}`]}>
      <span>
        <Tag tone={source === 'ibm' ? 'signal' : 'neutral'}>{t[`source_${source}`]}</Tag>
      </span>
    </Tooltip>
  );
}

function Best({ row, onOpen }: { row: DeviceRow; onOpen: (name: string) => void }) {
  const m = useMachinesT();
  const locale = useLocale();
  const spec = useSpec();
  const twoQ = oneIn(row.summary.two_q_error);
  const readout = oneIn(row.summary.readout_error);
  const facts = [
    twoQ && rich(m.failsTwoQ, { n: <N>{twoQ}</N> }),
    readout && rich(m.failsReadout, { n: <N>{readout}</N> }),
    row.summary.t1_us !== null && rich(m.remembers, { t: <N>{fmtUs(row.summary.t1_us, locale)}</N> }),
    rich(m.working, { ok: <N>{row.summary.qubits_ok}</N>, total: <N>{row.num_qubits}</N> }),
  ].filter((x) => !!x);
  return (
    <div className="grid content-start gap-5 p-5 sm:p-7">
      <div className="grid gap-1">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h2 className="num text-base font-medium text-ink">{row.name}</h2>
          <span className="cap">{spec(row)}</span>
        </div>
        {row.health && (
          <Tooltip text={m.healthHint}>
            <div className="mt-3 grid gap-3">
              <div className="flex items-baseline gap-2.5">
                <span className="num text-[4.25rem] leading-[0.9] font-semibold tracking-[-0.05em] text-ink">{Math.round(row.health.score)}</span>
                <span className="cap">
                  <span className="sr-only">{m.health} </span>
                  {m.outOf}
                </span>
                <Tag tone="signal" className="ml-auto self-center">
                  {m.best}
                </Tag>
              </div>
              <Meter value={row.health.score / 100} size="lg" />
            </div>
          </Tooltip>
        )}
      </div>
      <ul className="border-t border-line">
        {facts.map((f, i) => (
          <li key={i} className="border-b border-line py-2.5 text-[0.9375rem] leading-snug text-ink-secondary">
            {f}
          </li>
        ))}
      </ul>
      <Button variant="primary" className="justify-self-start" onClick={() => onOpen(row.name)}>
        {m.lookInside}
      </Button>
    </div>
  );
}

function MapColumn({ row }: { row: DeviceRow }) {
  const m = useMachinesT();
  const { data } = useData<Device>(paths.device(row.name));
  return (
    <figure className="grid content-center gap-4 border-line p-5 sm:p-7 lg:border-r">
      {/* The map lands after the list; its box is reserved so nothing jumps. */}
      <div className="mx-auto aspect-[16/12] w-full max-w-[22rem] min-w-0">{data && <MiniMap device={data} label={row.name} />}</div>
      <figcaption className="cap text-center text-pretty">{m.mapCaption}</figcaption>
    </figure>
  );
}

function Other({ row, onOpen, onPrefetch }: { row: DeviceRow; onOpen: (name: string) => void; onPrefetch: (name: string) => void }) {
  const m = useMachinesT();
  const locale = useLocale();
  const spec = useSpec();
  const twoQ = oneIn(row.summary.two_q_error);
  return (
    <li className="border-t border-line first:border-t-0 lg:first:border-t">
      <button
        type="button"
        onClick={() => onOpen(row.name)}
        onMouseEnter={() => onPrefetch(row.name)}
        onFocus={() => onPrefetch(row.name)}
        className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 px-5 py-4 text-left transition-colors hover:bg-lift focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus sm:px-7"
      >
        <span className="grid min-w-0 gap-0.5">
          <span className="num truncate text-sm font-medium text-ink">{row.name}</span>
          <span className="cap truncate">{spec(row)}</span>
          {twoQ && <span className="text-[0.84375rem] leading-snug text-ink-secondary">{rich(m.failsTwoQ, { n: <span className="num">{twoQ}</span> })}</span>}
        </span>
        {row.health && (
          <Tooltip text={m.healthHint}>
            <span className="num text-[1.75rem] leading-none font-semibold tracking-[-0.04em] text-ink">
              <span className="sr-only">{m.health} </span>
              {Math.round(row.health.score)}
            </span>
          </Tooltip>
        )}
        {row.health && <Meter value={row.health.score / 100} size="sm" className="col-span-2" />}
      </button>
    </li>
  );
}

export function DeviceList({ list, onOpen, onPrefetch }: { list: List; onOpen: (name: string) => void; onPrefetch: (name: string) => void }) {
  const t = useObsT();
  const m = useMachinesT();
  const locale = useLocale();
  if (list.devices.length === 0) return <p className="text-sm text-ink-secondary">{t.empty}</p>;
  const rows = [...list.devices].sort(byHealth);
  const [best, ...rest] = rows;

  return (
    <div className="grid min-w-0 gap-10">
      {best && (
        <Panel
          className={cn(
            'grid overflow-hidden',
            rest.length > 0
              ? 'lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)_minmax(0,5fr)]'
              : 'lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]',
          )}
        >
          <div className="order-2 border-t border-line lg:order-1 lg:border-t-0">
            <MapColumn row={best} />
          </div>
          <div className="order-1 lg:order-2">
            <Best row={best} onOpen={onOpen} />
          </div>
          {rest.length > 0 && (
            <section className="order-3 grid content-start border-t border-line lg:border-t-0 lg:border-l" aria-labelledby="obs-others">
              <h2 id="obs-others" className="px-5 pt-5 pb-3 text-sm font-medium text-ink-secondary sm:px-7 sm:pt-7">
                {m.others}
              </h2>
              <ul>
                {rest.map((d) => (
                  <Other key={d.name} row={d} onOpen={onOpen} onPrefetch={onPrefetch} />
                ))}
              </ul>
            </section>
          )}
        </Panel>
      )}

      <section className="grid min-w-0 gap-4" aria-labelledby="obs-numbers">
        <h2 id="obs-numbers" className="title">
          {m.allNumbers}
        </h2>
        <Panel className="overflow-hidden">
          <table className="w-full text-left text-sm">
            <thead className="cap">
              <tr>
                <th className="px-4 py-3 font-normal">{t.colDevice}</th>
                <th className="hidden px-4 py-3 font-normal md:table-cell">{t.colCalibrated}</th>
                <Tooltip text={t.median}>
                  <th className="px-4 py-3 text-right font-normal">
                    {t.colTwoQ}
                  </th>
                </Tooltip>
                <Tooltip text={t.median}>
                  <th className="hidden px-4 py-3 text-right font-normal sm:table-cell">
                    {t.colReadout}
                  </th>
                </Tooltip>
                <Tooltip text={t.median}>
                  <th className="hidden px-4 py-3 text-right font-normal sm:table-cell">
                    {t.colT1}
                  </th>
                </Tooltip>
              </tr>
            </thead>
            <tbody>
              {rows.map((d) => (
                <tr key={`${d.provider}/${d.name}`} className="border-t border-line">
                  <td className="px-4 py-3">
                    <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                      <button
                        type="button"
                        className="num text-[0.8125rem] font-medium text-ink underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-focus"
                        onClick={() => onOpen(d.name)}
                      >
                        {d.name}
                      </button>
                      <SourceTag source={d.source} />
                    </span>
                  </td>
                  <td className="num hidden px-4 py-3 text-[0.8125rem] whitespace-nowrap text-ink-secondary md:table-cell">
                    {formatDate(d.calibrated_at)}
                  </td>
                  <td className="num px-4 py-3 text-right text-[0.8125rem] text-ink">{fmtError(d.summary.two_q_error, locale)}</td>
                  <td className="num hidden px-4 py-3 text-right text-[0.8125rem] sm:table-cell">{fmtError(d.summary.readout_error, locale)}</td>
                  <td className="num hidden px-4 py-3 text-right text-[0.8125rem] whitespace-nowrap sm:table-cell">{fmtUs(d.summary.t1_us, locale)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
      </section>
    </div>
  );
}
