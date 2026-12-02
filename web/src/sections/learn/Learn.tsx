import { cn } from '../../ui/kit';
import { useEffect, useRef, useState } from 'react';
import { MISSIONS, requires, type MissionId } from '../../quantum/missions';
import { useMissionText } from '../../quantum/missions.i18n';
import { Button, Meter, Panel, Tag } from '../../ui';
import { useLearnT } from './i18n';
import { MissionView } from './MissionView';
import { nextMission, statuses, type Status } from './path';
import { useProgress } from './progress';

const TOTAL = MISSIONS.length;

/** With `onMissionChange` the shell drives the view (`#learn/<id>`); without it Learn keeps the choice itself. */
export function Learn({ mission, onMissionChange }: { mission?: MissionId | null; onMissionChange?: (id: MissionId | null) => void }) {
  const [own, setOwn] = useState<MissionId | null>(null);
  const controlled = onMissionChange !== undefined;
  const current = controlled ? (mission ?? null) : own;
  const go = (id: MissionId | null) => (controlled ? onMissionChange(id) : setOwn(id));
  const [progress, update] = useProgress();
  const top = useRef<HTMLElement>(null);
  const first = useRef(true);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const el = top.current;
    if (el && el.getBoundingClientRect().top < 0) el.scrollIntoView({ block: 'start' });
    el?.querySelector<HTMLElement>('[data-view-title]')?.focus({ preventScroll: true });
  }, [current]);

  return (
    <section ref={top} className="min-w-0 scroll-mt-24" aria-labelledby="learn-title">
      {current ? (
        <MissionView key={current} id={current} progress={progress} update={update} go={go} />
      ) : (
        <Overview done={progress.done} go={go} />
      )}
    </section>
  );
}

function Overview({ done, go }: { done: readonly MissionId[]; go: (id: MissionId) => void }) {
  const t = useLearnT();
  const text = useMissionText();
  const status = statuses(done);
  const next = nextMission(done);

  return (
    <div className="grid gap-8">
      <header className="grid items-end gap-x-12 gap-y-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
        <div className="grid gap-3">
          <h1 id="learn-title" data-view-title tabIndex={-1} className="heading outline-none">
            {t.title}
          </h1>
          <p className="lead max-w-[56ch] text-ink-secondary">{t.lead}</p>
        </div>
        <div className="grid gap-3">
          <div className="grid gap-2">
            <p className="num text-sm text-ink-secondary">{t.progress(done.length, TOTAL)}</p>
            <Meter value={done.length / TOTAL} size="lg" label={t.progress(done.length, TOTAL)} />
          </div>
          {next ? (
            <Button variant="primary" className="justify-self-start" onClick={() => go(next)}>
              {done.length === 0 ? t.start(text[`${next}.title`]) : t.resume(text[`${next}.title`])}
            </Button>
          ) : (
            <p className="text-sm text-pretty text-ink-secondary">{t.allDone}</p>
          )}
        </div>
      </header>

      <Panel className="py-2">
        <h2 className="sr-only">{t.path}</h2>
        <ol className="grid">
          {MISSIONS.map((m, i) => {
            const s = status[m.id];
            const last = i === MISSIONS.length - 1;
            const body = (
              <>
                <Marker status={s} first={i === 0} last={last} />
                <span className="num pt-0.5 text-[0.8125rem] text-ink-tertiary">{String(m.order).padStart(2, '0')}</span>
                <span className="grid min-w-0 gap-1">
                  <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                    <span className={cn('font-medium', s === 'locked' ? 'text-ink-secondary' : 'text-ink')}>{text[`${m.id}.title`]}</span>
                    {s === 'next' && <Tag tone="signal">{t.next}</Tag>}
                    {s === 'done' && <Tag>{t.done}</Tag>}
                  </span>
                  <span className="text-sm leading-snug text-pretty text-ink-secondary">{text[`${m.id}.teaches`]}</span>
                  {s === 'locked' && (
                    <span className="text-[0.8125rem] text-ink-tertiary">{t.opensAfter(requires(m.id).map((r) => text[`${r}.title`]))}</span>
                  )}
                </span>
              </>
            );
            const row = 'grid min-h-16 grid-cols-[1.25rem_1.75rem_minmax(0,1fr)] items-start gap-x-3 px-4 py-3 sm:px-6';
            return (
              <li key={m.id} className={cn(!last && 'border-b border-line')}>
                {s === 'locked' ? (
                  <div className={row} aria-label={`${text[`${m.id}.title`]}, ${t.locked}`}>
                    {body}
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => go(m.id)}
                    className={cn(row, 'w-full text-left transition-colors hover:bg-lift focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus')}
                  >
                    {body}
                  </button>
                )}
              </li>
            );
          })}
        </ol>
      </Panel>
    </div>
  );
}

/** The path as a wire: filled when done, amber where to go next, outlined when open, dashed when locked. */
function Marker({ status, first, last }: { status: Status; first: boolean; last: boolean }) {
  return (
    <span aria-hidden className="relative grid h-full justify-items-center pt-1.5">
      <span className={cn('absolute -top-3 -bottom-3 w-px bg-line-strong', first && 'top-2', last && 'bottom-auto h-5')} />
      <span
        className={cn(
          'relative size-3 rounded-[3px]',
          status === 'done' && 'bg-ink',
          status === 'next' && 'bg-signal-mark shadow-[0_0_0_4px_var(--signal-dim)]',
          status === 'open' && 'bg-raised shadow-[inset_0_0_0_1.5px_var(--line-heavy)]',
          status === 'locked' && 'border-[1.5px] border-dashed border-ink-tertiary bg-raised',
        )}
      />
    </span>
  );
}
