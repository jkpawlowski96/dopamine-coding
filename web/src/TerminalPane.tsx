import { useEffect, useRef, useState } from 'react';
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import { Unicode11Addon } from '@xterm/addon-unicode11';
import { WebLinksAddon } from '@xterm/addon-web-links';
import '@xterm/xterm/css/xterm.css';
import type { AiTerminalSession } from '@dr/shared';
import { IS_DEMO, quotePathForTerminal, terminalWsUrl, uploadTerminalFile } from './api';
import { ProviderIcon } from './icons';
import { useLang } from './i18n';
import { useVibe, type HackerAccent, type UiVibe } from './theme';

export function formatTerminalUptime(createdAt: string, endedAt?: string, nowMs: number = Date.now()): string {
  const start = new Date(createdAt).getTime();
  const end = endedAt ? new Date(endedAt).getTime() : nowMs;
  if (!Number.isFinite(start) || !Number.isFinite(end)) return '0:00';
  const totalSec = Math.max(0, Math.floor((end - start) / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hrs > 0) return `${hrs}h ${String(mins).padStart(2, '0')}m`;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function displayTerminalTitle(session: Pick<AiTerminalSession, 'title' | 'sessionName'>): string {
  return session.sessionName?.trim() || session.title;
}

/** Zwraca zwięzły tytuł bez powtórzonego prefiksu providera (`Claude · `, `Antigravity · `, `Shell · `). */
export function displayCompactTitle(session: Pick<AiTerminalSession, 'title' | 'sessionName' | 'cwd'>): string {
  if (session.sessionName?.trim()) return session.sessionName.trim();
  const stripped = session.title.replace(/^(?:Antigravity|Claude|Shell)\s*[·:\-—]\s*/i, '').trim();
  return stripped || session.cwd.split('/').pop() || session.title;
}

export function formatCompactTokens(tokens?: number): string {
  if (typeof tokens !== 'number' || !Number.isFinite(tokens) || tokens <= 0) return '0';
  if (tokens >= 1_000_000) {
    const m = tokens / 1_000_000;
    return `${m % 1 === 0 ? m.toFixed(0) : m.toFixed(1)}M`;
  }
  if (tokens >= 1_000) {
    const k = tokens / 1_000;
    return `${k >= 100 ? Math.round(k) : k >= 10 ? Math.round(k) : k.toFixed(1)}k`;
  }
  return String(Math.round(tokens));
}

export function contextSeverity(percent?: number): 'ok' | 'warn' | 'crit' {
  const p = typeof percent === 'number' && Number.isFinite(percent) ? percent : 0;
  if (p >= 85) return 'crit';
  if (p >= 65) return 'warn';
  return 'ok';
}

export function formatSessionCost(costUsd?: number, source?: 'exact' | 'estimated'): string {
  const val = typeof costUsd === 'number' && Number.isFinite(costUsd) ? Math.max(0, costUsd) : 0;
  const prefix = source === 'exact' ? '' : '~';
  if (val === 0) return '$0.00';
  if (val < 0.01) return `${prefix}$${val.toFixed(4)}`;
  if (val < 1) return `${prefix}$${val.toFixed(3)}`;
  return `${prefix}$${val.toFixed(2)}`;
}

interface TerminalPaneProps {
  session: AiTerminalSession;
  slotIndex: number;
  nowMs?: number;
  layoutCols?: number;
  layoutKey?: string;
  focused?: boolean;
  focusTick?: number;
  canHideSlot?: boolean;
  attentionEnabled?: boolean;
  draggingFrom?: { source: 'slot' | 'sidebar' | 'history'; sessionId: string; fromSlot?: number; title: string } | null;
  onFocus?: () => void;
  onDragStartPane?: (slotIndex: number, session: AiTerminalSession) => void;
  onDragEndPane?: () => void;
  onDropOnPane?: (targetSlotIndex: number) => void;
  onKill: (id: string) => void;
  onRestart: (id: string) => void;
  onPopOut: (id: string) => void;
  onRemove: (id: string) => void;
  onCompact?: (id: string) => void;
  onClearSlot?: (slotIndex: number) => void;
}

function isNeutralDarkRgb(r: number, g: number, b: number): boolean {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  return max <= 118 && max - min <= 28;
}

/**
 * W trybie jasnym (Light) Claude Code i podobne TUI często malują dymki wiadomości
 * użytkownika na ciemnoszarym/czarnym tle ANSI (`40`, `100`, `48;5;232..243`,
 * `48;2;55;55;55`). Remapujemy neutralne ciemne tła na łagodną jasnoszarą powierzchnię
 * (`#eef2f6`), a `minimumContrastRatio: 4.5` w xterm automatycznie zapewnia czytelny ciemny tekst.
 * Kolorowe tła (np. zielone/czerwone diffy) pozostają bez zmian.
 */
export function adaptAnsiForLightTheme(input: string): string {
  if (!input.includes('\x1b[')) return input;
  return input.replace(/\x1b\[([0-9:;]*)m/g, (full, body: string) => {
    if (!body) return full;
    if (body.includes(':')) {
      const parts = body.split(';');
      let changed = false;
      const mapped = parts.map((p) => {
        if (p.startsWith('48:2:')) {
          const segs = p.split(':');
          const nums = segs.slice(segs.length === 6 ? 3 : 2).map(Number);
          if (nums.length === 3 && nums.every(Number.isFinite) && isNeutralDarkRgb(nums[0], nums[1], nums[2])) {
            changed = true;
            return '48;2;238;242;246';
          }
        } else if (p.startsWith('48:5:')) {
          const idx = Number(p.slice(5));
          if (idx === 0 || idx === 16 || (idx >= 232 && idx <= 243)) {
            changed = true;
            return '48;2;238;242;246';
          }
        } else if (p === '40' || p === '100') {
          changed = true;
          return '48;2;238;242;246';
        }
        return p;
      });
      return changed ? `\x1b[${mapped.join(';')}m` : full;
    }

    const nums = body.split(';').map((s) => (s === '' ? 0 : Number(s)));
    const out: string[] = [];
    let changed = false;
    for (let i = 0; i < nums.length; i++) {
      const n = nums[i];
      if (n === 40 || n === 100) {
        out.push('48', '2', '238', '242', '246');
        changed = true;
      } else if (n === 48 && nums[i + 1] === 5 && i + 2 < nums.length) {
        const idx = nums[i + 2];
        if (idx === 0 || idx === 16 || (idx >= 232 && idx <= 243)) {
          out.push('48', '2', '238', '242', '246');
          changed = true;
        } else {
          out.push('48', '5', String(idx));
        }
        i += 2;
      } else if (n === 48 && nums[i + 1] === 2 && i + 4 < nums.length) {
        const r = nums[i + 2];
        const g = nums[i + 3];
        const b = nums[i + 4];
        if (isNeutralDarkRgb(r, g, b)) {
          out.push('48', '2', '238', '242', '246');
          changed = true;
        } else {
          out.push('48', '2', String(r), String(g), String(b));
        }
        i += 4;
      } else {
        out.push(String(n));
      }
    }
    return changed ? `\x1b[${out.join(';')}m` : full;
  });
}

function hexToOscRgb(hex: string): string {
  const h = hex.replace('#', '');
  const r = h.slice(0, 2);
  const g = h.slice(2, 4);
  const b = h.slice(4, 6);
  return `rgb:${r}${r}/${g}${g}/${b}${b}`;
}

function buildXtermTheme(theme: 'dark' | 'light', vibe: UiVibe, hackerAccent: HackerAccent = 'green') {
  if (vibe === 'hacker') {
    if (hackerAccent === 'red') {
      return {
        background: '#0d0507',
        foreground: '#ffd9de',
        cursor: '#ff3b52',
        selectionBackground: 'rgba(255, 59, 82, 0.28)',
        black: '#16090b',
        green: '#4ade80',
        brightGreen: '#86efac',
        cyan: '#38bdf8',
        yellow: '#ffd54f',
        red: '#ff3b52',
        blue: '#60a5fa',
        magenta: '#f472b6',
      };
    }
    if (hackerAccent === 'blue') {
      return {
        background: '#050910',
        foreground: '#d4f1ff',
        cursor: '#38bdf8',
        selectionBackground: 'rgba(56, 189, 248, 0.28)',
        black: '#08101c',
        green: '#34d399',
        brightGreen: '#6ee7b7',
        cyan: '#00e5ff',
        yellow: '#ffd54f',
        red: '#ff5c72',
        blue: '#38bdf8',
        magenta: '#c084fc',
      };
    }
    return {
      background: '#050b07',
      foreground: '#c9ffd9',
      cursor: '#00ff66',
      selectionBackground: 'rgba(0, 255, 102, 0.24)',
      black: '#08120b',
      green: '#00e65c',
      brightGreen: '#39ff14',
      cyan: '#00e5c3',
      yellow: '#ffd54f',
      red: '#ff5c72',
      blue: '#4da6ff',
      magenta: '#c084fc',
    };
  }
  if (vibe === 'zen') {
    return theme === 'light'
      ? {
          background: '#ffffff',
          foreground: '#1f2328',
          cursor: '#0969da',
          selectionBackground: 'rgba(9, 105, 218, 0.18)',
          black: '#24292f',
          brightBlack: '#57606a',
          white: '#eaeef2',
          brightWhite: '#f6f8fa',
          green: '#1a7f37',
          brightGreen: '#2da44e',
          cyan: '#1b7c83',
          yellow: '#9a6700',
          red: '#cf222e',
          blue: '#0969da',
          magenta: '#8250df',
        }
      : {
          background: '#1e1e1e',
          foreground: '#d4d4d4',
          cursor: '#3794ff',
          selectionBackground: 'rgba(0, 120, 212, 0.36)',
          black: '#1e1e1e',
          green: '#4ec9b0',
          brightGreen: '#73c991',
          cyan: '#4fc1ff',
          yellow: '#dcdcaa',
          red: '#f14c4c',
          blue: '#569cd6',
          magenta: '#c586c0',
        };
  }
  return theme === 'light'
    ? {
        background: '#fafbfc',
        foreground: '#1f2328',
        cursor: '#d62976',
        selectionBackground: 'rgba(214, 41, 118, 0.18)',
        black: '#24292f',
        brightBlack: '#57606a',
        white: '#eaeef2',
        brightWhite: '#f6f8fa',
        green: '#1a7f37',
        cyan: '#0969da',
        yellow: '#9a6700',
        red: '#cf222e',
        blue: '#0969da',
        magenta: '#8250df',
      }
    : {
        background: '#0b0e14',
        foreground: '#e6edf3',
        cursor: '#f472b6',
        selectionBackground: 'rgba(214, 41, 118, 0.28)',
        black: '#161b22',
        green: '#3fb950',
        brightGreen: '#56d364',
        cyan: '#39c5cf',
        yellow: '#e3b341',
        red: '#f85149',
        blue: '#58a6ff',
        magenta: '#d2a8ff',
      };
}

/**
 * Pełny, interaktywny terminal xterm.js połączony przez WebSocket z prawdziwym PTY na backendzie
 * (a w trybie demo z lokalnym symulatorem CLI Claude / Antigravity / Shell).
 */
export function TerminalPane({
  session,
  slotIndex,
  nowMs,
  layoutCols = 1,
  layoutKey = '1x1',
  focused = false,
  focusTick = 0,
  canHideSlot = false,
  attentionEnabled = true,
  draggingFrom = null,
  onFocus,
  onDragStartPane,
  onDragEndPane,
  onDropOnPane,
  onKill,
  onRestart,
  onPopOut,
  onRemove,
  onCompact,
  onClearSlot,
}: TerminalPaneProps) {
  const { lang } = useLang();
  const { vibe, isZen, hackerAccent } = useVibe();
  const [theme, setTheme] = useState<'dark' | 'light'>(() =>
    document.documentElement.dataset.theme === 'light' ? 'light' : 'dark',
  );
  const effectiveTheme: 'dark' | 'light' = vibe === 'hacker' ? 'dark' : theme;
  const hostRef = useRef<HTMLDivElement>(null);
  const termRef = useRef<Terminal | null>(null);
  const fitRef = useRef<FitAddon | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const lastSentSizeRef = useRef<{ cols: number; rows: number }>({ cols: session.cols, rows: session.rows });
  const [connState, setConnState] = useState<'connecting' | 'open' | 'closed'>('connecting');
  const [dragOver, setDragOver] = useState(false);

  const FIXED_FONT_SIZE = 13;

  const canAcceptDrop = !!draggingFrom && draggingFrom.sessionId !== session.id;
  const isSelfDragging = !!draggingFrom && draggingFrom.sessionId === session.id && draggingFrom.source === 'slot';

  useEffect(() => {
    if (!draggingFrom) setDragOver(false);
  }, [draggingFrom]);

  useEffect(() => {
    const sync = () => setTheme(document.documentElement.dataset.theme === 'light' ? 'light' : 'dark');
    const obs = new MutationObserver(sync);
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => obs.disconnect();
  }, []);

  // Aktualizuj kolory xterm przy zmianie motywu lub vibe'u bez restartowania sesji
  const themeRef = useRef(effectiveTheme);
  themeRef.current = effectiveTheme;
  const vibeRef = useRef(vibe);
  vibeRef.current = vibe;
  const hackerAccentRef = useRef(hackerAccent);
  hackerAccentRef.current = hackerAccent;
  const prevThemeRef = useRef(effectiveTheme);

  useEffect(() => {
    if (termRef.current) {
      termRef.current.options.theme = buildXtermTheme(effectiveTheme, vibe, hackerAccent);
      termRef.current.options.cursorBlink = !isZen;
      termRef.current.options.minimumContrastRatio = effectiveTheme === 'light' ? 4.5 : 1;
      // Jeśli użytkownik przełączył Dark ↔ Light przy działającej sesji AI, poproś TUI o odświeżenie ekranu,
      // żeby dymki wiadomości od razu przerysowały się w nowym motywie.
      if (prevThemeRef.current !== effectiveTheme && isAiRef.current && statusRef.current !== 'exited') {
        const ws = wsRef.current;
        if (ws && ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'input', data: '\x0c' }));
        }
      }
      prevThemeRef.current = effectiveTheme;
    }
  }, [effectiveTheme, vibe, isZen, hackerAccent]);

  const isAi = session.provider === 'claude' || session.provider === 'agy';
  const isAiRef = useRef(isAi);
  isAiRef.current = isAi;
  const statusRef = useRef(session.status);
  statusRef.current = session.status;
  const sessionColsRef = useRef(session.cols);
  sessionColsRef.current = session.cols;

  // Jedno czyste, zdebouncowane przeliczenie po zmianie układu (bez mutacji fontSize i bez spamu SIGWINCH)
  useEffect(() => {
    const term = termRef.current;
    const fit = fitRef.current;
    if (!term || !fit) return;
    const t = setTimeout(() => {
      try {
        fit.fit();
        term.refresh(0, Math.max(0, term.rows - 1));
      } catch {
        /* ignore */
      }
    }, 110);
    return () => clearTimeout(t);
  }, [layoutKey, layoutCols]);

  useEffect(() => {
    const container = hostRef.current;
    if (!container) return;

    const term = new Terminal({
      cursorBlink: !isZen,
      fontSize: FIXED_FONT_SIZE,
      lineHeight: 1.0,
      letterSpacing: 0,
      customGlyphs: true,
      rescaleOverlappingGlyphs: true,
      minimumContrastRatio: effectiveTheme === 'light' ? 4.5 : 1,
      fontFamily: "'SF Mono', Menlo, Monaco, 'Cascadia Mono', Consolas, monospace",
      scrollback: 5000,
      allowProposedApi: true,
      macOptionClickForcesSelection: true,
      theme: buildXtermTheme(effectiveTheme, vibe, hackerAccent),
    });
    const fit = new FitAddon();
    const unicode11 = new Unicode11Addon();
    term.loadAddon(fit);
    term.loadAddon(unicode11);
    term.loadAddon(new WebLinksAddon());
    term.unicode.activeVersion = '11';
    term.open(container);
    termRef.current = term;
    fitRef.current = fit;

    let fitTimer: ReturnType<typeof setTimeout> | null = null;
    const safeFit = () => {
      try {
        fit.fit();
      } catch {
        /* element chwilowo ukryty */
      }
    };
    const scheduleFit = () => {
      if (fitTimer) clearTimeout(fitTimer);
      fitTimer = setTimeout(() => {
        safeFit();
      }, 95);
    };
    requestAnimationFrame(safeFit);
    void document.fonts?.ready?.then(() => scheduleFit());

    if (IS_DEMO) {
      // Interaktywny symulator CLI dla GitHub Pages demo
      setConnState('open');
      const isAgy = session.provider === 'agy';
      const isClaude = session.provider === 'claude';
      const cliLabel = isAgy ? 'Antigravity CLI (agy)' : isClaude ? 'Claude Code CLI (claude)' : 'zsh';
      const promptPrefix = isAgy
        ? '\x1b[1;35magy\x1b[0m \x1b[36m❯\x1b[0m '
        : isClaude
          ? '\x1b[1;33mclaude\x1b[0m \x1b[36m❯\x1b[0m '
          : '\x1b[1;32mdev@macbook\x1b[0m:\x1b[34m~/workspace\x1b[0m$ ';

      term.writeln(`\x1b[1;36m╭──────────────────────────────────────────────╮\x1b[0m`);
      term.writeln(`\x1b[1;36m│\x1b[0m \x1b[1m${cliLabel}\x1b[0m · \x1b[90m${session.cwd}\x1b[0m`);
      term.writeln(`\x1b[1;36m│\x1b[0m \x1b[32m● Interactive Demo PTY\x1b[0m · try \x1b[1m/help\x1b[0m, \x1b[1m/plan\x1b[0m`);
      term.writeln(`\x1b[1;36m╰──────────────────────────────────────────────╯\x1b[0m`);
      if (session.command && session.command !== session.provider) {
        term.writeln(`\x1b[90m$ ${session.command}\x1b[0m`);
        term.writeln(`\x1b[32m✓ Ready.\x1b[0m Context loaded for \x1b[1m${session.prRef ?? session.title}\x1b[0m.`);
      }
      term.write(`\r\n${promptPrefix}`);

      let line = '';
      const disp = term.onData((data) => {
        if (data === '\r') {
          const cmd = line.trim();
          line = '';
          term.write('\r\n');
          if (!cmd) {
            term.write(promptPrefix);
            return;
          }
          if (cmd === 'clear') {
            term.clear();
            term.write(promptPrefix);
            return;
          }
          if (cmd === '/help') {
            term.writeln('\x1b[1;36mNative CLI commands work 1:1 in local mode:\x1b[0m');
            term.writeln('  \x1b[1m/plan\x1b[0m      Enter planning mode before edits');
            term.writeln('  \x1b[1m/model\x1b[0m     Switch active LLM model');
            term.writeln('  \x1b[1m/compact\x1b[0m   Summarize context window');
            term.writeln('  \x1b[1mgit status\x1b[0m Inspect working tree');
            term.writeln('  \x1b[1mnpm test\x1b[0m   Run unit test suite');
          } else if (cmd === '/plan') {
            term.writeln('\x1b[35m✦ Plan mode active.\x1b[0m Describe the change and I will outline steps before touching files.');
          } else if (cmd === '/model') {
            term.writeln(`\x1b[36mActive model:\x1b[0m ${session.model ?? (isAgy ? 'gemini-4-neon-high' : 'claude-sonnet-5-5')}`);
          } else if (cmd === 'git status') {
            term.writeln('On branch \x1b[32mfeat/retry-backoff\x1b[0m');
            term.writeln('Changes not staged for commit:');
            term.writeln('  \x1b[31mmodified:   server/src/retry.ts\x1b[0m');
          } else if (cmd === 'npm test') {
            term.writeln('\x1b[32m✓ 10 test files · 84 tests passed (1.4s)\x1b[0m');
          } else {
            term.writeln(`\x1b[90m⠋ [${cliLabel}] Thinking about:\x1b[0m "${cmd}"`);
            setTimeout(() => {
              term.writeln(
                `\x1b[32m✓\x1b[0m In local mode, this runs the \x1b[1mreal ${cliLabel}\x1b[0m inside a real POSIX PTY with full tools, file edits, approvals, and colors.`,
              );
              term.write(`${promptPrefix}`);
            }, 260);
            return;
          }
          term.write(promptPrefix);
        } else if (data === '\u007f') {
          if (line.length > 0) {
            line = line.slice(0, -1);
            term.write('\b \b');
          }
        } else if (data === '\u0003') {
          line = '';
          term.write(`^C\r\n${promptPrefix}`);
        } else if (data >= ' ') {
          line += data;
          term.write(data);
        }
      });

      const ro = new ResizeObserver(() => scheduleFit());
      ro.observe(container);
      return () => {
        if (fitTimer) clearTimeout(fitTimer);
        ro.disconnect();
        disp.dispose();
        term.dispose();
        termRef.current = null;
        fitRef.current = null;
      };
    }

    // Tryb lokalny: prawdziwy WebSocket <-> POSIX PTY
    setConnState('connecting');
    const ws = new WebSocket(terminalWsUrl(session.id));
    wsRef.current = ws;

    const sendJson = (obj: Record<string, unknown>): boolean => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify(obj));
        return true;
      }
      return false;
    };

    const sendResize = (cols: number, rows: number, force = false): boolean => {
      if (ws.readyState !== WebSocket.OPEN) return false;
      if (!force && cols === lastSentSizeRef.current.cols && rows === lastSentSizeRef.current.rows) return false;
      lastSentSizeRef.current = { cols, rows };
      return sendJson({ type: 'resize', cols, rows });
    };

    const syncSizeToPty = (force = false) => {
      safeFit();
      sendResize(term.cols, term.rows, force);
    };

    ws.onopen = () => {
      setConnState('open');
      // Zawsze wyślij dokładny wymiar xterm.js po otwarciu WS — wczesny rAF fit() mógł nastąpić w stanie CONNECTING
      syncSizeToPty(true);
    };

    let sgrTail = '';
    const prepareOutput = (raw: string): string => {
      const combined = sgrTail + raw;
      sgrTail = '';
      if (themeRef.current !== 'light') return combined;
      const incomplete = combined.match(/\x1b\[[0-9:;]*$/);
      let ready = combined;
      if (incomplete && incomplete.index !== undefined) {
        sgrTail = incomplete[0];
        ready = combined.slice(0, incomplete.index);
      }
      return adaptAnsiForLightTheme(ready);
    };

    const osc10Disp = term.parser.registerOscHandler(10, (data) => {
      if (data === '?') {
        const fg = buildXtermTheme(themeRef.current, vibeRef.current, hackerAccentRef.current).foreground;
        sendJson({ type: 'input', data: `\x1b]10;${hexToOscRgb(fg)}\x07` });
        return true;
      }
      return false;
    });
    const osc11Disp = term.parser.registerOscHandler(11, (data) => {
      if (data === '?') {
        const bg = buildXtermTheme(themeRef.current, vibeRef.current, hackerAccentRef.current).background;
        sendJson({ type: 'input', data: `\x1b]11;${hexToOscRgb(bg)}\x07` });
        return true;
      }
      return false;
    });

    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(String(ev.data)) as {
          type?: string;
          data?: string;
          code?: number;
          message?: string;
        };
        if (msg.type === 'replay' && typeof msg.data === 'string') {
          safeFit();
          const widthMismatch = msg.data.length > 0 && Math.abs(term.cols - sessionColsRef.current) > 2;
          if (isAiRef.current && statusRef.current !== 'exited' && widthMismatch) {
            // Unikaj wklejania szerokiego TUI (np. 110 kol.) do wąskiego slotu (np. 3×1 = 44 kol.) —
            // zsynchronizuj rozmiar PTY i poproś CLI o czyste przerysowanie w aktualnej szerokości.
            term.reset();
            sendResize(term.cols, term.rows, true);
            setTimeout(() => {
              sendJson({ type: 'input', data: '\x0c' });
            }, 180);
          } else {
            term.write(prepareOutput(msg.data), () => {
              syncSizeToPty(false);
            });
          }
        } else if (msg.type === 'data' && typeof msg.data === 'string') {
          const out = prepareOutput(msg.data);
          if (out) term.write(out);
        } else if (msg.type === 'exit') {
          if (sgrTail) {
            term.write(sgrTail);
            sgrTail = '';
          }
          term.writeln(`\r\n\x1b[90m[Process exited with code ${msg.code ?? 0}]\x1b[0m`);
        } else if (msg.type === 'error' && msg.message) {
          term.writeln(`\r\n\x1b[31m[error] ${msg.message}\x1b[0m`);
        }
      } catch {
        /* ignore */
      }
    };

    ws.onclose = () => setConnState('closed');
    ws.onerror = () => setConnState('closed');

    let shrinkRedrawTimer: ReturnType<typeof setTimeout> | null = null;
    const dispInput = term.onData((data) => sendJson({ type: 'input', data }));
    const dispResize = term.onResize(({ cols, rows }) => {
      if (ws.readyState !== WebSocket.OPEN) return;
      const prevCols = lastSentSizeRef.current.cols;
      if (!sendResize(cols, rows, false)) return;
      // Gdy panel z TUI AI (Claude Code / Agy) zwęża się (np. 1×1 → 2×2 → 3×1 lub pokazanie sidebara),
      // xterm zawija szerokie poziome linie ramek — jedno zdebouncowane Ctrl+L czyści duchy po SIGWINCH.
      if (isAiRef.current && statusRef.current !== 'exited' && cols < prevCols) {
        if (shrinkRedrawTimer) clearTimeout(shrinkRedrawTimer);
        shrinkRedrawTimer = setTimeout(() => {
          sendJson({ type: 'input', data: '\x0c' });
        }, 180);
      }
    });

    const ro = new ResizeObserver(() => {
      scheduleFit();
    });
    ro.observe(container);

    return () => {
      if (fitTimer) clearTimeout(fitTimer);
      if (shrinkRedrawTimer) clearTimeout(shrinkRedrawTimer);
      ro.disconnect();
      osc10Disp.dispose();
      osc11Disp.dispose();
      dispInput.dispose();
      dispResize.dispose();
      ws.close();
      wsRef.current = null;
      term.dispose();
      termRef.current = null;
      fitRef.current = null;
    };
  }, [session.id]);

  const [fileDragOver, setFileDragOver] = useState(false);
  const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number; hasSel: boolean } | null>(null);

  // Przełączenie terminala z listy → od razu ustaw kursor pisania w terminalu
  useEffect(() => {
    if (!focused) return;
    const t = setTimeout(() => termRef.current?.focus(), 60);
    return () => clearTimeout(t);
  }, [focused, focusTick, session.id]);

  useEffect(() => {
    if (!ctxMenu) return;
    const close = () => setCtxMenu(null);
    window.addEventListener('mousedown', close);
    window.addEventListener('blur', close);
    window.addEventListener('keydown', close);
    return () => {
      window.removeEventListener('mousedown', close);
      window.removeEventListener('blur', close);
      window.removeEventListener('keydown', close);
    };
  }, [ctxMenu]);

  const ctxCopy = () => {
    const term = termRef.current;
    if (term?.hasSelection()) void navigator.clipboard?.writeText(term.getSelection()).catch(() => undefined);
    setCtxMenu(null);
    term?.focus();
  };
  const ctxPaste = async () => {
    const term = termRef.current;
    setCtxMenu(null);
    if (!term) return;
    try {
      const items = await navigator.clipboard.read();
      const imgItem = items.find((it) => it.types.some((t) => t.startsWith('image/')));
      if (imgItem) {
        const type = imgItem.types.find((t) => t.startsWith('image/'))!;
        const blob = await imgItem.getType(type);
        await insertFiles([new File([blob], `screenshot-${Date.now()}.${type.split('/')[1] || 'png'}`, { type })]);
        return;
      }
      const text = await navigator.clipboard.readText();
      if (text) term.paste(text);
    } catch {
      try {
        const text = await navigator.clipboard.readText();
        if (text) term.paste(text);
      } catch {
        /* clipboard permission denied */
      }
    }
    term.focus();
  };

  // Kopiowanie zaznaczenia + wklejanie obrazów ze schowka (jako plik → ścieżka)
  useEffect(() => {
    const term = termRef.current;
    const container = hostRef.current;
    if (!term || !container) return;
    term.attachCustomKeyEventHandler((ev) => {
      if (ev.type !== 'keydown') return true;
      const k = ev.key.toLowerCase();
      const isMacCopy = ev.metaKey && !ev.ctrlKey && !ev.altKey && k === 'c';
      const isLinuxCopy = ev.ctrlKey && ev.shiftKey && k === 'c';
      if ((isMacCopy || isLinuxCopy) && term.hasSelection()) {
        void navigator.clipboard?.writeText(term.getSelection()).catch(() => undefined);
        return false;
      }
      return true;
    });
    const onPaste = (ev: ClipboardEvent) => {
      const files = Array.from(ev.clipboardData?.files ?? []);
      if (files.length === 0) return;
      ev.preventDefault();
      ev.stopPropagation();
      void insertFiles(files);
    };
    container.addEventListener('paste', onPaste, true);
    return () => container.removeEventListener('paste', onPaste, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session.id]);

  const insertFiles = async (files: File[]) => {
    const term = termRef.current;
    if (!term || files.length === 0) return;
    try {
      const paths: string[] = [];
      for (const f of files) {
        const name = f.name && f.name !== 'image.png' ? f.name : `screenshot-${Date.now()}.${(f.type.split('/')[1] || 'png').replace(/[^\w]/g, '')}`;
        if (IS_DEMO) paths.push(name);
        else paths.push(await uploadTerminalFile(session.id, f, name));
      }
      term.paste(`${paths.map(quotePathForTerminal).join(' ')} `);
      term.focus();
    } catch (err) {
      term.writeln(`\r\n\x1b[31m[upload error] ${err instanceof Error ? err.message : String(err)}\x1b[0m`);
    }
  };

  const hasFiles = (e: React.DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes('Files');

  const forceRedraw = () => {
    const term = termRef.current;
    const fit = fitRef.current;
    if (!term || !fit) return;
    try {
      fit.fit();
      term.refresh(0, Math.max(0, term.rows - 1));
      if (!IS_DEMO && wsRef.current?.readyState === WebSocket.OPEN) {
        const c = term.cols;
        const r = term.rows;
        lastSentSizeRef.current = { cols: c, rows: r };
        if (c > 25) {
          wsRef.current.send(JSON.stringify({ type: 'resize', cols: c - 1, rows: r }));
          setTimeout(() => {
            if (wsRef.current?.readyState === WebSocket.OPEN) {
              wsRef.current.send(JSON.stringify({ type: 'resize', cols: c, rows: r }));
              wsRef.current.send(JSON.stringify({ type: 'input', data: '\x0c' }));
            }
          }, 50);
        } else {
          wsRef.current.send(JSON.stringify({ type: 'resize', cols: c, rows: r }));
          wsRef.current.send(JSON.stringify({ type: 'input', data: '\x0c' }));
        }
      }
    } catch {
      /* ignore */
    }
  };

  const sendCtrlC = () => {
    if (IS_DEMO) {
      termRef.current?.write('^C\r\n');
      return;
    }
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'input', data: '\u0003' }));
    }
  };

  const statusCopy =
    session.status === 'running'
      ? lang === 'pl'
        ? 'Pracuje'
        : lang === 'es'
          ? 'Activo'
          : 'Running'
      : session.status === 'idle'
        ? lang === 'pl'
          ? 'Czeka na input'
          : lang === 'es'
            ? 'Esperando input'
            : 'Waiting'
        : lang === 'pl'
          ? `Zakończony (${session.exitCode ?? 0})`
          : lang === 'es'
            ? `Finalizado (${session.exitCode ?? 0})`
            : `Exited (${session.exitCode ?? 0})`;

  const uptimeText = formatTerminalUptime(session.createdAt, session.endedAt, nowMs);
  const costText = isAi ? formatSessionCost(session.costUsd, session.costSource) : null;
  const costTooltip = isAi
    ? session.costSource === 'exact'
      ? lang === 'pl'
        ? `Dokładny koszt odczytany z CLI${session.tokensTotal ? ` (~${session.tokensTotal.toLocaleString()} tok)` : ''}`
        : `Exact session cost reported by CLI${session.tokensTotal ? ` (~${session.tokensTotal.toLocaleString()} tok)` : ''}`
      : lang === 'pl'
        ? `Szacunkowy koszt sesji AI na podstawie I/O${session.tokensTotal ? ` (~${session.tokensTotal.toLocaleString()} tok)` : ''} — zmieni się na dokładny po wypisaniu kosztu przez CLI (np. /cost)`
        : `Estimated AI cost from live CLI I/O${session.tokensTotal ? ` (~${session.tokensTotal.toLocaleString()} tok)` : ''} — switches to exact automatically when CLI prints cost (e.g. /cost)`
    : undefined;

  const resolvedTitle = displayTerminalTitle(session);
  const titleTooltip =
    session.sessionName && session.sessionName !== session.title
      ? `${session.sessionName} (${session.title})`
      : session.title;

  const ctxPct = isAi ? Math.min(100, Math.max(0, session.contextPercent ?? 0)) : null;
  const ctxLim = isAi ? session.contextLimit ?? (session.provider === 'agy' ? 1_000_000 : 200_000) : null;
  const ctxUsed = isAi ? session.contextUsed ?? 0 : null;
  const ctxSev = ctxPct !== null ? contextSeverity(ctxPct) : 'ok';
  const ctxTooltip =
    isAi && ctxLim !== null && ctxUsed !== null && ctxPct !== null
      ? lang === 'pl'
        ? `Okno kontekstowe (${session.contextSource === 'exact' ? 'dokładne' : 'szacunkowe'}): ${formatCompactTokens(ctxUsed)} / ${formatCompactTokens(ctxLim)} (${ctxPct}%)${session.model ? ` · ${session.model}` : ''}${session.compactedCount ? ` · /compact ×${session.compactedCount}` : ''}`
        : `Context window (${session.contextSource === 'exact' ? 'exact' : 'estimated'}): ${formatCompactTokens(ctxUsed)} / ${formatCompactTokens(ctxLim)} (${ctxPct}%)${session.model ? ` · ${session.model}` : ''}${session.compactedCount ? ` · /compact ×${session.compactedCount}` : ''}`
      : undefined;

  const dropPrompt = (() => {
    if (!draggingFrom) return null;
    if (draggingFrom.source === 'history') {
      return lang === 'pl'
        ? {
            badge: `▶ Wznów sesję w slocie #${slotIndex + 1}`,
            detail: `„${draggingFrom.title}”`,
          }
        : lang === 'es'
          ? {
              badge: `▶ Reanudar en espacio #${slotIndex + 1}`,
              detail: `«${draggingFrom.title}»`,
            }
          : {
              badge: `▶ Resume session in slot #${slotIndex + 1}`,
              detail: `"${draggingFrom.title}"`,
            };
    }
    if (draggingFrom.source === 'slot') {
      return lang === 'pl'
        ? {
            badge: '⇄ Zamień miejscami',
            detail: `„${draggingFrom.title}” ⇄ „${resolvedTitle}”`,
          }
        : lang === 'es'
          ? {
              badge: '⇄ Intercambiar posición',
              detail: `«${draggingFrom.title}» ⇄ «${resolvedTitle}»`,
            }
          : {
              badge: '⇄ Swap positions',
              detail: `"${draggingFrom.title}" ⇄ "${resolvedTitle}"`,
            };
    }
    return lang === 'pl'
      ? {
          badge: `📥 Umieść w slocie #${slotIndex + 1}`,
          detail: `Zastąpi „${resolvedTitle}” (sesja nadal działa w tle)`,
        }
      : lang === 'es'
        ? {
            badge: `📥 Colocar en espacio #${slotIndex + 1}`,
            detail: `Reemplaza «${resolvedTitle}» (sigue en segundo plano)`,
          }
        : {
            badge: `📥 Place in slot #${slotIndex + 1}`,
            detail: `Replaces "${resolvedTitle}" (keeps running in background)`,
          };
  })();

  const isNeedsAttention = Boolean(
    attentionEnabled && isAi && session.status !== 'exited' && session.awaitingInput,
  );
  const attentionKind = session.awaitingKind === 'permission' ? 'permission' : 'prompt';

  return (
    <section
      className={`term-pane ${layoutCols >= 3 ? 'compact-head' : ''} ${focused ? 'focused' : ''} ${isNeedsAttention ? `needs-attention attention-${attentionKind}` : ''} ${isSelfDragging ? 'is-dragging' : ''} ${dragOver && canAcceptDrop ? 'is-drop-target' : ''}`}
      onMouseDown={() => {
        onFocus?.();
        termRef.current?.focus();
      }}
      onContextMenu={(e) => {
        if (!(e.target as HTMLElement).closest('.term-canvas-wrap')) return;
        e.preventDefault();
        setCtxMenu({ x: e.clientX, y: e.clientY, hasSel: !!termRef.current?.hasSelection() });
      }}
      onDragOver={(e) => {
        if (hasFiles(e)) {
          e.preventDefault();
          e.dataTransfer.dropEffect = 'copy';
          if (!fileDragOver) setFileDragOver(true);
          return;
        }
        if (!canAcceptDrop) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        if (!dragOver) setDragOver(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setFileDragOver(false);
          setDragOver(false);
        }
      }}
      onDrop={(e) => {
        if (hasFiles(e)) {
          e.preventDefault();
          setFileDragOver(false);
          void insertFiles(Array.from(e.dataTransfer.files));
          return;
        }
        if (!canAcceptDrop) return;
        e.preventDefault();
        setDragOver(false);
        onDropOnPane?.(slotIndex);
      }}
    >
      <div
        className="term-pane-head"
        draggable
        onDragStart={(e) => {
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('text/plain', session.id);
          onDragStartPane?.(slotIndex, session);
        }}
        onDragEnd={() => {
          setDragOver(false);
          onDragEndPane?.();
        }}
        title={
          lang === 'pl'
            ? 'Przeciągnij pasek, aby zamienić miejscami z innym terminalem'
            : lang === 'es'
              ? 'Arrastra la barra para intercambiar con otro terminal'
              : 'Drag header to swap positions with another terminal'
        }
      >
        <div className="term-pane-id">
          <span className="term-drag-grip" aria-hidden>
            ⋮⋮
          </span>
          <span className={`term-dot ${session.status}`} title={statusCopy} />
          {session.provider === 'shell' ? (
            <span className="term-prov-emoji" aria-hidden>
              💻
            </span>
          ) : (
            <ProviderIcon provider={session.provider} size={15} />
          )}
          <strong className="term-pane-title" title={titleTooltip}>
            {resolvedTitle}
          </strong>
          <span className={`term-status-pill ${session.status} ${isNeedsAttention ? 'attention' : ''}`}>
            {isNeedsAttention && session.awaitingKind === 'permission'
              ? lang === 'pl'
                ? '🔐 Potwierdź'
                : lang === 'es'
                  ? '🔐 Confirmar'
                  : '🔐 Confirm'
              : statusCopy}
          </span>
          <span
            className="term-metric-pill uptime"
            title={
              lang === 'pl'
                ? `Czas otwarcia terminala (od ${new Date(session.createdAt).toLocaleTimeString()})`
                : `Session open duration (since ${new Date(session.createdAt).toLocaleTimeString()})`
            }
          >
            ⏱ {uptimeText}
          </span>
          {costText && (
            <span
              className={`term-metric-pill cost ${session.costSource === 'exact' ? 'exact' : ''}`}
              title={costTooltip}
            >
              💰 {costText}
            </span>
          )}
          {ctxPct !== null && ctxLim !== null && ctxUsed !== null && (
            <span
              className={`term-ctx-pill ${ctxSev} ${session.contextSource === 'exact' ? 'exact' : ''}`}
              title={ctxTooltip}
            >
              <span className="term-ctx-bar" aria-hidden>
                <span className="term-ctx-fill" style={{ width: `${Math.max(4, ctxPct)}%` }} />
              </span>
              <span className="term-ctx-label">
                {session.contextSource === 'exact' ? '' : '~'}
                {formatCompactTokens(ctxUsed)}/{formatCompactTokens(ctxLim)}
              </span>
              <span className="term-ctx-pct">{ctxPct}%</span>
            </span>
          )}
          {isAi && session.status !== 'exited' && ctxPct !== null && ctxPct >= 70 && onCompact && (
            <button
              type="button"
              className={`ghost term-compact-btn ${ctxSev}`}
              onClick={(e) => {
                e.stopPropagation();
                onCompact(session.id);
              }}
              title={
                lang === 'pl'
                  ? 'Wyślij /compact do tego terminala, aby zwolnić okno kontekstowe'
                  : 'Send /compact to this terminal to free up context window'
              }
            >
              ⚡ /compact
            </button>
          )}
          {session.tmuxSession && (
            <span className="term-tmux-pill" title={`tmux attach -t ${session.tmuxSession}`}>
              tmux
            </span>
          )}
          {session.prRef &&
            (session.prUrl ? (
              <a
                className="term-pr-pill"
                href={session.prUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => e.stopPropagation()}
              >
                {session.prRef} ↗
              </a>
            ) : (
              <span className="term-pr-pill">{session.prRef}</span>
            ))}
        </div>

        <div className="term-pane-actions">
          <span className="term-cwd-chip" title={session.cwd}>
            📁 {session.cwd.split('/').pop() || session.cwd}
          </span>
          {session.status !== 'exited' && (
            <>
              <button
                type="button"
                className="ghost term-act-btn"
                onClick={forceRedraw}
                title={
                  lang === 'pl'
                    ? 'Dopasuj i przerysuj terminal (naprawia układ linii w Claude Code / TUI)'
                    : 'Fit & redraw terminal (re-aligns Claude Code / TUI input lines)'
                }
              >
                ⊞ Fit
              </button>
              <button type="button" className="ghost term-act-btn" onClick={sendCtrlC} title="Send Ctrl+C (SIGINT)">
                ^C
              </button>
            </>
          )}
          {session.status === 'exited' ? (
            <button
              type="button"
              className="ghost term-act-btn"
              onClick={() => onRestart(session.id)}
              title={lang === 'pl' ? 'Uruchom ponownie sesję' : 'Restart session'}
            >
              ⟳ {lang === 'pl' ? 'Restart' : 'Restart'}
            </button>
          ) : (
            <button
              type="button"
              className="ghost term-act-btn"
              onClick={() => onKill(session.id)}
              title={lang === 'pl' ? 'Zatrzymaj proces' : 'Stop process'}
            >
              ⏹
            </button>
          )}
          <button
            type="button"
            className="ghost term-act-btn"
            onClick={() => onPopOut(session.id)}
            title={
              session.tmuxSession
                ? lang === 'pl'
                  ? 'Podłącz do tej samej żywej sesji tmux w Terminal / iTerm2'
                  : 'Attach native Terminal / iTerm2 to this live tmux session'
                : lang === 'pl'
                  ? 'Kontynuuj tę rozmowę w natywnym Terminal / iTerm2 (--continue)'
                  : 'Continue this conversation in native Terminal / iTerm2 (--continue)'
            }
          >
            ↗ {lang === 'pl' ? 'Terminal' : 'Pop out'}
          </button>
          {canHideSlot && onClearSlot && (
            <button
              type="button"
              className="ghost term-act-btn"
              onClick={() => onClearSlot(slotIndex)}
              title={
                lang === 'pl'
                  ? 'Ukryj ten panel (sesja działa dalej w tle)'
                  : lang === 'es'
                    ? 'Ocultar este panel (sigue en segundo plano)'
                    : 'Clear slot (session keeps running in background)'
              }
            >
              ◫✕
            </button>
          )}
          <button
            type="button"
            className="ghost term-act-btn danger-ghost"
            onClick={() => onRemove(session.id)}
            title={lang === 'pl' ? 'Zamknij i usuń sesję' : 'Close & remove session'}
          >
            ✕
          </button>
        </div>
      </div>

      <div className="term-canvas-wrap">
        <div ref={hostRef} className="term-xterm-host" />
        {dragOver && canAcceptDrop && dropPrompt && (
          <div className="term-drop-overlay" aria-live="polite">
            <div className="term-drop-card">
              <strong>{dropPrompt.badge}</strong>
              <span>{dropPrompt.detail}</span>
            </div>
          </div>
        )}
        {ctxMenu && (
          <div
            className="term-ctx-menu"
            style={{ position: 'fixed', left: ctxMenu.x, top: ctxMenu.y }}
            onMouseDown={(e) => e.stopPropagation()}
            onContextMenu={(e) => e.preventDefault()}
          >
            <button type="button" disabled={!ctxMenu.hasSel} onClick={ctxCopy}>
              {lang === 'pl' ? 'Kopiuj' : lang === 'es' ? 'Copiar' : 'Copy'}
            </button>
            <button type="button" onClick={() => void ctxPaste()}>
              {lang === 'pl' ? 'Wklej' : lang === 'es' ? 'Pegar' : 'Paste'}
            </button>
          </div>
        )}
        {fileDragOver && (
          <div className="term-drop-overlay" aria-live="polite">
            <div className="term-drop-card">
              <strong>{lang === 'pl' ? 'Upuść plik' : 'Drop file'}</strong>
              <span>{lang === 'pl' ? 'Wstawi ścieżkę pliku do terminala' : 'Inserts the file path into the terminal'}</span>
            </div>
          </div>
        )}
        {connState === 'closed' && session.status !== 'exited' && !IS_DEMO && (
          <div className="term-reconn-bar">
            {lang === 'pl' ? 'Połączenie z terminalem przerwane — odśwież lub kliknij Restart.' : 'Terminal stream disconnected — refresh or restart.'}
          </div>
        )}
      </div>
    </section>
  );
}
