import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AirflowPrStatusResponse,
  LocalEnvInfo,
  MyPrItem,
  MyPrStateFilter,
  MyPrsResponse,
  PrBoardStatus,
  UiLang,
} from '@dr/shared';
import { api } from './api';
import { useAutomations } from './AutomationsBoard';
import { toast } from './fx';
import { PrIcon } from './icons';
import { useLang } from './i18n';
import { PrFixModal } from './PrFixModal';
import { PrPreviewModal } from './PrPreviewModal';
import './my-prs.css';

type KpiBucket = 'all' | 'ready' | 'attention' | 'waiting' | 'draft';
type DraftFilter = 'all' | 'open_only' | 'draft_only';
type SortKey = 'status' | 'updated' | 'created' | 'repo' | 'checks' | 'review' | 'threads' | 'size' | 'title';
type SortDir = 'asc' | 'desc';

const LS_REPOS = 'dr.myPrs.selectedRepos';
const LS_LABELS = 'dr.myPrs.selectedLabels';
const LS_DRAFT = 'dr.myPrs.draftFilter';
const LS_SORT_KEY = 'dr.myPrs.sortKey';
const LS_SORT_DIR = 'dr.myPrs.sortDir';
const CLIENT_CACHE_TTL_MS = 60_000;

function readSavedStringList(key: string): string[] {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

const clientCache = new Map<MyPrStateFilter, { cachedAt: number; data: MyPrsResponse }>();

function readClientCache(state: MyPrStateFilter): MyPrsResponse | null {
  const now = Date.now();
  const mem = clientCache.get(state);
  if (mem && now - mem.cachedAt < CLIENT_CACHE_TTL_MS) return mem.data;
  try {
    const raw = sessionStorage.getItem(`dr.myPrs.cache.${state}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { cachedAt?: number; data?: MyPrsResponse };
    if (typeof parsed.cachedAt === 'number' && parsed.data && now - parsed.cachedAt < CLIENT_CACHE_TTL_MS) {
      clientCache.set(state, { cachedAt: parsed.cachedAt, data: parsed.data });
      return parsed.data;
    }
  } catch {
    /* ignore storage errors */
  }
  return null;
}

/** Zwraca pełną odpowiedź otwartych Moich PR-ów (korzystając z cache sesji, jeśli aktualny). */
export async function prefetchMyPrsData(forceRefresh = false): Promise<MyPrsResponse | null> {
  if (!forceRefresh) {
    const cached = readClientCache('open');
    if (cached) return cached;
  }
  try {
    const res = await api.myPrs('open', forceRefresh);
    writeClientCache('open', res);
    return res;
  } catch {
    return null;
  }
}

function countOpenNonDraft(res: MyPrsResponse): number {
  return res.prs.filter((p) => p.state === 'OPEN' && !p.isDraft && p.boardStatus !== 'draft').length;
}

export async function prefetchMyPrsOpen(): Promise<number | null> {
  const res = await prefetchMyPrsData(false);
  return res ? countOpenNonDraft(res) : null;
}

function writeClientCache(state: MyPrStateFilter, data: MyPrsResponse): void {
  const entry = { cachedAt: Date.now(), data };
  clientCache.set(state, entry);
  try {
    sessionStorage.setItem(`dr.myPrs.cache.${state}`, JSON.stringify(entry));
  } catch {
    /* ignore quota errors */
  }
}

const VALID_SORT_KEYS: SortKey[] = ['status', 'updated', 'created', 'repo', 'checks', 'review', 'threads', 'size', 'title'];

function readSavedRepos(): string[] {
  return readSavedStringList(LS_REPOS);
}

function readSavedLabels(): string[] {
  return readSavedStringList(LS_LABELS);
}

function readSavedDraft(): DraftFilter {
  try {
    const v = localStorage.getItem(LS_DRAFT);
    if (v === 'open_only' || v === 'draft_only' || v === 'all') return v;
  } catch {
    /* ignore */
  }
  return 'all';
}

function readSavedSortKey(): SortKey {
  try {
    const v = localStorage.getItem(LS_SORT_KEY) as SortKey | null;
    if (v && VALID_SORT_KEYS.includes(v)) return v;
  } catch {
    /* ignore */
  }
  return 'status';
}

function readSavedSortDir(key: SortKey): SortDir {
  try {
    const v = localStorage.getItem(LS_SORT_DIR);
    if (v === 'asc' || v === 'desc') return v;
  } catch {
    /* ignore */
  }
  return defaultDirFor(key);
}

function defaultDirFor(key: SortKey): SortDir {
  return key === 'updated' || key === 'created' || key === 'threads' || key === 'size' ? 'desc' : 'asc';
}

function saveLocal(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* ignore */
  }
}

const STATUS_PRIORITY: Record<PrBoardStatus, number> = {
  conflicts: 0,
  changes_requested: 1,
  ci_failing: 2,
  ready_to_merge: 3,
  ci_running: 4,
  awaiting_review: 5,
  draft: 6,
  merged: 7,
  closed: 8,
};

const STATUS_ICON: Record<PrBoardStatus, string> = {
  ready_to_merge: '✅',
  changes_requested: '🛠️',
  conflicts: '⚠️',
  ci_failing: '❌',
  ci_running: '⏳',
  awaiting_review: '👀',
  draft: '📝',
  merged: '🟣',
  closed: '⛔',
};

function isAttention(status: PrBoardStatus): boolean {
  return status === 'conflicts' || status === 'changes_requested' || status === 'ci_failing';
}

function isWaiting(status: PrBoardStatus): boolean {
  return status === 'awaiting_review' || status === 'ci_running';
}

function formatRelative(iso: string, lang: UiLang): string {
  if (!iso) return '—';
  const diffMs = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(diffMs) || diffMs < 0) {
    return lang === 'pl' ? 'teraz' : lang === 'es' ? 'ahora' : 'just now';
  }
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 1) return lang === 'pl' ? 'teraz' : lang === 'es' ? 'ahora' : 'just now';
  if (mins < 60) return lang === 'pl' ? `${mins} min temu` : lang === 'es' ? `hace ${mins}m` : `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return lang === 'pl' ? `${hrs} godz. temu` : lang === 'es' ? `hace ${hrs}h` : `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return lang === 'pl' ? `${days} dn. temu` : lang === 'es' ? `hace ${days}d` : `${days}d ago`;
  const months = Math.floor(days / 30);
  return lang === 'pl' ? `${months} mies. temu` : lang === 'es' ? `hace ${months} mes.` : `${months}mo ago`;
}

function labelTextColor(hex: string): string {
  const clean = hex.replace(/^#/, '');
  if (clean.length !== 6) return '#e6edf3';
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum > 0.6 ? '#1f2328' : '#ffffff';
}

export interface MyPrsBoardProps {
  focused: boolean;
  onToggleFocus: () => void;
  onCountChange?: (openCount: number | null) => void;
  onPickForReview?: (url: string) => void;
  reviewAttentionCount?: number | null;
  onSwitchToReviews?: () => void;
  onOpenTerminalSession?: (sessionId: string) => void;
}

export function MyPrsBoard({
  focused,
  onToggleFocus,
  onCountChange,
  onPickForReview,
  reviewAttentionCount,
  onSwitchToReviews,
  onOpenTerminalSession,
}: MyPrsBoardProps) {
  const { lang, t } = useLang();
  const { replayEventVoice } = useAutomations();
  const [stateFilter, setStateFilter] = useState<MyPrStateFilter>('open');
  const [data, setData] = useState<MyPrsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [err, setErr] = useState('');

  const [search, setSearch] = useState('');
  const [selectedRepos, setSelectedRepos] = useState<string[]>(readSavedRepos);
  const [repoMenuOpen, setRepoMenuOpen] = useState(false);
  const [repoSearch, setRepoSearch] = useState('');
  const [selectedLabels, setSelectedLabels] = useState<string[]>(readSavedLabels);
  const [labelMenuOpen, setLabelMenuOpen] = useState(false);
  const [labelSearch, setLabelSearch] = useState('');
  const [draftFilter, setDraftFilter] = useState<DraftFilter>(readSavedDraft);
  const [bucket, setBucket] = useState<KpiBucket>('all');

  const initialKey = useMemo(readSavedSortKey, []);
  const [sortKey, setSortKey] = useState<SortKey>(initialKey);
  const [sortDir, setSortDir] = useState<SortDir>(() => readSavedSortDir(initialKey));

  const [localEnv, setLocalEnv] = useState<LocalEnvInfo | null>(null);
  const [activePr, setActivePr] = useState<MyPrItem | null>(null);
  const [previewPr, setPreviewPr] = useState<MyPrItem | null>(null);
  const [aiBusyId, setAiBusyId] = useState<string | null>(null);
  const [aiStatusById, setAiStatusById] = useState<Record<string, AirflowPrStatusResponse>>({});
  const [, setClockTick] = useState(0);

  const checkPrAiStatus = async (pr: MyPrItem) => {
    if (aiBusyId) return;
    setAiBusyId(pr.id);
    try {
      const res = await api.airflowPrStatus({ prUrl: pr.url });
      setAiStatusById((prev) => ({ ...prev, [pr.id]: res }));
    } catch (e) {
      toast(`😬 ${e instanceof Error ? e.message : String(e)}`, 'warn');
    } finally {
      setAiBusyId(null);
    }
  };
  const repoMenuRef = useRef<HTMLDivElement>(null);
  const labelMenuRef = useRef<HTMLDivElement>(null);

  // Odświeżanie etykiety czasu cache (1m) co 5s
  useEffect(() => {
    const id = setInterval(() => setClockTick((v) => v + 1), 5_000);
    return () => clearInterval(id);
  }, []);

  const load = useCallback(
    async (state: MyPrStateFilter, forceRefresh = false) => {
      if (!forceRefresh) {
        const cached = readClientCache(state);
        if (cached) {
          setData(cached);
          setErr('');
          setLoading(false);
          if (state === 'open') onCountChange?.(countOpenNonDraft(cached));
          return;
        }
      }
      if (forceRefresh) setRefreshing(true);
      else setLoading(true);
      setErr('');
      try {
        const res = await api.myPrs(state, forceRefresh);
        writeClientCache(state, res);
        setData(res);
        if (state === 'open') onCountChange?.(countOpenNonDraft(res));
      } catch (e) {
        setErr(e instanceof Error ? e.message : String(e));
        if (state === 'open') onCountChange?.(null);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [onCountChange],
  );

  useEffect(() => {
    setBucket('all');
    load(stateFilter, false);
  }, [stateFilter, load]);

  // Zamykanie popoverów repozytoriów / labelek kliknięciem poza nimi lub Escape
  useEffect(() => {
    if (!repoMenuOpen && !labelMenuOpen) return;
    const onDocClick = (e: MouseEvent) => {
      const target = e.target as Node;
      if (repoMenuOpen && repoMenuRef.current && !repoMenuRef.current.contains(target)) {
        setRepoMenuOpen(false);
      }
      if (labelMenuOpen && labelMenuRef.current && !labelMenuRef.current.contains(target)) {
        setLabelMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setRepoMenuOpen(false);
        setLabelMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      window.removeEventListener('keydown', onKey);
    };
  }, [repoMenuOpen, labelMenuOpen]);

  const prs = data?.prs ?? [];

  const repos = useMemo(() => {
    const map = new Map<string, { repo: string; count: number; isPrivate: boolean }>();
    for (const p of prs) {
      const cur = map.get(p.repo);
      if (cur) cur.count++;
      else map.set(p.repo, { repo: p.repo, count: 1, isPrivate: p.isPrivate });
    }
    return [...map.values()].sort((a, b) => b.count - a.count || a.repo.localeCompare(b.repo));
  }, [prs]);

  const labels = useMemo(() => {
    const map = new Map<string, { name: string; color: string; count: number }>();
    for (const p of prs) {
      for (const l of p.labels) {
        const key = l.name.toLowerCase();
        const cur = map.get(key);
        if (cur) cur.count++;
        else map.set(key, { name: l.name, color: l.color, count: 1 });
      }
    }
    return [...map.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  }, [prs]);

  // Automatycznie rozpoznaj lokalne ścieżki repozytoriów i dostępne terminale w tle
  useEffect(() => {
    const repoNames = repos.map((r) => r.repo);
    if (!repoNames.length) return;
    let cancelled = false;
    api
      .resolveLocalEnv(repoNames)
      .then((info) => {
        if (!cancelled) setLocalEnv(info);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [repos]);

  const updateSelectedRepos = (next: string[]) => {
    setSelectedRepos(next);
    saveLocal(LS_REPOS, JSON.stringify(next));
  };

  const toggleRepo = (repo: string) => {
    const exists = selectedRepos.includes(repo);
    updateSelectedRepos(exists ? selectedRepos.filter((r) => r !== repo) : [...selectedRepos, repo]);
  };

  const updateSelectedLabels = (next: string[]) => {
    setSelectedLabels(next);
    saveLocal(LS_LABELS, JSON.stringify(next));
  };

  const toggleLabel = (name: string) => {
    const lower = name.toLowerCase();
    const exists = selectedLabels.some((l) => l.toLowerCase() === lower);
    updateSelectedLabels(
      exists ? selectedLabels.filter((l) => l.toLowerCase() !== lower) : [...selectedLabels, name],
    );
  };

  const updateDraftFilter = (next: DraftFilter) => {
    setDraftFilter(next);
    saveLocal(LS_DRAFT, next);
  };

  const updateSortKey = (nextKey: SortKey) => {
    const nextDir = defaultDirFor(nextKey);
    setSortKey(nextKey);
    setSortDir(nextDir);
    saveLocal(LS_SORT_KEY, nextKey);
    saveLocal(LS_SORT_DIR, nextDir);
  };

  const toggleSortDir = () => {
    const nextDir: SortDir = sortDir === 'asc' ? 'desc' : 'asc';
    setSortDir(nextDir);
    saveLocal(LS_SORT_DIR, nextDir);
  };

  const toggleHeaderSort = (key: SortKey) => {
    if (sortKey === key) {
      toggleSortDir();
    } else {
      updateSortKey(key);
    }
  };

  const selectedRepoSet = useMemo(() => new Set(selectedRepos), [selectedRepos]);
  const selectedLabelSet = useMemo(() => new Set(selectedLabels.map((l) => l.toLowerCase())), [selectedLabels]);

  // Wstępne filtrowanie: wybrane repozytoria + labelki + filtr Open / Draft
  const preFiltered = useMemo(() => {
    const applyDraft = stateFilter === 'open' || stateFilter === 'all';
    return prs.filter((p) => {
      if (selectedRepoSet.size > 0 && !selectedRepoSet.has(p.repo)) return false;
      if (selectedLabelSet.size > 0 && !p.labels.some((l) => selectedLabelSet.has(l.name.toLowerCase()))) return false;
      if (applyDraft) {
        if (draftFilter === 'open_only' && p.isDraft) return false;
        if (draftFilter === 'draft_only' && !p.isDraft) return false;
      }
      return true;
    });
  }, [prs, selectedRepoSet, selectedLabelSet, draftFilter, stateFilter]);

  // Karty KPI liczone po wstępnym filtrze repozytoriów i Open/Draft
  const kpi = useMemo(() => {
    let ready = 0;
    let attention = 0;
    let waiting = 0;
    let draft = 0;
    for (const p of preFiltered) {
      if (p.boardStatus === 'ready_to_merge') ready++;
      else if (isAttention(p.boardStatus)) attention++;
      else if (isWaiting(p.boardStatus)) waiting++;
      else if (p.boardStatus === 'draft') draft++;
    }
    return { total: preFiltered.length, ready, attention, waiting, draft };
  }, [preFiltered]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return preFiltered.filter((p) => {
      if (bucket === 'ready' && p.boardStatus !== 'ready_to_merge') return false;
      if (bucket === 'attention' && !isAttention(p.boardStatus)) return false;
      if (bucket === 'waiting' && !isWaiting(p.boardStatus)) return false;
      if (bucket === 'draft' && p.boardStatus !== 'draft') return false;
      if (q) {
        const hay = `${p.title} #${p.number} ${p.repo} ${p.headRefName} ${p.baseRefName} ${p.labels.map((l) => l.name).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [preFiltered, bucket, search]);

  const sorted = useMemo(() => {
    const list = [...filtered];
    const dir = sortDir === 'asc' ? 1 : -1;
    list.sort((a, b) => {
      switch (sortKey) {
        case 'status':
          return (
            (STATUS_PRIORITY[a.boardStatus] - STATUS_PRIORITY[b.boardStatus]) * dir ||
            b.updatedAt.localeCompare(a.updatedAt)
          );
        case 'repo':
          return (a.repo.localeCompare(b.repo) || a.number - b.number) * dir;
        case 'checks': {
          const rank = (p: MyPrItem) => (p.checks.state === 'FAILURE' ? 0 : p.checks.state === 'PENDING' ? 1 : p.checks.state === 'SUCCESS' ? 2 : 3);
          return (rank(a) - rank(b)) * dir || b.updatedAt.localeCompare(a.updatedAt);
        }
        case 'review': {
          const rank = (p: MyPrItem) =>
            p.reviewDecision === 'CHANGES_REQUESTED' ? 0 : p.reviewDecision === 'REVIEW_REQUIRED' ? 1 : p.reviewDecision === 'APPROVED' ? 2 : 3;
          return (rank(a) - rank(b)) * dir || b.updatedAt.localeCompare(a.updatedAt);
        }
        case 'threads':
          return (a.unresolvedThreads - b.unresolvedThreads || a.totalComments - b.totalComments) * dir;
        case 'created':
          return a.createdAt.localeCompare(b.createdAt) * dir;
        case 'size':
          return (a.additions + a.deletions - (b.additions + b.deletions)) * dir;
        case 'title':
          return a.title.localeCompare(b.title) * dir;
        case 'updated':
        default:
          return a.updatedAt.localeCompare(b.updatedAt) * dir;
      }
    });
    return list;
  }, [filtered, sortKey, sortDir]);

  const visibleRepoOptions = useMemo(() => {
    const q = repoSearch.trim().toLowerCase();
    if (!q) return repos;
    return repos.filter((r) => r.repo.toLowerCase().includes(q));
  }, [repos, repoSearch]);

  const visibleLabelOptions = useMemo(() => {
    const q = labelSearch.trim().toLowerCase();
    if (!q) return labels;
    return labels.filter((l) => l.name.toLowerCase().includes(q));
  }, [labels, labelSearch]);

  const labelColorByLower = useMemo(() => {
    const m = new Map<string, string>();
    for (const l of labels) m.set(l.name.toLowerCase(), l.color);
    return m;
  }, [labels]);

  const sortArrow = (key: SortKey) => (sortKey === key ? (sortDir === 'asc' ? ' ↑' : ' ↓') : '');
  const showDraftControl = stateFilter === 'open' || stateFilter === 'all';
  const hasFilters =
    Boolean(search.trim()) ||
    selectedRepos.length > 0 ||
    selectedLabels.length > 0 ||
    (showDraftControl && draftFilter !== 'all') ||
    bucket !== 'all';

  const clearAllFilters = () => {
    setSearch('');
    updateSelectedRepos([]);
    updateSelectedLabels([]);
    updateDraftFilter('all');
    setBucket('all');
  };

  return (
    <section id="my-prs" className={`my-prs-board ${focused ? 'focused' : ''}`} aria-labelledby="my-prs-heading">
      <div className="my-prs-shell">
        <div className="my-prs-head">
          <div className="my-prs-head-left">
            <div className="my-prs-title-row">
              <h2 id="my-prs-heading">
                <span className="my-prs-icon" aria-hidden>
                  📋
                </span>
                {t.myPrsTitle}
              </h2>
              {onSwitchToReviews && (
                <div className="board-scope-switch" role="tablist">
                  <button type="button" role="tab" aria-selected={true} className="board-scope-btn on">
                    📋 {t.myPrsNav}
                    {data && <span className="board-scope-count">{data.totalCount}</span>}
                  </button>
                  <button type="button" role="tab" aria-selected={false} className="board-scope-btn" onClick={onSwitchToReviews}>
                    👀 {t.reviewRadarNav}
                    {reviewAttentionCount !== null && reviewAttentionCount !== undefined && (
                      <span className={`board-scope-count ${reviewAttentionCount > 0 ? 'urgent' : ''}`}>
                        {reviewAttentionCount}
                      </span>
                    )}
                  </button>
                </div>
              )}
              {data?.viewer && (
                <span className="viewer-pill" title={data.viewer.name ?? data.viewer.login}>
                  {data.viewer.avatarUrl && <img src={data.viewer.avatarUrl} alt="" className="viewer-avatar" />}
                  <span>@{data.viewer.login}</span>
                </span>
              )}
              {data && <span className="my-prs-count">{data.totalCount}</span>}
            </div>
            <p className="my-prs-sub">{t.myPrsSubtitle}</p>
          </div>

          <div className="my-prs-head-actions">
            {data?.fetchedAt && (() => {
              const ageMs = Date.now() - new Date(data.fetchedAt).getTime();
              const leftSec = Math.max(0, Math.ceil((CLIENT_CACHE_TTL_MS - ageMs) / 1000));
              return (
                <span
                  className={`my-prs-synced ${leftSec > 0 ? 'cached' : ''}`}
                  title={new Date(data.fetchedAt).toLocaleString()}
                >
                  {leftSec > 0 ? `⚡ cache ${leftSec}s` : formatRelative(data.fetchedAt, lang)}
                </span>
              );
            })()}
            <button
              type="button"
              className="my-prs-btn refresh"
              onClick={() => load(stateFilter, true)}
              disabled={loading || refreshing}
            >
              <span className={refreshing ? 'spin-inline' : ''} aria-hidden>
                ↻
              </span>
              {refreshing ? t.myPrsRefreshing : t.myPrsRefresh}
            </button>
            {!focused && (
              <button type="button" className="ghost my-prs-focus-btn" onClick={onToggleFocus}>
                ⤢ {t.myPrsFocus}
              </button>
            )}
          </div>
        </div>

        {/* Karty KPI dla otwartych PR — klikalne filtry */}
        {stateFilter === 'open' && !err && (
          <div className="my-prs-kpi-strip" role="group" aria-label={t.myPrsColStatus}>
            <button
              type="button"
              className={`kpi-card ${bucket === 'all' ? 'on' : ''}`}
              onClick={() => setBucket('all')}
            >
              <span className="kpi-num">{kpi.total}</span>
              <span className="kpi-label">{t.myPrsKpiTotal}</span>
            </button>
            <button
              type="button"
              className={`kpi-card kpi-ok ${bucket === 'ready' ? 'on' : ''}`}
              onClick={() => setBucket((b) => (b === 'ready' ? 'all' : 'ready'))}
            >
              <span className="kpi-num">{kpi.ready}</span>
              <span className="kpi-label">✅ {t.myPrsKpiReady}</span>
            </button>
            <button
              type="button"
              className={`kpi-card kpi-bad ${bucket === 'attention' ? 'on' : ''}`}
              onClick={() => setBucket((b) => (b === 'attention' ? 'all' : 'attention'))}
            >
              <span className="kpi-num">{kpi.attention}</span>
              <span className="kpi-label">🔥 {t.myPrsKpiAttention}</span>
            </button>
            <button
              type="button"
              className={`kpi-card kpi-accent ${bucket === 'waiting' ? 'on' : ''}`}
              onClick={() => setBucket((b) => (b === 'waiting' ? 'all' : 'waiting'))}
            >
              <span className="kpi-num">{kpi.waiting}</span>
              <span className="kpi-label">👀 {t.myPrsKpiWaiting}</span>
            </button>
            <button
              type="button"
              className={`kpi-card kpi-muted ${bucket === 'draft' ? 'on' : ''}`}
              onClick={() => setBucket((b) => (b === 'draft' ? 'all' : 'draft'))}
            >
              <span className="kpi-num">{kpi.draft}</span>
              <span className="kpi-label">📝 {t.myPrsKpiDraft}</span>
            </button>
          </div>
        )}

        {/* Pasek wstępnego filtrowania: stan PR, Open/Draft, wybór repozytoriów, sortowanie */}
        <div className="my-prs-controls">
          <div className="my-prs-toolbar">
            <div className="chip-group" role="tablist" aria-label={t.myPrsColStatus}>
              {(['open', 'merged', 'closed', 'all'] as MyPrStateFilter[]).map((st) => {
                const label =
                  st === 'open'
                    ? t.myPrsStateOpen
                    : st === 'merged'
                      ? t.myPrsStateMerged
                      : st === 'closed'
                        ? t.myPrsStateClosed
                        : t.myPrsStateAll;
                return (
                  <button
                    key={st}
                    type="button"
                    role="tab"
                    aria-selected={stateFilter === st}
                    className={`chip ${stateFilter === st ? 'on' : ''}`}
                    onClick={() => setStateFilter(st)}
                  >
                    {label}
                  </button>
                );
              })}
            </div>

            {showDraftControl && (
              <div className="chip-group draft-group" role="radiogroup" aria-label="Open / Draft">
                {(
                  [
                    ['all', t.myPrsDraftAll],
                    ['open_only', `🟢 ${t.myPrsDraftOpenOnly}`],
                    ['draft_only', `📝 ${t.myPrsDraftOnly}`],
                  ] as [DraftFilter, string][]
                ).map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    role="radio"
                    aria-checked={draftFilter === val}
                    className={`chip ${draftFilter === val ? 'on' : ''}`}
                    onClick={() => updateDraftFilter(val)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}

            {/* Multi-select wyboru oczekiwanych repozytoriów */}
            <div className="repo-picker-wrap" ref={repoMenuRef}>
              <button
                type="button"
                className={`repo-picker-btn ${selectedRepos.length > 0 ? 'on' : ''}`}
                onClick={() => setRepoMenuOpen((v) => !v)}
                aria-expanded={repoMenuOpen}
                aria-haspopup="listbox"
              >
                <span>📦</span>
                <span>
                  {selectedRepos.length > 0
                    ? t.myPrsSelectedRepos(selectedRepos.length, repos.length || selectedRepos.length)
                    : t.myPrsAllRepos(repos.length)}
                </span>
                <span className="repo-caret" aria-hidden>
                  ▾
                </span>
              </button>

              {repoMenuOpen && (
                <div className="repo-popover" role="dialog" aria-label={t.myPrsAllRepos(repos.length)}>
                  <div className="repo-popover-top">
                    <input
                      type="text"
                      className="repo-popover-search"
                      placeholder={t.myPrsReposSearch}
                      value={repoSearch}
                      onChange={(e) => setRepoSearch(e.target.value)}
                      autoFocus
                    />
                    <div className="repo-popover-actions">
                      <button
                        type="button"
                        className="ghost repo-mini-btn"
                        onClick={() => updateSelectedRepos([])}
                        disabled={selectedRepos.length === 0}
                      >
                        {t.myPrsReposSelectAll}
                      </button>
                      {repos.length > 0 && (
                        <button
                          type="button"
                          className="ghost repo-mini-btn"
                          onClick={() => updateSelectedRepos(repos.map((r) => r.repo))}
                        >
                          ✓ {repos.length}
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="repo-popover-list" role="listbox" aria-multiselectable="true">
                    {visibleRepoOptions.map((r) => {
                      const checked = selectedRepoSet.has(r.repo);
                      return (
                        <label key={r.repo} className={`repo-opt ${checked ? 'on' : ''}`}>
                          <input type="checkbox" checked={checked} onChange={() => toggleRepo(r.repo)} />
                          <span className="repo-opt-name">
                            {r.isPrivate && <span className="pr-lock">🔒</span>}
                            {r.repo}
                          </span>
                          <span className="repo-opt-count">{r.count}</span>
                        </label>
                      );
                    })}
                    {visibleRepoOptions.length === 0 && <div className="repo-opt-empty muted">—</div>}
                  </div>
                </div>
              )}
            </div>

            {/* Multi-select filtrowania po labelkach zaczytanych z PR-ów */}
            <div className="repo-picker-wrap" ref={labelMenuRef}>
              <button
                type="button"
                className={`repo-picker-btn ${selectedLabels.length > 0 ? 'on' : ''}`}
                onClick={() => setLabelMenuOpen((v) => !v)}
                aria-expanded={labelMenuOpen}
                aria-haspopup="listbox"
              >
                <span>🏷️</span>
                <span>
                  {selectedLabels.length > 0
                    ? t.myPrsSelectedLabels(selectedLabels.length, labels.length || selectedLabels.length)
                    : t.myPrsAllLabels(labels.length)}
                </span>
                <span className="repo-caret" aria-hidden>
                  ▾
                </span>
              </button>

              {labelMenuOpen && (
                <div className="repo-popover" role="dialog" aria-label={t.myPrsAllLabels(labels.length)}>
                  <div className="repo-popover-top">
                    <input
                      type="text"
                      className="repo-popover-search"
                      placeholder={t.myPrsLabelsSearch}
                      value={labelSearch}
                      onChange={(e) => setLabelSearch(e.target.value)}
                      autoFocus
                    />
                    <div className="repo-popover-actions">
                      <button
                        type="button"
                        className="ghost repo-mini-btn"
                        onClick={() => updateSelectedLabels([])}
                        disabled={selectedLabels.length === 0}
                      >
                        {t.myPrsReposSelectAll}
                      </button>
                    </div>
                  </div>
                  <div className="repo-popover-list" role="listbox" aria-multiselectable="true">
                    {visibleLabelOptions.map((l) => {
                      const checked = selectedLabelSet.has(l.name.toLowerCase());
                      return (
                        <label key={l.name} className={`repo-opt ${checked ? 'on' : ''}`}>
                          <input type="checkbox" checked={checked} onChange={() => toggleLabel(l.name)} />
                          <span className="label-swatch" style={{ backgroundColor: `#${l.color}` }} />
                          <span className="repo-opt-name">{l.name}</span>
                          <span className="repo-opt-count">{l.count}</span>
                        </label>
                      );
                    })}
                    {visibleLabelOptions.length === 0 && <div className="repo-opt-empty muted">{t.myPrsLabelsEmpty}</div>}
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="my-prs-toolbar secondary">
            <input
              type="text"
              className="my-prs-search"
              placeholder={t.myPrsSearchPlaceholder}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label={t.myPrsSearchPlaceholder}
            />

            {/* Sortowanie po statusie oraz po innych kryteriach */}
            <div className="sort-control">
              <label className="sort-label" htmlFor="my-prs-sort">
                ↕ {t.myPrsSortLabel}:
              </label>
              <select
                id="my-prs-sort"
                className="sort-select"
                value={sortKey}
                onChange={(e) => updateSortKey(e.target.value as SortKey)}
              >
                <option value="status">{t.myPrsSortStatus}</option>
                <option value="updated">{t.myPrsSortUpdated}</option>
                <option value="created">{t.myPrsSortCreated}</option>
                <option value="repo">{t.myPrsSortRepo}</option>
                <option value="checks">{t.myPrsSortChecks}</option>
                <option value="review">{t.myPrsSortReview}</option>
                <option value="threads">{t.myPrsSortThreads}</option>
                <option value="size">{t.myPrsSortSize}</option>
                <option value="title">{t.myPrsSortTitle}</option>
              </select>
              <button
                type="button"
                className="sort-dir-btn"
                onClick={toggleSortDir}
                title={sortDir === 'asc' ? t.myPrsSortAsc : t.myPrsSortDesc}
                aria-label={sortDir === 'asc' ? t.myPrsSortAsc : t.myPrsSortDesc}
              >
                {sortDir === 'asc' ? '↑' : '↓'}
              </button>
            </div>

            {hasFilters && (
              <button type="button" className="ghost my-prs-clear" onClick={clearAllFilters}>
                ✕ {t.myPrsClearFilters}
              </button>
            )}
          </div>

          {/* Aktywne pigułki wybranych repozytoriów i labelek */}
          {(selectedRepos.length > 0 || selectedLabels.length > 0) && (
            <div className="active-repo-chips">
              {selectedRepos.map((repo) => (
                <button
                  key={`r:${repo}`}
                  type="button"
                  className="active-repo-chip"
                  onClick={() => toggleRepo(repo)}
                  title={`${t.remove}: ${repo}`}
                >
                  <span>📦 {repo}</span>
                  <span aria-hidden>✕</span>
                </button>
              ))}
              {selectedLabels.map((lbl) => {
                const color = labelColorByLower.get(lbl.toLowerCase()) ?? '8b949e';
                return (
                  <button
                    key={`l:${lbl}`}
                    type="button"
                    className="active-repo-chip label-chip"
                    onClick={() => toggleLabel(lbl)}
                    title={`${t.remove}: ${lbl}`}
                  >
                    <span className="label-swatch" style={{ backgroundColor: `#${color}` }} />
                    <span>{lbl}</span>
                    <span aria-hidden>✕</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Stan ładowania / błędu / tabeli */}
        {loading && !data ? (
          <div className="my-prs-skeleton" aria-busy="true">
            {Array.from({ length: 4 }, (_, i) => (
              <div className="skel-row" key={i} />
            ))}
          </div>
        ) : err ? (
          <div className="my-prs-error" role="alert">
            <div className="my-prs-error-msg">😬 {err}</div>
            {/gh auth|not found|authenticated/i.test(err) && <p className="muted">{t.myPrsErrorHint}</p>}
            <button type="button" onClick={() => load(stateFilter, true)}>
              ↻ {t.myPrsRetry}
            </button>
          </div>
        ) : sorted.length === 0 ? (
          <div className="my-prs-empty">
            <div className="my-prs-empty-emoji">{hasFilters ? '🔎' : '🎉'}</div>
            <p>{hasFilters ? t.myPrsEmptyFiltered : t.myPrsEmpty}</p>
            {hasFilters && (
              <button type="button" onClick={clearAllFilters}>
                {t.myPrsClearFilters}
              </button>
            )}
          </div>
        ) : (
          <>
            <div className="my-prs-table-wrap">
              <table className="my-prs-table">
                <thead>
                  <tr>
                    <th className="col-status">
                      <button type="button" className="th-sort" onClick={() => toggleHeaderSort('status')}>
                        {t.myPrsColStatus}
                        {sortArrow('status')}
                      </button>
                    </th>
                    <th className="col-pr">
                      <button type="button" className="th-sort" onClick={() => toggleHeaderSort('repo')}>
                        {t.myPrsColPr}
                        {sortArrow('repo')}
                      </button>
                    </th>
                    <th className="col-checks">
                      <button type="button" className="th-sort" onClick={() => toggleHeaderSort('checks')}>
                        {t.myPrsColChecks}
                        {sortArrow('checks')}
                      </button>
                    </th>
                    <th className="col-review">
                      <button type="button" className="th-sort" onClick={() => toggleHeaderSort('review')}>
                        {t.myPrsColReview}
                        {sortArrow('review')}
                      </button>
                    </th>
                    <th className="col-threads">
                      <button type="button" className="th-sort" onClick={() => toggleHeaderSort('threads')}>
                        {t.myPrsColThreads}
                        {sortArrow('threads')}
                      </button>
                    </th>
                    <th className="col-updated">
                      <button type="button" className="th-sort" onClick={() => toggleHeaderSort('updated')}>
                        {t.myPrsColUpdated}
                        {sortArrow('updated')}
                      </button>
                    </th>
                    <th className="col-actions" aria-label="Actions" />
                  </tr>
                </thead>
                <tbody>
                  {sorted.map((pr) => {
                    const aiRes = aiStatusById[pr.id];
                    const aiBusy = aiBusyId === pr.id;
                    return (
                      <Fragment key={pr.id}>
                        <tr className={`pr-row status-${pr.boardStatus}`}>
                      <td className="col-status">
                        <span className={`board-pill st-${pr.boardStatus}`}>
                          <span aria-hidden>{STATUS_ICON[pr.boardStatus]}</span>
                          {t.myPrsStatus[pr.boardStatus]}
                        </span>
                      </td>

                      <td className="col-pr">
                        <div className="pr-cell-top">
                          <span className="pr-repo-badge">
                            {pr.isPrivate && (
                              <span className="pr-lock" title={t.myPrsPrivateRepo} aria-label={t.myPrsPrivateRepo}>
                                🔒
                              </span>
                            )}
                            {pr.repo}
                          </span>
                          <span className="pr-num">#{pr.number}</span>
                          {pr.labels.map((l) => (
                            <button
                              key={l.name}
                              type="button"
                              className="pr-label clickable"
                              style={{ backgroundColor: `#${l.color}`, color: labelTextColor(l.color) }}
                              onClick={() => toggleLabel(l.name)}
                              title={`Filter: ${l.name}`}
                            >
                              {l.name}
                            </button>
                          ))}
                        </div>
                        <a
                          className="pr-title-link"
                          href={pr.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          title={
                            lang === 'pl'
                              ? 'Otwórz podgląd PR i diffów w aplikacji (Cmd/Ctrl+klik = GitHub)'
                              : 'Open PR preview & diffs in app (Cmd/Ctrl+click = GitHub)'
                          }
                          onClick={(e) => {
                            if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                            e.preventDefault();
                            setPreviewPr(pr);
                          }}
                        >
                          {pr.title}
                        </a>
                        <div className="pr-cell-meta">
                          {pr.headRefName && (
                            <code className="pr-branch" title={`${pr.headRefName} → ${pr.baseRefName}`}>
                              {pr.headRefName} → {pr.baseRefName}
                            </code>
                          )}
                          <span className="pr-diffstat">
                            <span className="add">+{pr.additions}</span>
                            <span className="del">-{pr.deletions}</span>
                            <span className="muted">· {pr.changedFiles}f</span>
                          </span>
                        </div>
                      </td>

                      <td className="col-checks">
                        <ChecksBadge pr={pr} noneLabel={t.myPrsChecksNone} />
                      </td>

                      <td className="col-review">
                        <div className="review-cell">
                          <span className={`rev-decision rev-${pr.reviewDecision.toLowerCase()}`}>
                            {t.myPrsReviewDecision[pr.reviewDecision]}
                          </span>
                          {pr.reviewers.length > 0 && (
                            <div className="reviewer-list">
                              {pr.reviewers.slice(0, 4).map((r) => {
                                const mark =
                                  r.state === 'APPROVED'
                                    ? '✓'
                                    : r.state === 'CHANGES_REQUESTED'
                                      ? '✗'
                                      : r.state === 'COMMENTED'
                                        ? '💬'
                                        : '⏳';
                                return (
                                  <span
                                    key={`${r.isTeam ? 't-' : ''}${r.login}`}
                                    className={`reviewer-chip rv-${r.state.toLowerCase()}`}
                                    title={`${r.isTeam ? 'Team ' : '@'}${r.login} · ${r.state.toLowerCase().replace('_', ' ')}`}
                                  >
                                    {r.avatarUrl ? (
                                      <img src={r.avatarUrl} alt="" className="rv-avatar" />
                                    ) : (
                                      <span className="rv-fallback">{r.isTeam ? '👥' : r.login.slice(0, 1).toUpperCase()}</span>
                                    )}
                                    <span className="rv-login">{r.login}</span>
                                    <span className="rv-mark">{mark}</span>
                                  </span>
                                );
                              })}
                              {pr.reviewers.length > 4 && <span className="muted rv-more">+{pr.reviewers.length - 4}</span>}
                            </div>
                          )}
                        </div>
                      </td>

                      <td className="col-threads">
                        <div className="threads-cell">
                          {pr.unresolvedThreads > 0 ? (
                            <span className="thread-pill unresolved">💬 {t.myPrsUnresolved(pr.unresolvedThreads)}</span>
                          ) : (
                            <span className="thread-pill resolved">✓ {t.myPrsAllResolved}</span>
                          )}
                          {pr.totalComments > 0 && <span className="thread-sub">{t.myPrsCommentsCount(pr.totalComments)}</span>}
                        </div>
                      </td>

                      <td className="col-updated">
                        <span className="pr-updated" title={pr.updatedAt ? new Date(pr.updatedAt).toLocaleString() : ''}>
                          {formatRelative(pr.updatedAt, lang)}
                        </span>
                      </td>

                      <td className="col-actions">
                        <div className="pr-row-actions">
                          <button
                            type="button"
                            className={`ai-status-btn ${aiRes ? 'has-result' : ''}`}
                            disabled={aiBusy || Boolean(aiBusyId)}
                            title={t.aiPrStatusTitle}
                            onClick={() => void checkPrAiStatus(pr)}
                          >
                            {aiBusy ? `↻ ${t.aiPrStatusBusy}` : `🤖 ${t.aiPrStatusBtn}`}
                          </button>
                          {pr.state === 'OPEN' && (
                            <button
                              type="button"
                              className={`fix-trigger-btn ${isAttention(pr.boardStatus) || pr.unresolvedThreads > 0 ? 'urgent' : ''}`}
                              title={t.fixOpenTitle}
                              onClick={() => setActivePr(pr)}
                            >
                              {isAttention(pr.boardStatus) || pr.unresolvedThreads > 0
                                ? `🛠️ ${t.fixBtnUrgent}`
                                : `⚡ ${t.fixBtnDefault}`}
                            </button>
                          )}
                          <a
                            className="icon-btn"
                            href={pr.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            title={t.myPrsOpenGithub}
                            aria-label={t.myPrsOpenGithub}
                          >
                            ↗
                          </a>
                          {onPickForReview && pr.state === 'OPEN' && (
                            <button
                              type="button"
                              className="icon-btn"
                              title={t.myPrsUseInReview}
                              aria-label={t.myPrsUseInReview}
                              onClick={() => onPickForReview(pr.url)}
                            >
                              <PrIcon size={13} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                    {aiRes && (
                      <tr className="pr-ai-status-row">
                        <td colSpan={8}>
                          <div className={`pr-ai-status-box sev-${aiRes.event.severity}`}>
                            <div className="pr-ai-status-head">
                              <span className={`dash-mini-pill ${aiRes.actionRequired ? 'warn' : 'ok'}`}>
                                {aiRes.actionRequired ? `⚡ ${t.aiPrStatusActionNeeded}` : `✅ ${t.aiPrStatusNoAction}`}
                              </span>
                              <strong>{aiRes.event.title}</strong>
                              <span className="muted">· {(aiRes.durationMs / 1000).toFixed(1)}s</span>
                              <div className="pr-ai-status-actions">
                                <button
                                  type="button"
                                  className="af-replay-btn"
                                  onClick={() => replayEventVoice(aiRes.event)}
                                  title={t.afReplayVoice}
                                >
                                  🔊
                                </button>
                                <button
                                  type="button"
                                  className="af-icon-btn"
                                  onClick={() =>
                                    setAiStatusById((prev) => {
                                      const copy = { ...prev };
                                      delete copy[pr.id];
                                      return copy;
                                    })
                                  }
                                  title={t.aiPrStatusClose}
                                  aria-label={t.aiPrStatusClose}
                                >
                                  ✕
                                </button>
                              </div>
                            </div>
                            {aiRes.event.detail && <div className="pr-ai-status-detail">{aiRes.event.detail}</div>}
                            <div className="pr-ai-status-spoken muted">🗣️ „{aiRes.event.spokenText}”</div>
                          </div>
                        </td>
                      </tr>
                    )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="my-prs-foot">
              <span className="muted">
                {t.myPrsShowingOf(sorted.length, data?.totalCount ?? sorted.length)}
              </span>
            </div>
          </>
        )}
      </div>
      {activePr && (
        <PrFixModal
          pr={activePr}
          localEnv={localEnv}
          onClose={() => setActivePr(null)}
          onLaunchInBrowser={onOpenTerminalSession}
        />
      )}
      {previewPr && (
        <PrPreviewModal
          target={{ url: previewPr.url, title: previewPr.title, repo: previewPr.repo, number: previewPr.number }}
          onClose={() => setPreviewPr(null)}
          onPickForReview={onPickForReview && previewPr.state === 'OPEN' ? onPickForReview : undefined}
          onOpenFix={previewPr.state === 'OPEN' ? () => setActivePr(previewPr) : undefined}
        />
      )}
    </section>
  );
}

function ChecksBadge({ pr, noneLabel }: { pr: MyPrItem; noneLabel: string }) {
  const { state, passed, failed, pending, skipped = 0, total } = pr.checks;
  if (state === 'NONE' && total === 0 && skipped === 0) {
    return <span className="checks-pill ch-none">⚪ {noneLabel}</span>;
  }
  const detail = [
    passed ? `🟢 ${passed} passed` : '',
    pending ? `🟡 ${pending} pending` : '',
    failed ? `🔴 ${failed} failed` : '',
    skipped ? `⚪ ${skipped} skipped` : '',
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <span className={`checks-pill checks-dots ch-${state.toLowerCase()}`} title={detail || state}>
      {failed > 0 && (
        <span className="chk-seg red">
          <i className="chk-dot red" />
          {failed}
        </span>
      )}
      {pending > 0 && (
        <span className="chk-seg yellow">
          <i className="chk-dot yellow" />
          {pending}
        </span>
      )}
      {passed > 0 && (
        <span className="chk-seg green">
          <i className="chk-dot green" />
          {passed}
        </span>
      )}
      {skipped > 0 && (
        <span className="chk-seg gray">
          <i className="chk-dot gray" />
          {skipped}
        </span>
      )}
    </span>
  );
}
