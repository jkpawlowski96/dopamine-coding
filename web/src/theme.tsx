import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { useLang } from './i18n';

export type Theme = 'dark' | 'light';
export type UiVibe = 'dopamine' | 'hacker';

const THEME_KEY = 'dr-theme';
const VIBE_KEY = 'dr-vibe';

const HACKER_FAVICON =
  'data:image/svg+xml,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">' +
      '<rect width="64" height="64" rx="14" fill="#041207" stroke="#00ff66" stroke-width="3"/>' +
      '<text x="32" y="21" text-anchor="middle" font-family="monospace" font-size="11" font-weight="700" fill="#00cc52" opacity="0.75">010101</text>' +
      '<path d="M16 32l11 9-11 9" fill="none" stroke="#00ff66" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<line x1="33" y1="50" x2="49" y2="50" stroke="#39ff14" stroke-width="4.5" stroke-linecap="round"/>' +
      '</svg>',
  );

/** Domyślnie ciemny; wybór zapamiętany w localStorage. */
export function initialTheme(): Theme {
  try {
    return localStorage.getItem(THEME_KEY) === 'light' ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
}

export function applyTheme(t: Theme): void {
  document.documentElement.dataset.theme = t;
  try {
    localStorage.setItem(THEME_KEY, t);
  } catch {
    /* ignore */
  }
}

/** Domyślnie dopaminowy; wariant `hacker` przełącza na zielony klimat terminala i 010101. */
export function initialVibe(): UiVibe {
  try {
    return localStorage.getItem(VIBE_KEY) === 'hacker' ? 'hacker' : 'dopamine';
  } catch {
    return 'dopamine';
  }
}

export function applyVibe(v: UiVibe): void {
  document.documentElement.dataset.vibe = v;
  try {
    localStorage.setItem(VIBE_KEY, v);
  } catch {
    /* ignore */
  }
  const icon = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
  if (icon) {
    icon.href = v === 'hacker' ? HACKER_FAVICON : './favicon.png';
    icon.type = v === 'hacker' ? 'image/svg+xml' : 'image/png';
  }
}

interface VibeCtx {
  vibe: UiVibe;
  setVibe: (v: UiVibe) => void;
  isHacker: boolean;
}

const VibeContext = createContext<VibeCtx>({
  vibe: 'dopamine',
  setVibe: () => undefined,
  isHacker: false,
});

export function VibeProvider({ children }: { children: ReactNode }) {
  const [vibe, setVibeState] = useState<UiVibe>(initialVibe);

  useEffect(() => {
    applyVibe(vibe);
  }, [vibe]);

  const setVibe = (next: UiVibe) => {
    applyVibe(next);
    setVibeState(next);
  };

  return (
    <VibeContext.Provider value={{ vibe, setVibe, isHacker: vibe === 'hacker' }}>
      {children}
    </VibeContext.Provider>
  );
}

export function useVibe(): VibeCtx {
  return useContext(VibeContext);
}

export function VibeToggle() {
  const { vibe, setVibe } = useVibe();
  const { t } = useLang();
  return (
    <div className="vibe-toggle" role="radiogroup" aria-label={t.vibeTooltip} title={t.vibeTooltip}>
      <button
        type="button"
        role="radio"
        aria-checked={vibe === 'dopamine'}
        className={`vibe-btn ${vibe === 'dopamine' ? 'on' : ''}`}
        onClick={() => setVibe('dopamine')}
      >
        🍬 {t.vibeDopamine}
      </button>
      <button
        type="button"
        role="radio"
        aria-checked={vibe === 'hacker'}
        className={`vibe-btn hacker ${vibe === 'hacker' ? 'on' : ''}`}
        onClick={() => setVibe('hacker')}
      >
        01 {t.vibeHacker}
      </button>
    </div>
  );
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
