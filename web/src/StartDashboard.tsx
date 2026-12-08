import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AirflowEvent,
  MyPrItem,
  MyPrsResponse,
  PrBoardStatus,
  ReviewPrItem,
  ReviewPrsResponse,
  SessionSummary,
  UiLang,
  WatchedPrsResponse,
} from '@dr/shared';
import { api } from './api';
import { AmpVerticalSwitch, JobFeatureSlider, playCockpitSound, useAutomations } from './AutomationsBoard';
import { burst, centerOf, toast } from './fx';
import { useLang } from './i18n';
import { prefetchMyPrsData } from './MyPrsBoard';
import { prefetchReviewPrsData } from './ReviewRadarBoard';
import { useVibe } from './theme';
import { prefetchWatchedPrsData } from './WatchedPrsBoard';
import './dashboard.css';

export interface StartDashboardProps {
  sessions: SessionSummary[];
  onOpenSession: (sessionId: string) => void;
  onOpenMyPrs: () => void;
  onOpenToReview: () => void;
  onOpenWatched: () => void;
  onOpenCodeReview: (prUrl?: string, sub?: 'new' | 'recent') => void;
  onOpenAutomations: () => void;
  onMyPrsCountChange?: (count: number) => void;
}

type EventFilter = 'all' | 'my-prs' | 'to-review' | 'ai';

interface DashboardFeedItem {
  id: string;
  source: 'automation' | 'live-signal';
  category: 'my-prs' | 'to-review' | 'ai';
  primaryTarget: 'prs' | 'reviews' | 'review' | 'automations';
  severity: 'ok' | 'info' | 'warn' | 'bad';
  title: string;
  subtitle?: string;
  detail?: string;
  prUrl?: string;
  aiTag?: string;
  createdAt: string;
  rawEvent?: AirflowEvent;
}

const BOARD_STATUS_ORDER: PrBoardStatus[] = [
  'ready_to_merge',
  'conflicts',
  'ci_failing',
  'changes_requested',
  'ci_running',
  'awaiting_review',
];

const BOARD_STATUS_ICON: Record<PrBoardStatus, string> = {
  ready_to_merge: '✅',
  conflicts: '⚠️',
  ci_failing: '❌',
  changes_requested: '🛠️',
  ci_running: '⏳',
  awaiting_review: '👀',
  draft: '📝',
  merged: '🟣',
  closed: '⚫',
};

function formatAgo(iso: string | undefined, nowMs: number, lang: UiLang): string {
  if (!iso) return '—';
  const diffSec = Math.max(0, Math.floor((nowMs - new Date(iso).getTime()) / 1000));
  if (diffSec < 10) return lang === 'pl' ? 'teraz' : lang === 'es' ? 'ahora' : 'just now';
  if (diffSec < 60) return lang === 'pl' ? `${diffSec}s temu` : lang === 'es' ? `hace ${diffSec}s` : `${diffSec}s ago`;
  const m = Math.floor(diffSec / 60);
  if (m < 60) return lang === 'pl' ? `${m}m temu` : lang === 'es' ? `hace ${m}m` : `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return lang === 'pl' ? `${h}h temu` : lang === 'es' ? `hace ${h}h` : `${h}h ago`;
  const d = Math.floor(h / 24);
  return lang === 'pl' ? `${d}d temu` : lang === 'es' ? `hace ${d}d` : `${d}d ago`;
}

function classifyEvent(ev: AirflowEvent): { category: 'my-prs' | 'to-review' | 'ai'; primaryTarget: 'prs' | 'reviews' | 'review' | 'automations' } {
  if (ev.kind === 'ai_summary' || ev.kind === 'ai_task' || ev.kind === 'system_test') {
    return { category: 'ai', primaryTarget: 'automations' };
  }
  if (ev.jobId === 'review-radar-watch' || ev.kind.startsWith('review_')) {
    return { category: 'to-review', primaryTarget: 'reviews' };
  }
  return { category: 'my-prs', primaryTarget: 'prs' };
}

function buildLiveSignals(myPrs: MyPrItem[], reviewPrs: ReviewPrItem[], lang: UiLang): DashboardFeedItem[] {
  const out: DashboardFeedItem[] = [];

  for (const pr of reviewPrs) {
    if (!pr.needsMyAttention) continue;
    const severity = pr.radarStatus === 're_review_needed' ? 'warn' : pr.radarStatus === 'reply_needed' ? 'warn' : 'info';
    const icon = pr.radarStatus === 're_review_needed' ? '🔥' : pr.radarStatus === 'reply_needed' ? '💬' : '👀';
    const verb =
      pr.radarStatus === 're_review_needed'
        ? lang === 'pl'
          ? 'Potrzebny re-review'
          : lang === 'es'
            ? 'Re-review necesario'
            : 'Re-review needed'
        : pr.radarStatus === 'reply_needed'
          ? lang === 'pl'
            ? 'Odpowiedź w Twoim wątku'
            : lang === 'es'
              ? 'Respuesta en tu hilo'
              : 'Reply awaiting you'
          : lang === 'pl'
            ? 'Czeka na Twoje review'
            : lang === 'es'
              ? 'Esperando tu revisión'
              : 'Review requested';
    out.push({
      id: `sig-rev-${pr.id}`,
      source: 'live-signal',
      category: 'to-review',
      primaryTarget: 'reviews',
      severity,
      title: `${icon} ${verb}: ${pr.repoName}#${pr.number} (@${pr.author.login})`,
      subtitle: pr.title,
      prUrl: pr.url,
      createdAt: pr.updatedAt,
    });
  }

  for (const pr of myPrs) {
    if (
      pr.boardStatus !== 'ready_to_merge' &&
      pr.boardStatus !== 'conflicts' &&
      pr.boardStatus !== 'ci_failing' &&
      pr.boardStatus !== 'changes_requested'
    ) {
      continue;
    }
    const sev =
      pr.boardStatus === 'ready_to_merge'
        ? 'ok'
        : pr.boardStatus === 'conflicts' || pr.boardStatus === 'ci_failing'
          ? 'bad'
          : 'warn';
    const label =
      pr.boardStatus === 'ready_to_merge'
        ? lang === 'pl'
          ? `✅ ${pr.repoName}#${pr.number} gotowy do merge`
          : lang === 'es'
            ? `✅ ${pr.repoName}#${pr.number} listo para merge`
            : `✅ ${pr.repoName}#${pr.number} ready to merge`
        : pr.boardStatus === 'conflicts'
          ? lang === 'pl'
            ? `⚠️ Konflikty w ${pr.repoName}#${pr.number}`
            : lang === 'es'
              ? `⚠️ Conflictos en ${pr.repoName}#${pr.number}`
              : `⚠️ Conflicts in ${pr.repoName}#${pr.number}`
          : pr.boardStatus === 'ci_failing'
            ? lang === 'pl'
              ? `❌ Padło CI w ${pr.repoName}#${pr.number}`
              : lang === 'es'
                ? `❌ CI fallando en ${pr.repoName}#${pr.number}`
                : `❌ CI failing on ${pr.repoName}#${pr.number}`
            : lang === 'pl'
              ? `🛠️ Poproszono o zmiany w ${pr.repoName}#${pr.number}`
              : lang === 'es'
                ? `🛠️ Cambios pedidos en ${pr.repoName}#${pr.number}`
                : `🛠️ Changes requested on ${pr.repoName}#${pr.number}`;
    out.push({
      id: `sig-my-${pr.id}`,
      source: 'live-signal',
      category: 'my-prs',
      primaryTarget: 'prs',
      severity: sev,
      title: label,
      subtitle: pr.title,
      prUrl: pr.url,
      createdAt: pr.updatedAt,
    });
  }

  return out.sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 14);
}

export function StartDashboard({
  sessions,
  onOpenSession,
  onOpenMyPrs,
  onOpenToReview,
  onOpenWatched,
  onOpenCodeReview,
  onOpenAutomations,
  onMyPrsCountChange,
}: StartDashboardProps) {
  const { lang, t } = useLang();
  const { isHacker } = useVibe();
  const { snap: autoSnap, unread: autoUnread, busyJob, busyAiTask, patch, runJob, runAiTask, updateAiTask, replayEventVoice } =
    useAutomations();

  const [myPrsData, setMyPrsData] = useState<MyPrsResponse | null>(null);
  const [reviewData, setReviewData] = useState<ReviewPrsResponse | null>(null);
  const [watchedData, setWatchedData] = useState<WatchedPrsResponse | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [eventFilter, setEventFilter] = useState<EventFilter>('all');
  const [quickPrUrl, setQuickPrUrl] = useState('');
  const [aiBusyUrl, setAiBusyUrl] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const runQuickPrAiStatus = async (prUrl: string) => {
    if (aiBusyUrl) return;
    setAiBusyUrl(prUrl);
    try {
      await api.airflowPrStatus({ prUrl });
    } catch (e) {
      toast(`😬 ${e instanceof Error ? e.message : String(e)}`, 'warn');
    } finally {
      setAiBusyUrl(null);
    }
  };
  const [masterFx, setMasterFx] = useState<'on' | 'off' | null>(null);
  const masterTimerRef = useRef<number | null>(null);

  const loadAll = useCallback(
    async (force = false) => {
      setRefreshing(true);
      try {
        const [mine, rev, watched] = await Promise.all([
          prefetchMyPrsData(force),
          prefetchReviewPrsData(force),
          prefetchWatchedPrsData(force),
        ]);
        if (mine) {
          setMyPrsData(mine);
          const openNonDraft = mine.prs.filter((p) => !p.isDraft && p.boardStatus !== 'draft').length;
          onMyPrsCountChange?.(openNonDraft);
        }
        if (rev) setReviewData(rev);
        if (watched) setWatchedData(watched);
      } finally {
        setRefreshing(false);
      }
    },
    [onMyPrsCountChange],
  );

  useEffect(() => {
    void loadAll(false);
    const id = window.setInterval(() => setNowMs(Date.now()), 15_000);
    return () => {
      window.clearInterval(id);
      if (masterTimerRef.current) window.clearTimeout(masterTimerRef.current);
    };
  }, [loadAll]);

  // Tylko otwarte PR-y bez draftów
  const myPrs = useMemo(
    () => (myPrsData?.prs ?? []).filter((p) => p.state === 'OPEN' && !p.isDraft && p.boardStatus !== 'draft'),
    [myPrsData],
  );
  const reviewPrs = reviewData?.prs ?? [];
  const viewerLogin = myPrsData?.viewer.login ?? reviewData?.viewer.login;

  const sessionByUrl = useMemo(() => {
    const map = new Map<string, SessionSummary>();
    for (const s of sessions) {
      if (s.url) map.set(s.url.trim().replace(/\/+$/, '').toLowerCase(), s);
    }
    return map;
  }, [sessions]);

  const myStats = useMemo(() => {
    const counts: Record<PrBoardStatus, number> = {
      ready_to_merge: 0,
      conflicts: 0,
      ci_failing: 0,
      changes_requested: 0,
      ci_running: 0,
      awaiting_review: 0,
      draft: 0,
      merged: 0,
      closed: 0,
    };
    for (const pr of myPrs) counts[pr.boardStatus] = (counts[pr.boardStatus] ?? 0) + 1;
    const blockers = counts.conflicts + counts.ci_failing + counts.changes_requested;
    return { counts, ready: counts.ready_to_merge, blockers, total: myPrs.length };
  }, [myPrs]);

  const urgentReviews = useMemo(() => {
    return reviewPrs
      .filter((p) => p.needsMyAttention)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }, [reviewPrs]);

  const avgSessionPct = useMemo(() => {
    if (!sessions.length) return 0;
    const sum = sessions.reduce((acc, s) => acc + s.reviewed, 0);
    return Math.round((sum / sessions.length) * 100);
  }, [sessions]);

  const automationEvents = autoSnap?.events ?? [];

  const feedItems: DashboardFeedItem[] = useMemo(() => {
    const fromAuto: DashboardFeedItem[] = automationEvents.map((ev) => {
      const { category, primaryTarget } = classifyEvent(ev);
      return {
        id: ev.id,
        source: 'automation',
        category,
        primaryTarget,
        severity: ev.severity,
        title: ev.title,
        subtitle: ev.prTitle ?? (ev.repo !== 'dopamine.coding' ? ev.repo : undefined),
        detail: ev.detail,
        prUrl: ev.prUrl,
        aiTag: ev.aiProvider ? `${ev.aiProvider}${ev.aiModel ? ` / ${ev.aiModel}` : ''}` : undefined,
        createdAt: ev.createdAt,
        rawEvent: ev,
      };
    });

    const signals = buildLiveSignals(myPrs, reviewPrs, lang);
    // Łączymy eventy z Automations (na górze) z aktywnymi sygnałami z PR-ów (bez duplikowania tego samego PR URL w razie obecności świeżych eventów)
    const combined = fromAuto.length > 0 ? [...fromAuto, ...signals.slice(0, 6)] : signals;
    if (eventFilter === 'all') return combined;
    return combined.filter((item) => item.category === eventFilter);
  }, [automationEvents, myPrs, reviewPrs, lang, eventFilter]);

  const openPrInCodeReview = (prUrl?: string) => {
    if (!prUrl) {
      onOpenCodeReview();
      return;
    }
    const existing = sessionByUrl.get(prUrl.trim().replace(/\/+$/, '').toLowerCase());
    if (existing) {
      onOpenSession(existing.id);
    } else {
      onOpenCodeReview(prUrl, 'new');
    }
  };

  const isAutoOn = Boolean(autoSnap?.config.enabled);
  const enabledWatchersCount = (autoSnap?.jobs ?? []).filter((j) => j.enabled).length;
  const customAiTasks = autoSnap?.customAiTasks ?? [];
  const aiSummaryEnabled = Boolean(autoSnap?.config.aiSummary?.enabled);

  const handleDashboardMasterToggle = (e: React.MouseEvent<HTMLButtonElement>) => {
    const turningOn = !isAutoOn;
    playCockpitSound(turningOn, isHacker);
    const pt = centerOf(e.currentTarget);
    if (pt) {
      if (isHacker) {
        burst(
          pt.x,
          pt.y,
          turningOn ? ['01', '10', '0xFF', 'ARMED', '>>', 'ACK'] : ['00', 'HALT', 'SIGTERM', 'KILL', '0'],
          14,
          135,
          turningOn ? 'hacker-burst on' : 'hacker-burst off',
        );
      } else {
        burst(pt.x, pt.y, turningOn ? ['✈️', '⚡', '🚀', '💚', '✨'] : ['🔴', '🛑', '⚡'], 16, 145);
      }
    }
    setMasterFx(turningOn ? 'on' : 'off');
    if (masterTimerRef.current) window.clearTimeout(masterTimerRef.current);
    masterTimerRef.current = window.setTimeout(() => setMasterFx(null), 950);
    void patch({ enabled: turningOn });
  };

  const handleQuickPrSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = quickPrUrl.trim();
    if (!trimmed) {
      onOpenCodeReview();
      return;
    }
    openPrInCodeReview(trimmed);
  };

  const priorityMyPrs = useMemo(() => {
    const rank: Record<PrBoardStatus, number> = {
      conflicts: 0,
      ci_failing: 1,
      changes_requested: 2,
      ready_to_merge: 3,
      ci_running: 4,
      awaiting_review: 5,
      draft: 6,
      merged: 7,
      closed: 8,
    };
    return [...myPrs].sort((a, b) => rank[a.boardStatus] - rank[b.boardStatus] || b.updatedAt.localeCompare(a.updatedAt)).slice(0, 4);
  }, [myPrs]);

  return (
    <section
      className={`dash-root ${masterFx === 'on' ? 'igniting' : masterFx === 'off' ? 'shutting-down' : ''}`}
      aria-labelledby="dash-heading"
    >
      <div className="dash-shell">
        {/* Nagłówek panelu z przyciskiem synchronizacji */}
        <header className="dash-header">
          <div className="dash-header-left">
            <div className="dash-title-row">
              <h1 id="dash-heading">
                <span className="dash-title-icon" aria-hidden>
                  {isHacker ? '[SYS]' : '🎛️'}
                </span>
                {t.dashTitle}
              </h1>
              {viewerLogin && <span className="dash-user-pill">@{viewerLogin}</span>}
              <span className={`auto-state-pill ${isAutoOn ? 'on' : ''}`}>
                <span className={`af-dot ${isAutoOn ? 'live' : ''}`} />
                {t.automationsNav}: {isAutoOn ? t.afStateOn : t.afStateOff}
              </span>
            </div>
            <p className="dash-sub">{t.dashSubtitle}</p>
          </div>

          <div className="dash-header-actions">
            <button type="button" className="af-test-btn" disabled={refreshing} onClick={() => void loadAll(true)}>
              {refreshing ? `↻ ${t.dashRefreshing}` : `↻ ${t.dashRefresh}`}
            </button>
          </div>
        </header>

        {/* Wiersz 1: 4 kafelki KPI (statusy na żywo + 1-klik do zakładki) */}
        <div className="dash-kpi-grid">
          <button type="button" className="dash-kpi kpi-myprs" onClick={onOpenMyPrs}>
            <div className="dash-kpi-top">
              <span className="dash-kpi-label">
                {isHacker ? '[PR] ' : '📋 '}
                {t.dashKpiMyPrs}
              </span>
              <span className="dash-kpi-arrow">→</span>
            </div>
            <div className="dash-kpi-val">{myPrsData ? myStats.total : '—'}</div>
            <div className="dash-kpi-pills">
              <span className="dash-mini-pill ok">✅ {t.dashKpiReady(myStats.ready)}</span>
              {myStats.blockers > 0 && <span className="dash-mini-pill bad">⚠️ {t.dashKpiBlockers(myStats.blockers)}</span>}
            </div>
          </button>

          <button type="button" className={`dash-kpi kpi-review ${urgentReviews.length > 0 ? 'urgent' : ''}`} onClick={onOpenToReview}>
            <div className="dash-kpi-top">
              <span className="dash-kpi-label">
                {isHacker ? '[RV] ' : '👀 '}
                {t.dashKpiToReview}
              </span>
              <span className="dash-kpi-arrow">→</span>
            </div>
            <div className="dash-kpi-val">{reviewData ? urgentReviews.length : '—'}</div>
            <div className="dash-kpi-pills">
              {urgentReviews.length > 0 ? (
                <span className="dash-mini-pill warn">🔥 {t.dashKpiNeedsYou(urgentReviews.length)}</span>
              ) : (
                <span className="dash-mini-pill ok">✨ {t.dashKpiAllClear}</span>
              )}
              {reviewData && <span className="dash-mini-pill muted">{reviewData.totalCount} total</span>}
            </div>
          </button>

          <button type="button" className={`dash-kpi kpi-auto ${isAutoOn ? 'live' : ''}`} onClick={onOpenAutomations}>
            <div className="dash-kpi-top">
              <span className="dash-kpi-label">
                {isHacker ? '[AUTO] ' : '⚡ '}
                {t.dashKpiAutomations}
              </span>
              <span className="dash-kpi-arrow">→</span>
            </div>
            <div className="dash-kpi-val">{isAutoOn ? t.afStateOn : t.afStateOff}</div>
            <div className="dash-kpi-pills">
              <span className="dash-mini-pill muted">{t.dashKpiJobsActive(enabledWatchersCount)}</span>
              <span className="dash-mini-pill muted">{t.dashKpiAiTasks(customAiTasks.length)}</span>
              {autoUnread > 0 && <span className="dash-mini-pill warn">+{autoUnread}</span>}
            </div>
          </button>

          <button
            type="button"
            className="dash-kpi kpi-sessions"
            onClick={() => onOpenCodeReview(undefined, sessions.length > 0 ? 'recent' : 'new')}
          >
            <div className="dash-kpi-top">
              <span className="dash-kpi-label">
                {isHacker ? '>_ ' : '🎬 '}
                {t.dashKpiSessions}
              </span>
              <span className="dash-kpi-arrow">→</span>
            </div>
            <div className="dash-kpi-val">{sessions.length}</div>
            <div className="dash-kpi-pills">
              {sessions.length > 0 ? (
                <span className="dash-mini-pill info">🍿 {t.dashKpiAvgProgress(avgSessionPct)}</span>
              ) : (
                <span className="dash-mini-pill muted">{t.dashKpiNoSessions}</span>
              )}
            </div>
          </button>
        </div>

        {/* Wiersz 2: Główna siatka widgetów (lewa kolumna: Eventy + przełącznik per event; prawa: widgety statusów i automatyzacji) */}
        <div className="dash-bento-grid">
          {/* WIDGET 1: Live Events, zmiany z automatyzacji + przełącznik per event do tabów */}
          <section className="dash-widget dash-events-widget">
            <div className="dash-widget-head">
              <div>
                <h2>
                  {isHacker ? '[FEED] ' : '📡 '}
                  {t.dashEventsTitle}
                </h2>
                <p className="muted dash-widget-sub">{t.dashEventsSub}</p>
              </div>
              <div className="dash-filter-pills" role="tablist" aria-label={t.dashEventsTitle}>
                {(
                  [
                    ['all', t.dashFilterAll],
                    ['my-prs', `${isHacker ? '[PR] ' : '📋 '}${t.dashFilterMyPrs}`],
                    ['to-review', `${isHacker ? '[RV] ' : '👀 '}${t.dashFilterToReview}`],
                    ['ai', `${isHacker ? '[AI] ' : '🤖 '}${t.dashFilterAi}`],
                  ] as [EventFilter, string][]
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={eventFilter === id}
                    className={`dash-filter-btn ${eventFilter === id ? 'on' : ''}`}
                    onClick={() => setEventFilter(id)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {automationEvents.length === 0 && feedItems.length > 0 && (
              <div className="dash-signal-banner">
                <span>💡 {t.dashLiveSignalsBanner}</span>
              </div>
            )}

            {feedItems.length === 0 ? (
              <div className="dash-empty muted">{t.dashEventsEmpty}</div>
            ) : (
              <ul className="dash-event-list">
                {feedItems.slice(0, 20).map((item) => {
                  const hasSession = item.prUrl
                    ? sessionByUrl.has(item.prUrl.trim().replace(/\/+$/, '').toLowerCase())
                    : false;
                  return (
                    <li key={item.id} className={`dash-event-card sev-${item.severity} src-${item.source}`}>
                      <div className="dash-event-top">
                        <div className="dash-event-title-wrap">
                          <span className="dash-event-title">{item.title}</span>
                          <div className="dash-event-meta muted">
                            <span className={`dash-src-tag ${item.source}`}>
                              {item.source === 'automation' ? '⚡ Auto' : '● Live'}
                            </span>
                            <span>{formatAgo(item.createdAt, nowMs, lang)}</span>
                            {item.aiTag && <span className="auto-ev-ai-tag">· 🤖 {item.aiTag}</span>}
                            {item.subtitle && <span className="dash-event-subtitle">· {item.subtitle}</span>}
                          </div>
                        </div>

                        <div className="dash-event-tools">
                          {item.rawEvent && (
                            <button
                              type="button"
                              className="af-replay-btn"
                              onClick={() => replayEventVoice(item.rawEvent!)}
                              title={t.afReplayVoice}
                              aria-label={t.afReplayVoice}
                            >
                              🔊
                            </button>
                          )}
                          {item.prUrl && (
                            <a
                              className="dash-gh-link"
                              href={item.prUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              title="GitHub"
                            >
                              ↗
                            </a>
                          )}
                        </div>
                      </div>

                      {item.detail && <div className="auto-event-detail">{item.detail}</div>}

                      {/* Przełącznik per event do konkretnych funkcji / tabów */}
                      <div className="dash-event-switcher" role="group" aria-label={t.dashJumpLabel}>
                        <span className="dash-jump-hint">{t.dashJumpLabel}:</span>
                        <button
                          type="button"
                          className={`dash-jump-btn ${item.primaryTarget === 'prs' ? 'primary' : ''}`}
                          onClick={onOpenMyPrs}
                        >
                          {isHacker ? '[PR] ' : '📋 '}
                          {t.myPrsNav}
                        </button>
                        <button
                          type="button"
                          className={`dash-jump-btn ${item.primaryTarget === 'reviews' ? 'primary' : ''}`}
                          onClick={onOpenToReview}
                        >
                          {isHacker ? '[RV] ' : '👀 '}
                          {t.reviewRadarNav}
                        </button>
                        <button
                          type="button"
                          className={`dash-jump-btn ${item.prUrl && item.primaryTarget === 'reviews' ? 'accent' : ''}`}
                          onClick={() => openPrInCodeReview(item.prUrl)}
                        >
                          {isHacker ? '>_ ' : hasSession ? '🍿 ' : '🎬 '}
                          {hasSession ? t.rrResumeBtn : t.codeReviewNav}
                        </button>
                        {item.category === 'ai' && (
                          <button
                            type="button"
                            className="dash-jump-btn primary"
                            onClick={onOpenAutomations}
                          >
                            {isHacker ? '[AUTO] ' : '⚡ '}
                            {t.automationsNav}
                          </button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {/* PRAWA KOLUMNA: Widgety operacyjne */}
          <div className="dash-side-stack">
            {/* WIDGET 2: Sterowanie Automations & zadaniami w tle */}
            <section className="dash-widget">
              <div className="dash-widget-head compact">
                <h2>
                  {isHacker ? '[AUTO] ' : '⚡ '}
                  {t.dashWidgetAutoTitle}
                </h2>
                <button type="button" className="ghost dash-open-tab" onClick={onOpenAutomations}>
                  {t.dashOpenTab}
                </button>
              </div>

              <div className="dash-auto-master-row">
                <div className="dash-auto-master-info">
                  <strong>{isAutoOn ? t.afStateOn : t.afStateOff}</strong>
                  <span className="muted">
                    {aiSummaryEnabled
                      ? `🤖 AI Summary (${autoSnap?.config.aiSummary?.provider})`
                      : `${t.dashKpiJobsActive(enabledWatchersCount)} · ${t.dashKpiAiTasks(customAiTasks.length)}`}
                  </span>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={isAutoOn}
                  aria-label={`${t.afTitle}: ${isAutoOn ? 'ON' : 'OFF'}`}
                  className={`cockpit-switch ${isAutoOn ? 'on' : 'off'} ${masterFx === 'on' ? 'igniting' : masterFx === 'off' ? 'shutting-down' : ''}`}
                  onClick={handleDashboardMasterToggle}
                >
                  <span className="cockpit-shockwave" aria-hidden />
                  <span className="cockpit-shockwave delay" aria-hidden />
                  <span className="cockpit-track" aria-hidden>
                    <span className={`cockpit-label on ${isAutoOn ? 'active' : ''}`}>ON</span>
                    <span className={`cockpit-label off ${!isAutoOn ? 'active' : ''}`}>OFF</span>
                  </span>
                  <span className="cockpit-knob" aria-hidden>
                    <span className="cockpit-led" />
                    <span className="cockpit-grip">
                      <i />
                      <i />
                      <i />
                    </span>
                    <span className="cockpit-plane">{isHacker ? (isAutoOn ? '1' : '0') : isAutoOn ? '✈' : '⏸'}</span>
                  </span>
                </button>
              </div>

              {autoSnap && (
                <div className="dash-mini-jobs">
                  {autoSnap.jobs.map((job) => {
                    const running = job.status === 'running' || busyJob === job.id;
                    const label = job.id === 'my-prs-watch' ? t.afJobMyPrs : t.afJobReviewRadar;
                    return (
                      <div key={job.id} className="dash-mini-job">
                        <AmpVerticalSwitch
                          checked={job.enabled}
                          label={label}
                          isHacker={isHacker}
                          onChange={(next) => void patch({ jobs: { [job.id]: { enabled: next } } })}
                        />
                        <div className="dash-mini-job-body">
                          <strong>{label}</strong>
                          <span className="muted">
                            {running ? t.afStatusRunning : job.status === 'ok' ? `✓ ${job.trackedCount} PR` : '○ Idle'}
                            {job.lastRunAt ? ` · ${formatAgo(job.lastRunAt, nowMs, lang)}` : ''}
                          </span>
                          <div className="dash-mini-job-sliders">
                            <JobFeatureSlider
                              checked={Boolean(job.useAi)}
                              icon={isHacker ? 'AI' : '🤖'}
                              label={t.afJobAiToggle}
                              title={t.afJobAiHint}
                              tone="ai"
                              isHacker={isHacker}
                              compact
                              onChange={(next) => void patch({ jobs: { [job.id]: { useAi: next } } })}
                            />
                            <JobFeatureSlider
                              checked={job.voiceEnabled !== false}
                              icon={isHacker ? 'TTS' : '🔊'}
                              label={t.afJobVoiceToggle}
                              title={t.afJobVoiceHint}
                              tone="voice"
                              isHacker={isHacker}
                              compact
                              onChange={(next) => void patch({ jobs: { [job.id]: { voiceEnabled: next } } })}
                            />
                          </div>
                        </div>
                        <button
                          type="button"
                          className="af-run-btn"
                          disabled={running}
                          onClick={() => void runJob(job.id)}
                          title={t.afRunNow}
                        >
                          {running ? '↻' : '▶'}
                        </button>
                      </div>
                    );
                  })}
                  {customAiTasks.slice(0, 3).map((task) => {
                    const running = task.status === 'running' || busyAiTask === task.id;
                    return (
                      <div key={task.id} className="dash-mini-job">
                        <AmpVerticalSwitch
                          checked={task.enabled}
                          label={task.name}
                          isHacker={isHacker}
                          onChange={(next) => void updateAiTask(task.id, { enabled: next })}
                        />
                        <div className="dash-mini-job-body">
                          <strong>🤖 {task.name}</strong>
                          <span className="muted">
                            {task.provider}
                            {task.model ? ` · ${task.model}` : ''}
                            {task.lastRunAt ? ` · ${formatAgo(task.lastRunAt, nowMs, lang)}` : ''}
                          </span>
                        </div>
                        <button
                          type="button"
                          className="af-run-btn"
                          disabled={running}
                          onClick={() => void runAiTask(task.id)}
                          title={t.afRunNow}
                        >
                          {running ? '↻' : '▶'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* WIDGET 3: Statusy Moich PR-ów */}
            <section className="dash-widget">
              <div className="dash-widget-head compact">
                <h2>
                  {isHacker ? '[PR] ' : '📋 '}
                  {t.dashWidgetMyPrsTitle}
                </h2>
                <button type="button" className="ghost dash-open-tab" onClick={onOpenMyPrs}>
                  {t.dashOpenTab}
                </button>
              </div>

              {myPrs.length === 0 ? (
                <div className="dash-empty compact muted">{t.dashNoMyPrs}</div>
              ) : (
                <>
                  <div className="dash-status-chips">
                    {BOARD_STATUS_ORDER.filter((st) => myStats.counts[st] > 0).map((st) => (
                      <button key={st} type="button" className={`dash-st-chip st-${st}`} onClick={onOpenMyPrs}>
                        <span>{BOARD_STATUS_ICON[st]}</span>
                        <span>{t.myPrsStatus[st]}</span>
                        <b>{myStats.counts[st]}</b>
                      </button>
                    ))}
                  </div>
                  <div className="dash-pr-mini-list">
                    {priorityMyPrs.map((pr) => (
                      <div key={pr.id} className="dash-pr-mini-row">
                        <span className="dash-pr-mini-icon" aria-hidden>
                          {BOARD_STATUS_ICON[pr.boardStatus]}
                        </span>
                        <div className="dash-pr-mini-main">
                          <span className="dash-pr-mini-ref">
                            <b>{pr.repoName}</b>#{pr.number}
                          </span>
                          <span className="dash-pr-mini-title">{pr.title}</span>
                        </div>
                        <button
                          type="button"
                          className="dash-row-go"
                          disabled={Boolean(aiBusyUrl)}
                          onClick={() => void runQuickPrAiStatus(pr.url)}
                          title={t.aiPrStatusTitle}
                        >
                          {aiBusyUrl === pr.url ? '↻' : '🤖'}
                        </button>
                        <button
                          type="button"
                          className="dash-row-go"
                          onClick={() => openPrInCodeReview(pr.url)}
                          title={t.codeReviewNav}
                        >
                          🎬
                        </button>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </section>

            {/* WIDGET 4: Pilne To Review */}
            <section className="dash-widget">
              <div className="dash-widget-head compact">
                <h2>
                  {isHacker ? '[RV] ' : '👀 '}
                  {t.dashWidgetReviewTitle} ({urgentReviews.length})
                </h2>
                <button type="button" className="ghost dash-open-tab" onClick={onOpenToReview}>
                  {t.dashOpenTab}
                </button>
              </div>

              {urgentReviews.length === 0 ? (
                <div className="dash-empty compact muted">{t.dashNoReviewPrs}</div>
              ) : (
                <div className="dash-pr-mini-list">
                  {urgentReviews.slice(0, 4).map((pr) => {
                    const activeSess = sessionByUrl.get(pr.url.trim().replace(/\/+$/, '').toLowerCase());
                    return (
                      <div key={pr.id} className="dash-pr-mini-row">
                        <span className="dash-pr-mini-icon" aria-hidden>
                          {activeSess ? '🍿' : pr.radarStatus === 're_review_needed' ? '🔥' : '👀'}
                        </span>
                        <div className="dash-pr-mini-main">
                          <span className="dash-pr-mini-ref">
                            <b>{pr.repoName}</b>#{pr.number} · <span className="muted">@{pr.author.login}</span>
                          </span>
                          <span className="dash-pr-mini-title">{pr.title}</span>
                        </div>
                        <button
                          type="button"
                          className="dash-row-go"
                          disabled={Boolean(aiBusyUrl)}
                          onClick={() => void runQuickPrAiStatus(pr.url)}
                          title={t.aiPrStatusTitle}
                        >
                          {aiBusyUrl === pr.url ? '↻' : '🤖'}
                        </button>
                        <button
                          type="button"
                          className="dash-row-go primary"
                          onClick={() => openPrInCodeReview(pr.url)}
                        >
                          {activeSess ? t.rrResumeBtn : t.dashQuickGo}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* WIDGET 4b: Obserwowane PR-y (Watch), gdy użytkownik coś obserwuje */}
            {(watchedData?.prs.length ?? 0) > 0 && (
              <section className="dash-widget">
                <div className="dash-widget-head compact">
                  <h2>
                    {isHacker ? '[WATCH] ' : '👁️ '}
                    {t.dashWidgetWatchTitle} ({watchedData!.prs.length})
                  </h2>
                  <button type="button" className="ghost dash-open-tab" onClick={onOpenWatched}>
                    {t.dashOpenTab}
                  </button>
                </div>
                <div className="dash-pr-mini-list">
                  {watchedData!.prs.slice(0, 4).map((pr) => (
                    <div key={pr.url} className="dash-pr-mini-row">
                      <span className="dash-pr-mini-icon" aria-hidden>
                        {BOARD_STATUS_ICON[pr.boardStatus]}
                      </span>
                      <div className="dash-pr-mini-main">
                        <span className="dash-pr-mini-ref">
                          <b>{pr.repoName}</b>#{pr.number} · <span className="muted">@{pr.author.login}</span>
                        </span>
                        <span className="dash-pr-mini-title">{pr.note ? `📌 ${pr.note} · ${pr.title}` : pr.title}</span>
                      </div>
                      <button
                        type="button"
                        className="dash-row-go"
                        disabled={Boolean(aiBusyUrl)}
                        onClick={() => void runQuickPrAiStatus(pr.url)}
                        title={t.aiPrStatusTitle}
                      >
                        {aiBusyUrl === pr.url ? '↻' : '🤖'}
                      </button>
                      <button
                        type="button"
                        className="dash-row-go"
                        onClick={() => openPrInCodeReview(pr.url)}
                        title={t.codeReviewNav}
                      >
                        🎬
                      </button>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* WIDGET 5: Szybki start Code Review + Continue Watching */}
            <section className="dash-widget">
              <div className="dash-widget-head compact">
                <h2>
                  {isHacker ? '>_ ' : '🎬 '}
                  {t.dashWidgetQuickReviewTitle}
                </h2>
                <button type="button" className="ghost dash-open-tab" onClick={() => onOpenCodeReview()}>
                  {t.dashOpenTab}
                </button>
              </div>

              <form className="dash-quick-form" onSubmit={handleQuickPrSubmit}>
                <input
                  type="text"
                  className="auto-text-input"
                  placeholder={t.dashQuickUrlPh}
                  value={quickPrUrl}
                  onChange={(e) => setQuickPrUrl(e.target.value)}
                />
                <button type="submit" className="af-test-btn primary">
                  {t.dashQuickGo}
                </button>
              </form>

              {sessions.length > 0 && (
                <div className="dash-sessions-strip">
                  {sessions.slice(0, 5).map((s) => {
                    const pct = Math.round(s.reviewed * 100);
                    const m = s.title.match(/^([^/]+)\/(\S+?)#(\d+)\s+(.*)$/);
                    const label = m ? `${m[2]}#${m[3]}` : s.title.slice(0, 20);
                    return (
                      <button
                        key={s.id}
                        type="button"
                        className="dash-session-chip"
                        onClick={() => onOpenSession(s.id)}
                        title={s.title}
                      >
                        <span className="dash-session-pct">{pct >= 100 ? '🏆' : `${pct}%`}</span>
                        <span className="dash-session-name">{label}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        </div>
      </div>
    </section>
  );
}
