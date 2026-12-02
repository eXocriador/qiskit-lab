import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { deviceFromHash, machinesViewFromHash, sectionFromHash } from './route';
import { NotFound, preloadData, SCREENS, Shell } from './screens';
import { ErrorBoundary, reloadOnStaleChunks } from './ui/error-boundary';
import './styles.css';

reloadOnStaleChunks();

const FACES = ['400 1em Geist', '600 1em Geist', '500 1em "Geist Mono"'];
// The first frame waits for the faces (at most 1.5 s), so text never reflows from a fallback. The sample
// text holds Latin and Cyrillic letters, so both subsets load.
const fonts = Promise.all(FACES.map((f) => document.fonts?.load(f, 'Aa\u0436\u045701'))).catch(() => {});
const timeout = new Promise((r) => setTimeout(r, 1500));
// The server answers 404 for a page path no screen draws and marks the shell.
const missing = document.documentElement.dataset.status === '404';
const section = sectionFromHash(location.hash);

// The first screen's data starts at once, beside its chunks: the shell, the section with its messages.
const data = missing ? undefined : preloadData(section, deviceFromHash(location.hash));
// A chunk that fails twice is drawn by the error boundary (a stale one reloads the page once).
const settled = (preload: () => Promise<unknown>) => preload().catch(() => preload().catch(() => undefined));
const chunks = missing ? settled(NotFound.preload) : Promise.all([settled(Shell.preload), settled(SCREENS[section].preload)]);

// One frame, drawn whole. The chips view of Machines has nothing but a skeleton without its data, so the frame waits for
// it too (at most the same 1.5 s); the forecast view hides that list, so it only starts the fetch. Home draws its chip
// list when it lands, inside a box of its own size.
const waitsForData = section === 'machines' && machinesViewFromHash(location.hash) === 'chips';
void Promise.all([Promise.race([fonts, timeout]), chunks, Promise.race([waitsForData ? data : undefined, timeout])]).then(() =>
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <ErrorBoundary>{missing ? <NotFound /> : <Shell />}</ErrorBoundary>
    </StrictMode>,
  ),
);
