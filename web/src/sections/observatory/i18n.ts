/** Observatory strings, UA / RU / EN. Every language has every key — i18n.test.ts checks it. */
import { dictionary } from '../../i18n-load';
import { LOCALE, useLang } from '../../i18n';
import type EN from './i18n-locales/en';

export type ObsDict = typeof EN;
export const OBS_DICTS = dictionary<ObsDict>({
  uk: () => import('./i18n-locales/uk'),
  ru: () => import('./i18n-locales/ru'),
  en: () => import('./i18n-locales/en'),
});
export const useObsT = (): ObsDict => OBS_DICTS.useDict(useLang());
export const useLocale = (): string => LOCALE[useLang()];
