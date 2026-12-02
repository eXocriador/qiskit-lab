import { dictionary } from '../../i18n-load';
import { useLang } from '../../i18n';
import type UK from './i18n-locales/uk';

export type Dict = typeof UK;
export const DICTS = dictionary<Dict>({
  uk: () => import('./i18n-locales/uk'),
  ru: () => import('./i18n-locales/ru'),
  en: () => import('./i18n-locales/en'),
});
export const useT = () => DICTS.useDict(useLang());
