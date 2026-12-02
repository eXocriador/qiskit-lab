import { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '../../ui';
import { cn } from '../../ui/kit';
import { ObsError, paths, type Device, type DeviceList as List, type SummaryPoint } from './api';
import { DeviceList } from './DeviceList';
import { DevicePage } from './DevicePage';
import { useObsT } from './i18n';
import './observatory.css';
import { FIRST_DAYS, needs } from './logic';
import { load, peek } from './useData';

type View = { device: string | null };

/** A view whose data the entry already fetched draws in the first frame; nothing to wait for. */
const ready = (device: string | null) => needs(device).every((p) => peek(p) !== undefined);

/**
 * The page by geometry, so what follows (the footer) does not jump when the data lands: the list (a phone's stacked
 * card, a desktop's three columns) or a chip's page. Heights are measured with the four chips the observatory shows
 * today; a different count moves the real list by one row each, which is the most it can shift.
 */
function Skeleton({ device }: { device: string | null }) {
  return (
    <div aria-hidden className={cn('grid animate-skeleton', device ? 'gap-8' : 'gap-10')}>
      {device ? (
        <>
          <div className="h-40 rounded-surface bg-sunken" />
          <div className="h-[138rem] rounded-surface bg-sunken lg:h-[126rem]" />
        </>
      ) : (
        <>
          <div className="h-[68rem] rounded-surface bg-sunken lg:h-[27rem]" />
          <div className="h-[20.5rem] rounded-surface bg-sunken lg:h-[19.75rem]" />
        </>
      )}
    </div>
  );
}

/**
 * Chip list and chip pages. Pass `device` / `onDeviceChange` to drive it from the shell's router; without
 * them it keeps the choice itself. A view swaps in only when its data is in, the old one stays up meanwhile.
 */
export function Observatory({ device, onDeviceChange }: { device?: string | null; onDeviceChange?: (name: string | null) => void }) {
  const t = useObsT();
  const [own, setOwn] = useState<string | null>(null);
  const target = device !== undefined ? device : own;
  const [shown, setShown] = useState<View | null>(() => (ready(target) ? { device: target } : null));
  // A first view already in the first frame does not fade; every switch after it does.
  const first = useRef(target);
  const [fade, setFade] = useState(shown === null);
  const [error, setError] = useState<{ view: View; err: ObsError } | null>(null);
  const [pending, setPending] = useState(false);
  const [attempt, setAttempt] = useState(0);

  const go = useCallback(
    (name: string | null) => {
      if (onDeviceChange) onDeviceChange(name);
      if (device === undefined) setOwn(name);
    },
    [device, onDeviceChange],
  );

  useEffect(() => {
    const view = { device: target };
    if (target !== first.current) setFade(true);
    let live = true;
    const slow = setTimeout(() => live && setPending(true), 150);
    Promise.all(needs(target).map((p) => load(p)))
      .then(() => {
        if (!live) return;
        setError(null);
        setShown(view);
      })
      .catch((e: unknown) => live && setError({ view, err: e instanceof ObsError ? e : new ObsError(0) }))
      .finally(() => {
        clearTimeout(slow);
        if (live) setPending(false);
      });
    return () => {
      live = false;
      clearTimeout(slow);
    };
  }, [target, attempt]);

  const top = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = top.current;
    if (el && el.getBoundingClientRect().top < 0) el.scrollIntoView({ block: 'start' });
  }, [shown]);

  const prefetch = useCallback((name: string) => {
    for (const p of needs(name)) load(p).catch(() => {});
  }, []);

  const failure = error && (
    <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-surface border border-line px-4 py-3">
      <span className="text-sm text-critical">
        {error.err.status === 503 ? t.dbDown : error.err.status === 404 ? `${t.loadFailed}: 404` : t.loadFailed}
      </span>
      <div className="flex gap-2">
        {error.view.device && shown?.device !== null && (
          <Button size="sm" variant="ghost" onClick={() => go(null)}>
            {t.allDevices}
          </Button>
        )}
        <Button size="sm" variant="line" onClick={() => setAttempt((a) => a + 1)}>
          {t.retry}
        </Button>
      </div>
    </div>
  );

  return (
    <div ref={top} className="obs relative grid min-w-0 gap-8" aria-busy={pending}>
      <div className="pointer-events-none absolute inset-x-0 -top-3 h-0.5 overflow-hidden" aria-hidden>
        {pending && <div className="obs-progress h-full w-full bg-signal-mark" />}
      </div>
      {failure}
      {shown ? (
        <div key={shown.device ?? ''} className={cn('min-w-0', fade && 'fade-in')}>
          {shown.device ? (
            <DevicePage
              device={peek<Device>(paths.device(shown.device))!}
              summary={peek<{ points: SummaryPoint[] }>(paths.summary(shown.device, FIRST_DAYS))!.points}
              row={peek<List>(paths.devices())?.devices.find((d) => d.name === shown.device)}
              onBack={() => go(null)}
            />
          ) : (
            <DeviceList list={peek<List>(paths.devices())!} onOpen={go} onPrefetch={prefetch} />
          )}
        </div>
      ) : (
        !error && <Skeleton device={target} />
      )}
    </div>
  );
}
