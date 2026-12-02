/** Mission strings, UA / RU / EN; missions.test.ts checks every key in every language. */
import type { HintKey, MissionId } from './missions';

type Field = 'title' | 'teaches' | 'story' | 'goal' | 'hint1' | 'hint2' | 'hint3' | 'did';
export type MissionTextKey = `${MissionId}.${Field}` | HintKey;
export type MissionTexts = Record<MissionTextKey, string>;

import { useLang } from '../i18n';
import { dictionary } from '../i18n-load';

export const MISSION_TEXT = dictionary<MissionTexts>({
  uk: () => import('./missions.i18n-locales/uk'),
  ru: () => import('./missions.i18n-locales/ru'),
  en: () => import('./missions.i18n-locales/en'),
});
export const useMissionText = (): MissionTexts => MISSION_TEXT.useDict(useLang());
