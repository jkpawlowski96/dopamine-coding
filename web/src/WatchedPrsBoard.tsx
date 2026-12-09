import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import type {
  AirflowPrStatusResponse,
  PrBoardStatus,
  UiLang,
  WatchedPrItem,
  WatchedPrsResponse,
} from '@dr/shared';
import { api } from './api';
import { useAutomations } from './AutomationsBoard';
import { toast } from './fx';
import { PrIcon } from './icons';
import { useLang } from './i18n';
import { useVibe } from './theme';
import { PrPreviewModal } from './PrPreviewModal';
import './my-prs.css';

export interface WatchedPrsBoardProps {
  onPickForReview?: (url: string) => void;
  onCountChange?: (count: number) => void;
}

const STATUS_ICON: Record<PrBoardStatus, string> = {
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

function formatRelative(iso: string, lang: UiLang): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return lang === 'pl' ? 'przed chwilą' : lang === 'es' ? 'ahora' : 'just now';
  const min = Math.floor(diffSec / 60);
  if (min < 60) return lang === 'pl' ? `${min}m temu` : lang === 'es' ? `hace ${min}m` : `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return lang === 'pl' ? `${hr}h temu` : lang === 'es' ? `hace ${hr}h` : `${hr}h ago`;
  const day = Math.floor(hr / 24);
  return lang === 'pl' ? `${day}d temu` : lang === 'es' ? `hace ${day}d` : `${day}d ago`;
}

export async function prefetchWatchedPrsData(forceRefresh = false): Promise<WatchedPrsResponse | null> {
  try {
    return await api.watchedPrs(forceRefresh);
  } catch {
    return null;
  }
}

export function WatchedPrsBoard({ onPickForReview, onCountChange }: WatchedPrsBoardProps) {
  const { lang, t } = useLang();
  const { isHacker } = useVibe();
  const { replayEventVoice } = useAutomations();

  const [data, setData] = useState<WatchedPrsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [urlInput, setUrlInput] = useState('');
  const [noteInput, setNoteInput] = useState('');
  const [adding, setAdding] = useState(false);
  const [err, setErr] = useState('');
  const [previewPr, setPreviewPr] = useState<WatchedPrItem | null>(null);
  const [aiBusyId, setAiBusyId] = useState<string | null>(null);
  const [aiStatusById, setAiStatusById] = useState<Record<string, AirflowPrStatusResponse>>({});

  const load = useCallback(
    async (force = false) => {
      if (force) setRefreshing(true);
      else setLoading(true);
      setErr('');
      try {
        const res = await api.watchedPrs(force);
        setData(res);
        onCountChange?.(res.totalCount);
      } catch (e) {
        setErr(e instanceof Error ? e.message : String(e));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [onCountChange],
  );

  useEffect(() => {
    void load(false);
  }, [load]);

  const prs = data?.prs ?? [];

  const stats = useMemo(() => {
    let open = 0;
    let ready = 0;
    let blockers = 0;
    let mergedOrClosed = 0;
    for (const p of prs) {
      if (p.state === 'OPEN') {
        open++;
        if (p.boardStatus === 'ready_to_merge') ready++;
        else if (
          p.boardStatus === 'conflicts' ||
          p.boardStatus === 'ci_failing' ||
          p.boardStatus === 'changes_requested'
        ) {
          blockers++;
        }
      } else {
        mergedOrClosed++;
      }
    }
    return { total: prs.length, open, ready, blockers, mergedOrClosed };
  }, [prs]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = urlInput.trim();
    if (!trimmed || adding) return;
    setAdding(true);
    setErr('');
    try {
      const res = await api.watchPr(trimmed, noteInput);
      setData(res);
      onCountChange?.(res.totalCount);
      setUrlInput('');
      setNoteInput('');
      toast(t.watchAddedToast, 'ok');
    } catch (ex) {
      const msg = ex instanceof Error ? ex.message : String(ex);
      setErr(msg);
      toast(`😬 ${msg}`, 'warn');
    } finally {
      setAdding(false);
    }
  };

  const handleRemove = async (pr: WatchedPrItem) => {
    try {
      const res = await api.unwatchPr(pr.url);
      setData(res);
      onCountChange?.(res.totalCount);
      toast(t.watchRemovedToast, 'info');
    } catch (ex) {
      toast(`😬 ${ex instanceof Error ? ex.message : String(ex)}`, 'warn');
    }
  };

  const checkPrAiStatus = async (pr: WatchedPrItem) => {
    if (aiBusyId) return;
    setAiBusyId(pr.id);
    try {
      const res = await api.airflowPrStatus({ prUrl: pr.url });
      setAiStatusById((prev) => ({ ...prev, [pr.id]: res }));
    } catch (ex) {
      toast(`😬 ${ex instanceof Error ? ex.message : String(ex)}`, 'warn');
    } finally {
      setAiBusyId(null);
    }
  };

  return (
    <section id="watched-prs" className="my-prs-board focused" aria-labelledby="watched-prs-heading">
      <div className="my-prs-shell">
        <div className="my-prs-head">
          <div className="my-prs-head-left">
            <div className="my-prs-title-row">
              <h2 id="watched-prs-heading">
                <span className="my-prs-icon" aria-hidden>
                  {isHacker ? '[WATCH]' : '👁️'}
                </span>
                {t.watchTitle}
              </h2>
              <span className="nav-prs-badge subtle">{stats.total}</span>
            </div>
            <p className="my-prs-sub">{t.watchSubtitle}</p>
          </div>
          <div className="my-prs-head-actions">
            <button type="button" className="af-test-btn" disabled={refreshing} onClick={() => void load(true)}>
              {refreshing ? `↻ ${t.dashRefreshing}` : `↻ ${t.myPrsRefresh}`}
            </button>
          </div>
        </div>

        {/* Formularz dodawania dowolnego linku PR do obserwowania */}
        <form className="watch-add-form" onSubmit={(e) => void handleAdd(e)}>
          <input
            type="text"
            className="auto-text-input watch-url-input"
            placeholder={t.watchUrlPh}
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            disabled={adding}
          />
          <input
            type="text"
            className="auto-text-input watch-note-input"
            placeholder={t.watchNotePh}
            maxLength={140}
            value={noteInput}
            onChange={(e) => setNoteInput(e.target.value)}
            disabled={adding}
          />
          <button type="submit" className="af-test-btn primary watch-add-btn" disabled={adding || !urlInput.trim()}>
            {adding ? `↻ ${t.watchAdding}` : t.watchAddBtn}
          </button>
        </form>

        {err && <div className="my-prs-error">😬 {err}</div>}

        {loading && !data ? (
          <div className="my-prs-skeleton">
            <div className="skel-row" />
            <div className="skel-row" />
          </div>
        ) : prs.length === 0 ? (
          <div className="my-prs-empty muted">{t.watchEmpty}</div>
        ) : (
          <>
            <div className="my-prs-kpi-row">
              <div className="kpi-card">
                <span className="kpi-num">{stats.open}</span>
                <span className="kpi-lbl">🟢 {t.myPrsStateOpen}</span>
              </div>
              <div className="kpi-card kpi-ok">
                <span className="kpi-num">{stats.ready}</span>
                <span className="kpi-lbl">✅ {t.myPrsStatus.ready_to_merge}</span>
              </div>
              <div className="kpi-card kpi-warn">
                <span className="kpi-num">{stats.blockers}</span>
                <span className="kpi-lbl">⚠️ {t.myPrsKpiAttention}</span>
              </div>
              <div className="kpi-card kpi-muted">
                <span className="kpi-num">{stats.mergedOrClosed}</span>
                <span className="kpi-lbl">🟣 {t.myPrsStatus.merged} / {t.myPrsStatus.closed}</span>
              </div>
            </div>

            <div className="my-prs-table-wrap">
              <table className="my-prs-table">
                <thead>
                  <tr>
                    <th className="col-status">{t.myPrsColStatus}</th>
                    <th className="col-pr">{t.myPrsColPr}</th>
                    <th className="col-checks">{t.myPrsColChecks}</th>
                    <th className="col-threads">{t.myPrsColThreads}</th>
                    <th className="col-updated">{t.myPrsColUpdated}</th>
                    <th className="col-actions" aria-label="Actions" />
                  </tr>
                </thead>
                <tbody>
                  {prs.map((pr) => {
                    const aiRes = aiStatusById[pr.id];
                    const aiBusy = aiBusyId === pr.id;
                    return (
                      <Fragment key={pr.url}>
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
                                {pr.isPrivate && <span className="pr-lock">🔒</span>}
                                {pr.repoName} <b>#{pr.number}</b>
                              </span>
                              <span className="muted">@{pr.author.login}</span>
                              {pr.note && <span className="watch-note-pill">📌 {pr.note}</span>}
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
                            {pr.fetchError && <div className="af-job-err">{pr.fetchError}</div>}
                          </td>

                          <td className="col-checks">
                            {pr.checks.state === 'NONE' && pr.checks.total === 0 ? (
                              <span className="checks-pill ch-none">⚪ —</span>
                            ) : (
                              <span className={`checks-pill ch-${pr.checks.state.toLowerCase()}`}>
                                {pr.checks.state === 'SUCCESS'
                                  ? `✓ ${pr.checks.passed}/${pr.checks.total}`
                                  : pr.checks.state === 'FAILURE'
                                    ? `✗ ${pr.checks.failed} fail`
                                    : `⏳ ${pr.checks.pending}`}
                              </span>
                            )}
                          </td>

                          <td className="col-threads">
                            {pr.unresolvedThreads > 0 ? (
                              <span className="thread-pill open">💬 {pr.unresolvedThreads}</span>
                            ) : (
                              <span className="thread-pill resolved">✓ {pr.totalComments}</span>
                            )}
                          </td>

                          <td className="col-updated">
                            <span className="pr-updated">{formatRelative(pr.updatedAt, lang)}</span>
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
                              <button
                                type="button"
                                className="af-icon-btn danger"
                                title={t.watchRemoveBtn}
                                aria-label={t.watchRemoveBtn}
                                onClick={() => void handleRemove(pr)}
                              >
                                ✕
                              </button>
                            </div>
                          </td>
                        </tr>
                        {aiRes && (
                          <tr className="pr-ai-status-row">
                            <td colSpan={6}>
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
          </>
        )}
      </div>
      {previewPr && (
        <PrPreviewModal
          target={{ url: previewPr.url, title: previewPr.title, repo: previewPr.repo, number: previewPr.number }}
          onClose={() => setPreviewPr(null)}
          onPickForReview={onPickForReview && previewPr.state === 'OPEN' ? onPickForReview : undefined}
        />
      )}
    </section>
  );
}
