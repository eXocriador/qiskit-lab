import { Fragment, createElement, type ReactNode } from 'react';
import { dictionary } from '../../i18n-load';
import { useLang } from '../../i18n';
import type EN from './i18n-locales/en';

/** Values in `{name}` slots are rendered as given, so numbers can wear `.num`. */
export function rich(template: string, values: Record<string, ReactNode>): ReactNode[] {
  return template.split(/(\{\w+\})/).map((part, i) => {
    const key = /^\{(\w+)\}$/.exec(part)?.[1];
    return createElement(Fragment, { key: i }, key !== undefined && key in values ? values[key] : part);
  });
}

export const MACHINES = dictionary<typeof EN>({
  uk: () => import('./i18n-locales/uk'),
  ru: () => import('./i18n-locales/ru'),
  en: () => import('./i18n-locales/en'),
});
export const useMachinesT = () => MACHINES.useDict(useLang());
