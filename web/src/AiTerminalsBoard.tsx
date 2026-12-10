import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AiProviderInfo,
  AiTerminalProvider,
  AiTerminalSession,
  AiTerminalsSnapshot,
  CreateAiTerminalRequest,
} from '@dr/shared';
import { api, IS_DEMO, subscribeTerminals } from './api';
import { toast } from './fx';
import { ProviderIcon } from './icons';
import { useLang } from './i18n';
import { displayTerminalTitle, formatSessionCost, formatTerminalUptime, TerminalPane } from './TerminalPane';
import './terminals.css';

export type TerminalLayoutId = '1x1' | '2x1' | '1x2' | '2x2' | '3x1' | '1x3';

interface LayoutSpec {
  id: TerminalLayoutId;
  label: string;
  cols: number;
  rows: number;
  slots: number;
}

const LAYOUTS: LayoutSpec[] = [
  { id: '1x1', label: '1×1', cols: 1, rows: 1, slots: 1 },
  { id: '2x1', label: '2×1', cols: 2, rows: 1, slots: 2 },
  { id: '1x2', label: '1×2', cols: 1, rows: 2, slots: 2 },
  { id: '2x2', label: '2×2', cols: 2, rows: 2, slots: 4 },
  { id: '3x1', label: '3×1', cols: 3, rows: 1, slots: 3 },
  { id: '1x3', label: '1×3', cols: 1, rows: 3, slots: 3 },
];

const LS_LAYOUT = 'dr.terminals.layout';
const LS_SLOTS = 'dr.terminals.slots';
const LS_FOCUSED_SLOT = 'dr.terminals.focusedSlot';
const LS_LAST_CWD = 'dr.terminals.lastCwd';
const LS_RECENT_CWDS = 'dr.terminals.recentCwds';
const LS_GROUP_MODE = 'dr.terminals.groupMode';
const LS_SIDEBAR_COLLAPSED = 'dr.terminals.sidebarCollapsed';

type GroupMode = 'none' | 'type' | 'repo';

function readSavedLayout(): TerminalLayoutId {
  try {
    const v = localStorage.getItem(LS_LAYOUT);
    if (LAYOUTS.some((l) => l.id === v)) return v as TerminalLayoutId;
  } catch {
    /* ignore */
  }
  return '1x1';
}

function readSavedSlots(): (string | null)[] {
  try {
    const raw = localStorage.getItem(LS_SLOTS);
    if (!raw) return [null];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed.map((x) => (typeof x === 'string' && x.trim().length > 0 ? x : null));
    }
  } catch {
    /* ignore */
  }
  return [null];
}

function readSavedFocusedSlot(): number {
  try {
    const raw = Number(localStorage.getItem(LS_FOCUSED_SLOT));
    if (Number.isInteger(raw) && raw >= 0 && raw < 4) return raw;
  } catch {
    /* ignore */
  }
  return 0;
}

function readSavedCwd(): string {
  try {
    return localStorage.getItem(LS_LAST_CWD)?.trim() ?? '';
  } catch {
    return '';
  }
}

function readRecentCwds(): string[] {
  try {
    const raw = localStorage.getItem(LS_RECENT_CWDS);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr.filter((x): x is string => typeof x === 'string' && x.trim().length > 0) : [];
  } catch {
    return [];
  }
}

function saveLastCwd(dir: string): string[] {
  const clean = dir.trim();
  if (!clean) return readRecentCwds();
  try {
    localStorage.setItem(LS_LAST_CWD, clean);
    const next = [clean, ...readRecentCwds().filter((x) => x !== clean)].slice(0, 6);
    localStorage.setItem(LS_RECENT_CWDS, JSON.stringify(next));
    return next;
  } catch {
    return [clean];
  }
}

interface DragPayload {
  source: 'slot' | 'sidebar';
  sessionId: string;
  fromSlot?: number;
  title: string;
}

/** Miniaturowa graficzna ikona SVG prezentująca dokładnie siatkę wybranego widoku. */
function LayoutGridIcon({ cols, rows }: { cols: number; rows: number }) {
  const pad = 2;
  const gap = 2;
  const w = 22;
  const h = 16;
  const cellW = (w - pad * 2 - gap * (cols - 1)) / cols;
  const cellH = (h - pad * 2 - gap * (rows - 1)) / rows;
  const cells: { x: number; y: number }[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      cells.push({ x: pad + c * (cellW + gap), y: pad + r * (cellH + gap) });
    }
  }
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden className="term-layout-svg">
      {cells.map((cell, idx) => (
        <rect
          key={idx}
          x={cell.x}
          y={cell.y}
          width={cellW}
          height={cellH}
          rx={1.5}
          fill="currentColor"
        />
      ))}
    </svg>
  );
}

export interface AiTerminalsBoardProps {
  /** Opcjonalne ID sesji do natychmiastowego podświetlenia (np. po kliknięciu Fix z PR Board). */
  focusSessionId?: string | null;
  onFocusHandled?: () => void;
  onActiveCountChange?: (runningCount: number) => void;
}

export function AiTerminalsBoard({
  focusSessionId,
  onFocusHandled,
  onActiveCountChange,
}: AiTerminalsBoardProps) {
  const { lang } = useLang();
  const [snap, setSnap] = useState<AiTerminalsSnapshot | null>(null);
  const [providers, setProviders] = useState<AiProviderInfo[]>([]);
  const [layout, setLayout] = useState<TerminalLayoutId>(readSavedLayout);
  const [slots, setSlots] = useState<(string | null)[]>(readSavedSlots);
  const [focusedSlot, setFocusedSlot] = useState<number>(readSavedFocusedSlot);
  const [focusTick, setFocusTick] = useState(0);

  useEffect(() => {
    try {
      localStorage.setItem(LS_SLOTS, JSON.stringify(slots));
    } catch {
      /* ignore */
    }
  }, [slots]);

  useEffect(() => {
    try {
      localStorage.setItem(LS_FOCUSED_SLOT, String(focusedSlot));
    } catch {
      /* ignore */
    }
  }, [focusedSlot]);
  const [dragging, setDragging] = useState<DragPayload | null>(null);
  const [dragOverEmptySlot, setDragOverEmptySlot] = useState<number | null>(null);
  const [filter, setFilter] = useState<'all' | AiTerminalProvider>('all');
  const [groupMode, setGroupMode] = useState<GroupMode>(() => {
    try {
      const saved = localStorage.getItem(LS_GROUP_MODE);
      if (saved === 'type' || saved === 'repo' || saved === 'none') return saved;
    } catch {
      /* ignore */
    }
    return 'none';
  });
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(LS_SIDEBAR_COLLAPSED) === '1';
    } catch {
      return false;
    }
  });
  const [createOpen, setCreateOpen] = useState(false);

  const selectGroupMode = (mode: GroupMode) => {
    setGroupMode((cur) => {
      const next = cur === mode ? 'none' : mode;
      try {
        localStorage.setItem(LS_GROUP_MODE, next);
      } catch {
        /* ignore */
      }
      return next;
    });
  };

  const toggleSidebar = () => {
    setSidebarCollapsed((cur) => {
      const next = !cur;
      try {
        localStorage.setItem(LS_SIDEBAR_COLLAPSED, next ? '1' : '0');
      } catch {
        /* ignore */
      }
      return next;
    });
  };
  const [createTargetSlot, setCreateTargetSlot] = useState<number | null>(null);
  const [creating, setCreating] = useState(false);
  const [err, setErr] = useState('');
  const [nowMs, setNowMs] = useState(() => Date.now());
  const stageRef = useRef<HTMLElement>(null);

  // Jedna lekka pętla 1s do płynnego odliczania czasu otwarcia wszystkich terminali
  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  // Formularz nowej sesji AI / Shell (domyślnie pamięta ostatnio wybrany katalog)
  const [newProvider, setNewProvider] = useState<AiTerminalProvider>('agy');
  const [newCwd, setNewCwd] = useState<string>(() => readSavedCwd());
  const [recentCwds, setRecentCwds] = useState<string[]>(() => readRecentCwds());
  const [pickingDir, setPickingDir] = useState(false);
  const [newModel, setNewModel] = useState('');
  const [newTitle, setNewTitle] = useState('');
  const [newPrompt, setNewPrompt] = useState('');
  const [continueLast, setContinueLast] = useState(false);
  const [useTmux, setUseTmux] = useState(false);

  const selectCwd = (dir: string) => {
    setNewCwd(dir);
    if (dir.trim()) {
      setRecentCwds(saveLastCwd(dir));
    }
  };

  const browseSystemFolder = async () => {
    if (IS_DEMO) {
      toast(
        lang === 'pl'
          ? 'W wersji lokalnej otwiera systemowy Finder / eksplorator wyboru folderu.'
          : 'In local mode this opens the native OS Finder / folder explorer.',
        'info',
      );
      return;
    }
    setPickingDir(true);
    setErr('');
    try {
      const res = await api.pickDirectory(
        newCwd || quickCwd || undefined,
        lang === 'pl' ? 'Wybierz katalog repozytorium' : 'Select repository folder',
      );
      if (!res.cancelled && res.path) {
        selectCwd(res.path);
        toast(
          lang === 'pl' ? `Wybrano katalog: ${res.path}` : `Selected folder: ${res.path}`,
          'ok',
        );
      }
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), 'warn');
    } finally {
      setPickingDir(false);
    }
  };

  const layoutSpec = useMemo(() => LAYOUTS.find((l) => l.id === layout) ?? LAYOUTS[0], [layout]);

  const chooseLayout = (nextId: TerminalLayoutId) => {
    const spec = LAYOUTS.find((l) => l.id === nextId) ?? LAYOUTS[0];
    setLayout(nextId);
    try {
      localStorage.setItem(LS_LAYOUT, nextId);
    } catch {
      /* ignore */
    }
    setSlots((cur) => {
      const next = cur.slice(0, spec.slots);
      while (next.length < spec.slots) next.push(null);
      // Automatycznie wypełnij puste sloty kolejnymi nieprzypisanymi sesjami, jeśli istnieją
      const used = new Set(next.filter((x): x is string => Boolean(x)));
      const available = (snap?.sessions ?? []).map((s) => s.id).filter((id) => !used.has(id));
      for (let i = 0; i < next.length && available.length > 0; i++) {
        if (!next[i]) next[i] = available.shift() ?? null;
      }
      return next;
    });
    setFocusedSlot((cur) => Math.min(cur, spec.slots - 1));
  };

  const refresh = useCallback(() => {
    api
      .terminals()
      .then((data) => {
        setSnap(data);
        const running = data.sessions.filter((s) => s.status !== 'exited').length;
        onActiveCountChange?.(running);
        setNewCwd((cur) => cur || readSavedCwd() || data.discoveredRepos[0]?.path || data.defaultCwd);
        setSlots((cur) => {
          const validIds = new Set(data.sessions.map((s) => s.id));
          const targetLen = layoutSpec.slots;
          const next = Array.from({ length: targetLen }, (_, i) => {
            const id = cur[i] ?? null;
            return id && validIds.has(id) ? id : null;
          });
          // Jeśli żaden slot nie jest zajęty, ale mamy sesje — wypełnij dostępne sloty w siatce
          if (next.every((x) => !x) && data.sessions.length > 0) {
            for (let i = 0; i < Math.min(targetLen, data.sessions.length); i++) {
              next[i] = data.sessions[i].id;
            }
          }
          return next;
        });
      })
      .catch((e) => setErr(e instanceof Error ? e.message : String(e)));
  }, [onActiveCountChange, layoutSpec.slots]);

  useEffect(() => {
    refresh();
    const unsub = subscribeTerminals(refresh);
    api
      .providers()
      .then((info) => {
        setProviders(info.providers);
        const pref = info.providers.find((p) => p.available)?.id ?? info.defaultProvider;
        if (pref === 'agy' || pref === 'claude') setNewProvider(pref);
      })
      .catch(() => undefined);
    return unsub;
  }, [refresh]);

  useEffect(() => {
    if (!focusSessionId) return;
    setSlots((cur) => {
      const idx = cur.indexOf(focusSessionId);
      if (idx >= 0) {
        setFocusedSlot(idx);
        return cur;
      }
      const next = [...cur];
      const emptyIdx = next.findIndex((x) => !x);
      const target = emptyIdx >= 0 ? emptyIdx : Math.min(focusedSlot, Math.max(0, next.length - 1));
      next[target] = focusSessionId;
      setFocusedSlot(target);
      return next;
    });
    setCreateOpen(false);
    setFocusTick((t) => t + 1);
    refresh();
    onFocusHandled?.();
  }, [focusSessionId, onFocusHandled, refresh, focusedSlot]);

  const sessions = snap?.sessions ?? [];
  const sessionMap = useMemo(() => new Map(sessions.map((s) => [s.id, s])), [sessions]);
  const countsByType = useMemo(() => {
    let agy = 0;
    let claude = 0;
    let shell = 0;
    for (const s of sessions) {
      if (s.provider === 'agy') agy++;
      else if (s.provider === 'claude') claude++;
      else shell++;
    }
    return { all: sessions.length, agy, claude, shell };
  }, [sessions]);
  const filteredSessions = useMemo(
    () => (filter === 'all' ? sessions : sessions.filter((s) => s.provider === filter)),
    [sessions, filter],
  );
  const groupedSessions = useMemo(() => {
    if (groupMode === 'type') {
      const order: AiTerminalProvider[] = ['agy', 'claude', 'shell'];
      return order
        .map((prov) => ({
          key: prov,
          iconKind: prov as AiTerminalProvider | 'repo',
          label: prov === 'agy' ? 'Antigravity CLI' : prov === 'claude' ? 'Claude CLI' : 'Local Shell',
          sub: undefined as string | undefined,
          items: filteredSessions.filter((s) => s.provider === prov),
        }))
        .filter((g) => g.items.length > 0);
    }
    if (groupMode === 'repo') {
      const byRepo = new Map<string, { label: string; cwd: string; items: AiTerminalSession[] }>();
      for (const s of filteredSessions) {
        const key = s.cwd;
        const label = s.cwd.split('/').pop() || s.cwd;
        const cur = byRepo.get(key) ?? { label, cwd: s.cwd, items: [] };
        cur.items.push(s);
        byRepo.set(key, cur);
      }
      return [...byRepo.entries()]
        .sort((a, b) => a[1].label.localeCompare(b[1].label))
        .map(([cwd, data]) => ({
          key: cwd,
          iconKind: 'repo' as const,
          label: data.label,
          sub: data.cwd,
          items: data.items,
        }));
    }
    return [];
  }, [filteredSessions, groupMode]);

  const visibleSlots = useMemo(
    () => Array.from({ length: layoutSpec.slots }, (_, i) => slots[i] ?? null),
    [slots, layoutSpec.slots],
  );

  const focusedSession = useMemo(() => {
    const id = visibleSlots[focusedSlot] ?? visibleSlots.find((x) => Boolean(x)) ?? null;
    return id ? sessionMap.get(id) ?? null : null;
  }, [visibleSlots, focusedSlot, sessionMap]);

  const activeProviderModels = useMemo(() => {
    if (newProvider === 'shell') return [];
    return providers.find((p) => p.id === newProvider)?.models ?? [];
  }, [providers, newProvider]);

  const placeSessionInSlot = (sessionId: string, preferredSlot?: number | null) => {
    setSlots((cur) => {
      const next = Array.from({ length: layoutSpec.slots }, (_, i) => cur[i] ?? null);
      const existingIdx = next.indexOf(sessionId);
      if (preferredSlot !== undefined && preferredSlot !== null && preferredSlot >= 0 && preferredSlot < next.length) {
        if (existingIdx >= 0 && existingIdx !== preferredSlot) {
          // Zamień miejscami z docelowym slotem
          const prev = next[preferredSlot];
          next[preferredSlot] = sessionId;
          next[existingIdx] = prev;
        } else {
          next[preferredSlot] = sessionId;
        }
        setFocusedSlot(preferredSlot);
        return next;
      }
      if (existingIdx >= 0) {
        setFocusedSlot(existingIdx);
        return next;
      }
      const emptyIdx = next.findIndex((x) => !x);
      const target = emptyIdx >= 0 ? emptyIdx : Math.min(focusedSlot, next.length - 1);
      next[target] = sessionId;
      setFocusedSlot(target);
      return next;
    });
  };

  const estimateInitialGridDims = () => {
    const el = stageRef.current;
    const fontSize = 13;
    const charW = fontSize * 0.605;
    const lineH = fontSize * 1.18;
    if (!el) return { cols: 112, rows: 32 };
    const paneW = Math.max(240, (el.clientWidth - (layoutSpec.cols - 1) * 10) / layoutSpec.cols - 38);
    const paneH = Math.max(160, (el.clientHeight - 52 - (layoutSpec.rows - 1) * 10) / layoutSpec.rows - 68);
    const cols = Math.max(40, Math.min(260, Math.floor(paneW / charW)));
    const rows = Math.max(10, Math.min(90, Math.floor(paneH / lineH)));
    return { cols, rows };
  };

  const launchSession = async (req: CreateAiTerminalRequest, targetSlot?: number | null) => {
    setCreating(true);
    setErr('');
    try {
      if (req.cwd?.trim()) {
        setRecentCwds(saveLastCwd(req.cwd));
      }
      const dims = estimateInitialGridDims();
      const created = await api.createTerminal({ cols: dims.cols, rows: dims.rows, ...req });
      setCreateOpen(false);
      setCreateTargetSlot(null);
      setNewPrompt('');
      setNewTitle('');
      placeSessionInSlot(created.id, targetSlot);
      refresh();
      toast(
        lang === 'pl'
          ? `Uruchomiono terminal: ${created.title}`
          : lang === 'es'
            ? `Terminal iniciado: ${created.title}`
            : `Launched terminal: ${created.title}`,
        'ok',
      );
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setCreating(false);
    }
  };

  const handleSubmitCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    await launchSession(
      {
        provider: newProvider,
        cwd: newCwd.trim() || undefined,
        model: newProvider !== 'shell' && newModel.trim() ? newModel.trim() : undefined,
        title: newTitle.trim() || undefined,
        prompt: newProvider !== 'shell' && newPrompt.trim() ? newPrompt.trim() : undefined,
        continueLast: newProvider !== 'shell' ? continueLast : false,
        useTmux: Boolean(snap?.tmuxAvailable && useTmux),
      },
      createTargetSlot,
    );
  };

  const handleDropOnSlot = (targetSlotIndex: number) => {
    if (!dragging) return;
    const payload = dragging;
    setDragging(null);
    setDragOverEmptySlot(null);

    setSlots((cur) => {
      const next = Array.from({ length: layoutSpec.slots }, (_, i) => cur[i] ?? null);
      if (payload.source === 'slot' && payload.fromSlot !== undefined) {
        if (payload.fromSlot === targetSlotIndex) return next;
        const targetPrev = next[targetSlotIndex];
        next[targetSlotIndex] = payload.sessionId;
        next[payload.fromSlot] = targetPrev;
        toast(
          targetPrev
            ? lang === 'pl'
              ? '⇄ Zamieniono terminale miejscami'
              : lang === 'es'
                ? '⇄ Terminales intercambiados'
                : '⇄ Swapped terminal positions'
            : lang === 'pl'
              ? `Przeniesiono do slotu #${targetSlotIndex + 1}`
              : `Moved to slot #${targetSlotIndex + 1}`,
          'info',
        );
      } else {
        // Z lewego sidebara: jeśli sesja była już w innym slocie, zamień; w przeciwnym razie wstaw
        const existingIdx = next.indexOf(payload.sessionId);
        const targetPrev = next[targetSlotIndex];
        next[targetSlotIndex] = payload.sessionId;
        if (existingIdx >= 0 && existingIdx !== targetSlotIndex) {
          next[existingIdx] = targetPrev;
        }
      }
      return next;
    });
    setFocusedSlot(targetSlotIndex);
  };

  const handleClearSlot = (slotIndex: number) => {
    setSlots((cur) => {
      const next = [...cur];
      next[slotIndex] = null;
      return next;
    });
  };

  const handleKill = async (id: string) => {
    try {
      await api.killTerminal(id);
      refresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  };

  const handleRestart = async (id: string) => {
    try {
      await api.restartTerminal(id);
      refresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  };

  const handlePopOut = async (id: string) => {
    if (IS_DEMO) {
      toast(
        lang === 'pl'
          ? 'W wersji lokalnej otwiera tę samą sesję w macOS Terminal / iTerm2.'
          : 'In local mode this opens/resumes the same session in macOS Terminal / iTerm2.',
        'info',
      );
      return;
    }
    try {
      const res = await api.popOutTerminal(id);
      toast(
        lang === 'pl'
          ? `Otwarto w ${res.terminal === 'iterm' ? 'iTerm2' : 'Terminal.app'}`
          : `Opened in ${res.terminal === 'iterm' ? 'iTerm2' : 'Terminal.app'}`,
        'ok',
      );
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), 'warn');
    }
  };

  const handleRemove = async (id: string) => {
    try {
      await api.removeTerminal(id);
      setSlots((cur) => cur.map((x) => (x === id ? null : x)));
      refresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  };

  const openInNextSlot = (s: AiTerminalSession) => {
    setFocusTick((t) => t + 1);
    if (layout === '1x1') {
      const curFirst = visibleSlots[0];
      setLayout('2x1');
      try {
        localStorage.setItem(LS_LAYOUT, '2x1');
      } catch {
        /* ignore */
      }
      setSlots([curFirst ?? s.id, curFirst && curFirst !== s.id ? s.id : null]);
      setFocusedSlot(1);
      return;
    }
    const existing = visibleSlots.indexOf(s.id);
    if (existing >= 0) {
      setFocusedSlot(existing);
      return;
    }
    const emptyIdx = visibleSlots.findIndex((x) => !x);
    placeSessionInSlot(s.id, emptyIdx >= 0 ? emptyIdx : (focusedSlot + 1) % layoutSpec.slots);
  };

  const copy =
    lang === 'pl'
      ? {
          title: 'AI Terminals',
          newBtn: '+ Nowa sesja',
          quickShellBtn: '+ Terminal',
          quickShellTitle: 'Otwórz zwykły terminal (zsh/bash) w bieżącym katalogu w 1 klik',
          quickAgyTitle: 'Otwórz Antigravity CLI w bieżącym katalogu w 1 klik',
          quickClaudeTitle: 'Otwórz Claude CLI w bieżącym katalogu w 1 klik',
          layoutLabel: 'Układ okien:',
          dragHint: 'Przeciągnij pasek ⋮⋮ nad inny terminal, aby zamienić je miejscami',
          emptySlotTitle: (n: number) => `Wolny slot #${n}`,
          emptySlotHint: 'Upuść tutaj terminal z paska lub kliknij, by otworzyć nowy:',
          dropHere: (n: number) => `📥 Upuść tutaj (Slot #${n})`,
          emptyTitle: 'Uruchom swoją pierwszą sesję AI lub zwykły terminal',
          emptyDesc:
            'Każde okno to prawdziwy proces agy / claude / shell uruchomiony lokalnie w wybranym repozytorium. Sesje żyją w tle, gdy przełączasz zakładki w Dopamine.',
          quickAgy: 'Start Antigravity CLI',
          quickClaude: 'Start Claude CLI',
          quickShell: 'Start Shell (zsh)',
          modalTitle: 'Nowa sesja Terminal / AI',
          providerLabel: 'Narzędzie CLI',
          repoLabel: 'Katalog roboczy / Repo',
          browseBtn: 'Przeglądaj…',
          browsingBtn: 'Otwieram…',
          modelLabel: 'Model (opcjonalnie)',
          defaultModel: 'Domyślny model CLI',
          promptLabel: 'Prompt startowy (opcjonalnie — uruchomi tryb interaktywny z tym zadaniem)',
          promptPh: 'np. Sprawdź ostatnie testy i znajdź przyczynę błędu w auth.ts…',
          titleLabel: 'Własna nazwa zakładki (opcjonalnie)',
          continueLabel: 'Kontynuuj ostatnią rozmowę w tym repo (--continue)',
          tmuxLabel: 'Owiń w tmux (współdzielenie na żywo z Terminal / iTerm2)',
          launchBtn: 'Uruchom w przeglądarce',
          cancel: 'Anuluj',
          splitTip: 'Otwórz obok w kolejnym slocie',
          groupByTypeBtn: 'Wg typu',
          groupByRepoBtn: 'Wg repo',
          removeTip: 'Zamknij i usuń sesję z listy',
          clearExitedBtn: 'Wyczyść zakończone',
          toggleSideTitle: sidebarCollapsed ? 'Pokaż listę terminali' : 'Ukryj pasek boczny (więcej szerokości na okna)',
        }
      : lang === 'es'
        ? {
            title: 'AI Terminals',
            newBtn: '+ Nueva sesión',
            quickShellBtn: '+ Terminal',
            quickShellTitle: 'Abrir un terminal normal (zsh/bash) en la carpeta actual en 1 clic',
            quickAgyTitle: 'Abrir Antigravity CLI en la carpeta actual en 1 clic',
            quickClaudeTitle: 'Abrir Claude CLI en la carpeta actual en 1 clic',
            layoutLabel: 'Diseño:',
            dragHint: 'Arrastra la barra ⋮⋮ sobre otro terminal para intercambiarlos',
            emptySlotTitle: (n: number) => `Espacio libre #${n}`,
            emptySlotHint: 'Suelta aquí un terminal o inicia uno nuevo:',
            dropHere: (n: number) => `📥 Soltar aquí (Espacio #${n})`,
            emptyTitle: 'Inicia tu primera sesión IA o terminal local',
            emptyDesc:
              'Cada ventana ejecuta el proceso real agy / claude / shell localmente en tu repositorio. Las sesiones siguen vivas al cambiar de pestaña.',
            quickAgy: 'Iniciar Antigravity CLI',
            quickClaude: 'Iniciar Claude CLI',
            quickShell: 'Iniciar Shell (zsh)',
            modalTitle: 'Nueva sesión Terminal / IA',
            providerLabel: 'CLI',
            repoLabel: 'Directorio / Repositorio',
            browseBtn: 'Explorar…',
            browsingBtn: 'Abriendo…',
            modelLabel: 'Modelo (opcional)',
            defaultModel: 'Modelo por defecto del CLI',
            promptLabel: 'Prompt inicial (opcional)',
            promptPh: 'ej. Revisa los tests fallidos y corrige auth.ts…',
            titleLabel: 'Nombre de pestaña (opcional)',
            continueLabel: 'Continuar última conversación (--continue)',
            tmuxLabel: 'Envolver en tmux (compartir en vivo con Terminal / iTerm2)',
            launchBtn: 'Abrir en navegador',
            cancel: 'Cancelar',
            splitTip: 'Abrir en el siguiente espacio',
            groupByTypeBtn: 'Por tipo',
            groupByRepoBtn: 'Por repo',
            removeTip: 'Cerrar y eliminar sesión',
            clearExitedBtn: 'Limpiar finalizados',
            toggleSideTitle: sidebarCollapsed ? 'Mostrar barra lateral' : 'Ocultar barra lateral (más ancho)',
          }
        : {
            title: 'AI Terminals',
            newBtn: '+ New Session',
            quickShellBtn: '+ Terminal',
            quickShellTitle: 'Launch a normal shell terminal (zsh/bash) in the current folder in 1 click',
            quickAgyTitle: 'Launch Antigravity CLI in the current folder in 1 click',
            quickClaudeTitle: 'Launch Claude CLI in the current folder in 1 click',
            layoutLabel: 'Layout:',
            dragHint: 'Drag any ⋮⋮ header onto another pane to swap positions',
            emptySlotTitle: (n: number) => `Empty slot #${n}`,
            emptySlotHint: 'Drop a session here or quick-launch right into this tile:',
            dropHere: (n: number) => `📥 Drop here (Slot #${n})`,
            emptyTitle: 'Launch your first live AI terminal or local shell',
            emptyDesc:
              'Every window runs the real agy, claude, or shell binary locally in your repository. Sessions stay alive in the background even when you switch tabs.',
            quickAgy: 'Launch Antigravity CLI',
            quickClaude: 'Launch Claude CLI',
            quickShell: 'Launch Local Shell',
            modalTitle: 'New Terminal / AI Session',
            providerLabel: 'CLI Engine',
            repoLabel: 'Working Directory / Local Repo',
            browseBtn: 'Browse…',
            browsingBtn: 'Opening…',
            modelLabel: 'Model (optional)',
            defaultModel: 'CLI default model',
            promptLabel: 'Initial prompt (optional — starts interactive session with this task)',
            promptPh: 'e.g. Investigate failing auth tests and propose a clean fix…',
            titleLabel: 'Custom session label (optional)',
            continueLabel: 'Continue last conversation in this repo (--continue)',
            tmuxLabel: 'Wrap in tmux (live dual-attach with Terminal / iTerm2)',
            launchBtn: 'Launch in Browser',
            cancel: 'Cancel',
            splitTip: 'Open in next split slot',
            groupByTypeBtn: 'By type',
            groupByRepoBtn: 'By repo',
            removeTip: 'Close & delete session',
            clearExitedBtn: 'Clear exited',
            toggleSideTitle: sidebarCollapsed ? 'Show terminal sidebar' : 'Hide sidebar for wider multi-pane terminals',
          };

  const repoChoices = useMemo(() => {
    const map = new Map<string, { name: string; path: string; slug?: string }>();
    for (const p of recentCwds) {
      map.set(p, { name: p.split('/').pop() || p, path: p });
    }
    for (const r of snap?.discoveredRepos ?? []) {
      map.set(r.path, r);
    }
    if (newCwd.trim() && !map.has(newCwd.trim())) {
      const p = newCwd.trim();
      map.set(p, { name: p.split('/').pop() || p, path: p });
    }
    return [...map.values()];
  }, [recentCwds, snap?.discoveredRepos, newCwd]);

  const quickCwd = newCwd.trim() || focusedSession?.cwd || snap?.discoveredRepos[0]?.path || snap?.defaultCwd || '';
  const hasAnySession = sessions.length > 0;
  const exitedSessions = useMemo(() => sessions.filter((s) => s.status === 'exited'), [sessions]);

  const handleClearExited = async () => {
    for (const s of exitedSessions) {
      await handleRemove(s.id);
    }
  };

  const renderSessionCard = (s: AiTerminalSession) => {
    const assignedSlot = visibleSlots.indexOf(s.id);
    const label = displayTerminalTitle(s);
    const labelTip = s.sessionName && s.sessionName !== s.title ? `${s.sessionName} · ${s.title}` : s.title;
    return (
      <div
        key={s.id}
        draggable
        onDragStart={(e) => {
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('text/plain', s.id);
          setDragging({ source: 'sidebar', sessionId: s.id, title: label });
        }}
        onDragEnd={() => {
          setDragging(null);
          setDragOverEmptySlot(null);
        }}
        className={`term-session-item ${assignedSlot === 0 ? 'active-primary' : assignedSlot > 0 ? 'active-secondary' : ''}`}
        onClick={() => placeSessionInSlot(s.id)}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter') placeSessionInSlot(s.id);
        }}
      >
        <div className="term-item-top">
          <span className={`term-dot ${s.status}`} />
          {s.provider === 'shell' ? (
            <span aria-hidden>💻</span>
          ) : (
            <ProviderIcon provider={s.provider} size={14} />
          )}
          <strong className="term-item-title" title={labelTip}>
            {label}
          </strong>
          {assignedSlot >= 0 ? (
            <span className="term-slot-badge">#{assignedSlot + 1}</span>
          ) : (
            sessions.length > 1 && (
              <button
                type="button"
                className="ghost term-split-mini"
                title={copy.splitTip}
                onClick={(e) => {
                  e.stopPropagation();
                  openInNextSlot(s);
                }}
              >
                ◫
              </button>
            )
          )}
          <button
            type="button"
            className="ghost term-del-mini danger-ghost"
            title={copy.removeTip}
            aria-label={copy.removeTip}
            onClick={(e) => {
              e.stopPropagation();
              void handleRemove(s.id);
            }}
          >
            ✕
          </button>
        </div>
        <div className="term-item-sub muted">
          <span>📁 {s.cwd.split('/').pop() || s.cwd}</span>
          <span className="term-item-metric">⏱ {formatTerminalUptime(s.createdAt, s.endedAt, nowMs)}</span>
          {(s.provider === 'claude' || s.provider === 'agy') && (
            <span className={`term-item-metric cost ${s.costSource === 'exact' ? 'exact' : ''}`}>
              💰 {formatSessionCost(s.costUsd, s.costSource)}
            </span>
          )}
          {s.prRef && <span className="term-item-pr">{s.prRef}</span>}
        </div>
        <code className="term-item-cmd">{s.command}</code>
      </div>
    );
  };

  return (
    <div className={`terminals-shell ${sidebarCollapsed ? 'sidebar-collapsed' : ''}`}>
      {/* Lewy sidebar z listą żywych sesji AI i zwykłych terminali */}
      {!sidebarCollapsed && (
      <aside className="term-sidebar">
        <div className="term-side-head">
          <div>
            <h2>🖥️ {copy.title}</h2>
            <span className="muted term-side-count">
              {sessions.filter((s) => s.status !== 'exited').length} active · {sessions.length} total
            </span>
          </div>
          <button
            type="button"
            className="cta term-new-btn"
            onClick={() => {
              setCreateTargetSlot(null);
              setCreateOpen(true);
            }}
          >
            {copy.newBtn}
          </button>
        </div>

        {/* Szybkie dodawanie 1-klik: zwykły Terminal (shell), Antigravity lub Claude w aktywnym katalogu */}
        <div className="term-quick-add-bar">
          <button
            type="button"
            className="term-quick-add-btn shell"
            disabled={creating}
            title={copy.quickShellTitle}
            onClick={() => void launchSession({ provider: 'shell', cwd: quickCwd, useTmux: false })}
          >
            💻 {copy.quickShellBtn}
          </button>
          <button
            type="button"
            className="term-quick-add-btn"
            disabled={creating}
            title={copy.quickAgyTitle}
            onClick={() => void launchSession({ provider: 'agy', cwd: quickCwd, useTmux: false })}
          >
            <ProviderIcon provider="agy" size={13} /> + Agy
          </button>
          <button
            type="button"
            className="term-quick-add-btn"
            disabled={creating}
            title={copy.quickClaudeTitle}
            onClick={() => void launchSession({ provider: 'claude', cwd: quickCwd, useTmux: false })}
          >
            <ProviderIcon provider="claude" size={13} /> + Claude
          </button>
        </div>

        <div className="term-filter-row">
          {(['all', 'agy', 'claude', 'shell'] as const).map((f) => (
            <button
              key={f}
              type="button"
              className={`term-filter-chip ${filter === f ? 'on' : ''}`}
              onClick={() => setFilter(f)}
            >
              {f === 'all' ? 'All' : f === 'agy' ? 'Agy' : f === 'claude' ? 'Claude' : 'Shell'}
              <span className="term-filter-count">{countsByType[f]}</span>
            </button>
          ))}
        </div>

        <div className="term-group-bar">
          <div className="term-group-pills">
            <button
              type="button"
              className={`term-filter-chip term-group-toggle ${groupMode === 'type' ? 'on' : ''}`}
              onClick={() => selectGroupMode('type')}
              aria-pressed={groupMode === 'type'}
            >
              ⊞ {copy.groupByTypeBtn}
            </button>
            <button
              type="button"
              className={`term-filter-chip term-group-toggle ${groupMode === 'repo' ? 'on' : ''}`}
              onClick={() => selectGroupMode('repo')}
              aria-pressed={groupMode === 'repo'}
            >
              📁 {copy.groupByRepoBtn}
            </button>
          </div>
          {exitedSessions.length > 0 && (
            <button
              type="button"
              className="ghost term-clear-exited"
              onClick={() => void handleClearExited()}
            >
              🧹 {copy.clearExitedBtn} ({exitedSessions.length})
            </button>
          )}
        </div>

        <div className="term-session-list">
          {filteredSessions.length === 0 ? (
            <div className="term-list-empty muted">
              {lang === 'pl' ? 'Brak otwartych sesji.' : 'No sessions yet.'}
            </div>
          ) : groupMode !== 'none' ? (
            groupedSessions.map((grp) => (
              <div key={grp.key} className="term-type-group">
                <div className="term-type-group-head" title={grp.sub}>
                  {grp.iconKind === 'repo' ? (
                    <span aria-hidden>📁</span>
                  ) : grp.iconKind === 'shell' ? (
                    <span aria-hidden>💻</span>
                  ) : (
                    <ProviderIcon provider={grp.iconKind} size={13} />
                  )}
                  <span className="term-type-group-title">{grp.label}</span>
                  <span className="term-type-group-cnt">{grp.items.length}</span>
                </div>
                <div className="term-type-group-items">{grp.items.map(renderSessionCard)}</div>
              </div>
            ))
          ) : (
            filteredSessions.map(renderSessionCard)
          )}
        </div>
      </aside>
      )}

      {/* Główny obszar terminali z graficznym przełącznikiem układu i drag-to-swap */}
      <main className="term-stage" ref={stageRef}>
        {err && <div className="banner error">{err}</div>}

        {/* Graficzny pasek przełączania układów: 1×1, 2×1, 1×2, 2×2, 3×1, 1×3 */}
        <div className="term-toolbar">
          <div className="term-layout-group" role="radiogroup" aria-label={copy.layoutLabel}>
            <button
              type="button"
              className="ghost term-side-toggle"
              onClick={toggleSidebar}
              title={copy.toggleSideTitle}
              aria-label={copy.toggleSideTitle}
            >
              {sidebarCollapsed ? '▶' : '◀'}
            </button>
            <span className="term-layout-label muted">{copy.layoutLabel}</span>
            {LAYOUTS.map((spec) => (
              <button
                key={spec.id}
                type="button"
                role="radio"
                aria-checked={layout === spec.id}
                className={`term-layout-btn ${layout === spec.id ? 'on' : ''}`}
                onClick={() => chooseLayout(spec.id)}
                title={`${spec.label} (${spec.cols}×${spec.rows})`}
              >
                <LayoutGridIcon cols={spec.cols} rows={spec.rows} />
                <span>{spec.label}</span>
              </button>
            ))}
          </div>
          {hasAnySession && layoutSpec.slots > 1 && (
            <span className="term-drag-tip muted">⋮⋮ {copy.dragHint}</span>
          )}
        </div>

        {!hasAnySession ? (
          <div className="term-empty-stage">
            <div className="term-empty-card">
              <div className="term-empty-icon">🖥️</div>
              <h3>{copy.emptyTitle}</h3>
              <p className="muted">{copy.emptyDesc}</p>

              {snap && (
                <div className="term-quick-repo">
                  <label htmlFor="quick-repo-sel">📁 {copy.repoLabel}:</label>
                  <select
                    id="quick-repo-sel"
                    value={quickCwd}
                    onChange={(e) => selectCwd(e.target.value)}
                  >
                    {repoChoices.map((r) => (
                      <option key={r.path} value={r.path}>
                        {r.name} {r.slug ? `(${r.slug})` : ''} — {r.path}
                      </option>
                    ))}
                    {!repoChoices.some((r) => r.path === snap.defaultCwd) && (
                      <option value={snap.defaultCwd}>{snap.defaultCwd}</option>
                    )}
                  </select>
                  <button
                    type="button"
                    className="ghost term-browse-btn"
                    disabled={pickingDir}
                    onClick={() => void browseSystemFolder()}
                  >
                    📂 {pickingDir ? copy.browsingBtn : copy.browseBtn}
                  </button>
                </div>
              )}

              <div className="term-quick-grid">
                <button
                  type="button"
                  className="term-quick-card agy"
                  disabled={creating}
                  onClick={() => void launchSession({ provider: 'agy', cwd: quickCwd, useTmux: false }, 0)}
                >
                  <ProviderIcon provider="agy" size={26} />
                  <strong>{copy.quickAgy}</strong>
                  <span className="muted">agy · full interactive TUI</span>
                </button>
                <button
                  type="button"
                  className="term-quick-card claude"
                  disabled={creating}
                  onClick={() => void launchSession({ provider: 'claude', cwd: quickCwd, useTmux: false }, 0)}
                >
                  <ProviderIcon provider="claude" size={26} />
                  <strong>{copy.quickClaude}</strong>
                  <span className="muted">claude · full interactive TUI</span>
                </button>
                <button
                  type="button"
                  className="term-quick-card shell"
                  disabled={creating}
                  onClick={() => void launchSession({ provider: 'shell', cwd: quickCwd, useTmux: false }, 0)}
                >
                  <span className="term-quick-emoji">💻</span>
                  <strong>{copy.quickShell}</strong>
                  <span className="muted">zsh / bash · git &amp; scripts</span>
                </button>
              </div>

              <button
                type="button"
                className="ghost"
                onClick={() => {
                  setCreateTargetSlot(0);
                  setCreateOpen(true);
                }}
              >
                ⚙️ {copy.newBtn} (custom prompt / model / --continue)
              </button>
            </div>
          </div>
        ) : (
          <div className={`term-panes-grid layout-${layout}`}>
            {visibleSlots.map((sid, slotIndex) => {
              const sess = sid ? sessionMap.get(sid) ?? null : null;
              if (sess) {
                return (
                  <TerminalPane
                    key={sess.id}
                    session={sess}
                    slotIndex={slotIndex}
                    nowMs={nowMs}
                    layoutCols={layoutSpec.cols}
                    layoutKey={`${layout}-${sidebarCollapsed ? 'wide' : 'side'}`}
                    focused={focusedSlot === slotIndex}
                    focusTick={focusTick}
                    canHideSlot={layoutSpec.slots > 1}
                    draggingFrom={dragging}
                    onFocus={() => setFocusedSlot(slotIndex)}
                    onDragStartPane={(fromSlot, s) =>
                      setDragging({ source: 'slot', sessionId: s.id, fromSlot, title: displayTerminalTitle(s) })
                    }
                    onDragEndPane={() => {
                      setDragging(null);
                      setDragOverEmptySlot(null);
                    }}
                    onDropOnPane={(targetIdx) => handleDropOnSlot(targetIdx)}
                    onKill={(id) => void handleKill(id)}
                    onRestart={(id) => void handleRestart(id)}
                    onPopOut={(id) => void handlePopOut(id)}
                    onRemove={(id) => void handleRemove(id)}
                    onClearSlot={(idx) => handleClearSlot(idx)}
                  />
                );
              }

              // Puste pole kafelka w siatce (np. 2×2 z 2 sesjami): cel upuszczenia + szybki start
              const isOver = dragOverEmptySlot === slotIndex && Boolean(dragging);
              return (
                <div
                  key={`empty-slot-${slotIndex}`}
                  className={`term-empty-slot ${focusedSlot === slotIndex ? 'focused' : ''} ${isOver ? 'is-drop-target' : ''}`}
                  onClick={() => setFocusedSlot(slotIndex)}
                  onDragOver={(e) => {
                    if (!dragging) return;
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'move';
                    if (dragOverEmptySlot !== slotIndex) setDragOverEmptySlot(slotIndex);
                  }}
                  onDragLeave={(e) => {
                    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                      setDragOverEmptySlot((cur) => (cur === slotIndex ? null : cur));
                    }
                  }}
                  onDrop={(e) => {
                    if (!dragging) return;
                    e.preventDefault();
                    handleDropOnSlot(slotIndex);
                  }}
                >
                  {isOver ? (
                    <div className="term-drop-card">
                      <strong>{copy.dropHere(slotIndex + 1)}</strong>
                      <span>{dragging?.title}</span>
                    </div>
                  ) : (
                    <>
                      <div className="term-empty-slot-head">
                        <strong>{copy.emptySlotTitle(slotIndex + 1)}</strong>
                        <span className="muted">{copy.emptySlotHint}</span>
                      </div>
                      <div className="term-empty-slot-btns">
                        <button
                          type="button"
                          className="term-quick-add-btn shell"
                          disabled={creating}
                          onClick={(e) => {
                            e.stopPropagation();
                            void launchSession({ provider: 'shell', cwd: quickCwd, useTmux: false }, slotIndex);
                          }}
                        >
                          💻 {copy.quickShellBtn}
                        </button>
                        <button
                          type="button"
                          className="term-quick-add-btn"
                          disabled={creating}
                          onClick={(e) => {
                            e.stopPropagation();
                            void launchSession({ provider: 'agy', cwd: quickCwd, useTmux: false }, slotIndex);
                          }}
                        >
                          <ProviderIcon provider="agy" size={13} /> + Agy
                        </button>
                        <button
                          type="button"
                          className="term-quick-add-btn"
                          disabled={creating}
                          onClick={(e) => {
                            e.stopPropagation();
                            void launchSession({ provider: 'claude', cwd: quickCwd, useTmux: false }, slotIndex);
                          }}
                        >
                          <ProviderIcon provider="claude" size={13} /> + Claude
                        </button>
                        <button
                          type="button"
                          className="ghost term-act-btn"
                          onClick={(e) => {
                            e.stopPropagation();
                            setCreateTargetSlot(slotIndex);
                            setCreateOpen(true);
                          }}
                        >
                          ⚙️ {copy.newBtn}
                        </button>
                      </div>
                    </>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </main>

      {/* Modal tworzenia nowej sesji AI / Shell */}
      {createOpen && (
        <div className="term-modal-backdrop" role="presentation" onClick={() => setCreateOpen(false)}>
          <form
            className="term-modal"
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => void handleSubmitCreate(e)}
          >
            <div className="term-modal-head">
              <h3>🖥️ {copy.modalTitle}</h3>
              <button type="button" className="ghost" onClick={() => setCreateOpen(false)}>
                ✕
              </button>
            </div>

            <div className="term-field">
              <label>{copy.providerLabel}</label>
              <div className="term-prov-picker">
                {(
                  [
                    ['agy', 'Antigravity CLI'],
                    ['claude', 'Claude CLI'],
                    ['shell', 'Local Shell'],
                  ] as [AiTerminalProvider, string][]
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    className={`term-prov-btn ${newProvider === id ? 'on' : ''}`}
                    onClick={() => {
                      setNewProvider(id);
                      setNewModel('');
                    }}
                  >
                    {id === 'shell' ? <span>💻</span> : <ProviderIcon provider={id} size={16} />}
                    <span>{label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="term-field">
              <label htmlFor="term-cwd-input">{copy.repoLabel}</label>
              {repoChoices.length > 0 && (
                <div className="term-repo-chips">
                  {repoChoices.slice(0, 8).map((r) => (
                    <button
                      key={r.path}
                      type="button"
                      className={`term-repo-chip ${newCwd === r.path ? 'on' : ''}`}
                      onClick={() => selectCwd(r.path)}
                    >
                      📁 {r.name}
                    </button>
                  ))}
                </div>
              )}
              <div className="term-cwd-input-row">
                <input
                  id="term-cwd-input"
                  type="text"
                  value={newCwd}
                  onChange={(e) => setNewCwd(e.target.value)}
                  onBlur={() => {
                    if (newCwd.trim()) setRecentCwds(saveLastCwd(newCwd));
                  }}
                  placeholder="~/workspace/my-repo"
                />
                <button
                  type="button"
                  className="ghost term-browse-btn"
                  disabled={pickingDir}
                  onClick={() => void browseSystemFolder()}
                >
                  📂 {pickingDir ? copy.browsingBtn : copy.browseBtn}
                </button>
              </div>
            </div>

            {newProvider === 'shell' ? (
              <div className="term-field">
                <label htmlFor="term-shell-title-input">{copy.titleLabel}</label>
                <input
                  id="term-shell-title-input"
                  type="text"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="e.g. Dev server / git shell"
                />
              </div>
            ) : (
              <>
                <div className="term-field-row">
                  <div className="term-field">
                    <label htmlFor="term-model-sel">{copy.modelLabel}</label>
                    <select id="term-model-sel" value={newModel} onChange={(e) => setNewModel(e.target.value)}>
                      <option value="">{copy.defaultModel}</option>
                      {activeProviderModels
                        .filter((m) => m.id)
                        .map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.label} ({m.id})
                          </option>
                        ))}
                    </select>
                  </div>

                  <div className="term-field">
                    <label htmlFor="term-title-input">{copy.titleLabel}</label>
                    <input
                      id="term-title-input"
                      type="text"
                      value={newTitle}
                      onChange={(e) => setNewTitle(e.target.value)}
                      placeholder="e.g. Fix auth PR #418"
                    />
                  </div>
                </div>

                <div className="term-field">
                  <label htmlFor="term-prompt-ta">{copy.promptLabel}</label>
                  <textarea
                    id="term-prompt-ta"
                    rows={3}
                    value={newPrompt}
                    onChange={(e) => setNewPrompt(e.target.value)}
                    placeholder={copy.promptPh}
                  />
                </div>

                <label className="check">
                  <input
                    type="checkbox"
                    checked={continueLast}
                    onChange={(e) => setContinueLast(e.target.checked)}
                  />
                  <span>{copy.continueLabel}</span>
                </label>
              </>
            )}

            {snap?.tmuxAvailable && (
              <label className="check">
                <input type="checkbox" checked={useTmux} onChange={(e) => setUseTmux(e.target.checked)} />
                <span>{copy.tmuxLabel}</span>
              </label>
            )}

            <div className="term-modal-foot">
              <button type="button" className="ghost" onClick={() => setCreateOpen(false)}>
                {copy.cancel}
              </button>
              <button type="submit" className="cta" disabled={creating}>
                🚀 {creating ? 'Launching…' : copy.launchBtn}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
