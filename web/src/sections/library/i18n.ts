/** Library section strings, UA / RU / EN; library.test.ts checks every key in every language. Circuit texts: `quantum/library.i18n.ts`. */
import { dictionary } from '../../i18n-load';
import { useLang } from '../../i18n';
import { LIBRARY_TEXT, type LibraryTextKey } from '../../quantum/library.i18n';
import type EN from './i18n-locales/en';

export const LIBRARY_UI = dictionary<typeof EN>({
  uk: () => import('./i18n-locales/uk'),
  ru: () => import('./i18n-locales/ru'),
  en: () => import('./i18n-locales/en'),
});
export const useLibraryT = () => LIBRARY_UI.useDict(useLang());
export const useLibraryText = () => {
  const dict = LIBRARY_TEXT.useDict(useLang());
  return (key: LibraryTextKey) => dict[key];
};
