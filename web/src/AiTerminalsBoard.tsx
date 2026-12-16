import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AiProviderInfo,
  AiTerminalProvider,
  AiTerminalSession,
  AiTerminalsSnapshot,
  CreateAiTerminalRequest,
  HistoricalAiSession,
} from '@dr/shared';
import { api, IS_DEMO, subscribeTerminals } from './api';
import { toast } from './fx';
import { ProviderIcon } from './icons';
import { useLang } from './i18n';
import {
  contextSeverity,
  displayCompactTitle,
  displayTerminalTitle,
  formatCompactTokens,
  formatSessionCost,
  formatTerminalUptime,
  TerminalPane,
} from './TerminalPane';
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
const LS_LIST_MODE = 'dr.terminals.listMode';
const LS_HISTORY_DAYS = 'dr.terminals.historyDays';
const LS_ATTENTION_FX = 'dr.terminals.attentionFx';
const LS_COLLAPSED_GROUPS = 'dr.terminals.collapsedGroups';
const LS_SESSION_ORDER = 'dr.terminals.sessionOrder';

type GroupMode = 'none' | 'type' | 'repo';
type SidebarTab = 'active' | 'history';
type ListMode = 'list' | 'wheel';

function formatRelativeTime(iso: string, lang: string, nowMs: number): string {
  const ts = new Date(iso).getTime();
  if (!Number.isFinite(ts)) return '';
  const diffSec = Math.max(0, Math.floor((nowMs - ts) / 1000));
  if (diffSec < 60) return lang === 'pl' ? 'teraz' : lang === 'es' ? 'ahora' : 'just now';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return lang === 'pl' ? `${mins}m temu` : lang === 'es' ? `hace ${mins}m` : `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return lang === 'pl' ? `${hrs}h temu` : lang === 'es' ? `hace ${hrs}h` : `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days === 1) return lang === 'pl' ? 'wczoraj' : lang === 'es' ? 'ayer' : 'yesterday';
  return lang === 'pl' ? `${days}d temu` : lang === 'es' ? `hace ${days}d` : `${days}d ago`;
}

function shortModelLabel(model?: string): string | null {
  if (!model?.trim()) return null;
  return model
    .replace(/^claude-/i, '')
    .replace(/^gemini-/i, 'g-')
    .replace(/-medium$/i, ' M')
    .replace(/-high$/i, ' H')
    .replace(/-low$/i, ' L')
    .replace(/-xhigh$/i, ' XH');
}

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
  source: 'slot' | 'sidebar' | 'history';
  sessionId: string;
  fromSlot?: number;
  title: string;
  historySession?: HistoricalAiSession;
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
  const [dragOverCard, setDragOverCard] = useState<{ id: string; pos: 'before' | 'after' } | null>(null);
  const [sessionOrder, setSessionOrder] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(LS_SESSION_ORDER);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed.filter((x): x is string => typeof x === 'string');
      }
    } catch {
      /* ignore */
    }
    return [];
  });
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
  const [sidebarTab, setSidebarTab] = useState<SidebarTab>('active');
  const [listMode, setListMode] = useState<ListMode>(() => {
    try {
      const saved = localStorage.getItem(LS_LIST_MODE);
      if (saved === 'wheel' || saved === 'list') return saved;
    } catch {
      /* ignore */
    }
    return 'list';
  });
  const [historySessions, setHistorySessions] = useState<HistoricalAiSession[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyQuery, setHistoryQuery] = useState('');
  const [historySearchOpen, setHistorySearchOpen] = useState(false);
  const [historyFilter, setHistoryFilter] = useState<'all' | 'agy' | 'claude'>('all');
  const [historyDays, setHistoryDays] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem(LS_HISTORY_DAYS));
      if (Number.isFinite(saved) && saved >= 0 && saved <= 3650) return Math.round(saved);
    } catch {
      /* ignore */
    }
    return 7;
  });
  const [customDaysInput, setCustomDaysInput] = useState('');
  const [attentionFx, setAttentionFx] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(LS_ATTENTION_FX);
      return saved === null ? true : saved === '1';
    } catch {
      return true;
    }
  });
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>(() => {
    try {
      const raw = localStorage.getItem(LS_COLLAPSED_GROUPS);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') return parsed as Record<string, boolean>;
      }
    } catch {
      /* ignore */
    }
    return {};
  });
  const [openDropdown, setOpenDropdown] = useState<'filter' | 'group' | 'days' | null>(null);

  const toggleGroupCollapsed = (groupKey: string) => {
    setCollapsedGroups((cur) => {
      const next = { ...cur, [groupKey]: !cur[groupKey] };
      try {
        localStorage.setItem(LS_COLLAPSED_GROUPS, JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
  };

  const toggleAttentionFx = () => {
    setAttentionFx((cur) => {
      const next = !cur;
      try {
        localStorage.setItem(LS_ATTENTION_FX, next ? '1' : '0');
      } catch {
        /* ignore */
      }
      return next;
    });
  };
  const controlsRowRef = useRef<HTMLDivElement>(null);
  const sessionListRef = useRef<HTMLDivElement>(null);
  const wheelPointerYRef = useRef<number | null>(null);
  const wheelRafRef = useRef<number | null>(null);
  const [createOpen, setCreateOpen] = useState(false);

  useEffect(() => {
    if (!openDropdown) return;
    const onDown = (e: MouseEvent) => {
      if (!controlsRowRef.current?.contains(e.target as Node)) {
        setOpenDropdown(null);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenDropdown(null);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [openDropdown]);

  const selectListMode = (mode: ListMode) => {
    setListMode(mode);
    try {
      localStorage.setItem(LS_LIST_MODE, mode);
    } catch {
      /* ignore */
    }
  };

  // Płynne przewijanie „Kołowrotek / Karuzela” — każda pozycja kursora Y w obrębie listy płynnie mapuje się na scroll (lerp)
  useEffect(() => {
    if (listMode !== 'wheel') {
      wheelPointerYRef.current = null;
      if (wheelRafRef.current !== null) {
        cancelAnimationFrame(wheelRafRef.current);
        wheelRafRef.current = null;
      }
      return;
    }

    let running = true;
    const step = () => {
      if (!running) return;
      const el = sessionListRef.current;
      const normY = wheelPointerYRef.current;
      if (el && normY !== null) {
        const maxScroll = el.scrollHeight - el.clientHeight;
        if (maxScroll > 2) {
          const t = Math.max(0, Math.min(1, (normY - 0.06) / 0.88));
          const target = t * maxScroll;
          const diff = target - el.scrollTop;
          if (Math.abs(diff) > 0.35) {
            el.scrollTop += diff * 0.14;
          }
        }
      }
      wheelRafRef.current = requestAnimationFrame(step);
    };
    wheelRafRef.current = requestAnimationFrame(step);

    return () => {
      running = false;
      if (wheelRafRef.current !== null) {
        cancelAnimationFrame(wheelRafRef.current);
        wheelRafRef.current = null;
      }
    };
  }, [listMode]);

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

  const refreshHistory = useCallback(
    (daysOverride?: number) => {
      const d = daysOverride !== undefined ? daysOverride : historyDays;
      setHistoryLoading(true);
      api
        .terminalHistory(d, 80)
        .then((res) => setHistorySessions(res.sessions))
        .catch(() => undefined)
        .finally(() => setHistoryLoading(false));
    },
    [historyDays],
  );

  const selectHistoryDays = (days: number) => {
    const clean = Math.max(0, Math.min(3650, Math.round(days)));
    setHistoryDays(clean);
    try {
      localStorage.setItem(LS_HISTORY_DAYS, String(clean));
    } catch {
      /* ignore */
    }
    setOpenDropdown(null);
    refreshHistory(clean);
  };

  useEffect(() => {
    refresh();
    refreshHistory();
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
  }, [refresh, refreshHistory]);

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

  const sessions = useMemo(() => {
    const raw = snap?.sessions ?? [];
    if (sessionOrder.length === 0) return raw;
    const rank = new Map(sessionOrder.map((id, idx) => [id, idx]));
    return [...raw].sort((a, b) => {
      const ra = rank.get(a.id);
      const rb = rank.get(b.id);
      if (ra !== undefined && rb !== undefined) return ra - rb;
      if (ra !== undefined) return 1; // nowe sesje pojawiają się na górze
      if (rb !== undefined) return -1;
      return b.createdAt.localeCompare(a.createdAt);
    });
  }, [snap?.sessions, sessionOrder]);

  const reorderSession = (draggedId: string, targetId: string, pos: 'before' | 'after') => {
    if (draggedId === targetId) return;
    const currentIds = sessions.map((s) => s.id);
    const without = currentIds.filter((id) => id !== draggedId);
    const targetIdx = without.indexOf(targetId);
    if (targetIdx < 0) return;
    const insertIdx = pos === 'before' ? targetIdx : targetIdx + 1;
    without.splice(insertIdx, 0, draggedId);
    setSessionOrder(without);
    try {
      localStorage.setItem(LS_SESSION_ORDER, JSON.stringify(without));
    } catch {
      /* ignore */
    }
  };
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

  const filteredHistory = useMemo(() => {
    const q = historyQuery.trim().toLowerCase();
    return historySessions.filter((h) => {
      if (historyFilter !== 'all' && h.provider !== historyFilter) return false;
      if (!q) return true;
      return (
        h.title.toLowerCase().includes(q) ||
        h.repoName.toLowerCase().includes(q) ||
        h.cwd.toLowerCase().includes(q) ||
        (h.model ?? '').toLowerCase().includes(q)
      );
    });
  }, [historySessions, historyFilter, historyQuery]);

  const groupedHistory = useMemo(() => {
    if (groupMode === 'type') {
      const order: ('agy' | 'claude')[] = ['agy', 'claude'];
      return order
        .map((prov) => ({
          key: prov,
          iconKind: prov as 'agy' | 'claude' | 'repo',
          label: prov === 'agy' ? 'Antigravity CLI' : 'Claude CLI',
          sub: undefined as string | undefined,
          items: filteredHistory.filter((h) => h.provider === prov),
        }))
        .filter((g) => g.items.length > 0);
    }
    if (groupMode === 'repo') {
      const byRepo = new Map<string, { label: string; cwd: string; items: HistoricalAiSession[] }>();
      for (const h of filteredHistory) {
        const key = h.cwd;
        const label = h.repoName || h.cwd.split('/').pop() || h.cwd;
        const cur = byRepo.get(key) ?? { label, cwd: h.cwd, items: [] };
        cur.items.push(h);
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
  }, [filteredHistory, groupMode]);

  const resumeHistoricalSession = async (h: HistoricalAiSession, targetSlot?: number | null) => {
    await launchSession(
      {
        provider: h.provider,
        cwd: h.cwd,
        title: h.title,
        resumeSessionId: h.id,
        useTmux: false,
      },
      targetSlot,
    );
    setSidebarTab('active');
  };

  const handleCompact = async (id: string) => {
    try {
      const res = await api.compactTerminal(id);
      if (res.ok) {
        toast(
          lang === 'pl'
            ? '⚡ Wysłano /compact do terminala AI'
            : lang === 'es'
              ? '⚡ Enviado /compact al terminal IA'
              : '⚡ Sent /compact to AI terminal',
          'ok',
        );
      }
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), 'warn');
    }
  };

  const handleDropOnSlot = (targetSlotIndex: number) => {
    if (!dragging) return;
    const payload = dragging;
    setDragging(null);
    setDragOverEmptySlot(null);

    if (payload.source === 'history' && payload.historySession) {
      void resumeHistoricalSession(payload.historySession, targetSlotIndex);
      return;
    }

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
          title: 'Terminals',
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
          tabActive: 'Aktywne',
          tabHistory: 'Historia',
          modeListTip: 'Klasyczna lista z suwakiem',
          modeWheelTip: 'Kołowrotek: płynne przewijanie ruchem kursora i rozwijanie kafelka pod myszką',
          historySearchPh: 'Szukaj po temacie lub repo…',
          historyEmpty: 'Brak zapisanych sesji Claude / Agy.',
          resumeBtn: 'Wznów',
          resumeTip: 'Wznów sesję (kliknij lub przeciągnij na slot)',
          recentHistoryLabel: 'Ostatnie sesje do wznowienia:',
          compactBtn: '/compact',
        }
      : lang === 'es'
        ? {
            title: 'Terminals',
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
            tabActive: 'Activas',
            tabHistory: 'Historial',
            modeListTip: 'Lista clásica con barra de desplazamiento',
            modeWheelTip: 'Rueda dinámica: desplazamiento suave con el cursor y expansión al pasar',
            historySearchPh: 'Buscar por título o repo…',
            historyEmpty: 'No hay sesiones guardadas de Claude / Agy.',
            resumeBtn: 'Reanudar',
            resumeTip: 'Reanudar sesión (clic o arrastra a un espacio)',
            recentHistoryLabel: 'Sesiones recientes para reanudar:',
            compactBtn: '/compact',
          }
        : {
            title: 'Terminals',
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
            tabActive: 'Active',
            tabHistory: 'History',
            modeListTip: 'Classic scrollable list',
            modeWheelTip: 'Wheel mode: cursor-guided smooth scroll & hover-expand focus',
            historySearchPh: 'Filter by topic or repo…',
            historyEmpty: 'No recent Claude / Agy sessions found.',
            resumeBtn: 'Resume',
            resumeTip: 'Resume session (click or drag onto any pane)',
            recentHistoryLabel: 'Resume recent AI session:',
            compactBtn: '/compact',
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
    const compactLabel = displayCompactTitle(s);
    const fullLabel = displayTerminalTitle(s);
    const repoName = s.cwd.split('/').pop() || s.cwd;
    const isAi = s.provider === 'claude' || s.provider === 'agy';
    const ctxPct = isAi ? Math.min(100, Math.max(0, s.contextPercent ?? 0)) : null;
    const ctxLim = isAi ? s.contextLimit ?? (s.provider === 'agy' ? 1_000_000 : 200_000) : null;
    const ctxUsed = isAi ? s.contextUsed ?? 0 : null;
    const ctxSev = ctxPct !== null ? contextSeverity(ctxPct) : 'ok';
    const modelShort = shortModelLabel(s.model);
    const labelTip = s.sessionName && s.sessionName !== s.title ? `${s.sessionName} · ${s.title}` : s.title;
    const isNeedsAttention = Boolean(
      attentionFx && isAi && s.status !== 'exited' && s.awaitingInput,
    );
    const attentionKind = s.awaitingKind === 'permission' ? 'permission' : 'prompt';

    const isDraggingThis = dragging?.source === 'sidebar' && dragging.sessionId === s.id;
    const dropPos = dragOverCard?.id === s.id ? dragOverCard.pos : null;

    return (
      <div
        key={s.id}
        data-provider={s.provider}
        draggable
        onDragStart={(e) => {
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('text/plain', s.id);
          setDragging({ source: 'sidebar', sessionId: s.id, title: fullLabel });
        }}
        onDragOver={(e) => {
          if (dragging?.source !== 'sidebar' || dragging.sessionId === s.id) return;
          e.preventDefault();
          e.dataTransfer.dropEffect = 'move';
          const rect = e.currentTarget.getBoundingClientRect();
          const pos: 'before' | 'after' = e.clientY - rect.top < rect.height / 2 ? 'before' : 'after';
          if (dragOverCard?.id !== s.id || dragOverCard.pos !== pos) {
            setDragOverCard({ id: s.id, pos });
          }
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
            setDragOverCard((cur) => (cur?.id === s.id ? null : cur));
          }
        }}
        onDrop={(e) => {
          if (dragging?.source !== 'sidebar' || dragging.sessionId === s.id) return;
          e.preventDefault();
          e.stopPropagation();
          const rect = e.currentTarget.getBoundingClientRect();
          const pos: 'before' | 'after' = e.clientY - rect.top < rect.height / 2 ? 'before' : 'after';
          reorderSession(dragging.sessionId, s.id, pos);
          setDragging(null);
          setDragOverCard(null);
        }}
        onDragEnd={() => {
          setDragging(null);
          setDragOverEmptySlot(null);
          setDragOverCard(null);
        }}
        className={`term-session-item compact-card state-${s.status} ${isAi ? 'is-ai' : 'is-shell'} ${assignedSlot === 0 ? 'active-primary' : assignedSlot > 0 ? 'active-secondary' : ''} ${ctxSev === 'crit' ? 'ctx-crit' : ''} ${isNeedsAttention ? `needs-attention attention-${attentionKind}` : ''} ${isDraggingThis ? 'is-reordering' : ''} ${dropPos === 'before' ? 'drop-before' : dropPos === 'after' ? 'drop-after' : ''}`}
        onClick={() => placeSessionInSlot(s.id)}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter') placeSessionInSlot(s.id);
        }}
      >
        {/* Wiersz 1 (zawsze widoczny): pasek koloru providera + status + ikona + zwięzła nazwa + % kontekstu + slot */}
        <div className="term-item-top">
          <span className={`term-dot ${s.status}`} />
          {s.provider === 'shell' ? (
            <span className="term-item-emoji" aria-hidden>
              💻
            </span>
          ) : (
            <ProviderIcon provider={s.provider} size={13} />
          )}
          <strong className="term-item-title" title={labelTip}>
            {compactLabel}
          </strong>
          {isAi && s.status === 'running' && (
            <span
              className="term-ai-state working"
              title={lang === 'pl' ? 'AI aktywnie pracuje…' : lang === 'es' ? 'IA trabajando…' : 'AI is working…'}
            >
              <span className="term-work-dots" aria-hidden>
                <i />
                <i />
                <i />
              </span>
              <span>{lang === 'pl' ? 'Pracuje' : lang === 'es' ? 'Activo' : 'Busy'}</span>
            </span>
          )}
          {isAi && s.status === 'idle' && (
            <span
              className={`term-ai-state ${s.awaitingKind === 'permission' ? 'confirm' : 'ready'}`}
              title={
                s.awaitingKind === 'permission'
                  ? lang === 'pl'
                    ? 'AI czeka na potwierdzenie'
                    : 'AI awaiting confirmation'
                  : lang === 'pl'
                    ? 'Gotowy — możesz wpisać polecenie'
                    : lang === 'es'
                      ? 'Listo — esperando input'
                      : 'Ready — awaiting your input'
              }
            >
              {s.awaitingKind === 'permission'
                ? lang === 'pl'
                  ? '🔐 Zgoda'
                  : '🔐 Confirm'
                : lang === 'pl'
                  ? '❯ Input'
                  : '❯ Input'}
            </span>
          )}
          {s.status === 'exited' && (
            <span className="term-ai-state exited" title={`Exited (${s.exitCode ?? 0})`}>
              Off
            </span>
          )}
          {ctxPct !== null && (
            <span
              className={`term-item-ctx-badge ${ctxSev}`}
              title={`${formatCompactTokens(ctxUsed ?? 0)} / ${formatCompactTokens(ctxLim ?? 200_000)} (${ctxPct}%)`}
            >
              {ctxPct}%
            </span>
          )}
          {assignedSlot >= 0 && <span className="term-slot-badge">#{assignedSlot + 1}</span>}
        </div>

        {/* Dynamicznie rozwijana sekcja szczegółów po najechaniu kursorem (hover / focus-within) */}
        <div className="term-item-expand">
          <div className="term-item-expand-inner">
            <div className="term-item-sub muted">
              {compactLabel.toLowerCase() !== repoName.toLowerCase() && <span title={s.cwd}>📁 {repoName}</span>}
              {modelShort && <span className="term-item-model">{modelShort}</span>}
              <span className="term-item-metric">⏱ {formatTerminalUptime(s.createdAt, s.endedAt, nowMs)}</span>
              {isAi && (
                <span className={`term-item-metric cost ${s.costSource === 'exact' ? 'exact' : ''}`}>
                  💰 {formatSessionCost(s.costUsd, s.costSource)}
                </span>
              )}
              {s.prRef && <span className="term-item-pr">{s.prRef}</span>}
            </div>

            <div className="term-item-expand-foot">
              {isAi && ctxLim !== null && ctxUsed !== null && (
                <span className={`term-item-ctx-detail ${ctxSev}`}>
                  🧠 {s.contextSource === 'exact' ? '' : '~'}
                  {formatCompactTokens(ctxUsed)}/{formatCompactTokens(ctxLim)}
                  {s.compactedCount ? ` · ⚡×${s.compactedCount}` : ''}
                </span>
              )}
              <div className="term-item-quick-acts">
                {assignedSlot < 0 && sessions.length > 1 && (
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
            </div>
          </div>
        </div>

        {/* Ultracienki pasek postępu okna kontekstowego na dolnej krawędzi kafelka */}
        {ctxPct !== null && (
          <div className="term-card-ctx-track" aria-hidden>
            <div className={`term-card-ctx-fill ${ctxSev}`} style={{ width: `${Math.max(3, ctxPct)}%` }} />
          </div>
        )}
      </div>
    );
  };

  const renderHistoryCard = (h: HistoricalAiSession) => {
    const relTime = formatRelativeTime(h.updatedAt, lang, nowMs);
    const ctxPct =
      h.contextUsed && h.contextLimit ? Math.min(100, Math.round((h.contextUsed / h.contextLimit) * 100)) : null;
    const ctxSev = ctxPct !== null ? contextSeverity(ctxPct) : 'ok';
    const modelShort = shortModelLabel(h.model);

    return (
      <div
        key={`${h.provider}:${h.id}`}
        data-provider={h.provider}
        draggable
        onDragStart={(e) => {
          e.dataTransfer.effectAllowed = 'copyMove';
          e.dataTransfer.setData('text/plain', h.id);
          setDragging({ source: 'history', sessionId: h.id, title: h.title, historySession: h });
        }}
        onDragEnd={() => {
          setDragging(null);
          setDragOverEmptySlot(null);
        }}
        className="term-session-item compact-card history-card"
        title={copy.resumeTip}
        onClick={() => void resumeHistoricalSession(h)}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter') void resumeHistoricalSession(h);
        }}
      >
        <div className="term-hist-head">
          <span className="term-hist-icon">
            <ProviderIcon provider={h.provider} size={13} />
          </span>
          <strong className="term-hist-title" title={h.title}>
            {h.title}
          </strong>
        </div>

        <div className="term-hist-meta-row muted">
          <span className="term-hist-repo" title={h.cwd}>
            📁 {h.repoName}
          </span>
          <span className="term-hist-time">{relTime}</span>
          {ctxPct !== null && <span className={`term-item-ctx-badge ${ctxSev}`}>{ctxPct}%</span>}
        </div>

        <div className="term-item-expand">
          <div className="term-item-expand-inner">
            <div className="term-item-sub muted">
              {modelShort && <span className="term-item-model">{modelShort}</span>}
              {h.messageCount && <span>💬 {h.messageCount}</span>}
              {ctxPct !== null && h.contextUsed && h.contextLimit && (
                <span className={`term-item-ctx-detail ${ctxSev}`}>
                  🧠 {formatCompactTokens(h.contextUsed)}/{formatCompactTokens(h.contextLimit)}
                </span>
              )}
            </div>
            <div className="term-item-expand-foot">
              <span className="muted term-hist-id">{h.id.slice(0, 8)}</span>
              <button
                type="button"
                className="term-resume-btn"
                disabled={creating}
                onClick={(e) => {
                  e.stopPropagation();
                  void resumeHistoricalSession(h);
                }}
              >
                ▶ {copy.resumeBtn}
              </button>
            </div>
          </div>
        </div>

        {ctxPct !== null && (
          <div className="term-card-ctx-track" aria-hidden>
            <div className={`term-card-ctx-fill ${ctxSev}`} style={{ width: `${Math.max(3, ctxPct)}%` }} />
          </div>
        )}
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

        {/* Przełącznik zakładek: Aktywne terminale | Historia sesji AI + przełącznik trybu listy (Lista / Kołowrotek) */}
        <div className="term-side-tabs-row">
          <div className="term-side-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={sidebarTab === 'active'}
              className={`term-side-tab ${sidebarTab === 'active' ? 'on' : ''}`}
              onClick={() => setSidebarTab('active')}
            >
              ⚡ {copy.tabActive}
              <span className="term-filter-count">{sessions.length}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={sidebarTab === 'history'}
              className={`term-side-tab ${sidebarTab === 'history' ? 'on' : ''}`}
              onClick={() => {
                setSidebarTab('history');
                refreshHistory();
              }}
            >
              🕘 {copy.tabHistory}
              <span className="term-filter-count">{historySessions.length}</span>
            </button>
          </div>

          <div className="term-mode-switch" role="group" aria-label="List scroll mode">
            <button
              type="button"
              className={`term-mode-btn ${listMode === 'list' ? 'on' : ''}`}
              title={copy.modeListTip}
              aria-pressed={listMode === 'list'}
              onClick={() => selectListMode('list')}
            >
              ≡
            </button>
            <button
              type="button"
              className={`term-mode-btn ${listMode === 'wheel' ? 'on' : ''}`}
              title={copy.modeWheelTip}
              aria-pressed={listMode === 'wheel'}
              onClick={() => selectListMode('wheel')}
            >
              🎡
            </button>
          </div>
        </div>

        {/* Jedna zwarta linia z rozwijanym menu Filtrów i Grup zaraz pod Active / History */}
        <div className="term-controls-row" ref={controlsRowRef}>
          {/* Dropdown: Filtr providera */}
          <div className="term-dropdown-wrap">
            {(() => {
              const curFilter = sidebarTab === 'active' ? filter : historyFilter;
              const filterLabel =
                curFilter === 'all'
                  ? 'All'
                  : curFilter === 'agy'
                    ? 'Agy'
                    : curFilter === 'claude'
                      ? 'Claude'
                      : 'Shell';
              const filterCount =
                sidebarTab === 'active'
                  ? countsByType[filter]
                  : historyFilter === 'all'
                    ? historySessions.length
                    : historySessions.filter((h) => h.provider === historyFilter).length;
              return (
                <>
                  <button
                    type="button"
                    className={`term-dropdown-btn ${curFilter !== 'all' || openDropdown === 'filter' ? 'on' : ''}`}
                    aria-expanded={openDropdown === 'filter'}
                    onClick={() => setOpenDropdown((cur) => (cur === 'filter' ? null : 'filter'))}
                  >
                    <span>▽ {filterLabel}</span>
                    <span className="term-filter-count">{filterCount}</span>
                    <span className="term-dropdown-caret">▾</span>
                  </button>
                  {openDropdown === 'filter' && (
                    <div className="term-dropdown-menu" role="menu">
                      {(sidebarTab === 'active'
                        ? (['all', 'agy', 'claude', 'shell'] as const)
                        : (['all', 'agy', 'claude'] as const)
                      ).map((f) => {
                        const isSelected = curFilter === f;
                        const cnt =
                          sidebarTab === 'active'
                            ? countsByType[f]
                            : f === 'all'
                              ? historySessions.length
                              : historySessions.filter((h) => h.provider === f).length;
                        return (
                          <button
                            key={f}
                            type="button"
                            role="menuitemradio"
                            aria-checked={isSelected}
                            className={`term-dropdown-item ${isSelected ? 'on' : ''}`}
                            onClick={() => {
                              if (sidebarTab === 'active') setFilter(f);
                              else setHistoryFilter(f as 'all' | 'agy' | 'claude');
                              setOpenDropdown(null);
                            }}
                          >
                            <span className="term-dropdown-item-left">
                              {f === 'agy' || f === 'claude' ? (
                                <ProviderIcon provider={f} size={12} />
                              ) : f === 'shell' ? (
                                <span aria-hidden>💻</span>
                              ) : (
                                <span aria-hidden>✦</span>
                              )}
                              <span>
                                {f === 'all'
                                  ? 'All'
                                  : f === 'agy'
                                    ? 'Antigravity'
                                    : f === 'claude'
                                      ? 'Claude'
                                      : 'Shell'}
                              </span>
                            </span>
                            <span className="term-filter-count">{cnt}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </>
              );
            })()}
          </div>

          {/* Dropdown: Grupowanie */}
          <div className="term-dropdown-wrap">
            <button
              type="button"
              className={`term-dropdown-btn ${groupMode !== 'none' || openDropdown === 'group' ? 'on' : ''}`}
              aria-expanded={openDropdown === 'group'}
              onClick={() => setOpenDropdown((cur) => (cur === 'group' ? null : 'group'))}
            >
              <span>
                {groupMode === 'repo'
                  ? `📁 ${copy.groupByRepoBtn}`
                  : groupMode === 'type'
                    ? `⊞ ${copy.groupByTypeBtn}`
                    : lang === 'pl'
                      ? '⊞ Grupy'
                      : lang === 'es'
                        ? '⊞ Grupos'
                        : '⊞ Group'}
              </span>
              <span className="term-dropdown-caret">▾</span>
            </button>
            {openDropdown === 'group' && (
              <div className="term-dropdown-menu" role="menu">
                {(
                  [
                    {
                      id: 'none' as const,
                      icon: '≡',
                      label: lang === 'pl' ? 'Brak grupowania' : lang === 'es' ? 'Sin agrupar' : 'No grouping',
                    },
                    { id: 'repo' as const, icon: '📁', label: copy.groupByRepoBtn },
                    { id: 'type' as const, icon: '⊞', label: copy.groupByTypeBtn },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    role="menuitemradio"
                    aria-checked={groupMode === opt.id}
                    className={`term-dropdown-item ${groupMode === opt.id ? 'on' : ''}`}
                    onClick={() => {
                      setGroupMode(opt.id);
                      try {
                        localStorage.setItem(LS_GROUP_MODE, opt.id);
                      } catch {
                        /* ignore */
                      }
                      setOpenDropdown(null);
                    }}
                  >
                    <span className="term-dropdown-item-left">
                      <span aria-hidden>{opt.icon}</span>
                      <span>{opt.label}</span>
                    </span>
                    {groupMode === opt.id && <span className="term-dropdown-check">✓</span>}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Dropdown: Zakres czasu (dni wstecz) w Historii */}
          {sidebarTab === 'history' && (
            <div className="term-dropdown-wrap">
              <button
                type="button"
                className={`term-dropdown-btn ${openDropdown === 'days' ? 'on' : ''}`}
                aria-expanded={openDropdown === 'days'}
                title={
                  lang === 'pl'
                    ? 'Zakres czasu historii (ile dni wstecz)'
                    : lang === 'es'
                      ? 'Rango de tiempo del historial (días)'
                      : 'History time window (days back)'
                }
                onClick={() => {
                  setCustomDaysInput(historyDays > 0 ? String(historyDays) : '');
                  setOpenDropdown((cur) => (cur === 'days' ? null : 'days'));
                }}
              >
                <span>📅 {historyDays === 0 ? '∞' : `${historyDays}d`}</span>
                <span className="term-dropdown-caret">▾</span>
              </button>
              {openDropdown === 'days' && (
                <div className="term-dropdown-menu term-days-menu" role="menu">
                  {(
                    [
                      { d: 1, label: lang === 'pl' ? 'Ostatnie 24h (1d)' : lang === 'es' ? 'Últimas 24h (1d)' : 'Last 24h (1d)' },
                      { d: 3, label: lang === 'pl' ? 'Ostatnie 3 dni' : lang === 'es' ? 'Últimos 3 días' : 'Last 3 days' },
                      { d: 7, label: lang === 'pl' ? 'Ostatnie 7 dni' : lang === 'es' ? 'Últimos 7 días' : 'Last 7 days' },
                      { d: 14, label: lang === 'pl' ? 'Ostatnie 14 dni' : lang === 'es' ? 'Últimos 14 días' : 'Last 14 days' },
                      { d: 30, label: lang === 'pl' ? 'Ostatnie 30 dni' : lang === 'es' ? 'Últimos 30 días' : 'Last 30 days' },
                      { d: 0, label: lang === 'pl' ? 'Cała historia (∞)' : lang === 'es' ? 'Todo el historial (∞)' : 'All time (∞)' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.d}
                      type="button"
                      role="menuitemradio"
                      aria-checked={historyDays === opt.d}
                      className={`term-dropdown-item ${historyDays === opt.d ? 'on' : ''}`}
                      onClick={() => selectHistoryDays(opt.d)}
                    >
                      <span>{opt.label}</span>
                      {historyDays === opt.d && <span className="term-dropdown-check">✓</span>}
                    </button>
                  ))}
                  <form
                    className="term-days-custom"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const parsed = Number(customDaysInput);
                      if (Number.isFinite(parsed) && parsed >= 1) {
                        selectHistoryDays(parsed);
                      }
                    }}
                  >
                    <input
                      type="number"
                      min={1}
                      max={3650}
                      value={customDaysInput}
                      onChange={(e) => setCustomDaysInput(e.target.value)}
                      placeholder={lang === 'pl' ? 'Inna liczba dni…' : 'Custom days…'}
                    />
                    <button type="submit" className="term-days-apply">
                      OK
                    </button>
                  </form>
                </div>
              )}
            </div>
          )}

          {/* Prawa strona paska: akcje kontekstowe (Czyszczenie zakończonych w Active / Szukaj + Odśwież w History) */}
          <div className="term-controls-right">
            {sidebarTab === 'active' ? (
              exitedSessions.length > 0 && (
                <button
                  type="button"
                  className="ghost term-ctrl-icon-btn"
                  title={`${copy.clearExitedBtn} (${exitedSessions.length})`}
                  onClick={() => void handleClearExited()}
                >
                  🧹{exitedSessions.length}
                </button>
              )
            ) : (
              <>
                <button
                  type="button"
                  className={`ghost term-ctrl-icon-btn ${historySearchOpen || historyQuery ? 'on' : ''}`}
                  title={copy.historySearchPh}
                  onClick={() => setHistorySearchOpen((cur) => !cur)}
                >
                  🔍
                </button>
                <button
                  type="button"
                  className="ghost term-ctrl-icon-btn"
                  disabled={historyLoading}
                  onClick={() => refreshHistory()}
                  title={lang === 'pl' ? 'Odśwież historię sesji' : 'Refresh session history'}
                >
                  {historyLoading ? '…' : '↻'}
                </button>
              </>
            )}
          </div>
        </div>

        {sidebarTab === 'history' && (historySearchOpen || historyQuery.length > 0) && (
          <div className="term-history-search-row">
            <input
              type="search"
              autoFocus
              className="term-history-search"
              value={historyQuery}
              onChange={(e) => setHistoryQuery(e.target.value)}
              placeholder={copy.historySearchPh}
            />
          </div>
        )}

        <div
          ref={sessionListRef}
          className={`term-session-list ${listMode === 'wheel' ? 'wheel-mode' : ''}`}
          onMouseMove={(e) => {
            if (listMode !== 'wheel') return;
            const rect = e.currentTarget.getBoundingClientRect();
            if (rect.height > 0) {
              wheelPointerYRef.current = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
            }
          }}
          onWheel={() => {
            if (listMode === 'wheel') wheelPointerYRef.current = null;
          }}
          onMouseLeave={() => {
            wheelPointerYRef.current = null;
          }}
        >
          {sidebarTab === 'history' ? (
            filteredHistory.length === 0 ? (
              <div className="term-list-empty muted">{copy.historyEmpty}</div>
            ) : groupMode !== 'none' ? (
              groupedHistory.map((grp) => {
                const collapseKey = `history:${groupMode}:${grp.key}`;
                const isCollapsed = Boolean(collapsedGroups[collapseKey]);
                return (
                  <div key={grp.key} className={`term-type-group ${isCollapsed ? 'collapsed' : ''}`}>
                    <button
                      type="button"
                      className="term-type-group-head"
                      title={grp.sub ? `${grp.sub} (${isCollapsed ? 'rozwiń' : 'zwiń'})` : undefined}
                      aria-expanded={!isCollapsed}
                      onClick={() => toggleGroupCollapsed(collapseKey)}
                    >
                      <span className="term-group-chevron" aria-hidden>
                        {isCollapsed ? '▸' : '▾'}
                      </span>
                      {grp.iconKind === 'repo' ? (
                        <span aria-hidden>📁</span>
                      ) : (
                        <ProviderIcon provider={grp.iconKind} size={13} />
                      )}
                      <span className="term-type-group-title">{grp.label}</span>
                      <span className="term-type-group-cnt">{grp.items.length}</span>
                    </button>
                    {!isCollapsed && (
                      <div className="term-type-group-items">{grp.items.map(renderHistoryCard)}</div>
                    )}
                  </div>
                );
              })
            ) : (
              filteredHistory.map(renderHistoryCard)
            )
          ) : filteredSessions.length === 0 ? (
            <div className="term-list-empty muted">
              {lang === 'pl' ? 'Brak otwartych sesji.' : 'No sessions yet.'}
            </div>
          ) : groupMode !== 'none' ? (
            groupedSessions.map((grp) => {
              const collapseKey = `active:${groupMode}:${grp.key}`;
              const isCollapsed = Boolean(collapsedGroups[collapseKey]);
              const hasAttentionInside =
                isCollapsed &&
                attentionFx &&
                grp.items.some(
                  (s) =>
                    (s.provider === 'claude' || s.provider === 'agy') &&
                    s.status !== 'exited' &&
                    s.awaitingInput,
                );
              return (
                <div key={grp.key} className={`term-type-group ${isCollapsed ? 'collapsed' : ''}`}>
                  <button
                    type="button"
                    className={`term-type-group-head ${hasAttentionInside ? 'has-attention' : ''}`}
                    title={grp.sub ? `${grp.sub} (${isCollapsed ? 'rozwiń' : 'zwiń'})` : undefined}
                    aria-expanded={!isCollapsed}
                    onClick={() => toggleGroupCollapsed(collapseKey)}
                  >
                    <span className="term-group-chevron" aria-hidden>
                      {isCollapsed ? '▸' : '▾'}
                    </span>
                    {grp.iconKind === 'repo' ? (
                      <span aria-hidden>📁</span>
                    ) : grp.iconKind === 'shell' ? (
                      <span aria-hidden>💻</span>
                    ) : (
                      <ProviderIcon provider={grp.iconKind} size={13} />
                    )}
                    <span className="term-type-group-title">{grp.label}</span>
                    {hasAttentionInside && <span className="term-attn-badge">⚡</span>}
                    <span className="term-type-group-cnt">{grp.items.length}</span>
                  </button>
                  {!isCollapsed && (
                    <div className="term-type-group-items">{grp.items.map(renderSessionCard)}</div>
                  )}
                </div>
              );
            })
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
          <div className="term-toolbar-right">
            <button
              type="button"
              className={`term-attn-toggle ${attentionFx ? 'on' : ''}`}
              aria-pressed={attentionFx}
              onClick={toggleAttentionFx}
              title={
                lang === 'pl'
                  ? attentionFx
                    ? 'Mruganie terminali AI oczekujących na interakcję: WŁĄCZONE (kliknij, aby wyłączyć)'
                    : 'Mruganie terminali AI oczekujących na interakcję: WYŁĄCZONE (kliknij, aby włączyć)'
                  : lang === 'es'
                    ? attentionFx
                      ? 'Alerta visual cuando IA espera interacción: ACTIVADA'
                      : 'Alerta visual cuando IA espera interacción: DESACTIVADA'
                    : attentionFx
                      ? 'Interaction blink alert when AI awaits input: ON (click to disable)'
                      : 'Interaction blink alert when AI awaits input: OFF (click to enable)'
              }
            >
              {attentionFx ? '🔔' : '🔕'}{' '}
              <span>{lang === 'pl' ? 'Alerty AI' : lang === 'es' ? 'Alertas IA' : 'AI Alerts'}</span>
            </button>
            {hasAnySession && layoutSpec.slots > 1 && (
              <span className="term-drag-tip muted">⋮⋮ {copy.dragHint}</span>
            )}
          </div>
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
                    attentionEnabled={attentionFx}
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
                    onCompact={(id) => void handleCompact(id)}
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
                      {historySessions.length > 0 && (
                        <div className="term-empty-recent">
                          <span className="term-empty-recent-lbl muted">🕘 {copy.recentHistoryLabel}</span>
                          <div className="term-empty-recent-list">
                            {historySessions.slice(0, 3).map((h) => (
                              <button
                                key={`${h.provider}:${h.id}`}
                                type="button"
                                className="term-empty-recent-item"
                                disabled={creating}
                                title={`${h.title} (${h.cwd})`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void resumeHistoricalSession(h, slotIndex);
                                }}
                              >
                                <ProviderIcon provider={h.provider} size={12} />
                                <span className="term-empty-recent-title">{h.title}</span>
                                <span className="muted term-empty-recent-meta">{h.repoName}</span>
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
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
