/** Library strings, UA / RU / EN; library.test.ts checks every key in every language. */
import type { LibraryGroup, LibraryId } from './library';

type Field = 'name' | 'what' | 'look' | 'idea' | 'used';
export type LibraryTextKey = `${LibraryId}.${Field}` | `group.${LibraryGroup}`;
export type LibraryTexts = Record<LibraryTextKey, string>;

import { dictionary } from '../i18n-load';

export const LIBRARY_TEXT = dictionary<LibraryTexts>({
  uk: () => import('./library.i18n-locales/uk'),
  ru: () => import('./library.i18n-locales/ru'),
  en: () => import('./library.i18n-locales/en'),
});
