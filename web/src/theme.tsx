import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { useLang } from './i18n';

export type Theme = 'dark' | 'light';
export type UiVibe = 'dopamine' | 'hacker' | 'zen';
export type HackerAccent = 'green' | 'red' | 'blue';

const THEME_KEY = 'dr-theme';
const VIBE_KEY = 'dr-vibe';
const HACKER_ACCENT_KEY = 'dr-hacker-accent';
const HACKER_ACCENT_ORDER: HackerAccent[] = ['green', 'red', 'blue'];

const DOPAMINE_FAVICON =
  'data:image/svg+xml,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">' +
      '<defs>' +
      '<linearGradient id="m" x1="4" y1="16" x2="48" y2="48" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#a855f7"/><stop offset="36%" stop-color="#ff2e88"/><stop offset="68%" stop-color="#7c5cff"/><stop offset="100%" stop-color="#06b6d4"/></linearGradient>' +
      '<linearGradient id="t" x1="39" y1="30" x2="59" y2="17" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#06b6d4"/><stop offset="100%" stop-color="#10b981"/></linearGradient>' +
      '</defs>' +
      '<path d="M19.5 25 L12.5 20 L6 25M19.5 39 L12.5 44 L8.4 40.8" fill="none" stroke="url(#m)" stroke-width="2.9" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<circle cx="12.5" cy="20" r="3" fill="#22d3ee" stroke="#ff2e88" stroke-width="1.5"/>' +
      '<circle cx="6" cy="25" r="3" fill="#22d3ee" stroke="#a855f7" stroke-width="1.5"/>' +
      '<circle cx="12.5" cy="44" r="3" fill="#22d3ee" stroke="#a855f7" stroke-width="1.5"/>' +
      '<circle cx="6" cy="39" r="3" fill="none" stroke="#a855f7" stroke-width="2.2"/>' +
      '<path d="M27 18.5 L20.5 23 L20.5 29.4 L17.2 32 L20.5 34.6 L20.5 41 L27 45.5M35 18.5 L41.5 23 L41.5 29.4 L44.8 32 L41.5 34.6 L41.5 41 L35 45.5" fill="none" stroke="url(#m)" stroke-width="3.7" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<line x1="33.4" y1="11.5" x2="28.8" y2="22" stroke="url(#m)" stroke-width="3.6" stroke-linecap="round"/>' +
      '<line x1="33.2" y1="42" x2="28.6" y2="52.5" stroke="url(#m)" stroke-width="3.6" stroke-linecap="round"/>' +
      '<path d="M26 27.8 L31.2 32 L26 36.2" fill="none" stroke="url(#m)" stroke-width="3.3" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<line x1="32.8" y1="36.2" x2="38" y2="36.2" stroke="url(#t)" stroke-width="3.3" stroke-linecap="round"/>' +
      '<path d="M41.5 24.5 L47.4 20 L52.6 24.5 L57.5 19.5" fill="none" stroke="url(#t)" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<circle cx="57.5" cy="19.5" r="5" fill="#22c55e" opacity=".45"/>' +
      '<circle cx="57.5" cy="19.5" r="2.9" fill="#ecfdf5" stroke="#10b981" stroke-width="1"/>' +
      '</svg>',
  );

function hackerFavicon(accent: HackerAccent): string {
  const palette =
    accent === 'red'
      ? { stroke: '#ef4444', bright: '#ff3b52', dim: '#b91c1c', tail: '#fb7185', core: '#ffe4e6' }
      : accent === 'blue'
        ? { stroke: '#0ea5e9', bright: '#38bdf8', dim: '#0369a1', tail: '#22d3ee', core: '#e0f2fe' }
        : { stroke: '#16a34a', bright: '#22e568', dim: '#15803d', tail: '#10b981', core: '#dcfce7' };
  return (
    'data:image/svg+xml,' +
    encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">` +
        `<path d="M19.5 25 L12.5 20 L6 25M19.5 39 L12.5 44 L8.4 40.8" fill="none" stroke="${palette.stroke}" stroke-width="2.9" stroke-linecap="round" stroke-linejoin="round"/>` +
        `<circle cx="12.5" cy="20" r="3" fill="${palette.bright}" stroke="${palette.dim}" stroke-width="1.4"/>` +
        `<circle cx="6" cy="25" r="3" fill="${palette.bright}" stroke="${palette.dim}" stroke-width="1.4"/>` +
        `<circle cx="12.5" cy="44" r="3" fill="${palette.bright}" stroke="${palette.dim}" stroke-width="1.4"/>` +
        `<circle cx="6" cy="39" r="3" fill="none" stroke="${palette.stroke}" stroke-width="2.2"/>` +
        `<path d="M27 18.5 L20.5 23 L20.5 29.4 L17.2 32 L20.5 34.6 L20.5 41 L27 45.5M35 18.5 L41.5 23 L41.5 29.4 L44.8 32 L41.5 34.6 L41.5 41 L35 45.5" fill="none" stroke="${palette.bright}" stroke-width="3.7" stroke-linecap="round" stroke-linejoin="round"/>` +
        `<line x1="33.4" y1="11.5" x2="28.8" y2="22" stroke="${palette.bright}" stroke-width="3.6" stroke-linecap="round"/>` +
        `<line x1="33.2" y1="42" x2="28.6" y2="52.5" stroke="${palette.bright}" stroke-width="3.6" stroke-linecap="round"/>` +
        `<path d="M26 27.8 L31.2 32 L26 36.2" fill="none" stroke="${palette.stroke}" stroke-width="3.3" stroke-linecap="round" stroke-linejoin="round"/>` +
        `<line x1="32.8" y1="36.2" x2="38" y2="36.2" stroke="${palette.tail}" stroke-width="3.3" stroke-linecap="round"/>` +
        `<path d="M41.5 24.5 L47.4 20 L52.6 24.5 L57.5 19.5" fill="none" stroke="${palette.bright}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>` +
        `<circle cx="57.5" cy="19.5" r="5" fill="${palette.bright}" opacity=".45"/>` +
        `<circle cx="57.5" cy="19.5" r="2.9" fill="${palette.core}" stroke="${palette.stroke}" stroke-width="1"/>` +
        `</svg>`,
    )
  );
}

const ZEN_FAVICON =
  'data:image/svg+xml,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">' +
      '<path d="M19.5 25 L12.5 20 L6 25M19.5 39 L12.5 44 L8.4 40.8" fill="none" stroke="#2f81f7" stroke-width="2.9" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<circle cx="12.5" cy="20" r="3" fill="#58a6ff" stroke="#1f6feb" stroke-width="1.3"/>' +
      '<circle cx="6" cy="25" r="3" fill="#58a6ff" stroke="#1f6feb" stroke-width="1.3"/>' +
      '<circle cx="12.5" cy="44" r="3" fill="#58a6ff" stroke="#1f6feb" stroke-width="1.3"/>' +
      '<circle cx="6" cy="39" r="3" fill="none" stroke="#2f81f7" stroke-width="2.2"/>' +
      '<path d="M27 18.5 L20.5 23 L20.5 29.4 L17.2 32 L20.5 34.6 L20.5 41 L27 45.5M35 18.5 L41.5 23 L41.5 29.4 L44.8 32 L41.5 34.6 L41.5 41 L35 45.5" fill="none" stroke="#2f81f7" stroke-width="3.7" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<line x1="33.4" y1="11.5" x2="28.8" y2="22" stroke="#2f81f7" stroke-width="3.6" stroke-linecap="round"/>' +
      '<line x1="33.2" y1="42" x2="28.6" y2="52.5" stroke="#2f81f7" stroke-width="3.6" stroke-linecap="round"/>' +
      '<path d="M26 27.8 L31.2 32 L26 36.2" fill="none" stroke="#2f81f7" stroke-width="3.3" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<line x1="32.8" y1="36.2" x2="38" y2="36.2" stroke="#2da44e" stroke-width="3.3" stroke-linecap="round"/>' +
      '<path d="M41.5 24.5 L47.4 20 L52.6 24.5 L57.5 19.5" fill="none" stroke="#2da44e" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<circle cx="57.5" cy="19.5" r="3.4" fill="#2da44e"/>' +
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

/** Domyślnie dopaminowy; obsługuje także `hacker` (terminal 010101) oraz `zen` (spokojny VS Code / GitHub). */
export function initialVibe(): UiVibe {
  try {
    const saved = localStorage.getItem(VIBE_KEY);
    if (saved === 'hacker' || saved === 'zen') return saved;
    return 'dopamine';
  } catch {
    return 'dopamine';
  }
}

export function initialHackerAccent(): HackerAccent {
  try {
    const saved = localStorage.getItem(HACKER_ACCENT_KEY);
    if (saved === 'red' || saved === 'blue') return saved;
    return 'green';
  } catch {
    return 'green';
  }
}

export function applyHackerAccent(a: HackerAccent): void {
  document.documentElement.dataset.hackerAccent = a;
  try {
    localStorage.setItem(HACKER_ACCENT_KEY, a);
  } catch {
    /* ignore */
  }
  if (document.documentElement.dataset.vibe === 'hacker') {
    const icon = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    if (icon) {
      icon.href = hackerFavicon(a);
      icon.type = 'image/svg+xml';
    }
  }
}

export function applyVibe(v: UiVibe, hackerAccent: HackerAccent = initialHackerAccent()): void {
  document.documentElement.dataset.vibe = v;
  document.documentElement.dataset.hackerAccent = hackerAccent;
  try {
    localStorage.setItem(VIBE_KEY, v);
  } catch {
    /* ignore */
  }
  const icon = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
  if (icon) {
    icon.href = v === 'hacker' ? hackerFavicon(hackerAccent) : v === 'zen' ? ZEN_FAVICON : DOPAMINE_FAVICON;
    icon.type = 'image/svg+xml';
  }
}

interface VibeCtx {
  vibe: UiVibe;
  setVibe: (v: UiVibe) => void;
  isHacker: boolean;
  isZen: boolean;
  hackerAccent: HackerAccent;
  setHackerAccent: (a: HackerAccent) => void;
  cycleHackerAccent: () => void;
}

const VibeContext = createContext<VibeCtx>({
  vibe: 'dopamine',
  setVibe: () => undefined,
  isHacker: false,
  isZen: false,
  hackerAccent: 'green',
  setHackerAccent: () => undefined,
  cycleHackerAccent: () => undefined,
});

export function VibeProvider({ children }: { children: ReactNode }) {
  const [vibe, setVibeState] = useState<UiVibe>(initialVibe);
  const [hackerAccent, setHackerAccentState] = useState<HackerAccent>(initialHackerAccent);

  useEffect(() => {
    applyVibe(vibe, hackerAccent);
  }, [vibe, hackerAccent]);

  const setVibe = (next: UiVibe) => {
    applyVibe(next, hackerAccent);
    setVibeState(next);
  };

  const setHackerAccent = (next: HackerAccent) => {
    applyHackerAccent(next);
    setHackerAccentState(next);
  };

  const cycleHackerAccent = () => {
    const idx = HACKER_ACCENT_ORDER.indexOf(hackerAccent);
    const next = HACKER_ACCENT_ORDER[(idx + 1) % HACKER_ACCENT_ORDER.length];
    setHackerAccent(next);
  };

  return (
    <VibeContext.Provider
      value={{
        vibe,
        setVibe,
        isHacker: vibe === 'hacker',
        isZen: vibe === 'zen',
        hackerAccent,
        setHackerAccent,
        cycleHackerAccent,
      }}
    >
      {children}
    </VibeContext.Provider>
  );
}

export function useVibe(): VibeCtx {
  return useContext(VibeContext);
}

export function VibeToggle() {
  const { vibe, setVibe } = useVibe();
  const { lang, t } = useLang();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointer);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointer);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const items: { id: UiVibe; badge: string; label: string; desc: string }[] = [
    {
      id: 'dopamine',
      badge: '⚡',
      label: t.vibeDopamine,
      desc:
        lang === 'pl'
          ? 'Kolorowe gradienty, animacje i efekty dopaminowe'
          : lang === 'es'
            ? 'Degradados vibrantes y micro-recompensas'
            : 'Vibrant gradients, motion & micro-rewards',
    },
    {
      id: 'hacker',
      badge: '01',
      label: t.vibeHacker,
      desc:
        lang === 'pl'
          ? 'Ciemny terminal Matrix — klik zmienia kolor (zielony / czerwony / niebieski)'
          : lang === 'es'
            ? 'Terminal Matrix oscuro — pulsa para cambiar color (verde / rojo / azul)'
            : 'Dark-only Matrix HUD — click to cycle Green / Red / Blue',
    },
    {
      id: 'zen',
      badge: '◎',
      label: 'Zen',
      desc:
        lang === 'pl'
          ? 'Spokojny styl VS Code / GitHub bez ruchomych efektów w tle'
          : lang === 'es'
            ? 'Estilo tranquilo VS Code / GitHub sin movimiento ambiental'
            : 'Calm VS Code / GitHub look — zero ambient motion',
    },
  ];

  const activeItem = items.find((i) => i.id === vibe) ?? items[0];

  return (
    <div className={`vibe-dropdown ${open ? 'open' : ''}`} ref={wrapRef}>
      <button
        type="button"
        className={`vibe-trigger vibe-${vibe}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={t.vibeTooltip}
        title={t.vibeTooltip}
        onClick={() => setOpen((v) => !v)}
      >
        <span className={`vibe-badge vibe-badge-${activeItem.id}`} aria-hidden>
          {activeItem.badge}
        </span>
        <span className="vibe-trigger-label">{activeItem.label}</span>
        <span className="vibe-caret" aria-hidden>
          ▾
        </span>
      </button>

      {open && (
        <div className="vibe-menu" role="listbox" aria-label={t.vibeTooltip}>
          {items.map((item) => {
            const selected = item.id === vibe;
            return (
              <button
                key={item.id}
                type="button"
                role="option"
                aria-selected={selected}
                className={`vibe-option vibe-opt-${item.id} ${selected ? 'on' : ''}`}
                onClick={() => {
                  setVibe(item.id);
                  setOpen(false);
                }}
              >
                <span className={`vibe-badge vibe-badge-${item.id}`} aria-hidden>
                  {item.badge}
                </span>
                <span className="vibe-opt-copy">
                  <strong>{item.label}</strong>
                  <span>{item.desc}</span>
                </span>
                {selected && (
                  <span className="vibe-opt-check" aria-hidden>
                    ✓
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>(initialTheme);
  const { lang, t } = useLang();
  const { isHacker, hackerAccent, cycleHackerAccent } = useVibe();

  if (isHacker) {
    const labelMap: Record<HackerAccent, { en: string; pl: string; es: string; short: string }> = {
      green: { en: 'Green', pl: 'Zielony', es: 'Verde', short: 'GRN' },
      red: { en: 'Red', pl: 'Czerwony', es: 'Rojo', short: 'RED' },
      blue: { en: 'Blue', pl: 'Niebieski', es: 'Azul', short: 'BLU' },
    };
    const nextAccent = HACKER_ACCENT_ORDER[(HACKER_ACCENT_ORDER.indexOf(hackerAccent) + 1) % HACKER_ACCENT_ORDER.length];
    const curName = labelMap[hackerAccent][lang];
    const nextName = labelMap[nextAccent][lang];
    const tip =
      lang === 'pl'
        ? `Kolor HUD Hackera: ${curName} (kliknij → ${nextName})`
        : lang === 'es'
          ? `Color HUD Hacker: ${curName} (clic → ${nextName})`
          : `Hacker HUD color: ${curName} (click → ${nextName})`;

    return (
      <button
        type="button"
        className={`hacker-color-btn accent-${hackerAccent}`}
        title={tip}
        aria-label={tip}
        onClick={cycleHackerAccent}
      >
        <span className="hacker-color-dot" aria-hidden />
        <span>{labelMap[hackerAccent].short}</span>
      </button>
    );
  }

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
