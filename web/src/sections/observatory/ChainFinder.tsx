import { useEffect, useId, useState } from 'react';
import { buildHash } from '../../shell';
import { Button, ButtonLink, Meter } from '../../ui';
import { LAB_MAX_QUBITS } from '../build/logic';
import { paths, type Chain } from './api';
import { useLocale, useObsT } from './i18n';
import { fmtError } from './logic';
import { useData } from './useData';
import { Tooltip } from '../../ui/tooltip';

export function ChainFinder({
  device,
  max,
  n,
  onN,
  onChain,
}: {
  device: string;
  max: number;
  n: number;
  onN: (n: number) => void;
  onChain: (qubits: number[] | null) => void;
}) {
  const t = useObsT();
  const locale = useLocale();
  const id = useId();
  const [asked, setAsked] = useState(n);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const h = setTimeout(() => setAsked(n), 180);
    return () => clearTimeout(h);
  }, [n]);

  const { data, error, stale } = useData<Chain>(paths.chain(device, asked));
  const none = error?.status === 404 && !stale;
  const chain = none ? null : (data ?? null);
  const settling = stale || asked !== n;

  useEffect(() => onChain(chain?.qubits ?? null), [chain, onChain]);

  const layout = chain ? `initial_layout=[${chain.initial_layout.join(', ')}]` : '';
  const runnable = chain !== null && chain.initial_layout.length <= LAB_MAX_QUBITS;

  async function copy() {
    try {
      await navigator.clipboard.writeText(layout);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard blocked: the text stays selectable */
    }
  }

  return (
    <section className="grid min-w-0 gap-5 border-t border-line p-4 sm:p-6" aria-labelledby={`${id}-h`}>
      <h3 id={`${id}-h`} className="text-base font-medium text-ink text-balance">
        {t.chainTitle}
      </h3>
      <div className="grid min-w-0 gap-x-10 gap-y-5 md:grid-cols-[auto_minmax(0,1fr)] md:items-end">
        <div className="grid min-w-0 gap-1.5">
          <label htmlFor={`${id}-n`} className="cap">
            {t.chainLength}
          </label>
          <span className="flex items-center gap-4">
            <input
              id={`${id}-n`}
              type="range"
              min={2}
              max={max}
              value={n}
              onChange={(e) => onN(Number(e.target.value))}
              className="h-10 min-w-0 flex-1 accent-[var(--signal-mark)] md:w-56 md:flex-none"
            />
            <output htmlFor={`${id}-n`} className="num w-8 text-xl font-semibold text-ink">
              {n}
            </output>
          </span>
        </div>
        <Tooltip text={t.successHint}>
          <div className={`grid min-w-0 gap-2 transition-opacity duration-(--motion-panel) ${settling ? 'opacity-60' : ''}`}>
            <div className="flex items-baseline justify-between gap-4">
              <span className="cap">{t.success}</span>
              <span className="num text-2xl leading-none font-semibold tracking-tight text-ink">{chain ? fmtError(chain.fidelity, locale) : '—'}</span>
            </div>
            <Meter value={chain?.fidelity ?? 0} size="lg" />
          </div>
        </Tooltip>
      </div>
      {none ? (
        <p className="min-h-10 text-sm text-ink-secondary">{t.chainNone(asked)}</p>
      ) : (
        <div className={`grid min-w-0 gap-3 transition-opacity duration-(--motion-panel) sm:grid-cols-[minmax(0,1fr)_auto] ${settling ? 'opacity-60' : ''}`}>
          <div className="flex min-h-10 min-w-0 items-center gap-2 rounded-control bg-sunken py-1 pr-1 pl-3 shadow-[inset_0_0_0_1px_var(--line)]">
            <code className="num min-w-0 flex-1 overflow-x-auto text-[0.8125rem] whitespace-nowrap text-ink [scrollbar-width:thin]">{layout || ' '}</code>
            <Button size="sm" variant="ghost" onClick={copy} disabled={!chain} aria-live="polite">
              {copied ? t.copied : t.copy}
            </Button>
          </div>
          {runnable ? (
            <ButtonLink variant="primary" href={buildHash({ device, layout: chain.initial_layout })}>
              {t.runChain}
            </ButtonLink>
          ) : (
            <Tooltip text={chain ? t.runChainLimit(LAB_MAX_QUBITS) : undefined}>
              <Button variant="primary" disabled>
                {t.runChain}
              </Button>
            </Tooltip>
          )}
        </div>
      )}
      {chain && !runnable && <p className="cap">{t.runChainLimit(LAB_MAX_QUBITS)}</p>}
    </section>
  );
}
