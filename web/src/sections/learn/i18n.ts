import { dictionary } from '../../i18n-load';
import { useLang } from '../../i18n';
import type EN from './i18n-locales/en';

export const LEARN = dictionary<typeof EN>({
  uk: () => import('./i18n-locales/uk'),
  ru: () => import('./i18n-locales/ru'),
  en: () => import('./i18n-locales/en'),
});
export const useLearnT = () => LEARN.useDict(useLang());
