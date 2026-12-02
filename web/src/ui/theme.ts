import { useEffect, useState } from 'react';

export type Theme = 'light' | 'dark';

// public/theme.js reads the same key before the first paint.
const KEY = 'qiskit-lab.theme';
const dark = () => matchMedia('(prefers-color-scheme: dark)');

const chosen = (): Theme | null => {
  const a = document.documentElement.dataset.theme;
  return a === 'light' || a === 'dark' ? a : null;
};

/** The theme on screen, and a toggle that keeps the choice. Until one is made it follows the system. */
export function useTheme(): [Theme, () => void] {
  const [theme, setTheme] = useState<Theme>(() => chosen() ?? (dark().matches ? 'dark' : 'light'));

  useEffect(() => {
    const mq = dark();
    const follow = () => {
      if (!chosen()) setTheme(mq.matches ? 'dark' : 'light');
    };
    mq.addEventListener('change', follow);
    return () => mq.removeEventListener('change', follow);
  }, []);

  const toggle = () => {
    const next: Theme = theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem(KEY, next);
    } catch {
      /* private mode */
    }
    setTheme(next);
  };

  return [theme, toggle];
}
