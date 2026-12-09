import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import type { PrDetailFile, PrDetailPreview, PrDetailReviewThread, UiLang } from '@dr/shared';
import { api } from './api';
import { toast } from './fx';
import { GithubMarkdown } from './GithubMarkdown';
import { useLang } from './i18n';
import './pr-preview.css';

export interface PrPreviewTarget {
  url: string;
  title?: string;
  repo?: string;
  number?: number;
}

export interface PrPreviewModalProps {
  target: PrPreviewTarget;
  onClose: () => void;
  onPickForReview?: (url: string) => void;
  onOpenFix?: () => void;
}

type PreviewTab = 'overview' | 'discussion' | 'checks' | 'files' | 'commits';

function formatRelative(iso: string, lang: UiLang): string {
  if (!iso) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return lang === 'pl' ? 'przed chwilą' : lang === 'es' ? 'ahora' : 'just now';
  const min = Math.floor(diffSec / 60);
  if (min < 60) return lang === 'pl' ? `${min}m temu` : lang === 'es' ? `hace ${min}m` : `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return lang === 'pl' ? `${hr}h temu` : lang === 'es' ? `hace ${hr}h` : `${hr}h ago`;
  const day = Math.floor(hr / 24);
  return lang === 'pl' ? `${day}d temu` : lang === 'es' ? `hace ${day}d` : `${day}d ago`;
}

function DiffHunkSnippet({ hunk }: { hunk: string }) {
  const rawLines = hunk.split('\n');
  const lines = rawLines.length > 12 ? [rawLines[0], '…', ...rawLines.slice(-10)] : rawLines;
  return (
    <pre className="prp-diff-hunk">
      {lines.map((l, idx) => {
        const cls = l.startsWith('@@')
          ? 'hunk-hdr'
          : l.startsWith('+')
            ? 'hunk-add'
            : l.startsWith('-')
              ? 'hunk-del'
              : 'hunk-ctx';
        return (
          <div key={idx} className={cls}>
            {l || ' '}
          </div>
        );
      })}
    </pre>
  );
}

/** Wątek komentarzy inline wpięty bezpośrednio pod wierszem w diffie pliku (w stylu GitHub Files changed). */
function InlineDiffThread({
  thread,
  lang,
  badges,
}: {
  thread: PrDetailReviewThread;
  lang: UiLang;
  badges: { resolved: string; unresolved: string; outdated: string };
}) {
  const lineRange =
    thread.line !== null
      ? thread.startLine && thread.startLine < thread.line
        ? `L${thread.startLine}–L${thread.line}`
        : `L${thread.line}`
      : null;
  return (
    <div className={`prp-inline-thread ${thread.isResolved ? 'resolved' : ''}`}>
      <div className="prp-inline-thread-head">
        <span className="prp-inline-loc">
          💬 {lineRange ? `${lineRange}${thread.diffSide === 'LEFT' ? ' (old)' : ''}` : thread.path}
        </span>
        <div className="prp-thread-badges">
          {thread.isOutdated && <span className="prp-mini-badge muted">{badges.outdated}</span>}
          <span className={`prp-mini-badge ${thread.isResolved ? 'ok' : 'warn'}`}>
            {thread.isResolved ? `✓ ${badges.resolved}` : `● ${badges.unresolved}`}
          </span>
        </div>
      </div>
      <div className="prp-thread-comments">
        {thread.comments.map((c) => (
          <div key={c.id} className="prp-comment-item">
            <div className="prp-comment-meta">
              {c.avatarUrl && <img src={c.avatarUrl} alt="" className="prp-avatar sm" />}
              <strong>@{c.author}</strong>
              <span className="muted">{formatRelative(c.createdAt, lang)}</span>
              {c.url && (
                <a href={c.url} target="_blank" rel="noopener noreferrer" className="prp-comment-link" title="GitHub">
                  ↗
                </a>
              )}
            </div>
            <GithubMarkdown content={c.body} />
          </div>
        ))}
      </div>
    </div>
  );
}

/** Rozwijana karta pliku z pełnym unified diffem + komentarzami inline pod właściwymi liniami. */
function FileDiffCard({
  file,
  threads,
  expanded,
  onToggle,
  lang,
  prUrl,
  copy,
}: {
  file: PrDetailFile;
  threads: PrDetailReviewThread[];
  expanded: boolean;
  onToggle: () => void;
  lang: UiLang;
  prUrl: string;
  copy: {
    resolvedBadge: string;
    unresolvedBadge: string;
    outdatedBadge: string;
    binaryFile: string;
    noDiffPatch: string;
    truncatedNotice: string;
    fileCommentsFallback: string;
  };
}) {
  const letter =
    file.changeType === 'ADDED'
      ? 'A'
      : file.changeType === 'DELETED'
        ? 'D'
        : file.changeType === 'RENAMED'
          ? 'R'
          : 'M';

  const unresolvedInFile = threads.filter((t) => !t.isResolved).length;

  // Dopasuj wątki do konkretnych wierszy w diffie (side + line); niedopasowane/outdated pokaż pod diffem pliku
  const { byAnchor, orphanThreads } = useMemo(() => {
    const lineKeys = new Set<string>();
    for (const h of file.hunks ?? []) {
      for (const l of h.lines) {
        if (l.oldLine !== null) lineKeys.add(`LEFT:${l.oldLine}`);
        if (l.newLine !== null) lineKeys.add(`RIGHT:${l.newLine}`);
      }
    }
    const map = new Map<string, PrDetailReviewThread[]>();
    const orphans: PrDetailReviewThread[] = [];
    for (const th of threads) {
      const key = th.line !== null ? `${th.diffSide}:${th.line}` : '';
      const altKey = th.line !== null ? `${th.diffSide === 'RIGHT' ? 'LEFT' : 'RIGHT'}:${th.line}` : '';
      if (key && lineKeys.has(key)) {
        const list = map.get(key) ?? [];
        list.push(th);
        map.set(key, list);
      } else if (altKey && lineKeys.has(altKey)) {
        const list = map.get(altKey) ?? [];
        list.push(th);
        map.set(altKey, list);
      } else {
        orphans.push(th);
      }
    }
    return { byAnchor: map, orphanThreads: orphans };
  }, [file.hunks, threads]);

  const badges = {
    resolved: copy.resolvedBadge,
    unresolved: copy.unresolvedBadge,
    outdated: copy.outdatedBadge,
  };

  return (
    <article className={`prp-file-card ${expanded ? 'open' : ''}`} id={`prp-file-${encodeURIComponent(file.path)}`}>
      <header className="prp-file-card-head" onClick={onToggle} role="button" tabIndex={0} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onToggle(); } }}>
        <span className="prp-file-chevron" aria-hidden>
          {expanded ? '▾' : '▸'}
        </span>
        <span className={`prp-file-badge ${letter.toLowerCase()}`}>{letter}</span>
        <code className="prp-file-path" title={file.oldPath ? `${file.oldPath} → ${file.path}` : file.path}>
          {file.oldPath ? `${file.oldPath} → ${file.path}` : file.path}
        </code>
        {threads.length > 0 && (
          <span className={`prp-file-cmt-pill ${unresolvedInFile > 0 ? 'warn' : 'ok'}`}>
            💬 {threads.length}
          </span>
        )}
        <span className="prp-file-stat">
          <span className="add">+{file.additions}</span>
          <span className="del">-{file.deletions}</span>
        </span>
      </header>

      {expanded && (
        <div className="prp-file-diff-body">
          {file.binary ? (
            <div className="prp-file-notice muted">{copy.binaryFile}</div>
          ) : !file.hunks || file.hunks.length === 0 ? (
            <div className="prp-file-notice muted">
              {copy.noDiffPatch}{' '}
              <a href={`${prUrl}/files`} target="_blank" rel="noopener noreferrer">
                GitHub ↗
              </a>
            </div>
          ) : (
            <div className="prp-diff-table-wrap">
              <table className="prp-diff-table">
                <tbody>
                  {file.hunks.map((hunk, hIdx) => (
                    <Fragment key={hIdx}>
                      <tr className="prp-dt-hunk">
                        <td className="prp-dt-no">…</td>
                        <td className="prp-dt-no">…</td>
                        <td className="prp-dt-code" colSpan={2}>
                          {hunk.header}
                        </td>
                      </tr>
                      {hunk.lines.map((line, lIdx) => {
                        const matchedThreads: PrDetailReviewThread[] = [];
                        if (line.oldLine !== null && line.kind === 'del') {
                          matchedThreads.push(...(byAnchor.get(`LEFT:${line.oldLine}`) ?? []));
                        }
                        if (line.newLine !== null && line.kind !== 'del') {
                          matchedThreads.push(...(byAnchor.get(`RIGHT:${line.newLine}`) ?? []));
                        }
                        if (line.kind === 'ctx' && line.oldLine !== null) {
                          const leftCtx = byAnchor.get(`LEFT:${line.oldLine}`) ?? [];
                          for (const t of leftCtx) {
                            if (!matchedThreads.includes(t)) matchedThreads.push(t);
                          }
                        }
                        const prefix = line.kind === 'add' ? '+' : line.kind === 'del' ? '-' : ' ';
                        return (
                          <Fragment key={`${hIdx}-${lIdx}`}>
                            <tr className={`prp-dt-row kind-${line.kind} ${matchedThreads.length > 0 ? 'has-cmt' : ''}`}>
                              <td className="prp-dt-no">{line.oldLine ?? ''}</td>
                              <td className="prp-dt-no">{line.newLine ?? ''}</td>
                              <td className="prp-dt-sign">{prefix}</td>
                              <td className="prp-dt-code">{line.text || ' '}</td>
                            </tr>
                            {matchedThreads.length > 0 && (
                              <tr className="prp-dt-thread-row">
                                <td colSpan={4}>
                                  <div className="prp-dt-thread-stack">
                                    {matchedThreads.map((th) => (
                                      <InlineDiffThread key={th.id} thread={th} lang={lang} badges={badges} />
                                    ))}
                                  </div>
                                </td>
                              </tr>
                            )}
                          </Fragment>
                        );
                      })}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {file.truncated && (
            <div className="prp-file-notice muted">
              {copy.truncatedNotice}{' '}
              <a href={`${prUrl}/files`} target="_blank" rel="noopener noreferrer">
                GitHub ↗
              </a>
            </div>
          )}

          {orphanThreads.length > 0 && (
            <div className="prp-orphan-threads">
              <div className="prp-orphan-label muted">{copy.fileCommentsFallback}</div>
              {orphanThreads.map((th) => (
                <div key={th.id} className="prp-orphan-item">
                  {th.diffHunk && <DiffHunkSnippet hunk={th.diffHunk} />}
                  <InlineDiffThread thread={th} lang={lang} badges={badges} />
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </article>
  );
}

export function PrPreviewModal({ target, onClose, onPickForReview, onOpenFix }: PrPreviewModalProps) {
  const { lang } = useLang();
  const [data, setData] = useState<PrDetailPreview | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [err, setErr] = useState('');
  const [tab, setTab] = useState<PreviewTab>('overview');
  const [showResolved, setShowResolved] = useState(false);
  const [onlyCommentedFiles, setOnlyCommentedFiles] = useState(false);
  const [expandedFiles, setExpandedFiles] = useState<Record<string, boolean>>({});
  const [wide, setWide] = useState(true);

  const load = useCallback(
    async (force = false) => {
      if (force) setRefreshing(true);
      else setLoading(true);
      setErr('');
      try {
        const res = await api.prDetails(target.url, force);
        setData(res);
        // Domyślnie rozwiń pliki z komentarzami inline oraz pierwsze 6 plików, żeby diff był gotowy od razu
        const initExpanded: Record<string, boolean> = {};
        const commentedPaths = new Set(res.reviewThreads.map((t) => t.path));
        res.files.forEach((f, idx) => {
          initExpanded[f.path] = commentedPaths.has(f.path) || idx < 6;
        });
        setExpandedFiles(initExpanded);
      } catch (e) {
        setErr(e instanceof Error ? e.message : String(e));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [target.url],
  );

  useEffect(() => {
    void load(false);
  }, [load]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const copy = useMemo(
    () =>
      lang === 'pl'
        ? {
            openGithub: 'Otwórz na GitHubie',
            copyLink: 'Kopiuj link',
            copied: 'Skopiowano link PR',
            refresh: 'Odśwież',
            reviewBtn: 'Code Review',
            fixBtn: 'Napraw / Terminal',
            wideTip: wide ? 'Standardowa szerokość' : 'Rozszerz okno',
            close: 'Zamknij',
            loading: 'Pobieram podgląd PR i diffy z GitHuba…',
            retry: 'Spróbuj ponownie',
            overview: 'Opis',
            discussion: 'Dyskusja',
            checks: 'Checki CI',
            files: 'Zmiany w plikach',
            commits: 'Commity',
            noDesc: 'Ten PR nie zawiera opisu.',
            noComments: 'Brak komentarzy ani wątków review w tym PR.',
            noChecks: 'Brak zgłoszonych checków CI dla ostatniego commitu.',
            noFiles: 'Brak zmienionych plików.',
            noCommits: 'Brak commitów.',
            unresolvedOnly: 'Ukryj rozwiązane',
            showAllThreads: 'Pokaż rozwiązane',
            resolvedBadge: 'Rozwiązany',
            unresolvedBadge: 'Otwarty wątek',
            outdatedBadge: 'Nieaktualny',
            generalComments: 'Komentarze w PR',
            reviewThreads: 'Wątki w kodzie',
            logs: 'Logi',
            conflicts: 'Konflikty merge',
            openFilesGh: 'Pełny diff na GitHubie',
            reviewers: 'Recenzenci',
            allFilesBtn: 'Wszystkie pliki',
            withCommentsBtn: 'Z komentarzami',
            expandAll: 'Rozwiń wszystkie',
            collapseAll: 'Zwiń wszystkie',
            binaryFile: 'Plik binarny — podgląd diffu niedostępny.',
            noDiffPatch: 'Brak diffu tekstowego dla tego pliku (np. zmiana uprawnień lub bardzo duży plik).',
            truncatedNotice: 'Diff skrócony dla wydajności — zobacz resztę na',
            fileCommentsFallback: 'Dodatkowe / nieaktualne wątki komentarzy w tym pliku:',
            jumpToDiff: 'Pokaż w diffie',
          }
        : lang === 'es'
          ? {
              openGithub: 'Abrir en GitHub',
              copyLink: 'Copiar enlace',
              copied: 'Enlace del PR copiado',
              refresh: 'Actualizar',
              reviewBtn: 'Code Review',
              fixBtn: 'Arreglar / Terminal',
              wideTip: wide ? 'Ancho normal' : 'Ampliar ventana',
              close: 'Cerrar',
              loading: 'Cargando vista previa y diffs desde GitHub…',
              retry: 'Reintentar',
              overview: 'Descripción',
              discussion: 'Discusión',
              checks: 'Checks CI',
              files: 'Archivos',
              commits: 'Commits',
              noDesc: 'Este PR no tiene descripción.',
              noComments: 'No hay comentarios ni hilos de revisión.',
              noChecks: 'No hay checks CI registrados para el último commit.',
              noFiles: 'Sin archivos modificados.',
              noCommits: 'Sin commits.',
              unresolvedOnly: 'Ocultar resueltos',
              showAllThreads: 'Mostrar resueltos',
              resolvedBadge: 'Resuelto',
              unresolvedBadge: 'Pendiente',
              outdatedBadge: 'Desactualizado',
              generalComments: 'Comentarios del PR',
              reviewThreads: 'Hilos de revisión',
              logs: 'Logs',
              conflicts: 'Conflictos de merge',
              openFilesGh: 'Diff completo en GitHub',
              reviewers: 'Revisores',
              allFilesBtn: 'Todos los archivos',
              withCommentsBtn: 'Con comentarios',
              expandAll: 'Expandir todo',
              collapseAll: 'Contraer todo',
              binaryFile: 'Archivo binario — vista previa no disponible.',
              noDiffPatch: 'Sin parche de texto para este archivo.',
              truncatedNotice: 'Diff truncado por rendimiento — ver completo en',
              fileCommentsFallback: 'Hilos adicionales o desactualizados en este archivo:',
              jumpToDiff: 'Ver en diff',
            }
          : {
              openGithub: 'Open on GitHub',
              copyLink: 'Copy link',
              copied: 'PR link copied',
              refresh: 'Refresh',
              reviewBtn: 'Code Review',
              fixBtn: 'Fix / Terminal',
              wideTip: wide ? 'Normal width' : 'Expand window',
              close: 'Close',
              loading: 'Loading live PR preview & file diffs from GitHub…',
              retry: 'Try again',
              overview: 'Overview',
              discussion: 'Discussion',
              checks: 'Checks',
              files: 'Files changed',
              commits: 'Commits',
              noDesc: 'No description provided for this pull request.',
              noComments: 'No comments or review threads on this PR yet.',
              noChecks: 'No CI checks reported on the latest commit.',
              noFiles: 'No changed files found.',
              noCommits: 'No commits found.',
              unresolvedOnly: 'Hide resolved',
              showAllThreads: 'Show resolved',
              resolvedBadge: 'Resolved',
              unresolvedBadge: 'Unresolved',
              outdatedBadge: 'Outdated',
              generalComments: 'PR Conversation',
              reviewThreads: 'Code Review Threads',
              logs: 'Logs',
              conflicts: 'Merge conflicts',
              openFilesGh: 'Full diff on GitHub',
              reviewers: 'Reviewers',
              allFilesBtn: 'All files',
              withCommentsBtn: 'With comments',
              expandAll: 'Expand all',
              collapseAll: 'Collapse all',
              binaryFile: 'Binary file — text diff preview unavailable.',
              noDiffPatch: 'No text diff available for this file (e.g. mode-only change or oversized patch).',
              truncatedNotice: 'Diff truncated for performance — view the rest on',
              fileCommentsFallback: 'Additional / outdated review threads on this file:',
              jumpToDiff: 'View in diff',
            },
    [lang, wide],
  );

  const unresolvedCount = useMemo(
    () => (data?.reviewThreads ?? []).filter((th) => !th.isResolved).length,
    [data?.reviewThreads],
  );
  const visibleThreads = useMemo(
    () => (data?.reviewThreads ?? []).filter((th) => (showResolved ? true : !th.isResolved)),
    [data?.reviewThreads, showResolved],
  );

  const threadsByFile = useMemo(() => {
    const map = new Map<string, PrDetailReviewThread[]>();
    for (const th of data?.reviewThreads ?? []) {
      if (!showResolved && th.isResolved) continue;
      const list = map.get(th.path) ?? [];
      list.push(th);
      map.set(th.path, list);
    }
    return map;
  }, [data?.reviewThreads, showResolved]);

  const totalThreadsByFile = useMemo(() => {
    const map = new Map<string, number>();
    for (const th of data?.reviewThreads ?? []) {
      map.set(th.path, (map.get(th.path) ?? 0) + 1);
    }
    return map;
  }, [data?.reviewThreads]);

  const commentedFilesCount = useMemo(
    () => (data?.files ?? []).filter((f) => (totalThreadsByFile.get(f.path) ?? 0) > 0).length,
    [data?.files, totalThreadsByFile],
  );

  const visibleFiles = useMemo(() => {
    const all = data?.files ?? [];
    if (!onlyCommentedFiles) return all;
    return all.filter((f) => (totalThreadsByFile.get(f.path) ?? 0) > 0);
  }, [data?.files, onlyCommentedFiles, totalThreadsByFile]);

  const discussionCount = (data?.comments.length ?? 0) + (data?.reviewThreads.length ?? 0);
  const failedChecksCount = (data?.checks ?? []).filter((c) => c.status === 'failed').length;

  const displayRepo = data?.repo ?? target.repo ?? '';
  const displayNum = data?.number ?? target.number;
  const displayTitle = data?.title ?? target.title ?? target.url;
  const stateClass = data
    ? data.isDraft
      ? 'draft'
      : data.state === 'MERGED'
        ? 'merged'
        : data.state === 'CLOSED'
          ? 'closed'
          : 'open'
    : 'open';
  const stateLabel = data
    ? data.isDraft
      ? 'Draft'
      : data.state === 'MERGED'
        ? 'Merged'
        : data.state === 'CLOSED'
          ? 'Closed'
          : 'Open'
    : 'PR';

  const copyUrl = async () => {
    try {
      await navigator.clipboard.writeText(data?.url ?? target.url);
      toast(`📋 ${copy.copied}`, 'ok');
    } catch {
      toast('Clipboard unavailable', 'warn');
    }
  };

  const setAllFilesExpanded = (open: boolean) => {
    const next: Record<string, boolean> = {};
    for (const f of data?.files ?? []) next[f.path] = open;
    setExpandedFiles(next);
  };

  const jumpToFileDiff = (filePath: string) => {
    setOnlyCommentedFiles(false);
    setExpandedFiles((prev) => ({ ...prev, [filePath]: true }));
    setTab('files');
    setTimeout(() => {
      document.getElementById(`prp-file-${encodeURIComponent(filePath)}`)?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
    }, 60);
  };

  return createPortal(
    <div className="prp-backdrop" role="presentation" onClick={onClose}>
      <section
        className={`prp-window ${wide ? 'is-wide' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label={displayTitle}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Górny pasek okna: przejście na docelową stronę GitHub + akcje + zamknięcie */}
        <header className="prp-topbar">
          <div className="prp-topbar-id">
            <span className={`prp-state-pill ${stateClass}`}>{stateLabel}</span>
            {displayRepo && (
              <span className="prp-repo-ref">
                {displayRepo}
                {displayNum !== undefined ? `#${displayNum}` : ''}
              </span>
            )}
            <span className="prp-topbar-url" title={data?.url ?? target.url}>
              {(data?.url ?? target.url).replace(/^https?:\/\//, '')}
            </span>
          </div>

          <div className="prp-topbar-actions">
            {onPickForReview && (
              <button
                type="button"
                className="ghost prp-top-btn"
                onClick={() => {
                  const u = data?.url ?? target.url;
                  onClose();
                  onPickForReview(u);
                }}
              >
                🎬 {copy.reviewBtn}
              </button>
            )}
            {onOpenFix && (
              <button
                type="button"
                className="ghost prp-top-btn"
                onClick={() => {
                  onClose();
                  onOpenFix();
                }}
              >
                🔧 {copy.fixBtn}
              </button>
            )}
            <button type="button" className="ghost prp-top-btn" onClick={() => void copyUrl()} title={copy.copyLink}>
              📋
            </button>
            <button
              type="button"
              className="ghost prp-top-btn"
              disabled={loading || refreshing}
              onClick={() => void load(true)}
              title={copy.refresh}
            >
              {refreshing ? '⏳' : '↻'}
            </button>
            <button
              type="button"
              className="ghost prp-top-btn"
              onClick={() => setWide((v) => !v)}
              title={copy.wideTip}
            >
              {wide ? '⤡' : '⤢'}
            </button>
            <a
              className="cta prp-open-gh-btn"
              href={data?.url ?? target.url}
              target="_blank"
              rel="noopener noreferrer"
            >
              ↗ {copy.openGithub}
            </a>
            <button
              type="button"
              className="ghost prp-close-btn"
              onClick={onClose}
              title={`${copy.close} (Esc)`}
              aria-label={copy.close}
            >
              ✕
            </button>
          </div>
        </header>

        {/* Nagłówek PR */}
        <div className="prp-hero">
          <h2 className="prp-title">{displayTitle}</h2>
          {data && (
            <>
              <div className="prp-meta-row">
                <span className="prp-author">
                  {data.authorAvatarUrl && <img src={data.authorAvatarUrl} alt="" className="prp-avatar" />}
                  <strong>@{data.author}</strong>
                </span>
                <span className="prp-branch-chip">
                  <code>{data.headRef}</code> → <code>{data.baseRef}</code>
                </span>
                <span className="prp-diff-stat">
                  <span className="add">+{data.additions}</span>
                  <span className="del">-{data.deletions}</span>
                  <span className="muted">· {data.changedFiles}f</span>
                </span>
                {data.mergeable === 'CONFLICTING' && <span className="prp-warn-pill">⚠️ {copy.conflicts}</span>}
                <span className="muted prp-updated">{formatRelative(data.updatedAt, lang)}</span>
              </div>

              {(data.labels.length > 0 || data.reviewers.length > 0) && (
                <div className="prp-chips-row">
                  {data.labels.map((l) => (
                    <span key={l.name} className="prp-label" style={{ ['--lbl' as string]: `#${l.color}` }}>
                      {l.name}
                    </span>
                  ))}
                  {data.reviewers.length > 0 && (
                    <div className="prp-reviewers">
                      <span className="muted prp-rev-lbl">{copy.reviewers}:</span>
                      {data.reviewers.map((r) => (
                        <span key={r.login} className={`prp-rev-pill ${r.state.toLowerCase()}`}>
                          {r.state === 'APPROVED'
                            ? '✅'
                            : r.state === 'CHANGES_REQUESTED'
                              ? '🛠️'
                              : r.state === 'COMMENTED'
                                ? '💬'
                                : '⏳'}{' '}
                          {r.login}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>

        {/* Zakładki */}
        <nav className="prp-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'overview'}
            className={`prp-tab ${tab === 'overview' ? 'on' : ''}`}
            onClick={() => setTab('overview')}
          >
            📝 {copy.overview}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'files'}
            className={`prp-tab ${tab === 'files' ? 'on' : ''}`}
            onClick={() => setTab('files')}
          >
            📄 {copy.files}
            {data && (
              <span className={`prp-tab-cnt ${unresolvedCount > 0 ? 'warn' : ''}`}>
                {data.files.length}
                {unresolvedCount > 0 ? ` · 💬${unresolvedCount}` : ''}
              </span>
            )}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'discussion'}
            className={`prp-tab ${tab === 'discussion' ? 'on' : ''}`}
            onClick={() => setTab('discussion')}
          >
            💬 {copy.discussion}
            {data && (
              <span className={`prp-tab-cnt ${unresolvedCount > 0 ? 'warn' : ''}`}>
                {unresolvedCount > 0 ? `${unresolvedCount} open / ${discussionCount}` : discussionCount}
              </span>
            )}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'checks'}
            className={`prp-tab ${tab === 'checks' ? 'on' : ''}`}
            onClick={() => setTab('checks')}
          >
            ⚡ {copy.checks}
            {data && (
              <span className={`prp-tab-cnt ${failedChecksCount > 0 ? 'bad' : ''}`}>{data.checks.length}</span>
            )}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'commits'}
            className={`prp-tab ${tab === 'commits' ? 'on' : ''}`}
            onClick={() => setTab('commits')}
          >
            📌 {copy.commits}
            {data && <span className="prp-tab-cnt">{data.commits.length}</span>}
          </button>
        </nav>

        {/* Główna treść */}
        <div className="prp-body">
          {loading ? (
            <div className="prp-state-box">
              <div className="prp-spinner" />
              <p className="muted">{copy.loading}</p>
            </div>
          ) : err ? (
            <div className="prp-state-box">
              <div className="banner error">{err}</div>
              <div className="prp-err-actions">
                <button type="button" className="ghost" onClick={() => void load(true)}>
                  ↻ {copy.retry}
                </button>
                <a className="cta" href={target.url} target="_blank" rel="noopener noreferrer">
                  ↗ {copy.openGithub}
                </a>
              </div>
            </div>
          ) : data ? (
            <>
              {tab === 'overview' && (
                <div className="prp-overview">
                  <GithubMarkdown content={data.body} emptyText={copy.noDesc} />
                </div>
              )}

              {tab === 'files' && (
                <div className="prp-files-stage">
                  {/* Pasek narzędzi diffu: filtr plików z komentarzami, pokaz/ukryj rozwiązane, rozwiń/zwiń wszystko */}
                  <div className="prp-files-toolbar">
                    <div className="prp-files-filters">
                      <button
                        type="button"
                        className={`prp-chip-btn ${!onlyCommentedFiles ? 'on' : ''}`}
                        onClick={() => setOnlyCommentedFiles(false)}
                      >
                        {copy.allFilesBtn} ({data.files.length})
                      </button>
                      {commentedFilesCount > 0 && (
                        <button
                          type="button"
                          className={`prp-chip-btn ${onlyCommentedFiles ? 'on' : ''}`}
                          onClick={() => setOnlyCommentedFiles(true)}
                        >
                          💬 {copy.withCommentsBtn} ({commentedFilesCount})
                        </button>
                      )}
                      {data.reviewThreads.length > 0 && (
                        <button
                          type="button"
                          className={`prp-chip-btn ${showResolved ? 'on' : ''}`}
                          onClick={() => setShowResolved((v) => !v)}
                        >
                          {showResolved ? `✓ ${copy.unresolvedOnly}` : `${copy.showAllThreads} (${data.reviewThreads.length})`}
                        </button>
                      )}
                    </div>

                    <div className="prp-files-controls">
                      <button type="button" className="ghost prp-filter-btn" onClick={() => setAllFilesExpanded(true)}>
                        ▾ {copy.expandAll}
                      </button>
                      <button type="button" className="ghost prp-filter-btn" onClick={() => setAllFilesExpanded(false)}>
                        ▸ {copy.collapseAll}
                      </button>
                      <a
                        className="ghost prp-filter-btn"
                        href={`${data.url}/files`}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        ↗ {copy.openFilesGh}
                      </a>
                    </div>
                  </div>

                  {visibleFiles.length === 0 ? (
                    <p className="prp-empty-muted">{copy.noFiles}</p>
                  ) : (
                    <div className="prp-files-split">
                      {/* Boczna lista plików (jak na GitHubie) do szybkiego przeskoku */}
                      {visibleFiles.length > 1 && (
                        <aside className="prp-file-nav">
                          {visibleFiles.map((f) => {
                            const cmtCnt = totalThreadsByFile.get(f.path) ?? 0;
                            const base = f.path.split('/').pop() || f.path;
                            const dir = f.path.includes('/') ? f.path.slice(0, f.path.lastIndexOf('/')) : '';
                            return (
                              <button
                                key={f.path}
                                type="button"
                                className={`prp-file-nav-item ${expandedFiles[f.path] ? 'open' : ''}`}
                                title={f.path}
                                onClick={() => jumpToFileDiff(f.path)}
                              >
                                <span className="prp-fn-name">{base}</span>
                                {cmtCnt > 0 && <span className="prp-fn-cmt">💬{cmtCnt}</span>}
                                {dir && <span className="prp-fn-dir muted">{dir}</span>}
                              </button>
                            );
                          })}
                        </aside>
                      )}

                      <div className="prp-file-cards">
                        {visibleFiles.map((f) => (
                          <FileDiffCard
                            key={f.path}
                            file={f}
                            threads={threadsByFile.get(f.path) ?? []}
                            expanded={Boolean(expandedFiles[f.path])}
                            onToggle={() =>
                              setExpandedFiles((prev) => ({ ...prev, [f.path]: !prev[f.path] }))
                            }
                            lang={lang}
                            prUrl={data.url}
                            copy={copy}
                          />
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {tab === 'discussion' && (
                <div className="prp-discussion">
                  {data.reviewThreads.length > 0 && (
                    <div className="prp-section">
                      <div className="prp-sec-head">
                        <h4>
                          🧵 {copy.reviewThreads} ({visibleThreads.length}/{data.reviewThreads.length})
                        </h4>
                        <button
                          type="button"
                          className="ghost prp-filter-btn"
                          onClick={() => setShowResolved((v) => !v)}
                        >
                          {showResolved ? copy.unresolvedOnly : `${copy.showAllThreads} (${data.reviewThreads.length})`}
                        </button>
                      </div>
                      {visibleThreads.length === 0 ? (
                        <p className="prp-empty-muted">
                          {lang === 'pl' ? 'Wszystkie wątki w kodzie są rozwiązane 🎉' : 'All code review threads are resolved 🎉'}
                        </p>
                      ) : (
                        <div className="prp-thread-list">
                          {visibleThreads.map((th) => (
                            <article key={th.id} className={`prp-thread-card ${th.isResolved ? 'resolved' : ''}`}>
                              <div className="prp-thread-head">
                                <code className="prp-thread-path">
                                  {th.path}
                                  {th.line ? `:${th.line}` : ''}
                                </code>
                                <div className="prp-thread-badges">
                                  <button
                                    type="button"
                                    className="ghost prp-jump-diff-btn"
                                    onClick={() => jumpToFileDiff(th.path)}
                                  >
                                    📄 {copy.jumpToDiff}
                                  </button>
                                  {th.isOutdated && <span className="prp-mini-badge muted">{copy.outdatedBadge}</span>}
                                  <span className={`prp-mini-badge ${th.isResolved ? 'ok' : 'warn'}`}>
                                    {th.isResolved ? `✓ ${copy.resolvedBadge}` : `● ${copy.unresolvedBadge}`}
                                  </span>
                                </div>
                              </div>
                              {th.diffHunk && <DiffHunkSnippet hunk={th.diffHunk} />}
                              <div className="prp-thread-comments">
                                {th.comments.map((c) => (
                                  <div key={c.id} className="prp-comment-item">
                                    <div className="prp-comment-meta">
                                      {c.avatarUrl && <img src={c.avatarUrl} alt="" className="prp-avatar sm" />}
                                      <strong>@{c.author}</strong>
                                      <span className="muted">{formatRelative(c.createdAt, lang)}</span>
                                      {c.url && (
                                        <a href={c.url} target="_blank" rel="noopener noreferrer" className="prp-comment-link">
                                          ↗
                                        </a>
                                      )}
                                    </div>
                                    <GithubMarkdown content={c.body} />
                                  </div>
                                ))}
                              </div>
                            </article>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {data.comments.length > 0 && (
                    <div className="prp-section">
                      <div className="prp-sec-head">
                        <h4>
                          💬 {copy.generalComments} ({data.comments.length})
                        </h4>
                      </div>
                      <div className="prp-comment-list">
                        {data.comments.map((c) => (
                          <article key={c.id} className="prp-comment-card">
                            <div className="prp-comment-meta">
                              {c.avatarUrl && <img src={c.avatarUrl} alt="" className="prp-avatar sm" />}
                              <strong>@{c.author}</strong>
                              <span className="muted">{formatRelative(c.createdAt, lang)}</span>
                              {c.url && (
                                <a href={c.url} target="_blank" rel="noopener noreferrer" className="prp-comment-link">
                                  ↗
                                </a>
                              )}
                            </div>
                            <GithubMarkdown content={c.body} />
                          </article>
                        ))}
                      </div>
                    </div>
                  )}

                  {data.reviewThreads.length === 0 && data.comments.length === 0 && (
                    <p className="prp-empty-muted">{copy.noComments}</p>
                  )}
                </div>
              )}

              {tab === 'checks' && (
                <div className="prp-checks">
                  {data.checks.length === 0 ? (
                    <p className="prp-empty-muted">{copy.noChecks}</p>
                  ) : (
                    <ul className="prp-check-list">
                      {data.checks.map((ck) => (
                        <li key={ck.name} className={`prp-check-row ${ck.status}`}>
                          <span className="prp-check-ico">
                            {ck.status === 'passed'
                              ? '✅'
                              : ck.status === 'failed'
                                ? '❌'
                                : ck.status === 'running'
                                  ? '⏳'
                                  : '⊘'}
                          </span>
                          <span className="prp-check-name">{ck.name}</span>
                          {ck.conclusion && <span className="prp-check-conc">{ck.conclusion}</span>}
                          {ck.url && (
                            <a
                              className="ghost prp-check-log"
                              href={ck.url}
                              target="_blank"
                              rel="noopener noreferrer"
                            >
                              {copy.logs} ↗
                            </a>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              {tab === 'commits' && (
                <div className="prp-commits">
                  {data.commits.length === 0 ? (
                    <p className="prp-empty-muted">{copy.noCommits}</p>
                  ) : (
                    <ul className="prp-commit-list">
                      {[...data.commits].reverse().map((cm) => (
                        <li key={cm.oid} className="prp-commit-row">
                          {cm.url ? (
                            <a href={cm.url} target="_blank" rel="noopener noreferrer" className="prp-sha">
                              {cm.shortOid}
                            </a>
                          ) : (
                            <code className="prp-sha">{cm.shortOid}</code>
                          )}
                          <span className="prp-commit-msg">{cm.messageHeadline}</span>
                          <span className="muted prp-commit-meta">
                            {cm.author} · {formatRelative(cm.committedDate, lang)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </>
          ) : null}
        </div>
      </section>
    </div>,
    document.body,
  );
}
