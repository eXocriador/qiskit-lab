/** Probe strings, UA / RU / EN. Every language has every key — logic.test.ts checks it. */
import { dictionary } from '../../i18n-load';
import { LOCALE, useLang } from '../../i18n';
import type EN from './i18n-locales/en';

export type ProbeDict = typeof EN;
export const PROBE_DICTS = dictionary<ProbeDict>({
  uk: () => import('./i18n-locales/uk'),
  ru: () => import('./i18n-locales/ru'),
  en: () => import('./i18n-locales/en'),
});
export const useProbeT = (): ProbeDict => PROBE_DICTS.useDict(useLang());
export const useLocale = (): string => LOCALE[useLang()];
