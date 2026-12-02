import { initialLang, type Lang } from './i18n';
import type { DeviceList } from './sections/observatory/api';
import type { Section } from './route';
import { LIBRARY_TEXT } from './quantum/library.i18n';
import { MISSION_TEXT } from './quantum/missions.i18n';
import { LAB } from './sections/build/i18n';
import { HOME } from './sections/home/i18n';
import { LEARN } from './sections/learn/i18n';
import { LIBRARY_UI } from './sections/library/i18n';
import { MACHINES } from './sections/machines/i18n';
import { OBS_DICTS } from './sections/observatory/i18n';
import { PROBE_DICTS } from './sections/probes/i18n';
import { DICTS as RESEARCH } from './sections/research/i18n';
import { lazyScreen } from './ui/screen';

// Every screen is its own chunk, the shell too: the entry is React, main.tsx and the error boundary.
// Each section's loader also fetches its messages for the saved language, so the chunk lands with its text.
const withText = <T,>(chunk: Promise<T>, ...dicts: { load(lang: Lang): Promise<unknown> }[]) =>
  Promise.all([chunk, Promise.all(dicts.map((d) => d.load(initialLang())))]).then(([m]) => m);

export const Shell = lazyScreen(async () => ({ default: (await import('./App')).App }));
export const NotFound = lazyScreen(async () => ({ default: (await import('./App')).NotFound }));

export const SCREENS = {
  home: lazyScreen(async () => ({ default: (await withText(import('./sections/home/Home'), HOME)).Home })),
  learn: lazyScreen(async () => ({ default: (await withText(import('./sections/learn'), LEARN, MISSION_TEXT)).Learn })),
  build: lazyScreen(async () => ({
    default: (await withText(import('./sections/build/BuildArea'), LAB, LIBRARY_UI, LIBRARY_TEXT)).BuildArea,
  })),
  machines: lazyScreen(async () => ({
    default: (await withText(import('./sections/machines/Machines'), MACHINES, OBS_DICTS, PROBE_DICTS)).Machines,
  })),
  research: lazyScreen(async () => ({ default: (await withText(import('./sections/research/Research'), RESEARCH)).Research })),
} satisfies Record<Section, { preload(): Promise<unknown> }>;

/**
 * The first screen's data, started beside its chunks; the screen reads it from the cache. Home: the chip list.
 * Machines: the list and the best chip's map (or the chip a deep link names with its summary). Never rejects.
 */
export function preloadData(section: Section, device: string | null = null): Promise<unknown> {
  if (section !== 'home' && section !== 'machines') return Promise.resolve();
  return Promise.all([import('./sections/observatory/useData'), import('./sections/observatory/api'), import('./sections/observatory/logic')])
    .then(async ([data, api, logic]) => {
      if (section === 'machines' && device) return Promise.all(logic.needs(device).map((p) => data.load(p)));
      const list = await data.load<DeviceList>(api.paths.devices());
      const best = section === 'machines' ? [...list.devices].sort(logic.byHealth)[0] : undefined;
      if (best) await data.load(api.paths.device(best.name));
    })
    .catch(() => {});
}
