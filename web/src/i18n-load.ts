/**
 * Per-locale dictionaries. Each language is its own module; a dictionary loads only the languages asked for.
 * `load` is idempotent, `get` is synchronous once loaded, `use` suspends until the active language is there.
 * Switching language first loads the new language for every dictionary already in use (`loadLang`),
 * so nothing renders with missing keys and nothing blinks.
 */
import { use } from 'react';

export type Locale = 'uk' | 'ru' | 'en';
const LOCALES: readonly Locale[] = ['uk', 'ru', 'en'];

export type Dictionary<D> = {
  load(lang: Locale): Promise<D>;
  get(lang: Locale): D | undefined;
  /** All three languages, for tests that compare them. */
  every(): Promise<Record<Locale, D>>;
  used(): boolean;
  useDict(lang: Locale): D;
};

const registry: Dictionary<unknown>[] = [];

export function dictionary<D>(loaders: Record<Locale, () => Promise<{ default: D }>>): Dictionary<D> {
  const done = new Map<Locale, D>();
  const pending = new Map<Locale, Promise<D>>();
  const load = (lang: Locale) => {
    let p = pending.get(lang);
    if (!p) {
      p = loaders[lang]().then((m) => {
        done.set(lang, m.default);
        return m.default;
      });
      p.catch(() => pending.delete(lang)); // a failed fetch may be retried
      pending.set(lang, p);
    }
    return p;
  };
  const dict: Dictionary<D> = {
    load,
    get: (lang) => done.get(lang),
    every: async () => {
      const all = await Promise.all(LOCALES.map(load));
      return Object.fromEntries(LOCALES.map((l, i) => [l, all[i]])) as Record<Locale, D>;
    },
    used: () => pending.size > 0,
    useDict: (lang) => done.get(lang) ?? use(load(lang)),
  };
  registry.push(dict as Dictionary<unknown>);
  return dict;
}

/** Loads `lang` for every dictionary in use, plus any extra `also`; resolves when all are ready. */
export function loadLang(lang: Locale, also: Dictionary<unknown>[] = []): Promise<unknown> {
  const all = new Set([...registry.filter((d) => d.used()), ...also]);
  return Promise.all([...all].map((d) => d.load(lang)));
}
