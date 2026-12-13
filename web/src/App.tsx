import { startTransition, Suspense, useEffect, useState, type ReactNode } from 'react';
import { api } from './api';
import { Mark } from './components/Mark';
import { NavIcon } from './components/NavIcon';
import { DICTS, initialLang, LANG_LABEL, LangContext, LANGS, NAME, saveLang, type Lang } from './i18n';
import { loadLang } from './i18n-load';
import { SCREENS } from './screens';
import { HOME } from './sections/home/i18n';
import {
  buildHash,
  codeFromHash,
  deviceFromHash,
  forecastHash,
  hashOf,
  libraryFromHash,
  machinesViewFromHash,
  missionFromHash,
  pinFromHash,
  sectionFromHash,
  SECTIONS,
  type MachinesView,
  type Pin,
  type Section,
} from './shell';
import { ButtonLink } from './ui/Button';
import { ErrorBoundary } from './ui/error-boundary';
import { cn } from './ui/kit';
import { useScreen } from './ui/screen';
import { SkipLink } from './ui/skip-link';
import { ThemeToggle } from './ui/ThemeToggle';

// Each section is a lazy screen (screens.ts). main.tsx preloads the first one before the first frame; a switch
// preloads the next before the hash moves, and the rest load while the browser is idle once the shell has landed.
// A visited section stays mounted, so there is no re-blink.
const { home: Home, learn: Learn, build: BuildArea, machines: Machines, research: Research } = SCREENS;

/** Only if a section's chunk is not in yet (a failed preload): nothing for 350 ms (`animate-skeleton`), then a block. */
function Pending() {
  return <div aria-hidden className="h-[34rem] animate-skeleton rounded-surface bg-sunken" />;
}

const toDevice = (name: string | null) => {
  location.hash = hashOf('machines', name);
};
const toView = (view: MachinesView) => {
  location.hash = view === 'forecast' ? forecastHash : hashOf('machines');
};
const toMission = (id: string | null) => {
  location.hash = hashOf('learn', id);
};
const toPin = (pin: Pin | null) => {
  location.hash = buildHash(pin);
};

const VIEWS: Record<Section, (hash: string) => ReactNode> = {
  home: () => <Home />,
  learn: (hash) => <Learn mission={missionFromHash(hash)} onMissionChange={toMission} />,
  build: (hash) => <BuildArea library={libraryFromHash(hash)} pin={pinFromHash(hash)} code={codeFromHash(hash)} onPin={toPin} />,
  machines: (hash) => (
    <Machines device={deviceFromHash(hash)} view={machinesViewFromHash(hash)} onDeviceChange={toDevice} onViewChange={toView} />
  ),
  research: () => <Research />,
};

/** Any path the shell does not draw: the server answers 404 with the shell. */
export function NotFound() {
  const lang = initialLang();
  const t = DICTS[lang];
  useScreen(t.notFound);
  return (
    <main className="mx-auto grid min-h-screen w-full max-w-md content-center justify-items-center gap-4 px-4 text-center">
      <h1 className="heading text-balance">{t.notFound}</h1>
      <ButtonLink variant="primary" href="/">
        {t.notFoundBack}
      </ButtonLink>
    </main>
  );
}

const WRAP = 'mx-auto w-full max-w-[80rem] px-4 sm:px-8 lg:px-12';

export function App() {
  const [lang, setLang] = useState<Lang>(initialLang);
  // Fetch the new language for every dictionary on screen first, then swap in one frame: no missing keys, no blink.
  const switchLang = (next: Lang) => {
    if (next === lang) return;
    loadLang(next, [HOME])
      .catch(() => {})
      .then(() => setLang(next));
  };
  const [version, setVersion] = useState<string | null>(null);
  const [hash, setHash] = useState(() => location.hash);
  const section = sectionFromHash(hash);
  // A visited section stays mounted (hidden), so coming back neither refetches nor blinks.
  const [visited, setVisited] = useState<Set<Section>>(() => new Set([section]));
  // Each section keeps the last hash that was its own, so a hidden one does not react to others' URLs.
  const [own, setOwn] = useState<Partial<Record<Section, string>>>(() => ({ [section]: hash }));
  const t = DICTS[lang];

  useEffect(() => {
    document.documentElement.lang = lang;
    saveLang(lang);
  }, [lang]);
  useEffect(() => {
    api.health().then((h) => setVersion(h.version)).catch(() => setVersion(null));
  }, []);
  useEffect(() => {
    // The next section's chunk and text come in first, so the swap draws it whole (no Pending frame).
    const onHash = () => {
      const next = location.hash;
      void SCREENS[sectionFromHash(next)]
        .preload()
        .catch(() => {})
        .then(() => {
          if (location.hash === next) startTransition(() => setHash(next));
        });
    };
    addEventListener('hashchange', onHash);
    return () => removeEventListener('hashchange', onHash);
  }, []);
  useEffect(() => {
    setVisited((v) => (v.has(section) ? v : new Set(v).add(section)));
    setOwn((o) => (o[section] === hash ? o : { ...o, [section]: hash }));
  }, [section, hash]);
  useScreen(section === 'home' ? '' : t[`section_${section}`], section);
  // Once Home has landed, fetch the other sections while the browser is idle.
  useEffect(() => {
    const idle = window.requestIdleCallback ?? ((fn: () => void) => window.setTimeout(fn, 1500));
    const id = idle(() => void Promise.all(SECTIONS.map((s) => SCREENS[s].preload())).catch(() => {}));
    return () => (window.cancelIdleCallback ?? window.clearTimeout)(id as number);
  }, []);

  const link = (s: Section, mobile: boolean) => (
    <a
      key={s}
      href={hashOf(s)}
      aria-current={s === section ? 'page' : undefined}
      className={cn(
        'transition-press relative active:scale-[0.97] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus',
        // The active section wears the signal: a line on the header's edge, or on the tab bar's.
        s === section ? 'text-ink after:absolute after:h-0.5 after:bg-signal-mark' : 'text-ink-secondary hover:text-ink',
        mobile
          ? 'grid min-h-14 min-w-0 content-center justify-items-center gap-0.5 px-0.5 text-[0.6875rem] leading-tight font-medium after:inset-x-5 after:-top-px'
          : 'inline-flex h-full items-center px-3.5 text-[0.90625rem] font-[450] after:inset-x-3.5 after:-bottom-px',
      )}
    >
      {mobile && <NavIcon section={s} className="size-[1.375rem]" />}
      <span className={mobile ? 'max-w-full truncate' : undefined}>{t[`section_${s}`]}</span>
    </a>
  );

  return (
    <LangContext.Provider value={lang}>
      <div className="flex min-h-screen flex-col bg-page text-ink">
        <SkipLink>{t.skipToContent}</SkipLink>
        <header className="sticky top-0 z-30 border-b border-line bg-page/90 backdrop-blur-md">
          <div className={cn(WRAP, 'flex h-14 items-center gap-2 sm:h-16')}>
            <a
              href={hashOf('home')}
              aria-label={t.toStart}
              className="-m-1 flex min-w-0 items-center gap-2 rounded-control p-1 focus-visible:outline-2 focus-visible:outline-focus lg:w-52"
            >
              <Mark className="size-6 shrink-0" />
              <span className="text-[0.96875rem] font-semibold tracking-[-0.02em]">{NAME}</span>
            </a>
            <nav aria-label={t.sections} className="mx-auto hidden h-full md:flex">
              {SECTIONS.map((s) => link(s, false))}
            </nav>
            <div className="ml-auto flex shrink-0 items-center md:ml-0 lg:w-52 lg:justify-end">
              <div role="radiogroup" aria-label={t.langPicker} className="flex items-center">
                {LANGS.map((l) => (
                  <button
                    key={l}
                    type="button"
                    role="radio"
                    aria-checked={l === lang}
                    onClick={() => switchLang(l)}
                    className={cn(
                      'transition-press min-h-10 min-w-9 rounded-control px-1.5 text-[0.8125rem] font-medium active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-focus',
                      l === lang ? 'bg-chip text-ink' : 'text-ink-tertiary hover:text-ink',
                    )}
                  >
                    {LANG_LABEL[l]}
                  </button>
                ))}
              </div>
              <ThemeToggle label={(next) => (next === 'light' ? t.toLight : t.toDark)} />
            </div>
          </div>
        </header>
        <main id="main" className={cn(WRAP, 'flex-1 pt-6 pb-12 sm:pt-9 sm:pb-16')}>
          {/* The current section draws in the same commit as the switch; `visited` catches up in an effect. */}
          {SECTIONS.filter((s) => visited.has(s) || s === section).map((s) => (
            <div key={s} hidden={s !== section} className="section-view grid min-w-0 gap-10 sm:gap-14">
              <ErrorBoundary resetKey={section}>
                <Suspense fallback={<Pending />}>{VIEWS[s](s === section ? hash : (own[s] ?? hashOf(s)))}</Suspense>
              </ErrorBoundary>
            </div>
          ))}
        </main>
        <footer className={cn(WRAP, 'pb-24 md:pb-10')}>
          <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 border-t border-line pt-5 text-[0.8125rem] text-ink-tertiary">
            <span className="max-w-[62ch] text-pretty">{t.footer}</span>
            <span className="flex items-baseline gap-4">
              <a href="/third-party-licenses.txt" className="text-xs underline-offset-4 transition-colors hover:text-ink hover:underline">
                Licences
              </a>
              {version && <span className="num text-xs">{version}</span>}
            </span>
          </div>
        </footer>
        <nav
          aria-label={t.sections}
          className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-line bg-raised/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md md:hidden"
        >
          {SECTIONS.map((s) => link(s, true))}
        </nav>
      </div>
    </LangContext.Provider>
  );
}
