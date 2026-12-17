import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  REEL_STYLE_BY_ID,
  type CustomComment,
  type Decision,
  type LayoutBlock,
  type LayoutLink,
  type LinkKind,
  type PrInfo,
  type Reel,
  type ReelStyle,
  type ReelWidget,
  type Segment,
  type StorySlide,
} from '@dr/shared';
import { useLang } from './i18n';
import { MentionTextarea } from './MentionTextarea';
import { BlastRadiusCard, BlueprintDiagram, DuelCard, ExploitCard, FilmstripCard } from './VisualStageCards';

export interface Draft {
  chosen: string[];
  comments: CustomComment[];
}

interface CommentTarget {
  file: string;
  line: number;
  side: 'L' | 'R';
  startLine?: number;
  startSide?: 'L' | 'R';
  editingId?: string;
}

function makeCommentId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `c-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
}

function formatRangeBadge(file: string, line: number, startLine?: number): string {
  const short = basename(file);
  if (line <= 0) return short;
  if (startLine !== undefined && startLine < line) return `${short} · L${startLine}–L${line}`;
  return `${short} · L${line}`;
}

/** Wyróżnia wzmianki `@login` w zapisanej treści komentarza. */
function CommentBodyText({ body }: { body: string }) {
  const parts = body.split(/(@[a-zA-Z0-9_-]{1,39})/g);
  return (
    <span className="comment-body-text">
      {parts.map((part, i) =>
        part.startsWith('@') ? (
          <span key={i} className="mention-chip">
            {part}
          </span>
        ) : (
          <Fragment key={i}>{part}</Fragment>
        ),
      )}
    </span>
  );
}

interface Props {
  reel: Reel;
  pr: PrInfo;
  index: number;
  total: number;
  active: boolean;
  decision?: Decision;
  draft: Draft;
  onToggle: (suggestionId: string) => void;
  onAddComment: (c: CustomComment) => void;
  onUpdateComment: (c: CustomComment) => void;
  onRemoveComment: (id: string) => void;
  onDecide: (v: 'ok' | 'bad', pendingComment?: CustomComment) => void;
  onUndo: () => void;
  onSkip: () => void;
  onUnsure: () => void;
  /** slajd intro / warstwa: przejście do kolejnego etapu */
  onSkipIntro?: () => void;
  nextStageIcon?: string;
  nextStageLabel?: string;
  nextStageTitle?: string;
  /** slajd intro: ten obszar jest trudniejszy — wstaw 1–3 dokładniejsze slajdy w kolejkę */
  onExplainBetter?: () => void;
  canExplainBetter?: boolean;
  /** karta warstwowa (Blueprint / Sabotaż / Pitch): zakończ review tutaj i przejdź do podsumowania z komentarzami per-linia */
  onEarlyExit?: (reason?: string) => void;
  /** dowolny moment review: zostaw i wystaw bieżące uwagi (bez Approve) */
  onLeaveWithNotes?: () => void;
  /** stan każdej rolki w feedzie — pasek „stories” u góry karty */
  progress: ('ok' | 'bad' | 'todo')[];
  /** liczniki serii / odpowiedzi, pokazywane w nagłówku karty */
  hud?: React.ReactNode;
}

/** Każdy rodzaj połączenia ma własny kolor, styl linii i ikonę kierunku. */
const LINK_STYLE: Record<LinkKind, { color: string; border: string; glyph: string }> = {
  calls: { color: 'var(--link-calls)', border: 'solid', glyph: '→' },
  data: { color: 'var(--link-data)', border: 'solid', glyph: '⇢' },
  depends: { color: 'var(--link-depends)', border: 'dashed', glyph: '⤏' },
  conflict: { color: 'var(--link-conflict)', border: 'dotted', glyph: '⇄' },
  relates: { color: 'var(--link-relates)', border: 'dotted', glyph: '↔' },
  tests: { color: 'var(--link-tests)', border: 'dashed', glyph: '✓' },
};

interface ResolvedLink {
  id: string;
  kind: LinkKind;
  label?: string;
  fromSeg?: number;
  fromLine?: number;
  fromSide?: 'L' | 'R';
  fromNoteId?: string;
  toSeg?: number;
  toLine?: number;
  toSide?: 'L' | 'R';
  toNoteId?: string;
}

interface LineTag {
  linkId: string;
  kind: LinkKind;
  text: string;
}

const MIN_STORY_ZOOM = 0.5;

function basename(file: string): string {
  return file.split('/').pop() ?? file;
}

function lineKey(segIdx: number, side: 'L' | 'R', line: number): string {
  return `${segIdx}:${side}:${line}`;
}

export function ReelCard({
  reel,
  pr,
  index,
  total,
  active,
  decision,
  draft,
  onToggle,
  onAddComment,
  onUpdateComment,
  onRemoveComment,
  onDecide,
  onUndo,
  onSkip,
  onUnsure,
  onSkipIntro,
  nextStageIcon,
  nextStageLabel,
  nextStageTitle,
  onExplainBetter,
  canExplainBetter = true,
  onEarlyExit,
  onLeaveWithNotes,
  progress,
  hud,
}: Props) {
  const { isSarcastic, t } = useLang();
  const [editing, setEditing] = useState<CommentTarget | null>(null);
  const [text, setText] = useState('');
  const [vetoPrompt, setVetoPrompt] = useState<'bad' | 'early_exit' | null>(null);
  const [vetoReason, setVetoReason] = useState('');
  const [hoverLinkId, setHoverLinkId] = useState<string | null>(null);
  const [hoverAnchor, setHoverAnchor] = useState<{ file: string; line: number; side: 'L' | 'R' } | null>(null);
  const [tick, setTick] = useState(0);
  const storyRef = useRef<HTMLDivElement>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);

  // slajd intro musi zmieścić się na jednym ekranie
  useLayoutEffect(() => {
    const inner = storyRef.current;
    const box = inner?.parentElement;
    if (!inner || !box) return;
    let z = 1;
    inner.style.zoom = '1';
    while (inner.getBoundingClientRect().height > box.clientHeight - 8 && z > MIN_STORY_ZOOM) {
      z = Math.round((z - 0.05) * 100) / 100;
      inner.style.zoom = String(z);
    }
  }, [reel.id, reel.story, tick]);

  useEffect(() => {
    const on = () => setTick((x) => x + 1);
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);

  // Rozwiązujemy notatki kontekstowe i powiązania z reel.layout do czystego modelu (zero nakładających się linii SVG)
  const { notes, links, codeToCodeLinks, lineTags, noteLinks } = useMemo(() => {
    const blocks: LayoutBlock[] = reel.layout?.blocks ?? [];
    const rawLinks: LayoutLink[] = reel.layout?.links ?? [];
    const blockById = new Map(blocks.map((b) => [b.id, b]));
    const noteBlocks = blocks.filter((b) => b.type === 'note');

    const resolved: ResolvedLink[] = [];
    rawLinks.forEach((l, i) => {
      const fb = blockById.get(l.from.block);
      const tb = blockById.get(l.to.block);
      if (!fb || !tb) return;
      resolved.push({
        id: `lnk-${i}`,
        kind: l.kind,
        label: l.label,
        fromSeg: fb.type === 'code' ? fb.seg : undefined,
        fromLine: l.from.line,
        fromSide: l.from.side,
        fromNoteId: fb.type === 'note' ? fb.id : undefined,
        toSeg: tb.type === 'code' ? tb.seg : undefined,
        toLine: l.to.line,
        toSide: l.to.side,
        toNoteId: tb.type === 'note' ? tb.id : undefined,
      });
    });

    const tags = new Map<string, LineTag[]>();
    const addTag = (segIdx: number | undefined, side: 'L' | 'R' | undefined, line: number | undefined, tag: LineTag) => {
      if (segIdx === undefined) return;
      const seg = reel.segments[segIdx];
      if (!seg) return;
      const resolvedLine = line ?? seg.lines.find((x) => x.kind !== 'ctx')?.no ?? seg.lines[0]?.no;
      if (resolvedLine === undefined) return;
      const resolvedSide: 'L' | 'R' =
        side ?? (seg.lines.find((x) => x.no === resolvedLine)?.kind === 'del' ? 'L' : 'R');
      const k = lineKey(segIdx, resolvedSide, resolvedLine);
      const arr = tags.get(k) ?? [];
      arr.push(tag);
      tags.set(k, arr);
    };

    const c2c: ResolvedLink[] = [];
    const nLinks = new Map<string, ResolvedLink[]>();

    for (const rl of resolved) {
      const st = LINK_STYLE[rl.kind];
      const relText = rl.label ? `${t.linkName[rl.kind]}: ${rl.label}` : t.linkName[rl.kind];
      if (rl.fromSeg !== undefined && rl.toSeg !== undefined) {
        c2c.push(rl);
        const toSeg = reel.segments[rl.toSeg];
        const fromSeg = reel.segments[rl.fromSeg];
        if (toSeg) {
          addTag(rl.fromSeg, rl.fromSide, rl.fromLine, {
            linkId: rl.id,
            kind: rl.kind,
            text: `${st.glyph} ${rl.label ?? t.linkName[rl.kind]} ${basename(toSeg.file)}${rl.toLine ? `:${rl.toLine}` : ''}`,
          });
        }
        if (fromSeg) {
          addTag(rl.toSeg, rl.toSide, rl.toLine, {
            linkId: rl.id,
            kind: rl.kind,
            text: `← ${basename(fromSeg.file)}${rl.fromLine ? `:${rl.fromLine}` : ''}`,
          });
        }
      } else if (rl.fromSeg !== undefined && rl.toNoteId) {
        const note = blockById.get(rl.toNoteId);
        addTag(rl.fromSeg, rl.fromSide, rl.fromLine, {
          linkId: rl.id,
          kind: rl.kind,
          text: `${st.glyph} ${note?.title ?? relText}`,
        });
        const arr = nLinks.get(rl.toNoteId) ?? [];
        arr.push(rl);
        nLinks.set(rl.toNoteId, arr);
      } else if (rl.toSeg !== undefined && rl.fromNoteId) {
        const note = blockById.get(rl.fromNoteId);
        addTag(rl.toSeg, rl.toSide, rl.toLine, {
          linkId: rl.id,
          kind: rl.kind,
          text: `${st.glyph} ${note?.title ?? relText}`,
        });
        const arr = nLinks.get(rl.fromNoteId) ?? [];
        arr.push(rl);
        nLinks.set(rl.fromNoteId, arr);
      }
    }

    return { notes: noteBlocks, links: resolved, codeToCodeLinks: c2c, lineTags: tags, noteLinks: nLinks };
  }, [reel.layout, reel.segments, t.linkName]);

  // 2 fragmenty pokazuj obok siebie na szerokich ekranach (chyba że linie są ekstremalnie długie)
  const sideBySide = reel.segments.length === 2;

  const activeLink = hoverLinkId ? links.find((l) => l.id === hoverLinkId) ?? null : null;

  const isLineHighlighted = (segIdx: number, seg: Segment, side: 'L' | 'R', lineNo: number): LinkKind | 'anchor' | null => {
    if (activeLink) {
      if (activeLink.fromSeg === segIdx && (activeLink.fromLine === undefined || activeLink.fromLine === lineNo)) {
        if (!activeLink.fromSide || activeLink.fromSide === side) return activeLink.kind;
      }
      if (activeLink.toSeg === segIdx && (activeLink.toLine === undefined || activeLink.toLine === lineNo)) {
        if (!activeLink.toSide || activeLink.toSide === side) return activeLink.kind;
      }
    }
    if (hoverAnchor && hoverAnchor.file === seg.file && hoverAnchor.line === lineNo && hoverAnchor.side === side) {
      return 'anchor';
    }
    return null;
  };

  const buildPendingComment = (): CustomComment | null => {
    if (!editing || !text.trim()) return null;
    const normalizedStart =
      editing.startLine !== undefined && editing.startLine < editing.line
        ? { startLine: editing.startLine, startSide: editing.startSide ?? editing.side }
        : {};
    return {
      id: editing.editingId ?? makeCommentId(),
      file: editing.file,
      line: editing.line,
      side: editing.side,
      ...normalizedStart,
      body: text.trim(),
    };
  };

  const save = () => {
    const cm = buildPendingComment();
    if (!cm) return;
    if (editing?.editingId) onUpdateComment(cm);
    else onAddComment(cm);
    setText('');
    setEditing(null);
  };

  const handleDecide = (verdict: 'ok' | 'bad') => {
    const pending = buildPendingComment();
    if (pending) {
      setText('');
      setEditing(null);
    }
    onDecide(verdict, pending ?? undefined);
  };

  const submitVeto = (skipReason = false) => {
    const mode = vetoPrompt;
    const note = skipReason ? '' : vetoReason.trim();
    setVetoPrompt(null);
    setVetoReason('');
    if (mode === 'early_exit') {
      onEarlyExit?.(note || undefined);
      return;
    }
    if (note) {
      const ref = reel.sourceRefs?.[0];
      const cm: CustomComment = {
        id: makeCommentId(),
        file: ref?.file ?? '(general)',
        line: ref?.line ?? 0,
        side: ref?.side ?? 'R',
        body: note,
      };
      onDecide('bad', cm);
    } else {
      handleDecide('bad');
    }
  };

  const openElementComment = (elementLabel?: string) => {
    const ref = reel.sourceRefs?.[0];
    if (ref) {
      setEditing({ file: ref.file, line: ref.line, side: ref.side });
    } else {
      setEditing({ file: '(general)', line: 0, side: 'R' });
    }
    setText(elementLabel ? `[${elementLabel}] ` : '');
    requestAnimationFrame(() => composerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }));
  };

  const openQuickComment = () => {
    const firstSeg = reel.segments.find((s) => s.changed) ?? reel.segments[0];
    if (firstSeg && firstSeg.lines.length > 0) {
      const targetLine = firstSeg.lines.find((l) => l.kind !== 'ctx') ?? firstSeg.lines[0];
      const side: 'L' | 'R' = targetLine.kind === 'del' ? 'L' : 'R';
      setEditing({ file: firstSeg.file, line: targetLine.no, side });
      setText('');
      requestAnimationFrame(() => composerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }));
      return;
    }
    openElementComment();
  };

  const insertAtTrigger = () => {
    const next = text.length === 0 || /\s$/.test(text) ? `${text}@` : `${text} @`;
    setText(next);
    requestAnimationFrame(() => {
      const el = composerRef.current;
      if (el) {
        el.focus();
        el.setSelectionRange(next.length, next.length);
      }
    });
  };

  if (reel.pending) {
    if (reel.kind === 'intro') {
      const isDeepDive = !!reel.parentIntroId;
      return (
        <article className="card storycard pending">
          <StoriesBar progress={progress} index={index} />
          <div className="story-pending-card">
            <span className="cook-emoji">{isDeepDive ? '🔍' : '✨'}</span>
            <h2>
              {isDeepDive ? t.explainingTopic : t.cookingMoreIntro} <span className="dots" />
            </h2>
            <p className="muted">{isDeepDive ? t.explainingTopicSub : t.cookingMoreIntroSub}</p>
            {isDeepDive && reel.intro.what && <span className="story-pending-topic">„{reel.intro.what}”</span>}
          </div>
        </article>
      );
    }
    return (
      <article className="card pending">
        <StoriesBar progress={progress} index={index} />
        <div className="skeleton">
          <div className="sk-col">
            <div className="sk sk-title" />
            <div className="sk sk-code" />
          </div>
          <div className="sk-col narrow">
            <div className="sk sk-intro" />
            <div className="sk sk-sugg" />
          </div>
          <div className="cooking">
            {reel.title.startsWith('Explaining') ? (
              <>
                <span className="cook-emoji">🤔</span>
                <h2>{t.explainingSimpler}</h2>
                <p className="muted">{t.explainingSimplerSub}</p>
              </>
            ) : (
              <>
                <span className="cook-emoji">🍳</span>
                <h2>{t.cookingFresh}</h2>
                <p className="muted">{t.cookingFreshSub}</p>
              </>
            )}
          </div>
        </div>
      </article>
    );
  }

  if (reel.story) {
    const st = reel.story;
    const isStage = reel.kind === 'stage';
    const isBlueprint = reel.stage === 'blueprint';
    const isSabotage = reel.stage === 'sabotage';
    const onSlideMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
      const rect = e.currentTarget.getBoundingClientRect();
      e.currentTarget.style.setProperty('--mx', `${Math.round(e.clientX - rect.left)}px`);
      e.currentTarget.style.setProperty('--my', `${Math.round(e.clientY - rect.top)}px`);
    };

    return (
      <article
        className={`card storycard ${isStage ? `stagecard stage-${reel.stage}` : 'pitch-hero-card'} ${active ? 'active' : ''} ${decision ? `decided ${decision.verdict}` : ''}`}
      >
        <StoriesBar progress={progress} index={index} />
        <div className="card-head">
          <div className="kicker">
            <span>
              {index + 1}/{total} · {t.round(reel.round)}
            </span>
            {isBlueprint ? (
              <span className="badge stage-blueprint">🏗️ System Design</span>
            ) : isSabotage ? (
              <span className="badge stage-sabotage">🕵️ Sabotage</span>
            ) : (
              <span className="badge intro">{t.kindLabel.intro}</span>
            )}
            {reel.componentLabel && <span className="badge component-pill">🧩 {reel.componentLabel}</span>}
            {reel.parentIntroId && <span className="badge deep-dive">{t.deepDiveBadge}</span>}
            {reel.expanded && <span className="badge warn">🔍 {t.explainBetterDone}</span>}
            {decision && isStage && (
              <span className={`badge verdict ${decision.verdict}`}>{decision.verdict === 'ok' ? '✓ OK' : '🔥 Flagged'}</span>
            )}
            {active && hud && <span className="hud">{hud}</span>}
          </div>
        </div>
        <div className="card-body">
          <div
            className={`story-slide style-${st.style ?? 'statement'} tone-${index % 4} ${!isStage ? 'intro-cinematic' : ''}`}
            onMouseMove={onSlideMouseMove}
          >
            {!isStage && (
              <div className="story-ambient" aria-hidden>
                <span className="story-orb story-orb-a" />
                <span className="story-orb story-orb-b" />
                <span className="story-grid-overlay" />
              </div>
            )}
            <div className="story-in" ref={storyRef}>
              <StoryBody st={st} index={index} sourceRefs={reel.sourceRefs} onCommentElement={openElementComment} />
              {isStage && reel.suggestions.length > 0 && (
                <div className="stage-findings">
                  <div className="stage-findings-head">📌 Line-anchored findings (mapped on veto / flag)</div>
                  {reel.suggestions.map((sug) => {
                    const checked = draft.chosen.includes(sug.id);
                    return (
                      <button
                        key={sug.id}
                        type="button"
                        className={`stage-finding-chip sev-${sug.severity} ${checked ? 'on' : ''}`}
                        onClick={() => onToggle(sug.id)}
                      >
                        <span className="sf-check">{checked ? '☑' : '☐'}</span>
                        <span className="sf-text">
                          <strong>{sug.title}</strong>
                          <span className="muted"> — {sug.detail}</span>
                        </span>
                        {sug.anchor && (
                          <span className="sf-loc">
                            {basename(sug.anchor.file)}:{sug.anchor.line}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}

              {vetoPrompt && (
                <div className="veto-reason-bar">
                  <div className="veto-reason-head">
                    <span>
                      {vetoPrompt === 'early_exit'
                        ? '🛑 Quick note before summarizing? (optional — skip to let AI draft it)'
                        : `${isSabotage ? '🔥' : '💣'} Why are you flagging this? (optional — skip to let AI propose it)`}
                    </span>
                    <button type="button" className="ghost sc-btn" onClick={() => setVetoPrompt(null)}>
                      ✕
                    </button>
                  </div>
                  <input
                    autoFocus
                    type="text"
                    className="veto-reason-input"
                    value={vetoReason}
                    onChange={(e) => setVetoReason(e.target.value)}
                    placeholder="e.g. Prefer embedding bookmarks inside session state instead of separate files…"
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        submitVeto(false);
                      } else if (e.key === 'Escape') {
                        e.preventDefault();
                        setVetoPrompt(null);
                      }
                    }}
                  />
                  <div className="veto-reason-actions">
                    <button type="button" className="cta small" onClick={() => submitVeto(false)}>
                      {vetoPrompt === 'early_exit' ? 'Stop & Summarize' : 'Confirm & Continue'}
                    </button>
                    <button type="button" className="ghost small" onClick={() => submitVeto(true)}>
                      Skip — let AI draft it
                    </button>
                  </div>
                </div>
              )}

              {(editing || draft.comments.length > 0) && (
                <div className="stage-comments-box">
                  {draft.comments.map((cm) => (
                    <div key={cm.id} className="stage-comment-item">
                      <span className="sc-loc">{formatRangeBadge(cm.file, cm.line, cm.startLine)}</span>
                      <span className="sc-body">
                        <CommentBodyText body={cm.body} />
                      </span>
                      <button
                        type="button"
                        className="ghost sc-btn"
                        onClick={() => {
                          setEditing({ file: cm.file, line: cm.line, side: cm.side, editingId: cm.id });
                          setText(cm.body);
                        }}
                        title="Edit comment"
                      >
                        ✎
                      </button>
                      <button
                        type="button"
                        className="ghost sc-btn"
                        onClick={() => onRemoveComment(cm.id)}
                        title="Remove comment"
                      >
                        ✕
                      </button>
                    </div>
                  ))}
                  {editing && (
                    <div className="stage-composer">
                      <div className="stage-composer-head">
                        <span>💬 {formatRangeBadge(editing.file, editing.line, editing.side === 'L' ? undefined : editing.startLine)}</span>
                        <button type="button" className="ghost sc-btn" onClick={() => setEditing(null)}>
                          ✕
                        </button>
                      </div>
                      <MentionTextarea
                        textareaRef={composerRef}
                        pr={pr}
                        value={text}
                        onChange={setText}
                        rows={2}
                        autoFocus
                        placeholder={t.commentPlaceholder}
                        onSubmit={save}
                        onCancel={() => setEditing(null)}
                      />
                      <div className="stage-composer-actions">
                        <button type="button" className="cta small" onClick={save} disabled={!text.trim()}>
                          Save comment
                        </button>
                        <button type="button" className="ghost small" onClick={() => setEditing(null)}>
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
          <div className="rail intro-rail">
            <div className="rail-group-main">
              <button
                className="rail-btn ok"
                onClick={() => handleDecide('ok')}
                title={isBlueprint ? 'Approve this system design' : isSabotage ? 'Accept risk & move on' : t.gotItTitle}
              >
                <span className="rb-icon">{isBlueprint ? '✅' : isSabotage ? '🤷' : '👍'}</span>
                <span className="rb-label">{isBlueprint ? 'Design OK' : isSabotage ? 'Accept Risk' : t.gotIt}</span>
                <kbd>↵</kbd>
              </button>
              {isStage && (
                <button
                  className="rail-btn bad"
                  onClick={() => {
                    setVetoReason('');
                    setVetoPrompt('bad');
                  }}
                  title={isBlueprint ? 'Flag architectural concern (optional reason)' : 'Flag as Blocker (optional reason)'}
                >
                  <span className="rb-icon">{isSabotage ? '🔥' : '💣'}</span>
                  <span className="rb-label">{isSabotage ? 'Blocker' : 'Veto'}</span>
                  <kbd>x</kbd>
                </button>
              )}
              <button
                type="button"
                className={`rail-btn comment ${draft.comments.length > 0 ? 'has-comments' : ''}`}
                onClick={() => openElementComment()}
                title="Add a general comment on this card (or click any element to comment on it specifically)"
              >
                <span className="rb-icon">💬</span>
                <span className="rb-label">{draft.comments.length > 0 ? `Notes (${draft.comments.length})` : 'Comment'}</span>
              </button>
              {onEarlyExit && (
                <button
                  className="rail-btn early-exit"
                  onClick={() => {
                    setVetoReason('');
                    setVetoPrompt('early_exit');
                  }}
                  title="Stop review here and generate line-mapped GitHub comments (no Approve)"
                >
                  <span className="rb-icon">🛑</span>
                  <span className="rb-label">Stop &amp; Post</span>
                </button>
              )}
              {!isStage && onExplainBetter && (
                <button
                  className={`rail-btn explain ${reel.expanded ? 'done' : ''}`}
                  onClick={onExplainBetter}
                  disabled={reel.expanded || !canExplainBetter}
                  title={reel.expanded ? t.explainBetterDone : t.explainBetterTitle}
                >
                  <span className="rb-icon">{reel.expanded ? '✓' : '🔍'}</span>
                  <span className="rb-label">{reel.expanded ? t.explainBetterDone : t.explainBetter}</span>
                  {!reel.expanded && <kbd>e</kbd>}
                </button>
              )}
              {decision && (
                <button className="rail-btn skip" onClick={onUndo} title={t.undo}>
                  <span className="rb-icon">↩</span>
                  <span className="rb-label">{t.undo}</span>
                </button>
              )}
            </div>
            {onSkipIntro && (
              <div className="rail-group-bottom">
                <span className="rail-sep" aria-hidden />
                <button className="rail-btn to-code" onClick={onSkipIntro} title={nextStageTitle ?? t.toCodeTitle}>
                  <span className="rb-icon">{nextStageIcon ?? '💻'}</span>
                  <span className="rb-label">{nextStageLabel ?? t.toCode}</span>
                  <kbd>c</kbd>
                </button>
              </div>
            )}
          </div>
        </div>
        <div className="actions">
          <span className="muted hint">
            {isStage
              ? 'Approve or veto this layer — or hit Stop & Summarize to jump straight to line-anchored comments.'
              : t.introHint}
          </span>
        </div>
      </article>
    );
  }

  const kindsUsed = [...new Set(links.map((l) => l.kind))];
  const reelStyle: ReelStyle = reel.style && REEL_STYLE_BY_ID[reel.style] ? reel.style : 'spotlight';
  const styleSpec = REEL_STYLE_BY_ID[reelStyle];

  return (
    <article
      className={`card review-card reel-style-${reelStyle} ${active ? 'active' : ''} ${decision ? `decided ${decision.verdict}` : ''}`}
    >
      <StoriesBar progress={progress} index={index} />

      {/* Nagłówek edytorialny: styl z 10-wariantowego katalogu, tytuł, kontekst i wyróżniony punkt uwagi */}
      <div className="card-head review-head">
        <div className="kicker">
          <span>
            {index + 1}/{total} · {t.round(reel.round)}
          </span>
          <span className={`badge ${reel.kind}`}>{t.kindLabel[reel.kind]}</span>
          <span className={`badge style-badge st-${reelStyle}`}>
            {styleSpec.emoji} {t.reelStyleLabel[reelStyle]}
          </span>
          {reel.approvedRef && (
            <span
              className={`badge approved-anchor ${reel.approvedRef.status}`}
              title={reel.approvedRef.note ?? reel.approvedRef.label}
            >
              {reel.approvedRef.status === 'flagged' ? '🔥 Flagged in Sabotage:' : '✅ Approved Design:'}{' '}
              {reel.approvedRef.label}
            </span>
          )}
          {reel.fallback && <span className="badge warn">{t.noAiDesc}</span>}
          {decision && <span className={`badge verdict ${decision.verdict}`}>{decision.verdict === 'ok' ? t.ok : t.bad}</span>}
          {active && hud && <span className="hud">{hud}</span>}
        </div>
        <div className="review-hero">
          <div className="review-hero-main">
            <h2>{reel.title}</h2>
            <p className="review-lead">
              <Inline text={reel.intro.what} />
              {reel.intro.why && (
                <>
                  {' '}
                  <span className="review-why">
                    <Inline text={reel.intro.why} />
                  </span>
                </>
              )}
            </p>
          </div>
          {reel.intro.watch && (
            <div className="watch-callout">
              <span className="watch-icon" aria-hidden>
                {isSarcastic ? '🌶️' : '👀'}
              </span>
              <span className="watch-text">
                <Inline text={reel.intro.watch} />
              </span>
            </div>
          )}
        </div>
      </div>

      <div className="card-body">
        <div className={`review-workspace layout-${styleSpec.layoutMode} ${reel.segments.length === 0 ? 'no-code' : ''}`}>
          {/* Dedykowany górny widget dla stylów z banerem / przepływem / metrykami */}
          {reel.widget && <ReelTopWidget style={reelStyle} widget={reel.widget} />}

          {/* Lewa strefa: fragmenty kodu + czyste mostki powiązań (nigdy na wierzchu kodu) */}
          {reel.segments.length > 0 && (
            <section
              className="code-stage"
              onWheel={(e) => {
                const el = e.currentTarget;
                if (el.scrollHeight > el.clientHeight) e.stopPropagation();
              }}
            >
              {codeToCodeLinks.length > 0 && (
                <div className="rel-bar">
                  {codeToCodeLinks.map((rl) => {
                    const st = LINK_STYLE[rl.kind];
                    const fromSeg = rl.fromSeg !== undefined ? reel.segments[rl.fromSeg] : undefined;
                    const toSeg = rl.toSeg !== undefined ? reel.segments[rl.toSeg] : undefined;
                    return (
                      <button
                        key={rl.id}
                        type="button"
                        className={`rel-chip ${hoverLinkId === rl.id ? 'on' : ''}`}
                        style={{ ['--rel-color' as string]: st.color }}
                        onMouseEnter={() => setHoverLinkId(rl.id)}
                        onMouseLeave={() => setHoverLinkId(null)}
                        onFocus={() => setHoverLinkId(rl.id)}
                        onBlur={() => setHoverLinkId(null)}
                      >
                        {fromSeg && (
                          <code>
                            {basename(fromSeg.file)}
                            {rl.fromLine ? `:${rl.fromLine}` : ''}
                          </code>
                        )}
                        <span className="rel-arrow">
                          {st.glyph} {rl.label ?? t.linkName[rl.kind]} {st.glyph}
                        </span>
                        {toSeg && (
                          <code>
                            {basename(toSeg.file)}
                            {rl.toLine ? `:${rl.toLine}` : ''}
                          </code>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}

              <div className={`code-grid ${sideBySide ? 'cols-2' : 'cols-1'}`}>
                {reel.segments.map((seg, segIdx) => (
                  <SegmentView
                    key={`${seg.file}-${seg.startLine}-${segIdx}`}
                    seg={seg}
                    segIdx={segIdx}
                    pr={pr}
                    comments={draft.comments}
                    editing={editing}
                    text={text}
                    composerRef={composerRef}
                    lineTags={lineTags}
                    hoverLinkId={hoverLinkId}
                    onHoverLink={setHoverLinkId}
                    highlightOf={(side, no) => isLineHighlighted(segIdx, seg, side, no)}
                    onText={setText}
                    onOpen={(target) => {
                      setEditing(target);
                      setText(target.editingId ? draft.comments.find((c) => c.id === target.editingId)?.body ?? '' : '');
                    }}
                    onInsertAt={insertAtTrigger}
                    onSave={save}
                    onCancel={() => {
                      setEditing(null);
                      setText('');
                    }}
                    onRemove={onRemoveComment}
                  />
                ))}
              </div>
            </section>
          )}

          {/* Prawa strefa: boczny widget stylu + notatki kontekstowe + lista sugestii */}
          <aside
            className="review-side"
            onWheel={(e) => {
              const el = e.currentTarget;
              if (el.scrollHeight > el.clientHeight) e.stopPropagation();
            }}
          >
            {reel.widget && <ReelSideWidget style={reelStyle} widget={reel.widget} />}
            {notes.map((n) => {
              const attached = noteLinks.get(n.id) ?? [];
              const firstLink = attached[0];
              const isLit = firstLink ? hoverLinkId === firstLink.id : false;
              const targetSeg =
                firstLink?.fromSeg !== undefined
                  ? reel.segments[firstLink.fromSeg]
                  : firstLink?.toSeg !== undefined
                    ? reel.segments[firstLink.toSeg]
                    : undefined;
              const targetLine = firstLink?.fromSeg !== undefined ? firstLink.fromLine : firstLink?.toLine;
              return (
                <div
                  key={n.id}
                  className={`side-note tone-${n.tone ?? 'info'} ${isLit ? 'lit' : ''}`}
                  onMouseEnter={() => firstLink && setHoverLinkId(firstLink.id)}
                  onMouseLeave={() => setHoverLinkId(null)}
                >
                  <div className="side-note-head">
                    {n.title && <span className="note-title">{n.title}</span>}
                    {targetSeg && (
                      <span
                        className="note-anchor"
                        style={firstLink ? { color: LINK_STYLE[firstLink.kind].color, borderColor: LINK_STYLE[firstLink.kind].color } : undefined}
                      >
                        {basename(targetSeg.file)}
                        {targetLine ? `:${targetLine}` : ''}
                      </span>
                    )}
                  </div>
                  <div className="side-note-body">
                    {(n.body ?? '').split('\n').map((line, i) => (
                      <div key={i}>
                        <Inline text={line} />
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}

            {reel.suggestions.length > 0 && (
              <div className="suggestions-panel">
                <h3>
                  {t.whatMayBeWrong} <span className="muted">1–{reel.suggestions.length}</span>
                </h3>
                {reel.suggestions.map((s, i) => {
                  const isAnchored = !!s.anchor;
                  return (
                    <label
                      key={s.id}
                      className={`sug sev-${s.severity} ${draft.chosen.includes(s.id) ? 'on' : ''}`}
                      onMouseEnter={() => isAnchored && setHoverAnchor(s.anchor!)}
                      onMouseLeave={() => setHoverAnchor(null)}
                    >
                      <input type="checkbox" checked={draft.chosen.includes(s.id)} onChange={() => onToggle(s.id)} />
                      <kbd>{i + 1}</kbd>
                      <span className="sug-body">
                        <span className="sug-top">
                          <b>{s.title}</b>
                          <i className={`sev-pill sev-${s.severity}`}>{s.severity}</i>
                        </span>
                        <span className="muted">{s.detail}</span>
                        {s.anchor && (
                          <code className="sug-loc">
                            {basename(s.anchor.file)}:{s.anchor.line}
                          </code>
                        )}
                      </span>
                    </label>
                  );
                })}
              </div>
            )}

            {/* Uwagi ogólne rolki (np. gdy brak fragmentu kodu albo kliknięto 💬 bez linii) */}
            {(draft.comments.some((c) => c.line <= 0) || (editing && editing.line <= 0)) && (
              <div className="suggestions-panel general-notes-panel">
                <h3>💬 {t.commentsStatTitle}</h3>
                {draft.comments
                  .filter((c) => c.line <= 0)
                  .map((c) => (
                    <div key={c.id} className="comment-card">
                      <div className="comment-card-body">
                        <CommentBodyText body={c.body} />
                      </div>
                      <div className="comment-card-actions">
                        <button
                          type="button"
                          className="link"
                          onClick={() => {
                            setEditing({ file: c.file, line: c.line, side: c.side, editingId: c.id });
                            setText(c.body);
                          }}
                        >
                          Edit
                        </button>
                        <button type="button" className="link" onClick={() => onRemoveComment(c.id)}>
                          {t.remove}
                        </button>
                      </div>
                    </div>
                  ))}
                {editing && editing.line <= 0 && (
                  <div className="comment-composer">
                    <MentionTextarea
                      textareaRef={composerRef}
                      autoFocus
                      rows={3}
                      pr={pr}
                      placeholder={t.commentPlaceholder}
                      value={text}
                      onChange={setText}
                      onSubmit={save}
                      onCancel={() => {
                        setEditing(null);
                        setText('');
                      }}
                    />
                    <div className="comment-composer-bar">
                      <button type="button" className="ghost mention-trigger-btn" onClick={insertAtTrigger} title="Mention a GitHub user (@)">
                        @
                      </button>
                      <span className="muted comment-shortcut-hint">@mention · ⌘↵</span>
                      <div className="comment-composer-btns">
                        <button type="button" className="ghost" onClick={() => (setEditing(null), setText(''))}>
                          {t.cancel}
                        </button>
                        <button type="button" className="primary" disabled={!text.trim()} onClick={save}>
                          {t.add}
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
          </aside>
        </div>

        <div className="rail">
          <button className="rail-btn ok" onClick={() => handleDecide('ok')} title={t.okTitle}>
            <span className="rb-icon">✓</span>
            <span className="rb-label">{t.ok}</span>
            <kbd>o</kbd>
          </button>
          <button className="rail-btn bad" onClick={() => handleDecide('bad')} title={t.badTitle}>
            <span className="rb-icon">✗</span>
            <span className="rb-label">{t.bad}</span>
            <kbd>x</kbd>
          </button>
          {!decision && (
            <button className="rail-btn unsure" onClick={onUnsure} title={t.notSureTitle}>
              <span className="rb-icon">🤷</span>
              <span className="rb-label">{t.notSure}</span>
              <kbd>n</kbd>
            </button>
          )}
          {!decision ? (
            <button className="rail-btn skip" onClick={onSkip} title={t.skipTitle}>
              <span className="rb-icon">↷</span>
              <span className="rb-label">{t.skip}</span>
              <kbd>s</kbd>
            </button>
          ) : (
            <button className="rail-btn skip" onClick={onUndo} title={t.undoTitle}>
              <span className="rb-icon">↩</span>
              <span className="rb-label">{t.undo}</span>
            </button>
          )}
          <button
            type="button"
            className={`rail-btn comment ${draft.comments.length > 0 ? 'has-comments' : ''}`}
            onClick={openQuickComment}
            title={t.addCommentTitle}
          >
            <span className="rb-icon">💬</span>
            <span className="rb-label">{draft.comments.length}</span>
          </button>
          {onLeaveWithNotes && (
            <>
              <span className="rail-sep" aria-hidden />
              <button
                type="button"
                className="rail-btn leave-notes"
                onClick={onLeaveWithNotes}
                title="Leave review now and post your current notes (Comment / Request Changes only — no Approve)"
              >
                <span className="rb-icon">📝</span>
                <span className="rb-label">Leave &amp; Post</span>
              </button>
            </>
          )}
        </div>
      </div>

      <div className="actions">
        {kindsUsed.length > 0 && (
          <span className="legend">
            {kindsUsed.map((k) => (
              <span key={k} style={{ color: LINK_STYLE[k].color }}>
                <i style={{ borderTop: `2px ${LINK_STYLE[k].border} ${LINK_STYLE[k].color}` }} />
                {t.linkName[k]}
              </span>
            ))}
          </span>
        )}
        <span className="muted hint">{t.codeHint}</span>
      </div>
    </article>
  );
}

/** Segmenty jak w Instagram Stories: jeden na rolkę, kolor = odpowiedź, mieniący się = tu jesteś. */
function StoriesBar({ progress, index }: { progress: ('ok' | 'bad' | 'todo')[]; index: number }) {
  return (
    <div className="stories-bar" aria-hidden>
      {progress.map((p, i) => (
        <span key={i} className={`sb ${p} ${i === index ? 'here' : ''}`} />
      ))}
    </div>
  );
}

function SegmentView(props: {
  seg: Segment;
  segIdx: number;
  pr: PrInfo;
  comments: CustomComment[];
  editing: CommentTarget | null;
  text: string;
  composerRef: React.RefObject<HTMLTextAreaElement>;
  lineTags: Map<string, LineTag[]>;
  hoverLinkId: string | null;
  onHoverLink: (id: string | null) => void;
  highlightOf: (side: 'L' | 'R', line: number) => LinkKind | 'anchor' | null;
  onText: (v: string) => void;
  onOpen: (target: CommentTarget) => void;
  onInsertAt: () => void;
  onSave: () => void;
  onCancel: () => void;
  onRemove: (id: string) => void;
}) {
  const { seg, segIdx, pr, comments, editing, lineTags, hoverLinkId } = props;
  const { t } = useLang();
  const [dragSel, setDragSel] = useState<{
    anchorIdx: number;
    focusIdx: number;
    crossedRows: boolean;
    startX: number;
    fromGutter: boolean;
  } | null>(null);
  const dragRef = useRef(dragSel);
  dragRef.current = dragSel;

  // Zakończenie zaznaczania (pojedyncze kliknięcie w dowolne miejsce linii lub przeciągnięcie po wielu liniach)
  useEffect(() => {
    if (!dragSel) return;
    const onUp = (ev: MouseEvent) => {
      const cur = dragRef.current;
      setDragSel(null);
      if (!cur) return;

      const lo = Math.min(cur.anchorIdx, cur.focusIdx);
      const hi = Math.max(cur.anchorIdx, cur.focusIdx);
      const startRow = seg.lines[lo];
      const endRow = seg.lines[hi];
      if (!startRow || !endRow) return;

      // Jeśli użytkownik zaznaczył poziomo kawałek tekstu w obrębie jednej linii (np. do skopiowania), nie przerywamy
      if (!cur.crossedRows && !cur.fromGutter) {
        const selectedText = window.getSelection()?.toString().trim() ?? '';
        if (selectedText.length > 0 && Math.abs(ev.clientX - cur.startX) > 8) {
          return;
        }
      }

      if (cur.crossedRows) {
        window.getSelection()?.removeAllRanges();
      }

      const endSide: 'L' | 'R' = endRow.kind === 'del' ? 'L' : 'R';
      const startSide: 'L' | 'R' = startRow.kind === 'del' ? 'L' : 'R';
      props.onOpen({
        file: seg.file,
        line: endRow.no,
        side: endSide,
        ...(hi > lo && startRow.no < endRow.no ? { startLine: startRow.no, startSide } : {}),
      });
    };

    window.addEventListener('mouseup', onUp);
    return () => window.removeEventListener('mouseup', onUp);
  }, [dragSel !== null, seg.file, seg.lines]);

  // Zakres aktualnie podświetlony podczas przeciągania lub edycji komentarza
  const activeSelection = useMemo(() => {
    if (dragSel) {
      return { lo: Math.min(dragSel.anchorIdx, dragSel.focusIdx), hi: Math.max(dragSel.anchorIdx, dragSel.focusIdx) };
    }
    if (editing && editing.file === seg.file) {
      const endIdx = seg.lines.findIndex((l) => l.no === editing.line && (l.kind === 'del' ? 'L' : 'R') === editing.side);
      if (endIdx === -1) return null;
      let startIdx = endIdx;
      if (editing.startLine !== undefined && editing.startLine < editing.line) {
        const sSide = editing.startSide ?? editing.side;
        const found = seg.lines.findIndex((l) => l.no === editing.startLine && (l.kind === 'del' ? 'L' : 'R') === sSide);
        if (found !== -1 && found <= endIdx) startIdx = found;
      }
      return { lo: startIdx, hi: endIdx };
    }
    return null;
  }, [dragSel, editing, seg.file, seg.lines]);

  const dragLineCount = dragSel ? Math.abs(dragSel.focusIdx - dragSel.anchorIdx) + 1 : 0;

  return (
    <div className={`code-card segment ${seg.changed ? '' : 'unchanged'} ${dragSel?.crossedRows ? 'is-selecting-lines' : ''}`}>
      <div className="seg-head" title={seg.file}>
        <code>{seg.file.split('/').slice(-2).join('/')}</code>
        <span className="muted">
          L{seg.startLine}–{seg.endLine}
        </span>
        {seg.label && <span className="badge">{seg.label}</span>}
        {!seg.changed && <span className="badge ctx">{t.unchanged}</span>}
        {dragSel && dragLineCount > 1 && (
          <span className="badge sel-range-pill">
            L{seg.lines[Math.min(dragSel.anchorIdx, dragSel.focusIdx)]?.no}–L
            {seg.lines[Math.max(dragSel.anchorIdx, dragSel.focusIdx)]?.no} ({dragLineCount})
          </span>
        )}
      </div>
      <div className="seg-table-wrap">
        <table>
          <tbody>
            {seg.lines.map((l, i) => {
              const side: 'L' | 'R' = l.kind === 'del' ? 'L' : 'R';
              const here = comments.filter((c) => c.file === seg.file && c.line === l.no && c.side === side);
              const isEditing = editing && editing.file === seg.file && editing.line === l.no && editing.side === side;
              const tags = lineTags.get(lineKey(segIdx, side, l.no)) ?? [];
              const hi = props.highlightOf(side, l.no);
              const hiColor = hi === 'anchor' ? 'var(--bad)' : hi ? LINK_STYLE[hi].color : undefined;
              const isSelected = activeSelection !== null && i >= activeSelection.lo && i <= activeSelection.hi;
              const isSelStart = activeSelection !== null && i === activeSelection.lo;
              const isSelEnd = activeSelection !== null && i === activeSelection.hi;
              return (
                <Fragment key={i}>
                  <tr
                    className={`code-row ${l.kind}${hi ? ' line-lit' : ''}${tags.length ? ' line-linked' : ''}${isSelected ? ' line-selected' : ''}${isSelStart ? ' line-sel-start' : ''}${isSelEnd ? ' line-sel-end' : ''}`}
                    style={hiColor ? { ['--lit-color' as string]: hiColor } : undefined}
                    data-line={`${side}${l.no}`}
                    onMouseDown={(e) => {
                      if (e.button !== 0) return;
                      const targetEl = e.target as HTMLElement;
                      if (targetEl.closest('.line-tag, button, a, input, textarea')) return;
                      const fromGutter = Boolean(targetEl.closest('td.no, td.sign'));
                      if (fromGutter) e.preventDefault();
                      setDragSel({
                        anchorIdx: i,
                        focusIdx: i,
                        crossedRows: false,
                        startX: e.clientX,
                        fromGutter,
                      });
                    }}
                    onMouseEnter={() => {
                      if (!dragRef.current) return;
                      setDragSel((prev) => {
                        if (!prev || prev.focusIdx === i) return prev;
                        const crossedRows = prev.crossedRows || i !== prev.anchorIdx;
                        if (crossedRows) window.getSelection()?.removeAllRanges();
                        return { ...prev, focusIdx: i, crossedRows };
                      });
                    }}
                  >
                    <td className="no" title={t.addCommentTitle}>
                      <span className="line-plus" aria-hidden>
                        +
                      </span>
                      <span className="line-num">{l.no}</span>
                    </td>
                    <td className="sign">{l.kind === 'add' ? '+' : l.kind === 'del' ? '-' : ''}</td>
                    <td className="code">
                      <div className="code-line-flex">
                        <pre>
                          <span>{l.text || ' '}</span>
                        </pre>
                        {tags.length > 0 && (
                          <span className="line-tags">
                            {tags.map((tg, k) => (
                              <span
                                key={k}
                                className={`line-tag ${hoverLinkId === tg.linkId ? 'on' : ''}`}
                                style={{ ['--tag-color' as string]: LINK_STYLE[tg.kind].color }}
                                onMouseEnter={() => props.onHoverLink(tg.linkId)}
                                onMouseLeave={() => props.onHoverLink(null)}
                              >
                                {tg.text}
                              </span>
                            ))}
                          </span>
                        )}
                      </div>
                    </td>
                  </tr>
                  {here
                    .filter((c) => !editing || editing.editingId !== c.id)
                    .map((c) => (
                      <tr key={c.id} className="comment-row">
                        <td colSpan={3}>
                          <div className="comment-card">
                            <div className="comment-card-main">
                              <span className="comment-loc-pill">
                                💬 {c.startLine && c.startLine < c.line ? `L${c.startLine}–L${c.line}` : `L${c.line}`}
                              </span>
                              <CommentBodyText body={c.body} />
                            </div>
                            <div className="comment-card-actions">
                              <button
                                type="button"
                                className="link"
                                onClick={() =>
                                  props.onOpen({
                                    file: c.file,
                                    line: c.line,
                                    side: c.side,
                                    startLine: c.startLine,
                                    startSide: c.startSide,
                                    editingId: c.id,
                                  })
                                }
                              >
                                Edit
                              </button>
                              <button type="button" className="link" onClick={() => props.onRemove(c.id)}>
                                {t.remove}
                              </button>
                            </div>
                          </div>
                        </td>
                      </tr>
                    ))}
                  {isEditing && (
                    <tr className="comment-row composer-row">
                      <td colSpan={3}>
                        <div className="comment-composer">
                          <div className="comment-composer-head">
                            <span className="comment-loc-pill active">
                              💬 {formatRangeBadge(editing.file, editing.line, editing.startLine)}
                            </span>
                            {editing.startLine && editing.startLine < editing.line && (
                              <span className="muted comment-range-count">
                                {editing.line - editing.startLine + 1} lines
                              </span>
                            )}
                          </div>
                          <MentionTextarea
                            textareaRef={props.composerRef}
                            autoFocus
                            rows={3}
                            pr={pr}
                            placeholder={t.commentPlaceholder}
                            value={props.text}
                            onChange={props.onText}
                            onSubmit={props.onSave}
                            onCancel={props.onCancel}
                          />
                          <div className="comment-composer-bar">
                            <button
                              type="button"
                              className="ghost mention-trigger-btn"
                              onClick={props.onInsertAt}
                              title="Mention a GitHub user (@)"
                            >
                              @
                            </button>
                            <span className="muted comment-shortcut-hint">@mention · ⌘↵</span>
                            <div className="comment-composer-btns">
                              <button type="button" className="ghost" onClick={props.onCancel}>
                                {t.cancel}
                              </button>
                              <button type="button" className="primary" disabled={!props.text.trim()} onClick={props.onSave}>
                                {t.add}
                              </button>
                            </div>
                          </div>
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
    </div>
  );
}

/** Liczba „nabija się" od zera (tylko gdy wartość zaczyna się od liczby, np. "54" albo "30 days"). */
function CountUp({ value }: { value: string }) {
  const m = value.match(/^(\d[\d,]*)(.*)$/);
  const target = m ? Number(m[1].replace(/,/g, '')) : NaN;
  const [n, setN] = useState(Number.isFinite(target) ? 0 : target);
  useEffect(() => {
    if (!Number.isFinite(target)) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return setN(target);
    let raf = 0;
    const t0 = performance.now();
    const tick = (t: number) => {
      const p = Math.min(1, (t - t0) / 800);
      setN(Math.round(target * (1 - Math.pow(1 - p, 3))));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target]);
  if (!m) return <>{value}</>;
  return (
    <>
      {n.toLocaleString('en-US')}
      {m[2]}
    </>
  );
}

/** Treść slajdu intro — każdy styl ma inny układ: hasło, cytat, lista, liczby, przed/po, diagram, pytanie. */
function StoryBody({
  st,
  index,
  sourceRefs,
  onCommentElement,
}: {
  st: StorySlide;
  index: number;
  sourceRefs?: Reel['sourceRefs'];
  onCommentElement?: (label: string) => void;
}) {
  const { isSarcastic, t } = useLang();
  const style = st.style ?? 'statement';
  const styleLabelMap: Partial<Record<string, string>> = {
    glance: 'PR AT A GLANCE',
    statement: 'CORE TAKEAWAY',
    quote: 'AUTHOR RATIONALE',
    list: 'KEY HIGHLIGHTS',
    stat: 'BY THE NUMBERS',
    compare: 'BEFORE → AFTER',
    flow: 'DATA & REQUEST FLOW',
    question: 'OPEN DESIGN QUESTION',
    risks: 'ROLLOUT WATCH-OUTS',
    scope: 'IN VS OUT OF SCOPE',
    timeline: 'ROLLOUT SEQUENCE',
  };
  const eyebrow = styleLabelMap[style];
  const head = (
    <>
      {eyebrow && (
        <div className="story-eyebrow">
          <span className="story-eyebrow-dot" aria-hidden />
          {eyebrow}
        </div>
      )}
      <div className="story-emoji-wrap">
        <span className="story-emoji-halo" aria-hidden />
        <div className="story-emoji">{st.emoji}</div>
      </div>
      <h2 className="story-headline">{st.headline}</h2>
    </>
  );
  switch (style) {
    case 'blueprint':
      return (
        <>
          <h2 className="story-headline small">
            {st.emoji} {st.headline}
          </h2>
          {st.blueprint && <BlueprintDiagram data={st.blueprint} onCommentElement={onCommentElement} />}
          {st.body && <p className="story-caption">{st.body}</p>}
        </>
      );
    case 'duel':
      return (
        <>
          <h2 className="story-headline small">
            {st.emoji} {st.headline}
          </h2>
          {st.duel && <DuelCard data={st.duel} onCommentElement={onCommentElement} />}
          {st.body && <p className="story-caption">{st.body}</p>}
        </>
      );
    case 'exploit':
      return (
        <>
          <h2 className="story-headline small">
            {st.emoji} {st.headline}
          </h2>
          {st.exploit && <ExploitCard data={st.exploit} sourceRefs={sourceRefs} onCommentElement={onCommentElement} />}
          {st.body && <p className="story-caption">{st.body}</p>}
        </>
      );
    case 'filmstrip':
      return (
        <>
          <h2 className="story-headline small">
            {st.emoji} {st.headline}
          </h2>
          {st.filmstrip && <FilmstripCard frames={st.filmstrip.frames} sourceRefs={sourceRefs} onCommentElement={onCommentElement} />}
          {st.body && <p className="story-caption">{st.body}</p>}
        </>
      );
    case 'blast_radius':
      return (
        <>
          <h2 className="story-headline small">
            {st.emoji} {st.headline}
          </h2>
          {st.blastRadius && <BlastRadiusCard data={st.blastRadius} onCommentElement={onCommentElement} />}
          {st.body && <p className="story-caption">{st.body}</p>}
        </>
      );
    case 'quote':
      return (
        <div className="sb-quote">
          <span className="quote-mark">“</span>
          <blockquote className="story-text big">
            <Highlighted text={st.body} mark={st.highlight} />
          </blockquote>
          <div className="quote-cite">
            {st.emoji} {st.headline} <span className="muted">{t.fromPrDesc}</span>
          </div>
        </div>
      );
    case 'list':
      return (
        <>
          {head}
          <ol className="sb-list">
            {(st.points ?? []).map((p, i) => (
              <li key={i} style={{ animationDelay: `${0.08 * i}s` }}>
                <span className="sb-num">{i + 1}</span>
                <span>{p}</span>
              </li>
            ))}
          </ol>
          {st.body && <p className="story-caption">{st.body}</p>}
        </>
      );
    case 'stat':
      return (
        <>
          <h2 className="story-headline small">
            {st.emoji} {st.headline}
          </h2>
          <div className="sb-stats">
            {(st.stats ?? []).map((s, i) => (
              <div key={i} className="sb-stat" style={{ animationDelay: `${0.1 * i}s` }}>
                <div className="sb-stat-value">
                  <CountUp value={s.value} />
                </div>
                <div className="sb-stat-label">{s.label}</div>
              </div>
            ))}
          </div>
          {st.body && <p className="story-caption">{st.body}</p>}
        </>
      );
    case 'compare':
      return (
        <>
          <h2 className="story-headline small">
            {st.emoji} {st.headline}
          </h2>
          <div className="sb-compare">
            <div className="sb-side before">
              <div className="sb-side-label">{t.before}</div>
              <p>{st.before}</p>
            </div>
            <div className="sb-arrow" aria-hidden>
              <svg viewBox="0 0 60 24">
                <path d="M2 12 H52 M42 3 L54 12 L42 21" />
              </svg>
            </div>
            <div className="sb-side after">
              <div className="sb-side-label">{t.after}</div>
              <p>{st.after}</p>
            </div>
          </div>
          {st.body && <p className="story-caption">{st.body}</p>}
        </>
      );
    case 'flow':
      return (
        <>
          <h2 className="story-headline small">
            {st.emoji} {st.headline}
          </h2>
          <div className="sb-flow">
            {(st.steps ?? []).map((s, i, all) => (
              <Fragment key={i}>
                <div className="sb-node" style={{ animationDelay: `${0.12 * i}s` }}>
                  <div className="sb-node-icon">{s.emoji ?? i + 1}</div>
                  <div className="sb-node-label">{s.label}</div>
                </div>
                {i < all.length - 1 && (
                  <svg className="sb-flow-arrow" viewBox="0 0 48 20" aria-hidden style={{ animationDelay: `${0.12 * i + 0.06}s` }}>
                    <path d="M2 10 H40 M32 3 L42 10 L32 17" />
                  </svg>
                )}
              </Fragment>
            ))}
          </div>
          {st.body && <p className="story-caption">{st.body}</p>}
        </>
      );
    case 'question':
      return (
        <div className="sb-question">
          <div className="sb-qmark">?</div>
          <div>
            <h2 className="story-headline">{st.headline}</h2>
            <p className="story-text">
              <Highlighted text={st.body} mark={st.highlight} />
            </p>
          </div>
        </div>
      );
    case 'risks':
      return (
        <>
          <h2 className="story-headline small">
            {st.emoji} {st.headline}
          </h2>
          <div className="sb-risks">
            {(st.risks ?? []).map((r, i) => (
              <div key={i} className={`sb-risk lvl-${r.level}`} style={{ animationDelay: `${0.08 * i}s` }}>
                <span className={`sb-risk-tag lvl-${r.level}`}>
                  {r.level === 'high' ? '🔴 HIGH' : r.level === 'med' ? '🟡 MED' : '🔵 LOW'}
                </span>
                <div className="sb-risk-copy">
                  <strong>{r.label}</strong>
                  {r.detail && <p>{r.detail}</p>}
                </div>
              </div>
            ))}
          </div>
          {st.body && <p className="story-caption">{st.body}</p>}
        </>
      );
    case 'scope':
      return (
        <>
          <h2 className="story-headline small">
            {st.emoji} {st.headline}
          </h2>
          <div className="sb-scope">
            <div className="sb-scope-col in">
              <div className="sb-scope-head">✅ {t.slideInScope}</div>
              <ul>
                {(st.inScope ?? []).map((item, i) => (
                  <li key={i} style={{ animationDelay: `${0.06 * i}s` }}>
                    {item}
                  </li>
                ))}
              </ul>
            </div>
            <div className="sb-scope-col out">
              <div className="sb-scope-head">🚫 {t.slideOutOfScope}</div>
              <ul>
                {(st.outOfScope ?? []).map((item, i) => (
                  <li key={i} style={{ animationDelay: `${0.06 * i}s` }}>
                    {item}
                  </li>
                ))}
              </ul>
            </div>
          </div>
          {st.body && <p className="story-caption">{st.body}</p>}
        </>
      );
    case 'timeline':
      return (
        <>
          <h2 className="story-headline small">
            {st.emoji} {st.headline}
          </h2>
          <ol className="sb-timeline">
            {(st.milestones ?? []).map((m, i) => (
              <li key={i} style={{ animationDelay: `${0.09 * i}s` }}>
                <span className="sb-tl-tag">{m.tag}</span>
                <div className="sb-tl-body">
                  <strong>{m.label}</strong>
                  {m.detail && <p>{m.detail}</p>}
                </div>
              </li>
            ))}
          </ol>
          {st.body && <p className="story-caption">{st.body}</p>}
        </>
      );
    case 'glance':
    case 'statement':
    default:
      return (
        <div className={`sb-statement ${style === 'statement' && index % 2 ? 'centered' : ''}`}>
          {head}
          <p className="story-text">
            <Highlighted text={st.body} mark={st.highlight} />
          </p>
          {st.facts && st.facts.length > 0 && (
            <div className="story-facts">
              {st.facts.map((f) => (
                <span key={f} className="story-fact">
                  {f}
                </span>
              ))}
            </div>
          )}
        </div>
      );
  }
}

/** Tekst slajdu z wyróżnioną frazą (pierwsze wystąpienie, bez względu na wielkość liter). */
function Highlighted({ text, mark }: { text: string; mark?: string }) {
  const i = mark ? text.toLowerCase().indexOf(mark.toLowerCase()) : -1;
  if (!mark || i < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, i)}
      <mark className="story-mark">{text.slice(i, i + mark.length)}</mark>
      {text.slice(i + mark.length)}
    </>
  );
}

/** `kod` w odwrotnych apostrofach renderujemy jako <code>. */
function Inline({ text }: { text: string }) {
  return (
    <>
      {text.split(/(`[^`]+`)/g).map((part, i) =>
        part.startsWith('`') && part.endsWith('`') && part.length > 2 ? <code key={i}>{part.slice(1, -1)}</code> : <span key={i}>{part}</span>,
      )}
    </>
  );
}

const RISK_LEVELS = ['low', 'med', 'high', 'critical'] as const;

/** Górne, pełnoszerokościowe widgety dla stylów rolek z pasem kontekstu nad kodem. */
function ReelTopWidget({ style, widget }: { style: ReelStyle; widget: ReelWidget }) {
  const { t } = useLang();

  switch (style) {
    case 'bug_hunt': {
      const risk = widget.risk ?? 'med';
      const activeBars = RISK_LEVELS.indexOf(risk) + 1;
      return (
        <div className={`rw-top rw-bughunt risk-${risk}`}>
          <div className="rw-risk-meter" aria-label={t.widgetRiskLabel[risk]}>
            <span className="rw-risk-badge">🐛 {t.widgetRiskLabel[risk]}</span>
            <span className="rw-risk-bars" aria-hidden>
              {[1, 2, 3, 4].map((n) => (
                <i key={n} className={n <= activeBars ? `on lvl-${risk}` : ''} />
              ))}
            </span>
          </div>
          {widget.trigger && (
            <div className="rw-trigger">
              <span className="rw-mini-label">{t.widgetTrigger}:</span>{' '}
              <span>
                <Inline text={widget.trigger} />
              </span>
            </div>
          )}
        </div>
      );
    }
    case 'before_after':
      if (!widget.before || !widget.after) return null;
      return (
        <div className="rw-top rw-delta">
          <div className="rw-delta-side before">
            <span className="rw-delta-tag">− {t.before}</span>
            <p>
              <Inline text={widget.before} />
            </p>
          </div>
          <div className="rw-delta-arrow" aria-hidden>
            →
          </div>
          <div className="rw-delta-side after">
            <span className="rw-delta-tag">+ {t.after}</span>
            <p>
              <Inline text={widget.after} />
            </p>
          </div>
        </div>
      );
    case 'flow_trace':
      if (!widget.steps?.length) return null;
      return (
        <div className="rw-top rw-flow">
          {widget.steps.map((step, i, all) => (
            <Fragment key={i}>
              <div className="rw-flow-step">
                <span className="rw-flow-emoji">{step.emoji ?? i + 1}</span>
                <span>{step.label}</span>
              </div>
              {i < all.length - 1 && (
                <span className="rw-flow-sep" aria-hidden>
                  →
                </span>
              )}
            </Fragment>
          ))}
        </div>
      );
    case 'blast_radius':
      if (!widget.impacts?.length) return null;
      return (
        <div className="rw-top rw-blast">
          <span className="rw-strip-title">💥 {t.widgetBlastTitle}</span>
          <div className="rw-blast-list">
            {widget.impacts.map((imp, i) => (
              <div key={i} className={`rw-blast-item lvl-${imp.level ?? 'med'}`}>
                <code className="rw-blast-target">{imp.target}</code>
                <span className="rw-blast-note">
                  <Inline text={imp.note} />
                </span>
              </div>
            ))}
          </div>
        </div>
      );
    case 'security_guard':
      if (!widget.checks?.length) return null;
      return (
        <div className="rw-top rw-security">
          <span className="rw-strip-title">🛡️ {t.widgetSecurityTitle}</span>
          <div className="rw-sec-list">
            {widget.checks.map((chk, i) => (
              <div key={i} className={`rw-sec-pill st-${chk.status}`} title={chk.note}>
                <span aria-hidden>{chk.status === 'pass' ? '✓' : chk.status === 'risk' ? '🚨' : '👀'}</span>
                <b>{chk.label}</b>
                {chk.note && (
                  <span className="rw-sec-note">
                    — <Inline text={chk.note} />
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      );
    case 'perf_cost':
      if (!widget.metrics?.length) return null;
      return (
        <div className="rw-top rw-perf">
          {widget.metrics.map((m, i) => (
            <div key={i} className="rw-perf-tile">
              <span className="rw-perf-val">{m.value}</span>
              <span className="rw-perf-lbl">{m.label}</span>
            </div>
          ))}
        </div>
      );
    default:
      return null;
  }
}

/** Boczne / dzielone widgety dla stylów kontraktowych, edge-case'ów i decyzji architektonicznych. */
function ReelSideWidget({ style, widget }: { style: ReelStyle; widget: ReelWidget }) {
  const { t } = useLang();

  switch (style) {
    case 'contract_check':
      if (!widget.contract?.length) return null;
      return (
        <div className="rw-panel rw-contract">
          <h4>📜 {t.widgetContractTitle}</h4>
          <ul className="rw-contract-list">
            {widget.contract.map((c, i) => (
              <li key={i} className={`rw-contract-row kind-${c.kind}`}>
                <span className={`rw-ctag kind-${c.kind}`}>{c.kind.toUpperCase()}</span>
                <span>
                  <Inline text={c.text} />
                </span>
              </li>
            ))}
          </ul>
        </div>
      );
    case 'edge_cases':
      if (!widget.cases?.length) return null;
      return (
        <div className="rw-panel rw-cases">
          <h4>🧪 {t.widgetEdgeCasesTitle}</h4>
          <ul className="rw-cases-list">
            {widget.cases.map((c, i) => (
              <li key={i} className={`rw-case-row st-${c.status}`}>
                <span className={`rw-case-dot st-${c.status}`} aria-hidden>
                  {c.status === 'ok' ? '✓' : c.status === 'missing' ? '✗' : '!'}
                </span>
                <div className="rw-case-body">
                  <b>{c.scenario}</b>
                  {c.note && (
                    <span className="muted">
                      <Inline text={c.note} />
                    </span>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </div>
      );
    case 'tradeoff':
      if (!widget.pros?.length && !widget.cons?.length) return null;
      return (
        <div className="rw-panel rw-tradeoff">
          <div className="rw-to-grid">
            {widget.pros && widget.pros.length > 0 && (
              <div className="rw-to-col pros">
                <div className="rw-to-head">👍 {t.widgetPros}</div>
                <ul>
                  {widget.pros.map((p, i) => (
                    <li key={i}>
                      <Inline text={p} />
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {widget.cons && widget.cons.length > 0 && (
              <div className="rw-to-col cons">
                <div className="rw-to-head">👎 {t.widgetCons}</div>
                <ul>
                  {widget.cons.map((c, i) => (
                    <li key={i}>
                      <Inline text={c} />
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
          {widget.alternative && (
            <div className="rw-to-alt">
              <b>💡 {t.widgetAlternative}:</b> <Inline text={widget.alternative} />
            </div>
          )}
        </div>
      );
    default:
      return null;
  }
}
