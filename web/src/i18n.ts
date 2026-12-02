/** UA / RU / EN. Shell strings only; each section keeps its own next to its code. */
import { createContext, useContext } from 'react';

/** The visitor-facing name, the same in every language; browser storage keys keep the `qiskit-lab.` prefix. */
export const NAME = 'Quantum Lab';

export const LANGS = ['uk', 'ru', 'en'] as const;
export type Lang = (typeof LANGS)[number];
export const LANG_LABEL: Record<Lang, string> = { uk: 'UA', ru: 'RU', en: 'EN' };

const en = {
  langPicker: 'Language',
  skipToContent: 'Skip to content',
  sections: 'Sections',
  toStart: `${NAME}, home`,
  toLight: 'Switch to the light theme',
  toDark: 'Switch to the dark theme',
  section_home: 'Home',
  section_learn: 'Learn',
  section_build: 'Build',
  section_machines: 'Machines',
  section_research: 'Research',
  notFound: 'Nothing lives here',
  notFoundBack: 'Go to the start',
  footer: `${NAME} is open source. Chip numbers are IBM’s own calibration data, shown as measured.`,
};

type Dict = typeof en;

const uk: Dict = {
  langPicker: 'Мова',
  skipToContent: 'Перейти до вмісту',
  sections: 'Розділи',
  toStart: `${NAME}, на головну`,
  toLight: 'Увімкнути світлу тему',
  toDark: 'Увімкнути темну тему',
  section_home: 'Головна',
  section_learn: 'Навчання',
  section_build: 'Конструктор',
  section_machines: 'Машини',
  section_research: 'Дослідження',
  notFound: 'Тут нічого немає',
  notFoundBack: 'На головну',
  footer: `${NAME} — відкритий код. Цифри чипів — калібрувальні дані самої IBM, як виміряно.`,
};

const ru: Dict = {
  langPicker: 'Язык',
  skipToContent: 'Перейти к содержимому',
  sections: 'Разделы',
  toStart: `${NAME}, на главную`,
  toLight: 'Включить светлую тему',
  toDark: 'Включить тёмную тему',
  section_home: 'Главная',
  section_learn: 'Обучение',
  section_build: 'Конструктор',
  section_machines: 'Машины',
  section_research: 'Исследования',
  notFound: 'Здесь ничего нет',
  notFoundBack: 'На главную',
  footer: `${NAME} — открытый код. Цифры чипов — калибровочные данные самой IBM, как измерено.`,
};

export const DICTS: Record<Lang, Dict> = { uk, ru, en };
export type { Dict };

export const LOCALE: Record<Lang, string> = { uk: 'uk-UA', ru: 'ru-RU', en: 'en-GB' };

const KEY = 'qiskit-lab.lang';

/** Saved choice → browser language → Ukrainian. Storage may be unavailable; never throw. */
export function initialLang(): Lang {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved && (LANGS as readonly string[]).includes(saved)) return saved as Lang;
  } catch {
    /* private mode */
  }
  const nav = typeof navigator === 'undefined' ? '' : navigator.language.slice(0, 2);
  return nav === 'ru' ? 'ru' : nav === 'en' ? 'en' : 'uk';
}

export function saveLang(lang: Lang): void {
  try {
    localStorage.setItem(KEY, lang);
  } catch {
    /* private mode */
  }
}

export const LangContext = createContext<Lang>('uk');
export const useLang = () => useContext(LangContext);
export const useT = () => DICTS[useContext(LangContext)];
