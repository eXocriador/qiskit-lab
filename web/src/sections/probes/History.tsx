import { Panel } from '../../ui';
import type { Family, Run } from './api';
import { useLocale, useProbeT } from './i18n';
import { fmtDate, history, pp, type HistoryPoint } from './logic';
import { SourceBadge } from './SourceBadge';
import { useWidth } from './useWidth';
import { Tooltip } from '../../ui/tooltip';

const H = 96;
const PAD = { top: 8, right: 10, bottom: 8, left: 52 };
const FAMILIES: Family[] = ['bell', 'ghz', 'mirror'];

function GapLine({ label, points }: { label: string; points: HistoryPoint[] }) {
  const t = useProbeT();
  const locale = useLocale();
  const [box, w] = useWidth<HTMLDivElement>();
  const times = points.map((p) => Date.parse(p.at));
  const t0 = Math.min(...times);
  const t1 = Math.max(...times);
  const m = Math.max(0.02, ...points.map((p) => Math.abs(p.gap))) * 1.2;
  const iw = Math.max(1, w - PAD.left - PAD.right);
  const ih = H - PAD.top - PAD.bottom;
  const px = (tm: number) => PAD.left + (t1 === t0 ? iw / 2 : ((tm - t0) / (t1 - t0)) * iw);
  const py = (v: number) => PAD.top + ih * (1 - (v + m) / (2 * m));

  return (
    <figure className="grid min-w-0 gap-1">
      <figcaption className="text-[0.8125rem] text-ink-secondary">{label}</figcaption>
      <div ref={box} className="min-w-0" style={{ height: H }}>
        {w > 0 && (
          <svg width={w} height={H} className="block overflow-visible" role="img" aria-label={label}>
            {[m / 1.2, 0, -m / 1.2].map((v) => (
              <g key={v}>
                <line x1={PAD.left} x2={w - PAD.right} y1={py(v)} y2={py(v)} className={v === 0 ? 'stroke-line-strong' : 'stroke-line'} />
                <text x={PAD.left - 6} y={py(v)} dy="0.32em" textAnchor="end" className="num fill-ink-tertiary text-[0.65rem]">
                  {v === 0 ? '0' : pp(v, t.pp)}
                </text>
              </g>
            ))}
            {points.length > 1 && (
              <polyline
                fill="none"
                stroke="var(--ref)"
                strokeWidth={1}
                points={points.map((p, i) => `${px(times[i]!)},${py(p.gap)}`).join(' ')}
              />
            )}
            {points.map((p, i) => (
              <circle
                key={p.id}
                cx={px(times[i]!)}
                cy={py(p.gap)}
                r={3.5}
                fill={p.source === 'simulated' ? 'var(--surface-raised)' : 'var(--probe-ibm)'}
                stroke={`var(--probe-${p.source})`}
                strokeWidth={1.5}
              >
                <title>{`${fmtDate(p.at, locale)} · ${t[`source_${p.source}`]} · ${pp(p.gap, t.pp)}`}</title>
              </circle>
            ))}
          </svg>
        )}
      </div>
    </figure>
  );
}

export function History({ runs }: { runs: Run[] }) {
  const t = useProbeT();
  const locale = useLocale();
  return (
    <section className="grid gap-4" aria-labelledby="probe-history">
      <Tooltip text={t.historyHint}>
        <h3 id="probe-history" className="title">
          {t.historyTitle}
        </h3>
      </Tooltip>
      {runs.length < 2 ? (
        <p className="text-sm text-ink-secondary">{t.historyOne}</p>
      ) : (
        <div className="grid gap-4 md:grid-cols-3">
          {FAMILIES.map((f) => (
            <GapLine key={f} label={t[`family_${f}`]} points={history(runs, f)} />
          ))}
        </div>
      )}
      <Panel className="min-w-0 overflow-x-auto">
        <table className="w-full text-sm sm:min-w-[30rem]">
          <caption className="sr-only">{t.runs}</caption>
          <thead className="cap">
            <tr className="text-left">
              <th className="px-4 py-3 font-normal">{t.colDate}</th>
              <th className="px-4 py-3 font-normal">{t.colSource}</th>
              <th className="hidden px-4 py-3 font-normal sm:table-cell">{t.colCalibration}</th>
              {FAMILIES.map((f) => (
                <th key={f} className="px-4 py-3 text-right font-normal">
                  {t[`family_${f}`]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {runs.map((r) => (
              <tr key={r.id} className="border-t border-line">
                <td className="num px-4 py-2.5 text-[0.8125rem] whitespace-nowrap">{fmtDate(r.created_at, locale)}</td>
                <td className="px-4 py-2.5">
                  <SourceBadge source={r.source} />
                </td>
                <td className="num hidden px-4 py-2.5 text-[0.8125rem] whitespace-nowrap text-ink-secondary sm:table-cell">{fmtDate(r.calibrated_at, locale, false)}</td>
                {FAMILIES.map((f) => {
                  const g = history([r], f)[0];
                  return (
                    <td key={f} className="num px-4 py-2.5 text-right text-[0.8125rem] whitespace-nowrap">
                      {g ? pp(g.gap, t.pp) : '–'}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </Panel>
    </section>
  );
}
