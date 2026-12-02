/** Lab strings, UA / RU / EN; logic.test.ts checks every key in every language. */
import { dictionary } from '../../i18n-load';
import { useLang } from '../../i18n';
import type { Band } from './logic';
import type EN from './i18n-locales/en';

export type LabDict = typeof EN;
export const LAB = dictionary<LabDict>({
  uk: () => import('./i18n-locales/uk'),
  ru: () => import('./i18n-locales/ru'),
  en: () => import('./i18n-locales/en'),
});
export const useLabT = () => LAB.useDict(useLang());
export const bandText = (t: LabDict, b: Band) => t[`band_${b}`];
