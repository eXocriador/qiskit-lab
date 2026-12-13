import { DICTS, LOCALE, useLang } from '../../i18n';
import { ChipGlow } from '../../components/ChipGlow';
import { hashOf, libraryHash } from '../../shell';
import { ButtonLink, Meter, Panel } from '../../ui';
import { paths, type Device, type DeviceList, type DeviceRow } from '../observatory/api';
import { oneIn } from '../observatory/logic';
import { useData } from '../observatory/useData';
import { HeroCircuit } from './HeroCircuit';
import { useHomeT } from './i18n';
import { Tooltip } from '../../ui/tooltip';

const ENTRIES = ['learn', 'build', 'library', 'machines'] as const;

function Best({ chip }: { chip: DeviceRow }) {
  const t = useHomeT();
  const locale = LOCALE[useLang()];
  const s = chip.summary;
  const two = oneIn(s.two_q_error);
  const read = oneIn(s.readout_error);
  const facts = [
    two && t.chipFails(two),
    read && t.chipReadout(read),
    s.t1_us !== null && t.chipKeeps(Math.round(s.t1_us).toLocaleString(locale)),
    t.chipWork(s.qubits_ok, chip.num_qubits),
  ].filter((f): f is string => !!f);
  return (
    <a href={hashOf('machines', chip.name)} className="fade-in group grid content-start gap-4 rounded-control focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-focus">
      {chip.health && (
        <div className="grid gap-3">
          <p className="flex items-end gap-3">
            <span className="text-[4.5rem] leading-[0.85] font-semibold tracking-[-0.05em] tabular-nums">{Math.round(chip.health.score)}</span>
            <span className="grid pb-0.5 text-sm leading-snug text-ink-tertiary">
              <span>{t.health}</span>
              <span className="text-signal-text">{t.best}</span>
            </span>
          </p>
          <Meter value={chip.health.score / 100} />
        </div>
      )}
      <p className="flex flex-wrap items-baseline gap-x-3">
        <span className="num text-base font-medium underline-offset-4 group-hover:underline">{chip.name}</span>
        <span className="text-sm text-ink-tertiary">{t.chipLine(chip.processor, chip.num_qubits)}</span>
      </p>
      <ul className="border-t border-line text-[0.9375rem] text-ink-secondary">
        {facts.map((f) => (
          <li key={f} className="border-b border-line py-2.5 last:border-b-0 last:pb-0">{f}</li>
        ))}
      </ul>
    </a>
  );
}

function Chips() {
  const t = useHomeT();
  const { data } = useData<DeviceList>(paths.devices());
  const chips = data
    ? [...data.devices].sort((a, b) => (b.health?.score ?? 0) - (a.health?.score ?? 0) || (a.summary.two_q_error ?? 1) - (b.summary.two_q_error ?? 1)).slice(0, 4)
    : [];
  const best = chips[0];
  const { data: device } = useData<Device>(best ? paths.device(best.name) : null);
  if (data && !best) return null;
  return (
    <Panel id="chips" className="grid scroll-mt-20 overflow-hidden md:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:grid-cols-[22rem_minmax(0,1fr)_21rem]" aria-labelledby="home-chips">
      <figure className="grid content-center gap-5 border-b border-line px-8 py-8 md:border-r md:border-b-0 lg:px-10">
        <div className="aspect-[15/14]">{device && best && <ChipGlow device={device} label={t.mapLabel(best.name)} className="fade-in" />}</div>
        <figcaption className="cap text-center text-pretty">{t.mapCaption}</figcaption>
      </figure>
      <section className="grid min-h-[21rem] content-start gap-5 px-5 py-6 sm:px-9 sm:py-8">
        <h2 id="home-chips" className="title">{t.chips}</h2>
        {best && <Best chip={best} />}
      </section>
      <div className="grid content-start border-t border-line md:col-span-2 lg:col-span-1 lg:border-t-0 lg:border-l">
        <p className="flex items-baseline justify-between gap-4 px-5 pt-5 pb-3.5 text-[0.84375rem] sm:px-7">
          <span className="text-ink-tertiary">{t.source}</span>
          <a href={hashOf('machines')} className="rounded-sm font-medium text-ink underline decoration-line-strong underline-offset-4 hover:decoration-ink focus-visible:outline-2 focus-visible:outline-focus">
            {t.all}
          </a>
        </p>
        <ul className="grid md:grid-cols-3 lg:grid-cols-1">
          {chips.slice(1).map((d) => {
            const n = oneIn(d.summary.two_q_error);
            return (
              <li key={d.name} className="fade-in border-t border-line md:not-first:border-l lg:not-first:border-l-0">
                <a href={hashOf('machines', d.name)} className="group grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2.5 px-5 py-4 transition-colors hover:bg-lift focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus sm:px-7">
                  <span className="grid gap-0.5">
                    <span className="num text-sm font-medium">{d.name}</span>
                    <span className="text-[0.84375rem] text-ink-tertiary">{n ? t.chipFails(n) : t.chipLine(d.processor, d.num_qubits)}</span>
                  </span>
                  {d.health && <Tooltip text={t.health}><span className="text-[1.75rem] leading-none font-semibold tracking-[-0.04em] tabular-nums">{Math.round(d.health.score)}</span></Tooltip>}
                  {d.health && <Meter value={d.health.score / 100} size="sm" className="col-span-2" />}
                </a>
              </li>
            );
          })}
        </ul>
      </div>
    </Panel>
  );
}

export function Home() {
  const t = useHomeT();
  const names = DICTS[useLang()];
  return (
    <>
      <section className="grid items-center gap-x-16 gap-y-8 lg:py-4 xl:grid-cols-[minmax(0,1fr)_34rem]" aria-labelledby="home-title">
        <div className="grid gap-5 sm:gap-6">
          <h1 id="home-title" className="display">{t.title}</h1>
          <p className="lead text-ink-secondary">{t.lead}</p>
          <div className="mt-1 flex flex-wrap gap-2.5">
            <ButtonLink variant="primary" href={hashOf('build')} className="max-sm:flex-1">{t.toBuild}</ButtonLink>
            <ButtonLink href="#chips" onClick={(e) => { e.preventDefault(); document.getElementById('chips')?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); }} className="max-sm:flex-1">
              {t.toChips}
            </ButtonLink>
          </div>
        </div>
        <div className="w-full min-w-0 max-w-[40rem] xl:max-w-none">
          <HeroCircuit />
        </div>
      </section>

      <nav className="grid sm:grid-cols-2 sm:gap-x-10 lg:grid-cols-4" aria-label={names.sections}>
        {ENTRIES.map((to) => (
          <a
            key={to}
            href={to === 'library' ? libraryHash() : hashOf(to)}
            className="group grid content-start gap-1.5 border-t border-line-strong py-4 transition-colors hover:border-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus sm:pt-5 sm:pb-6 lg:pb-0"
          >
            <span className="text-[1.0625rem] font-semibold tracking-[-0.02em] underline-offset-4 group-hover:underline">{to === 'library' ? t.library : names[`section_${to}`]}</span>
            <span className="max-w-[36ch] text-[0.9375rem] leading-normal text-pretty text-ink-secondary">{t[`door_${to}`]}</span>
          </a>
        ))}
      </nav>

      <Chips />

      <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-[0.9375rem] text-ink-secondary">
        <span className="text-pretty">{t.research}</span>
        <a href={hashOf('research')} className="rounded-sm font-medium text-ink underline decoration-line-strong underline-offset-4 hover:decoration-ink focus-visible:outline-2 focus-visible:outline-focus">
          {t.researchLink}
        </a>
      </p>
    </>
  );
}
