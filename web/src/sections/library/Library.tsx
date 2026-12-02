import { cn } from '../../ui/kit';
import { useEffect, useMemo, useRef } from 'react';
import { LOCALE, useLang } from '../../i18n';
import { LIBRARY, LIBRARY_BY_ID, LIBRARY_GROUPS, outcomes, readQubits, type LibraryId, type LibraryItem } from '../../quantum/library';
import { encode } from '../../quantum/share';
import { libraryHash, shareHash } from '../../shell';
import { ButtonLink, Meter, Panel, Screen } from '../../ui';
import { CircuitView } from '../build/CircuitView';
import { useLibraryT, useLibraryText } from './i18n';
import { Tools } from './Tools';

const WIDE = '(min-width: 64rem)';

function Preview({ item }: { item: LibraryItem }) {
  const t = useLibraryT();
  const x = useLibraryText();
  const locale = LOCALE[useLang()];
  const rows = useMemo(() => outcomes(item.circuit), [item]);
  const fmt = (p: number) =>
    new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: p > 1e-9 && p < 0.1 ? 1 : 0 }).format(p);
  return (
    <Screen className="grid gap-5 p-4 sm:p-6">
      <CircuitView circuit={item.circuit} label={t.drawing(x(`${item.id}.name`))} />
      <div className="grid gap-3 border-t border-line pt-4">
        <p className="cap">{t.odds(readQubits(item.circuit))}</p>
        <ul className="grid gap-2">
          {rows.map((o) => (
            <li key={o.label} className={cn('num grid grid-cols-[auto_1fr_3.25rem] items-center gap-x-3 text-[0.8125rem]', o.p < 1e-9 && 'text-ink-tertiary')}>
              <span>{o.label}</span>
              <Meter value={o.p} size="lg" />
              <span className="text-right">{fmt(o.p)}</span>
            </li>
          ))}
        </ul>
      </div>
      <p className="text-[0.9375rem] leading-snug text-pretty">{x(`${item.id}.look`)}</p>
    </Screen>
  );
}

function Item({ item }: { item: LibraryItem }) {
  const t = useLibraryT();
  const x = useLibraryText();
  const tool = item.group === 'random';
  return (
    <Panel className="grid">
      <header className="flex flex-wrap items-start gap-x-6 gap-y-4 border-b border-line p-5 sm:p-7">
        <div className="grid min-w-0 flex-1 basis-64 gap-1.5">
          <h2 className="title">{x(`${item.id}.name`)}</h2>
          <p className="text-[0.9375rem] leading-normal text-pretty text-ink-secondary">{x(`${item.id}.what`)}</p>
        </div>
        {!tool && (
          <ButtonLink variant="primary" href={shareHash(encode(item.circuit))} className="max-sm:w-full">
            {t.open}
          </ButtonLink>
        )}
      </header>
      <div className="p-3 sm:p-5">{tool ? <Tools /> : <Preview item={item} />}</div>
      <div className="grid gap-x-10 gap-y-5 border-t border-line p-5 sm:p-7 md:grid-cols-2">
        <p className="text-[0.9375rem] leading-relaxed text-pretty">{x(`${item.id}.idea`)}</p>
        <div className="grid content-start gap-1.5">
          <h3 className="text-sm font-medium">{t.used}</h3>
          <p className="text-[0.9375rem] leading-relaxed text-pretty text-ink-secondary">{x(`${item.id}.used`)}</p>
        </div>
      </div>
    </Panel>
  );
}

/** Known circuits, grouped; on a wide screen the list and one item side by side, on a narrow one either. */
export function Library({ id }: { id: LibraryId | 'index' }) {
  const t = useLibraryT();
  const x = useLibraryText();
  const current = id === 'index' ? null : LIBRARY_BY_ID[id];
  const shown = current ?? LIBRARY[0]!;
  const detail = useRef<HTMLDivElement>(null);
  const first = useRef(true);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const el = detail.current;
    if (!matchMedia(WIDE).matches) scrollTo({ top: 0 });
    else if (el && el.getBoundingClientRect().top < 0) el.scrollIntoView({ block: 'start' });
  }, [id]);

  return (
    <section aria-labelledby="library-title" className="grid min-w-0 gap-6 sm:gap-8">
      <div className={cn('grid gap-2', current && 'max-lg:hidden')}>
        <h1 id="library-title" className="heading">{t.title}</h1>
        <p className="lead max-w-[62ch] text-pretty text-ink-secondary">{t.lead}</p>
      </div>
      {current && (
        <a
          href={libraryHash()}
          className="-my-2 inline-flex min-h-10 w-fit items-center gap-1.5 rounded-control pr-2 text-[0.9375rem] font-medium text-ink-secondary hover:text-ink focus-visible:outline-2 focus-visible:outline-focus lg:hidden"
        >
          <svg viewBox="0 0 16 16" className="size-4" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M10 3.5 5.5 8l4.5 4.5" />
          </svg>
          {t.all}
        </a>
      )}
      <div className="grid min-w-0 items-start gap-8 lg:grid-cols-[19rem_minmax(0,1fr)] lg:gap-10">
        <nav aria-label={t.title} className={cn('grid content-start gap-7', current && 'max-lg:hidden')}>
          {LIBRARY_GROUPS.map((g) => (
            <section key={g} aria-labelledby={`library-${g}`} className="grid gap-2">
              <h2 id={`library-${g}`} className="cap">{x(`group.${g}`)}</h2>
              <ul className="border-t border-line">
                {LIBRARY.filter((i) => i.group === g).map((i) => {
                  const on = i.id === shown.id;
                  return (
                    <li key={i.id} className="border-b border-line">
                      <a
                        href={libraryHash(i.id)}
                        aria-current={current?.id === i.id ? 'page' : undefined}
                        className={cn(
                          'group relative grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 gap-y-0.5 px-3 py-3 transition-colors hover:bg-lift focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus',
                          on && 'lg:bg-lift lg:before:absolute lg:before:inset-y-2.5 lg:before:left-0 lg:before:w-0.5 lg:before:bg-signal-mark',
                        )}
                      >
                        <span className="text-[0.9375rem] font-medium">{x(`${i.id}.name`)}</span>
                        <span className="text-xs whitespace-nowrap text-ink-tertiary">{i.group === 'random' ? `1–${t.qubits(8)}` : t.qubits(i.circuit.qubits)}</span>
                        <span className="col-span-2 text-[0.84375rem] leading-snug text-pretty text-ink-tertiary">{x(`${i.id}.what`)}</span>
                      </a>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </nav>
        <div ref={detail} className={cn('min-w-0 scroll-mt-24', !current && 'max-lg:hidden')}>
          <Item key={shown.id} item={shown} />
        </div>
      </div>
    </section>
  );
}
