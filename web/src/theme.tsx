import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { useLang } from './i18n';

export type Theme = 'dark' | 'light';
export type UiVibe = 'dopamine' | 'hacker';

const THEME_KEY = 'dr-theme';
const VIBE_KEY = 'dr-vibe';

const DOPAMINE_FAVICON =
  'data:image/svg+xml,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">' +
      '<defs>' +
      '<linearGradient id="bg" x1="4" y1="4" x2="60" y2="60" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#261130"/><stop offset="100%" stop-color="#120a1c"/></linearGradient>' +
      '<linearGradient id="r" x1="4" y1="60" x2="60" y2="4" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#feda75"/><stop offset="35%" stop-color="#fa7e1e"/><stop offset="68%" stop-color="#ff4d88"/><stop offset="100%" stop-color="#7c4dff"/></linearGradient>' +
      '<linearGradient id="b" x1="18" y1="18" x2="46" y2="46" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#ff8aa8"/><stop offset="50%" stop-color="#ff5483"/><stop offset="100%" stop-color="#d62976"/></linearGradient>' +
      '</defs>' +
      '<rect x="3" y="3" width="58" height="58" rx="14" fill="url(#bg)" stroke="url(#r)" stroke-width="3"/>' +
      '<path d="M13 10.5l1.1 2.9 2.9 1.1-2.9 1.1-1.1 2.9-1.1-2.9-2.9-1.1 2.9-1.1Z" fill="#feda75"/>' +
      '<path d="M51.5 46l.9 2.4 2.4.9-2.4.9-.9 2.4-.9-2.4-2.4-.9 2.4-.9Z" fill="#25f4ee"/>' +
      '<g transform="rotate(-16 32 32)">' +
      '<path d="M19 32L9.5 21.5C7.2 20.2 6 22.8 7 26.2L8.8 32L7 37.8C6 41.2 7.2 43.8 9.5 42.5Z" fill="#f04c7e"/>' +
      '<path d="M45 32L54.5 21.5C56.8 20.2 58 22.8 57 26.2L55.2 32L57 37.8C58 41.2 56.8 43.8 54.5 42.5Z" fill="#f04c7e"/>' +
      '<ellipse cx="32" cy="32" rx="14.8" ry="13.4" fill="url(#b)"/>' +
      '<path d="M22.5 25.4A11.2 9.2 0 0 1 33.8 21.3" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" opacity=".58"/>' +
      '<path d="M26.8 28.4L22.8 32l4 3.6M37.2 28.4L41.2 32l-4 3.6M33.4 27.4l-2.8 9.2" fill="none" stroke="#fff" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>' +
      '</g></svg>',
  );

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
    icon.href = v === 'hacker' ? HACKER_FAVICON : DOPAMINE_FAVICON;
    icon.type = 'image/svg+xml';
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
