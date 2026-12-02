import { useEffect, useMemo, useState } from 'react';
import { api, type Run } from '../../api';
import { LOCALE, useLang } from '../../i18n';
import { useT } from './i18n';
import { bonds, convergence, fmtInt, fmtMha, latestBySource, pct, rows, runDate, SOURCES, takeaways } from './logic';
import { Convergence, type Series } from './Convergence';
import { ErrorChart, Mark } from './ErrorChart';
import { Button, Panel, Segmented } from '../../ui';

/** Below this bond length (Å) N2 counts as near equilibrium (r_e ≈ 1.10 Å). */
const STRETCHED_FROM = 1.5;

export function Research() {
  const t = useT();
  const locale = LOCALE[useLang()];
  const [runs, setRuns] = useState<Run[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [bond, setBond] = useState<number | null>(null);
  const [details, setDetails] = useState<Record<string, Run>>({});
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    setError(null);
    api
      .results()
      .then((rs) => {
        setRuns(rs);
        const bs = bonds(rs);
        setBond((b) => b ?? bs[bs.length - 1] ?? null); // stretched first: that is the story
      })
      .catch((e: Error) => setError(e.message));
  }, [attempt]);

  const latest = useMemo(() => (runs && bond !== null ? latestBySource(runs, bond) : {}), [runs, bond]);

  // History is only in the detail endpoint; fetch the runs shown, once each.
  useEffect(() => {
    for (const r of Object.values(latest)) {
      if (r && !details[r.id]) {
        api.result(r.id).then((full) => setDetails((d) => ({ ...d, [full.id]: full }))).catch(() => {});
      }
    }
  }, [latest, details]);

  if (error)
    return (
      <Panel role="alert" className="flex flex-wrap items-center justify-between gap-4 px-4 py-3">
        <span className="text-sm text-critical">
          {t.loadFailed}: {error}
        </span>
        <Button size="sm" variant="line" onClick={() => setAttempt((a) => a + 1)}>
          {t.retry}
        </Button>
      </Panel>
    );
  if (!runs) return <Pending label={t.loading} />;
  if (bond === null) return null;

  const rs = rows(runs, bond);
  const shown = SOURCES.map((s) => latest[s]).filter((r): r is Run => r !== undefined);
  const first = shown[0];
  const series: Series[] = shown.flatMap((r) => {
    const full = details[r.id];
    return full ? [{ source: r.source, label: t[`method_${r.source}`], values: convergence(full) }] : [];
  });

  // The answer to the page's question leads; remarks on the classical baselines follow.
  const answerFirst = (k: string) => (k === 'take_quantumBetter' || k === 'take_noiseBetter' ? 0 : 1);
  const [headline, ...rest] = [...takeaways(rs)].sort((a, b) => answerFirst(a) - answerFirst(b));

  return (
    <section className="grid min-w-0 gap-10" aria-labelledby="sqd">
      <div className="grid gap-4">
        <h1 id="sqd" className="heading">
          {t.title}
        </h1>
        {headline && <p className="max-w-[44ch] text-[1.375rem] leading-snug font-medium tracking-[-0.02em] text-pretty text-ink">{t[headline]}</p>}
      </div>

      <Panel className="grid min-w-0 gap-6 p-4 sm:p-6">
        <div className="grid gap-4">
          <p className="max-w-[60ch] text-[0.9375rem] leading-relaxed text-pretty text-ink-secondary">{t.lead}</p>
          <Segmented
            label={t.bond}
            hideLabel
            value={bond}
            options={bonds(runs).map((b) => [b, `${b} Å · ${b < STRETCHED_FROM ? t.bondEq : t.bondStretched}`] as const)}
            onChange={setBond}
          />
        </div>
        <ErrorChart rows={rs} />
        {rest.length > 0 && (
          <ul className="grid gap-2 border-t border-line pt-5">
            {rest.map((k) => (
              <li key={k} className="text-[0.9375rem] leading-snug text-pretty text-ink">
                {t[k]}
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <section className="grid min-w-0 gap-5" aria-labelledby="sqd-method">
        <h2 id="sqd-method" className="title">
          {t.methodTitle}
        </h2>
        <div className="grid max-w-[68ch] gap-3 text-[0.9375rem] leading-relaxed text-pretty text-ink-secondary">
          <p>{t.sqdLead}</p>
          <p>{t.bondHint}</p>
          {first && <p>{t.sqdSetup(first.molecule, first.qubits, fmtInt(first.fci_dim, locale), first.args.max_dim)}</p>}
        </div>
        {series.length > 0 && (
          <Panel className="fade-in min-w-0 p-4 sm:p-6">
            <Convergence series={series} />
          </Panel>
        )}
        <RunsTable runs={runs.filter((r) => Math.round(r.args.bond * 100) / 100 === bond)} />
      </section>
    </section>
  );
}

function RunsTable({ runs }: { runs: Run[] }) {
  const t = useT();
  const locale = LOCALE[useLang()];
  const date = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' });
  return (
    <div className="grid min-w-0 gap-2">
      <h3 className="text-base font-medium text-ink">{t.runs}</h3>
      <Panel className="overflow-x-auto">
        <table className="w-full min-w-[40rem] text-left text-sm">
          <thead className="cap">
            <tr>
              <th className="px-4 py-3 font-normal">{t.colDate}</th>
              <th className="px-4 py-3 font-normal">{t.colSource}</th>
              <th className="px-4 py-3 text-right font-normal">{t.colQubits}</th>
              <th className="px-4 py-3 text-right font-normal">{t.colSubspace}</th>
              <th className="px-4 py-3 text-right font-normal">{t.colValid}</th>
              <th className="px-4 py-3 text-right font-normal">{t.colError}</th>
              <th className="px-4 py-3">
                <span className="sr-only">{t.colRaw}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {runs.map((r) => (
              <tr key={r.id} className="border-t border-line">
                <td className="num px-4 py-2.5 text-[0.8125rem] whitespace-nowrap text-ink-secondary">{date.format(runDate(r.id))}</td>
                <td className="px-4 py-2.5 whitespace-nowrap">
                  <span className="flex items-center gap-2">
                    <Mark method={r.source} className="size-2.5" />
                    {t[`method_${r.source}`]}
                    {r.backend && <span className="num text-xs text-ink-tertiary">{r.backend}</span>}
                  </span>
                </td>
                <td className="num px-4 py-2.5 text-right text-[0.8125rem]">{r.qubits}</td>
                <td className="num px-4 py-2.5 text-right text-[0.8125rem] whitespace-nowrap">
                  {fmtInt(r.subspace_dim, locale)}{' '}
                  <span className="text-xs text-ink-tertiary">({pct(r.subspace_dim, r.fci_dim)}%)</span>
                </td>
                <td className="num px-4 py-2.5 text-right text-[0.8125rem]">{(100 * r.valid_fraction).toFixed(1)}%</td>
                <td className="num px-4 py-2.5 text-right text-[0.8125rem] font-medium text-ink">
                  {r.error_mha.sqd === null ? '—' : `${r.error_mha.sqd < 0 ? '−' : ''}${fmtMha(r.error_mha.sqd)}`}
                </td>
                <td className="px-4 py-2.5 text-right">
                  <a className="num text-xs text-ink-secondary underline underline-offset-4 hover:text-ink" href={`/api/results/${r.id}`} target="_blank" rel="noreferrer">
                    {t.rawJson}
                  </a>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Panel>
    </div>
  );
}

/** Invisible for the first 350 ms, then a quiet block of the chart's size. */
function Pending({ label }: { label: string }) {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const h = setTimeout(() => setShown(true), 350);
    return () => clearTimeout(h);
  }, []);
  return (
    <div aria-busy className="grid gap-6">
      <span className="sr-only">{label}</span>
      {shown && <div className="h-[34rem] animate-pulse rounded-surface bg-sunken" aria-hidden />}
    </div>
  );
}
