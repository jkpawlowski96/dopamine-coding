import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AirflowPrStatusResponse,
  MyPrStateFilter,
  MyReviewState,
  ReviewPrItem,
  ReviewPrsResponse,
  ReviewRadarStatus,
  SessionSummary,
  UiLang,
} from '@dr/shared';
import { api } from './api';
import { useAutomations } from './AutomationsBoard';
import { toast } from './fx';
import { useLang } from './i18n';
import { PrPreviewModal } from './PrPreviewModal';
import './my-prs.css';

type RadarBucket = 'all' | 'attention' | 'team' | 'waiting' | 'done';
type DraftFilter = 'all' | 'open_only' | 'draft_only';
type SortKey = 'status' | 'updated' | 'created' | 'repo' | 'checks' | 'review' | 'threads' | 'size' | 'title';
type SortDir = 'asc' | 'desc';

interface SnoozeEntry {
  headSha: string;
  updatedAt: string;
  snoozedAt: string;
}

const LS_REPOS = 'dr.reviewPrs.selectedRepos';
const LS_LABELS = 'dr.reviewPrs.selectedLabels';
const LS_TEAMS = 'dr.reviewPrs.selectedTeams';
const LS_DRAFT = 'dr.reviewPrs.draftFilter';
const LS_SORT_KEY = 'dr.reviewPrs.sortKey';
const LS_SORT_DIR = 'dr.reviewPrs.sortDir';
const LS_SNOOZED = 'dr.reviewPrs.snoozed';
const CLIENT_CACHE_TTL_MS = 60_000;

const VALID_SORT_KEYS: SortKey[] = ['status', 'updated', 'created', 'repo', 'checks', 'review', 'threads', 'size', 'title'];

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

function readSnoozedMap(): Record<string, SnoozeEntry> {
  try {
    const raw = localStorage.getItem(LS_SNOOZED);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, SnoozeEntry>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function isPrSnoozed(pr: ReviewPrItem, map: Record<string, SnoozeEntry>): boolean {
  const entry = map[pr.id];
  if (!entry) return false;
  // Automatycznie budzimy PR, jeśli zmienił się commit (headSha) lub pojawiła się nowsza aktywność (updatedAt)
  if (entry.headSha && pr.headSha && pr.headSha !== entry.headSha) return false;
  if (entry.updatedAt && pr.updatedAt && pr.updatedAt > entry.updatedAt) return false;
  return true;
}

function saveLocal(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* ignore */
  }
}

const clientCache = new Map<string, { cachedAt: number; data: ReviewPrsResponse }>();

function cacheKeyFor(state: MyPrStateFilter, teams: string[]): string {
  const norm = [...teams].map((t) => t.toLowerCase()).sort().join(',');
  return `${state}|${norm}`;
}

function readClientCache(state: MyPrStateFilter, teams: string[]): ReviewPrsResponse | null {
  const key = cacheKeyFor(state, teams);
  const now = Date.now();
  const mem = clientCache.get(key);
  if (mem && now - mem.cachedAt < CLIENT_CACHE_TTL_MS) return mem.data;
  try {
    const raw = sessionStorage.getItem(`dr.reviewPrs.cache.${key}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { cachedAt?: number; data?: ReviewPrsResponse };
    if (typeof parsed.cachedAt === 'number' && parsed.data && now - parsed.cachedAt < CLIENT_CACHE_TTL_MS) {
      clientCache.set(key, { cachedAt: parsed.cachedAt, data: parsed.data });
      return parsed.data;
    }
  } catch {
    /* ignore storage errors */
  }
  return null;
}

function writeClientCache(state: MyPrStateFilter, teams: string[], data: ReviewPrsResponse): void {
  const key = cacheKeyFor(state, teams);
  const entry = { cachedAt: Date.now(), data };
  clientCache.set(key, entry);
  try {
    sessionStorage.setItem(`dr.reviewPrs.cache.${key}`, JSON.stringify(entry));
  } catch {
    /* ignore quota errors */
  }
}

export interface ReviewPrefetchSummary {
  attentionCount: number;
  totalCount: number;
  urgentPrs: ReviewPrItem[];
}

/** Zwraca pełną odpowiedź Review Radar dla otwartych PR-ów (z zapisanymi teamami i cache sesji). */
export async function prefetchReviewPrsData(forceRefresh = false): Promise<ReviewPrsResponse | null> {
  const savedTeams = readSavedStringList(LS_TEAMS);
  if (!forceRefresh) {
    const cached = readClientCache('open', savedTeams);
    if (cached) return cached;
  }
  try {
    const res = await api.reviewPrs('open', forceRefresh, savedTeams);
    writeClientCache('open', savedTeams, res);
    return res;
  } catch {
    return null;
  }
}

export async function prefetchReviewPrsOpen(): Promise<ReviewPrefetchSummary | null> {
  const res = await prefetchReviewPrsData(false);
  if (!res) return null;
  const snoozed = readSnoozedMap();
  const urgentPrs = res.prs
    .filter((p) => p.needsMyAttention && !isPrSnoozed(p, snoozed))
    .sort((a, b) => RADAR_PRIORITY[a.radarStatus] - RADAR_PRIORITY[b.radarStatus] || b.updatedAt.localeCompare(a.updatedAt));
  return {
    attentionCount: urgentPrs.length,
    totalCount: res.totalCount,
    urgentPrs: urgentPrs.slice(0, 4),
  };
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

function defaultDirFor(key: SortKey): SortDir {
  return key === 'updated' || key === 'created' || key === 'threads' || key === 'size' ? 'desc' : 'asc';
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

const RADAR_PRIORITY: Record<ReviewRadarStatus, number> = {
  re_review_needed: 0,
  review_requested: 1,
  reply_needed: 2,
  team_review: 3,
  waiting_author: 4,
  draft: 5,
  done: 6,
  merged: 7,
  closed: 8,
};

const RADAR_ICON: Record<ReviewRadarStatus, string> = {
  re_review_needed: '🔥',
  review_requested: '👀',
  reply_needed: '💬',
  team_review: '👥',
  waiting_author: '⏳',
  done: '✅',
  draft: '📝',
  merged: '🟣',
  closed: '⛔',
};

const MY_REVIEW_ICON: Record<MyReviewState, string> = {
  NONE: '·',
  APPROVED: '✓',
  CHANGES_REQUESTED: '✗',
  COMMENTED: '💬',
  DISMISSED: '⊘',
};

function isWaitingBucket(status: ReviewRadarStatus): boolean {
  return status === 'waiting_author' || status === 'draft';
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

function normalizeUrl(u: string): string {
  return u.trim().replace(/\/+$/, '').toLowerCase();
}

export interface ReviewRadarBoardProps {
  focused?: boolean;
  sessions: SessionSummary[];
  myPrsCount: number | null;
  onSummaryChange?: (summary: ReviewPrefetchSummary | null) => void;
  onPickForReview: (url: string) => void;
  onOpenSession: (id: string) => void;
  onSwitchToMyPrs?: () => void;
}

export function ReviewRadarBoard({
  focused = true,
  sessions,
  myPrsCount,
  onSummaryChange,
  onPickForReview,
  onOpenSession,
  onSwitchToMyPrs,
}: ReviewRadarBoardProps) {
  const { lang, t } = useLang();
  const { replayEventVoice } = useAutomations();
  const [stateFilter, setStateFilter] = useState<MyPrStateFilter>('open');
  const [data, setData] = useState<ReviewPrsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [err, setErr] = useState('');

  const [search, setSearch] = useState('');
  const [selectedRepos, setSelectedRepos] = useState<string[]>(() => readSavedStringList(LS_REPOS));
  const [repoMenuOpen, setRepoMenuOpen] = useState(false);
  const [repoSearch, setRepoSearch] = useState('');
  const [selectedLabels, setSelectedLabels] = useState<string[]>(() => readSavedStringList(LS_LABELS));
  const [labelMenuOpen, setLabelMenuOpen] = useState(false);
  const [labelSearch, setLabelSearch] = useState('');
  const [selectedTeams, setSelectedTeams] = useState<string[]>(() => readSavedStringList(LS_TEAMS));
  const [teamMenuOpen, setTeamMenuOpen] = useState(false);
  const [teamSearch, setTeamSearch] = useState('');
  const [draftFilter, setDraftFilter] = useState<DraftFilter>(readSavedDraft);
  const [bucket, setBucket] = useState<RadarBucket>('all');
  const [snoozedMap, setSnoozedMap] = useState<Record<string, SnoozeEntry>>(readSnoozedMap);
  const [showSnoozed, setShowSnoozed] = useState(false);

  const initialKey = useMemo(readSavedSortKey, []);
  const [sortKey, setSortKey] = useState<SortKey>(initialKey);
  const [sortDir, setSortDir] = useState<SortDir>(() => readSavedSortDir(initialKey));

  const [previewPr, setPreviewPr] = useState<ReviewPrItem | null>(null);
  const [aiBusyId, setAiBusyId] = useState<string | null>(null);
  const [aiStatusById, setAiStatusById] = useState<Record<string, AirflowPrStatusResponse>>({});
  const [, setClockTick] = useState(0);
  const repoMenuRef = useRef<HTMLDivElement>(null);
  const labelMenuRef = useRef<HTMLDivElement>(null);
  const teamMenuRef = useRef<HTMLDivElement>(null);

  const checkPrAiStatus = async (pr: ReviewPrItem) => {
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

  useEffect(() => {
    const id = setInterval(() => setClockTick((v) => v + 1), 5_000);
    return () => clearInterval(id);
  }, []);

  const publishOpenSummary = useCallback(
    (res: ReviewPrsResponse, sMap: Record<string, SnoozeEntry>) => {
      const urgentPrs = res.prs
        .filter((p) => p.needsMyAttention && !isPrSnoozed(p, sMap))
        .sort((a, b) => RADAR_PRIORITY[a.radarStatus] - RADAR_PRIORITY[b.radarStatus] || b.updatedAt.localeCompare(a.updatedAt));
      onSummaryChange?.({
        attentionCount: urgentPrs.length,
        totalCount: res.totalCount,
        urgentPrs: urgentPrs.slice(0, 4),
      });
    },
    [onSummaryChange],
  );

  const load = useCallback(
    async (state: MyPrStateFilter, teams: string[], forceRefresh = false) => {
      if (!forceRefresh) {
        const cached = readClientCache(state, teams);
        if (cached) {
          setData(cached);
          setErr('');
          setLoading(false);
          if (state === 'open') publishOpenSummary(cached, readSnoozedMap());
          return;
        }
      }
      if (forceRefresh || data) setRefreshing(true);
      else setLoading(true);
      setErr('');
      try {
        const res = await api.reviewPrs(state, forceRefresh, teams);
        writeClientCache(state, teams, res);
        setData(res);
        if (state === 'open') publishOpenSummary(res, readSnoozedMap());
      } catch (e) {
        setErr(e instanceof Error ? e.message : String(e));
        if (state === 'open') onSummaryChange?.(null);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [onSummaryChange, publishOpenSummary],
  );

  const selectedTeamsKey = useMemo(() => [...selectedTeams].map((x) => x.toLowerCase()).sort().join(','), [selectedTeams]);

  useEffect(() => {
    setBucket('all');
    load(stateFilter, selectedTeams, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stateFilter, selectedTeamsKey, load]);

  useEffect(() => {
    if (!repoMenuOpen && !labelMenuOpen && !teamMenuOpen) return;
    const onDocClick = (e: MouseEvent) => {
      const target = e.target as Node;
      if (repoMenuOpen && repoMenuRef.current && !repoMenuRef.current.contains(target)) setRepoMenuOpen(false);
      if (labelMenuOpen && labelMenuRef.current && !labelMenuRef.current.contains(target)) setLabelMenuOpen(false);
      if (teamMenuOpen && teamMenuRef.current && !teamMenuRef.current.contains(target)) setTeamMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setRepoMenuOpen(false);
        setLabelMenuOpen(false);
        setTeamMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      window.removeEventListener('keydown', onKey);
    };
  }, [repoMenuOpen, labelMenuOpen, teamMenuOpen]);

  const prs = data?.prs ?? [];

  const sessionByPrUrl = useMemo(() => {
    const m = new Map<string, SessionSummary>();
    for (const s of sessions) {
      if (s.url) m.set(normalizeUrl(s.url), s);
    }
    return m;
  }, [sessions]);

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
    updateSelectedLabels(exists ? selectedLabels.filter((l) => l.toLowerCase() !== lower) : [...selectedLabels, name]);
  };

  const updateSelectedTeams = (next: string[]) => {
    setSelectedTeams(next);
    saveLocal(LS_TEAMS, JSON.stringify(next));
  };

  const toggleTeam = (combinedSlug: string) => {
    const lower = combinedSlug.toLowerCase();
    const exists = selectedTeams.some((x) => x.toLowerCase() === lower);
    updateSelectedTeams(
      exists ? selectedTeams.filter((x) => x.toLowerCase() !== lower) : [...selectedTeams, combinedSlug],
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
    if (sortKey === key) toggleSortDir();
    else updateSortKey(key);
  };

  const toggleSnooze = (pr: ReviewPrItem) => {
    const currentlySnoozed = isPrSnoozed(pr, snoozedMap);
    const next = { ...snoozedMap };
    const prRef = `${pr.repoName}#${pr.number}`;
    if (currentlySnoozed) {
      delete next[pr.id];
      toast(t.rrUnsnoozedToast(prRef), 'ok');
    } else {
      next[pr.id] = { headSha: pr.headSha, updatedAt: pr.updatedAt, snoozedAt: new Date().toISOString() };
      toast(t.rrSnoozedToast(prRef), 'info');
    }
    setSnoozedMap(next);
    saveLocal(LS_SNOOZED, JSON.stringify(next));
    if (data && stateFilter === 'open') {
      publishOpenSummary(data, next);
    }
  };

  const selectedRepoSet = useMemo(() => new Set(selectedRepos), [selectedRepos]);
  const selectedLabelSet = useMemo(() => new Set(selectedLabels.map((l) => l.toLowerCase())), [selectedLabels]);
  const selectedTeamSet = useMemo(() => new Set(selectedTeams.map((x) => x.toLowerCase())), [selectedTeams]);
  const myTeams = data?.myTeams ?? [];

  const teamPrCounts = useMemo(() => {
    const m = new Map<string, number>();
    for (const p of prs) {
      for (const team of p.requestedTeams) {
        const lower = team.toLowerCase();
        m.set(lower, (m.get(lower) ?? 0) + 1);
      }
    }
    return m;
  }, [prs]);

  const visibleTeamOptions = useMemo(() => {
    const q = teamSearch.trim().toLowerCase();
    if (!q) return myTeams;
    return myTeams.filter(
      (tm) =>
        tm.combinedSlug.toLowerCase().includes(q) ||
        tm.name.toLowerCase().includes(q) ||
        tm.org.toLowerCase().includes(q),
    );
  }, [myTeams, teamSearch]);

  const snoozedCount = useMemo(() => prs.filter((p) => isPrSnoozed(p, snoozedMap)).length, [prs, snoozedMap]);

  const preFiltered = useMemo(() => {
    const applyDraft = stateFilter === 'open' || stateFilter === 'all';
    return prs.filter((p) => {
      if (!showSnoozed && isPrSnoozed(p, snoozedMap)) return false;
      if (selectedRepoSet.size > 0 && !selectedRepoSet.has(p.repo)) return false;
      if (selectedLabelSet.size > 0 && !p.labels.some((l) => selectedLabelSet.has(l.name.toLowerCase()))) return false;
      if (applyDraft) {
        if (draftFilter === 'open_only' && p.isDraft) return false;
        if (draftFilter === 'draft_only' && !p.isDraft) return false;
      }
      return true;
    });
  }, [prs, showSnoozed, snoozedMap, selectedRepoSet, selectedLabelSet, draftFilter, stateFilter]);

  const kpi = useMemo(() => {
    let attention = 0;
    let team = 0;
    let waiting = 0;
    let done = 0;
    for (const p of preFiltered) {
      if (p.needsMyAttention) attention++;
      else if (p.radarStatus === 'team_review') team++;
      else if (isWaitingBucket(p.radarStatus)) waiting++;
      else if (p.radarStatus === 'done') done++;
    }
    return { total: preFiltered.length, attention, team, waiting, done };
  }, [preFiltered]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return preFiltered.filter((p) => {
      if (bucket === 'attention' && !p.needsMyAttention) return false;
      if (bucket === 'team' && p.radarStatus !== 'team_review') return false;
      if (bucket === 'waiting' && !isWaitingBucket(p.radarStatus)) return false;
      if (bucket === 'done' && p.radarStatus !== 'done') return false;
      if (q) {
        const hay = `${p.title} #${p.number} ${p.repo} @${p.author.login} ${p.headRefName} ${p.baseRefName} ${p.labels.map((l) => l.name).join(' ')}`.toLowerCase();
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
            (RADAR_PRIORITY[a.radarStatus] - RADAR_PRIORITY[b.radarStatus]) * dir ||
            b.updatedAt.localeCompare(a.updatedAt)
          );
        case 'repo':
          return (a.repo.localeCompare(b.repo) || a.number - b.number) * dir;
        case 'checks': {
          const rank = (p: ReviewPrItem) =>
            p.checks.state === 'FAILURE' ? 0 : p.checks.state === 'PENDING' ? 1 : p.checks.state === 'SUCCESS' ? 2 : 3;
          return (rank(a) - rank(b)) * dir || b.updatedAt.localeCompare(a.updatedAt);
        }
        case 'review': {
          const rank = (p: ReviewPrItem) =>
            p.myLastReviewState === 'NONE'
              ? 0
              : p.myLastReviewState === 'CHANGES_REQUESTED'
                ? 1
                : p.myLastReviewState === 'COMMENTED'
                  ? 2
                  : p.myLastReviewState === 'DISMISSED'
                    ? 3
                    : 4;
          return (rank(a) - rank(b)) * dir || b.updatedAt.localeCompare(a.updatedAt);
        }
        case 'threads':
          return (
            (a.threadsAwaitingMyReply - b.threadsAwaitingMyReply ||
              a.myUnresolvedThreads - b.myUnresolvedThreads ||
              a.unresolvedThreads - b.unresolvedThreads) * dir
          );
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
    <section id="review-radar" className={`my-prs-board review-radar-board ${focused ? 'focused' : ''}`} aria-labelledby="review-radar-heading">
      <div className="my-prs-shell">
        <div className="my-prs-head">
          <div className="my-prs-head-left">
            <div className="my-prs-title-row">
              <h2 id="review-radar-heading">
                <span className="my-prs-icon" aria-hidden>
                  👀
                </span>
                {t.rrTitle}
              </h2>
              {onSwitchToMyPrs && (
                <div className="board-scope-switch" role="tablist">
                  <button type="button" role="tab" aria-selected={false} className="board-scope-btn" onClick={onSwitchToMyPrs}>
                    📋 {t.myPrsNav}
                    {myPrsCount !== null && <span className="board-scope-count">{myPrsCount}</span>}
                  </button>
                  <button type="button" role="tab" aria-selected={true} className="board-scope-btn on">
                    👀 {t.reviewRadarNav}
                    {data && <span className="board-scope-count urgent">{kpi.attention}</span>}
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
            <p className="my-prs-sub">{t.rrSubtitle}</p>
          </div>

          <div className="my-prs-head-actions">
            {data?.fetchedAt && (() => {
              const ageMs = Date.now() - new Date(data.fetchedAt).getTime();
              const leftSec = Math.max(0, Math.ceil((CLIENT_CACHE_TTL_MS - ageMs) / 1000));
              return (
                <span className={`my-prs-synced ${leftSec > 0 ? 'cached' : ''}`} title={new Date(data.fetchedAt).toLocaleString()}>
                  {leftSec > 0 ? `⚡ cache ${leftSec}s` : formatRelative(data.fetchedAt, lang)}
                </span>
              );
            })()}
            <button
              type="button"
              className="my-prs-btn refresh"
              onClick={() => load(stateFilter, selectedTeams, true)}
              disabled={loading || refreshing}
            >
              <span className={refreshing ? 'spin-inline' : ''} aria-hidden>
                ↻
              </span>
              {refreshing ? t.myPrsRefreshing : t.myPrsRefresh}
            </button>
          </div>
        </div>

        {/* Karty KPI: klikalne filtry „czy jestem potrzebny?” */}
        {stateFilter === 'open' && !err && (
          <div className="my-prs-kpi-strip" role="group" aria-label={t.rrColStatus}>
            <button
              type="button"
              className={`kpi-card ${bucket === 'all' ? 'on' : ''}`}
              onClick={() => setBucket('all')}
            >
              <span className="kpi-num">{kpi.total}</span>
              <span className="kpi-label">{t.rrKpiTotal}</span>
            </button>
            <button
              type="button"
              className={`kpi-card kpi-bad ${bucket === 'attention' ? 'on' : ''}`}
              onClick={() => setBucket((b) => (b === 'attention' ? 'all' : 'attention'))}
            >
              <span className="kpi-num">{kpi.attention}</span>
              <span className="kpi-label">🔥 {t.rrKpiAttention}</span>
            </button>
            <button
              type="button"
              className={`kpi-card kpi-accent ${bucket === 'team' ? 'on' : ''}`}
              onClick={() => {
                if (selectedTeams.length === 0) {
                  setTeamMenuOpen(true);
                } else {
                  setBucket((b) => (b === 'team' ? 'all' : 'team'));
                }
              }}
              title={selectedTeams.length === 0 ? t.rrTeamsPickHint : undefined}
            >
              <span className="kpi-num">{kpi.team}</span>
              <span className="kpi-label">
                👥 {selectedTeams.length === 0 ? t.rrKpiTeamNone : t.rrKpiTeam}
              </span>
            </button>
            <button
              type="button"
              className={`kpi-card kpi-muted ${bucket === 'waiting' ? 'on' : ''}`}
              onClick={() => setBucket((b) => (b === 'waiting' ? 'all' : 'waiting'))}
            >
              <span className="kpi-num">{kpi.waiting}</span>
              <span className="kpi-label">⏳ {t.rrKpiWaiting}</span>
            </button>
            <button
              type="button"
              className={`kpi-card kpi-ok ${bucket === 'done' ? 'on' : ''}`}
              onClick={() => setBucket((b) => (b === 'done' ? 'all' : 'done'))}
            >
              <span className="kpi-num">{kpi.done}</span>
              <span className="kpi-label">✅ {t.rrKpiDone}</span>
            </button>
          </div>
        )}

        {/* Toolbar filtrów */}
        <div className="my-prs-controls">
          <div className="my-prs-toolbar">
            <div className="chip-group" role="tablist" aria-label={t.rrColStatus}>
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

            {/* Multi-select repozytoriów */}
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

            {/* Multi-select labelek */}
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

            {/* Multi-select teamów z GitHuba — domyślnie tylko mój user, opcjonalnie dodaj konkretne teamy */}
            <div className="repo-picker-wrap" ref={teamMenuRef}>
              <button
                type="button"
                className={`repo-picker-btn ${selectedTeams.length > 0 ? 'on' : ''}`}
                onClick={() => setTeamMenuOpen((v) => !v)}
                aria-expanded={teamMenuOpen}
                aria-haspopup="listbox"
              >
                <span>👥</span>
                <span>
                  {selectedTeams.length > 0
                    ? t.rrSelectedTeams(selectedTeams.length, myTeams.length || selectedTeams.length)
                    : t.rrTeamsOnlyMe(myTeams.length)}
                </span>
                <span className="repo-caret" aria-hidden>
                  ▾
                </span>
              </button>

              {teamMenuOpen && (
                <div className="repo-popover team-popover" role="dialog" aria-label={t.rrTeamsTitle}>
                  <div className="team-popover-hint">{t.rrTeamsPopoverHint}</div>
                  <div className="repo-popover-top">
                    <input
                      type="text"
                      className="repo-popover-search"
                      placeholder={t.rrTeamsSearch}
                      value={teamSearch}
                      onChange={(e) => setTeamSearch(e.target.value)}
                      autoFocus
                    />
                    <div className="repo-popover-actions">
                      <button
                        type="button"
                        className="ghost repo-mini-btn"
                        onClick={() => updateSelectedTeams([])}
                        disabled={selectedTeams.length === 0}
                      >
                        {t.rrTeamsResetOnlyMe}
                      </button>
                    </div>
                  </div>
                  {data?.teamsError ? (
                    <div className="team-popover-error">
                      <span>⚠️ {data.teamsError}</span>
                    </div>
                  ) : (
                    <div className="repo-popover-list" role="listbox" aria-multiselectable="true">
                      {visibleTeamOptions.map((tm) => {
                        const checked = selectedTeamSet.has(tm.combinedSlug.toLowerCase());
                        const count = teamPrCounts.get(tm.combinedSlug.toLowerCase());
                        return (
                          <label key={tm.combinedSlug} className={`repo-opt ${checked ? 'on' : ''}`}>
                            <input type="checkbox" checked={checked} onChange={() => toggleTeam(tm.combinedSlug)} />
                            <span className="repo-opt-name team-opt-name">
                              <span className="team-opt-slug">@{tm.combinedSlug}</span>
                              {tm.name.toLowerCase() !== tm.slug.toLowerCase() && (
                                <span className="team-opt-sub">{tm.name}</span>
                              )}
                            </span>
                            {typeof count === 'number' && count > 0 && <span className="repo-opt-count">{count}</span>}
                          </label>
                        );
                      })}
                      {visibleTeamOptions.length === 0 && (
                        <div className="repo-opt-empty muted">
                          {myTeams.length === 0 ? t.rrTeamsEmpty : '—'}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

            {snoozedCount > 0 && (
              <button
                type="button"
                className={`chip snooze-toggle-chip ${showSnoozed ? 'on' : ''}`}
                aria-pressed={showSnoozed}
                onClick={() => setShowSnoozed((v) => !v)}
              >
                🙈 {t.rrSnoozedToggle(snoozedCount)}
              </button>
            )}
          </div>

          <div className="my-prs-toolbar secondary">
            <input
              type="text"
              className="my-prs-search"
              placeholder={t.rrSearchPlaceholder}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label={t.rrSearchPlaceholder}
            />

            <div className="sort-control">
              <label className="sort-label" htmlFor="review-prs-sort">
                ↕ {t.myPrsSortLabel}:
              </label>
              <select
                id="review-prs-sort"
                className="sort-select"
                value={sortKey}
                onChange={(e) => updateSortKey(e.target.value as SortKey)}
              >
                <option value="status">{t.myPrsSortStatus}</option>
                <option value="updated">{t.myPrsSortUpdated}</option>
                <option value="created">{t.myPrsSortCreated}</option>
                <option value="repo">{t.myPrsSortRepo}</option>
                <option value="checks">{t.myPrsSortChecks}</option>
                <option value="review">{t.rrColMyReview}</option>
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

          {(selectedRepos.length > 0 || selectedLabels.length > 0 || selectedTeams.length > 0) && (
            <div className="active-repo-chips">
              {selectedTeams.map((tm) => (
                <button
                  key={`t:${tm}`}
                  type="button"
                  className="active-repo-chip team-chip"
                  onClick={() => toggleTeam(tm)}
                  title={`${t.remove}: @${tm}`}
                >
                  <span>👥 @{tm}</span>
                  <span aria-hidden>✕</span>
                </button>
              ))}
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

        {/* Tabela / Stany */}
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
            <button type="button" onClick={() => load(stateFilter, selectedTeams, true)}>
              ↻ {t.myPrsRetry}
            </button>
          </div>
        ) : sorted.length === 0 ? (
          <div className="my-prs-empty">
            <div className="my-prs-empty-emoji">{hasFilters ? '🔎' : '🎉'}</div>
            <p>{hasFilters ? t.myPrsEmptyFiltered : t.rrEmpty}</p>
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
                        {t.rrColStatus}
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
                        {t.rrColMyReview}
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
                    const existingSession = sessionByPrUrl.get(normalizeUrl(pr.url));
                    const snoozed = isPrSnoozed(pr, snoozedMap);
                    const aiRes = aiStatusById[pr.id];
                    const aiBusy = aiBusyId === pr.id;
                    return (
                      <Fragment key={pr.id}>
                      <tr
                        className={`pr-row radar-row radar-${pr.radarStatus} ${pr.needsMyAttention ? 'needs-me' : ''} ${snoozed ? 'is-snoozed' : ''}`}
                      >
                        <td className="col-status">
                          <div className="radar-status-cell">
                            <span className={`board-pill st-rr-${pr.radarStatus}`}>
                              <span aria-hidden>{RADAR_ICON[pr.radarStatus]}</span>
                              {t.rrStatus[pr.radarStatus]}
                            </span>
                            <span className={`radar-reason ${pr.needsMyAttention ? 'hot' : ''}`}>
                              {t.rrReason(pr.radarReason)}
                            </span>
                          </div>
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
                            <span className="pr-author-chip" title={`@${pr.author.login}`}>
                              {pr.author.avatarUrl ? (
                                <img src={pr.author.avatarUrl} alt="" className="rv-avatar" />
                              ) : (
                                <span className="rv-fallback">{pr.author.login.slice(0, 1).toUpperCase()}</span>
                              )}
                              <span>@{pr.author.login}</span>
                            </span>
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
                            <span className={`my-rev-pill mrs-${pr.myLastReviewState.toLowerCase()}`}>
                              <span aria-hidden>{MY_REVIEW_ICON[pr.myLastReviewState]}</span>
                              {t.rrMyReviewState[pr.myLastReviewState]}
                            </span>
                            <div className="my-rev-meta">
                              {pr.myLastReviewAt && (
                                <span className="muted" title={new Date(pr.myLastReviewAt).toLocaleString()}>
                                  {formatRelative(pr.myLastReviewAt, lang)}
                                </span>
                              )}
                              {pr.myLastReviewAt && pr.reviewDecision !== 'NONE' && <span className="muted">·</span>}
                              {pr.reviewDecision !== 'NONE' && (
                                <span className={`rev-decision rev-${pr.reviewDecision.toLowerCase()}`}>
                                  {t.myPrsReviewDecision[pr.reviewDecision]}
                                </span>
                              )}
                            </div>
                          </div>
                        </td>

                        <td className="col-threads">
                          <div className="threads-cell">
                            {pr.threadsAwaitingMyReply > 0 ? (
                              <span className="thread-pill reply-hot">💬 {t.rrReplyWaiting(pr.threadsAwaitingMyReply)}</span>
                            ) : pr.myUnresolvedThreads > 0 ? (
                              <span className="thread-pill unresolved">💬 {t.rrYourThreads(pr.myUnresolvedThreads)}</span>
                            ) : pr.unresolvedThreads > 0 ? (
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
                            {existingSession ? (
                              <button
                                type="button"
                                className="fix-trigger-btn resume-btn"
                                onClick={() => onOpenSession(existingSession.id)}
                              >
                                🍿 {t.rrResumeBtn}
                              </button>
                            ) : (
                              pr.state === 'OPEN' && (
                                <button
                                  type="button"
                                  className={`fix-trigger-btn ${pr.needsMyAttention ? 'urgent' : ''}`}
                                  onClick={() => onPickForReview(pr.url)}
                                >
                                  🎬 {t.rrReviewBtn}
                                </button>
                              )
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
                            {pr.state === 'OPEN' && (
                              <button
                                type="button"
                                className={`icon-btn snooze-btn ${snoozed ? 'on' : ''}`}
                                title={snoozed ? t.rrUnsnoozeTitle : t.rrSnoozeTitle}
                                aria-label={snoozed ? t.rrUnsnoozeBtn : t.rrSnoozeBtn}
                                onClick={() => toggleSnooze(pr)}
                              >
                                {snoozed ? '🔔' : '🙈'}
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
              <span className="muted">{t.myPrsShowingOf(sorted.length, data?.totalCount ?? sorted.length)}</span>
            </div>
          </>
        )}
      </div>
      {previewPr && (
        <PrPreviewModal
          target={{ url: previewPr.url, title: previewPr.title, repo: previewPr.repo, number: previewPr.number }}
          onClose={() => setPreviewPr(null)}
          onPickForReview={previewPr.state === 'OPEN' ? onPickForReview : undefined}
        />
      )}
    </section>
  );
}

function ChecksBadge({ pr, noneLabel }: { pr: ReviewPrItem; noneLabel: string }) {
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
