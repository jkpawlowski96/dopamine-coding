import { useState } from 'react';
import { useLang } from './i18n';

export type Theme = 'dark' | 'light';
const KEY = 'dr-theme';

/** Domyślnie ciemny; wybór zapamiętany w localStorage. */
export function initialTheme(): Theme {
  return localStorage.getItem(KEY) === 'light' ? 'light' : 'dark';
}

export function applyTheme(t: Theme): void {
  document.documentElement.dataset.theme = t;
  localStorage.setItem(KEY, t);
}

export function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>(initialTheme);
  const { t } = useLang();
  const next: Theme = theme === 'dark' ? 'light' : 'dark';
  return (
    <button
      className="ghost theme-toggle"
      title={t.switchTheme(next)}
      aria-label={t.switchTheme(next)}
      onClick={() => {
        applyTheme(next);
        setTheme(next);
      }}
    >
      {theme === 'dark' ? '☀' : '☾'}
    </button>
  );
}
