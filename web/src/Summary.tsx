import { useEffect, useMemo, useState } from 'react';
import type { GitHubReviewEvent, PublishInlineComment, PublishPreview, Session, Severity } from '@dr/shared';
import { api, IS_DEMO } from './api';
import { confirmDialog } from './confirm';
import { toast } from './fx';
import { useLang } from './i18n';
import { MentionTextarea } from './MentionTextarea';

type SendDeliveryMode = 'pending' | 'submit';

function toGhCommentPayload(c: PublishInlineComment): Record<string, unknown> {
  const base: Record<string, unknown> = { path: c.path, line: c.line, side: c.side, body: c.body };
  if (c.startLine !== undefined && c.startLine < c.line) {
    base.start_line = c.startLine;
    base.start_side = c.startSide ?? c.side;
  }
  return base;
}

function formatGhApiCommand(
  session: Session,
  body: string,
  inline: PublishInlineComment[],
  event?: GitHubReviewEvent,
): string {
  const { owner, repo, number, headSha } = session.pr;
  const payloadObj: Record<string, unknown> = {
    commit_id: headSha,
    body,
    comments: inline.map(toGhCommentPayload),
  };
  if (event) payloadObj.event = event;
  const json = JSON.stringify(payloadObj, null, 2);
  let marker = 'DC_REVIEW_EOF';
  while (json.includes(marker)) marker += '_END';
  return `gh api -X POST repos/${owner}/${repo}/pulls/${number}/reviews --input - <<'${marker}'\n${json}\n${marker}`;
}

export function Summary({
  session,
  onSession,
  onBackToFeed,
}: {
  session: Session;
  onSession?: (s: Session) => void;
  onBackToFeed?: () => void;
}) {
  const { lang, t } = useLang();
  const [preview, setPreview] = useState<PublishPreview | null>(null);
  const [bodyText, setBodyText] = useState('');
  const [inlineList, setInlineList] = useState<PublishInlineComment[]>([]);
  const [selectedVerdict, setSelectedVerdict] = useState<GitHubReviewEvent>('COMMENT');
  const [verdictTouched, setVerdictTouched] = useState(false);
  const [deliveryMode, setDeliveryMode] = useState<SendDeliveryMode>('pending');
  const [sendChannel, setSendChannel] = useState<'direct' | 'terminal'>('direct');
  const [generatingAll, setGeneratingAll] = useState(false);
  const [stoppingGen, setStoppingGen] = useState(false);
  const [rewritingKey, setRewritingKey] = useState<string | null>(null);
  const [promptOpenKey, setPromptOpenKey] = useState<string | null>(null);
  const [promptDrafts, setPromptDrafts] = useState<Record<string, string>>({});
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [err, setErr] = useState('');
  const [published, setPublished] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api
      .preview(session.id)
      .then((p) => {
        setPreview(p);
        setBodyText(p.body);
        setInlineList(p.inline);
        if (!verdictTouched && p.recommendation?.event) {
          setSelectedVerdict(p.recommendation.event);
        }
      })
      .catch((e) => setErr(String(e.message ?? e)));
  }, [session.id, session.decisions, session.draftComments, session.options.lang]);

  // Rozbudowane statystyki sesji
  const stats = useMemo(() => {
    const codeReels = session.reels.filter((r) => r.kind !== 'intro');
    const severities: Record<Severity, number> = { blocker: 0, major: 0, minor: 0, info: 0 };
    let okReels = 0;
    let badReels = 0;
    let aiFlags = 0;
    let customNotes = 0;
    const seenCustom = new Set<string>();
    const files = new Set<string>();

    for (const r of codeReels) {
      for (const seg of r.segments) if (seg.file) files.add(seg.file);
      const d = session.decisions[r.id];
      if (d) {
        for (const sid of d.chosenSuggestionIds) {
          const s = r.suggestions.find((x) => x.id === sid);
          if (s) {
            severities[s.severity] += 1;
            aiFlags += 1;
          }
        }
        if (d.verdict === 'bad') {
          badReels += 1;
        } else {
          okReels += 1;
        }
        for (const c of d.customComments) {
          if (!seenCustom.has(c.id)) {
            seenCustom.add(c.id);
            customNotes += 1;
          }
        }
      }
      for (const c of session.draftComments?.[r.id] ?? []) {
        if (!seenCustom.has(c.id)) {
          seenCustom.add(c.id);
          customNotes += 1;
        }
      }
    }

    const totalComments = inlineList.length + (preview?.folded.length ?? 0);
    const preventApprove = !!session.earlyExit?.preventApprove;
    const recommended: GitHubReviewEvent =
      preview?.recommendation?.event ??
      (severities.blocker > 0 || severities.major > 0 || badReels > 0
        ? 'REQUEST_CHANGES'
        : totalComments > 0 || preventApprove
          ? 'COMMENT'
          : 'APPROVE');

    return {
      codeReelsTotal: codeReels.length,
      codeReelsReviewed: okReels + badReels,
      okReels,
      badReels,
      aiFlags,
      customNotes,
      severities,
      filesCount: files.size,
      coveragePct: Math.round((session.coverage?.reviewed ?? 0) * 100),
      totalComments,
      recommended,
    };
  }, [session, inlineList.length, preview]);

  const verdictReason = useMemo(() => {
    const { severities, badReels, totalComments, coveragePct, recommended } = stats;
    if (lang === 'pl') {
      if (recommended === 'REQUEST_CHANGES') {
        const heavy = severities.blocker + severities.major;
        return heavy > 0
          ? `Zaznaczono ${severities.blocker} blockerów i ${severities.major} majorów (${badReels} problematycznych rolek) — zalecamy Request Changes przed mergem.`
          : `Oznaczono ${badReels} rolki jako wymagające poprawek (${totalComments} uwag) — zalecamy Request Changes.`;
      }
      if (recommended === 'COMMENT') {
        return `Dodano ${totalComments} drobnych uwag/komentarzy bez blokerów ani majorów — wystarczy zwykły Comment.`;
      }
      return `Przejrzano ${coveragePct}% zmienionych linii bez żadnych blokerów ani uwag — PR wygląda na gotowy do Approve.`;
    }
    if (recommended === 'REQUEST_CHANGES') {
      const heavy = severities.blocker + severities.major;
      return heavy > 0
        ? `Flagged ${severities.blocker} blocker(s) and ${severities.major} major issue(s) across ${badReels} reel(s) — recommend Request Changes before merge.`
        : `Flagged ${badReels} reel(s) with issues (${totalComments} comments) — recommend Request Changes.`;
    }
    if (recommended === 'COMMENT') {
      return `Left ${totalComments} non-blocking note(s) with zero blockers or majors — a regular Comment review fits best.`;
    }
    return `Reviewed ${coveragePct}% of changed lines with zero flagged issues — looks clean and ready to Approve.`;
  }, [stats, lang]);

  const effectivePublishEvent: GitHubReviewEvent | undefined = deliveryMode === 'pending' ? undefined : selectedVerdict;

  const ghCommand = useMemo(
    () => formatGhApiCommand(session, bodyText, inlineList, effectivePublishEvent),
    [session, bodyText, inlineList, effectivePublishEvent],
  );

  const copyText = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      toast(t.copied, 'ok');
      setTimeout(() => setCopiedKey((cur) => (cur === key ? null : cur)), 1800);
    } catch {
      toast('Clipboard unavailable', 'warn');
    }
  };

  const generateAllWithAi = async () => {
    setGeneratingAll(true);
    setErr('');
    try {
      const drafted = await api.generateComments(session.id, lang);
      setPreview(drafted);
      setBodyText(drafted.body);
      setInlineList(drafted.inline);
      toast(t.aiDraftReady, 'ok');
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setGeneratingAll(false);
    }
  };

  const rewriteOverall = async (userPrompt?: string) => {
    setRewritingKey('overall');
    setErr('');
    try {
      const res = await api.rewriteComment(session.id, {
        kind: 'overall',
        currentBody: bodyText,
        userPrompt: userPrompt?.trim() || undefined,
        lang,
        recommendedEvent: selectedVerdict,
        inlineItems: inlineList.map((c) => ({ path: c.path, line: c.line, body: c.body, severity: c.severity })),
      });
      setBodyText(res.body);
      if (userPrompt) {
        setPromptOpenKey(null);
        setPromptDrafts((prev) => ({ ...prev, overall: '' }));
      }
      toast(lang === 'pl' ? 'Wiadomość przewodnia przebudowana przez AI' : 'Overall comment updated by AI', 'ok');
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setRewritingKey(null);
    }
  };

  const rewriteInline = async (idx: number, userPrompt?: string) => {
    const target = inlineList[idx];
    if (!target) return;
    const key = `inline-${idx}`;
    setRewritingKey(key);
    setErr('');
    try {
      const res = await api.rewriteComment(session.id, {
        kind: 'inline',
        currentBody: target.body,
        userPrompt: userPrompt?.trim() || undefined,
        lang,
        recommendedEvent: selectedVerdict,
        path: target.path,
        line: target.line,
        startLine: target.startLine,
        side: target.side,
        snippet: target.snippet,
      });
      setInlineList((prev) => prev.map((c, i) => (i === idx ? { ...c, body: res.body } : c)));
      if (userPrompt) {
        setPromptOpenKey(null);
        setPromptDrafts((prev) => ({ ...prev, [key]: '' }));
      }
      toast(lang === 'pl' ? 'Komentarz przebudowany przez AI' : 'Inline comment rewritten by AI', 'ok');
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setRewritingKey(null);
    }
  };

  const updateInlineBody = (idx: number, next: string) => {
    setInlineList((prev) => prev.map((c, i) => (i === idx ? { ...c, body: next } : c)));
  };

  const removeInline = (idx: number) => {
    setInlineList((prev) => prev.filter((_, i) => i !== idx));
  };

  const publish = async () => {
    if (!preview) return;
    const modeDesc =
      deliveryMode === 'pending'
        ? lang === 'pl'
          ? 'Wyśle prywatny szkic (Pending Review) na GitHub — widoczny tylko dla Ciebie, dopóki nie klikniesz „Submit review” na GitHubie.'
          : 'Creates a private Pending Review draft on GitHub — visible ONLY to you until you click "Submit review" on GitHub.com.'
        : lang === 'pl'
          ? `Opublikuje review NATYCHMIAST jako ${selectedVerdict} (${inlineList.length} komentarzy inline).`
          : `Submits this review PUBLICLY right away as ${selectedVerdict} (${inlineList.length} inline comment(s)).`;

    const confirmed = await confirmDialog({
      title: deliveryMode === 'pending' ? 'Save Pending Draft on GitHub?' : `Submit ${selectedVerdict} on GitHub?`,
      body: modeDesc,
      confirmLabel: deliveryMode === 'pending' ? 'Save Pending Draft' : `Submit ${selectedVerdict}`,
    });
    if (!confirmed) return;
    setBusy(true);
    setErr('');
    try {
      const res = await api.publish(session.id, {
        event: effectivePublishEvent,
        body: bodyText,
        inline: inlineList.map(({ path, line, side, startLine, startSide, body }) => ({
          path,
          line,
          side,
          ...(startLine !== undefined && startLine < line ? { startLine, startSide } : {}),
          body,
        })),
      });
      setPublished(res.url);
      toast(lang === 'pl' ? 'Wysłano review na GitHub!' : 'Review sent to GitHub!', 'ok');
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const preventApprove = !!session.earlyExit?.preventApprove;
  const verdictOptions: { id: GitHubReviewEvent; icon: string; title: string; subtitle: string; cls: string; disabled?: boolean }[] = [
    {
      id: 'APPROVE',
      icon: '✅',
      title: 'Approve',
      subtitle: preventApprove ? 'Disabled on partial / early-exit review' : 'Clean & ready to merge',
      cls: 'v-approve',
      disabled: preventApprove,
    },
    {
      id: 'COMMENT',
      icon: '💬',
      title: 'Comment',
      subtitle: 'Notes & questions, non-blocking',
      cls: 'v-comment',
    },
    {
      id: 'REQUEST_CHANGES',
      icon: '🛑',
      title: 'Request Changes',
      subtitle: 'Must fix before merge',
      cls: 'v-changes',
    },
  ];

  const isGenerating = session.generatingRound !== null;
  const remainingReels = Math.max(0, stats.codeReelsTotal - stats.codeReelsReviewed);
  const genPct = Math.round((session.coverage?.generated ?? 0) * 100);
  const reviewIncomplete = isGenerating || remainingReels > 0 || session.coverage.reviewed < 1;

  const stopBackgroundGen = async () => {
    setStoppingGen(true);
    setErr('');
    try {
      const updated = await api.stopGenerating(session.id);
      onSession?.(updated);
      toast(
        lang === 'pl'
          ? 'Zatrzymano przygotowywanie kolejnych rolek w tle.'
          : lang === 'es'
            ? 'Se detuvo la generación de más reels en segundo plano.'
            : 'Stopped preparing additional reels in the background.',
        'info',
      );
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setStoppingGen(false);
    }
  };

  const incompleteCopy =
    lang === 'pl'
      ? {
          titleGen: `Review jeszcze trwa — AI nadal przygotowuje rolki (${genPct}% diffu gotowe)`,
          descGen: `Przejrzano dotąd ${stats.codeReelsReviewed}/${stats.codeReelsTotal} rolek kodu${remainingReels > 0 ? ` (${remainingReels} czeka już w kolejce)` : ''}. Wróć do rolek, aby dokończyć review, albo zatrzymaj generowanie, jeśli chcesz już opublikować bez reszty zmian.`,
          titlePartial: `Review nieukończone — zostało ${remainingReels} rolek kodu (${stats.codeReelsReviewed}/${stats.codeReelsTotal})`,
          descPartial: `Pokrycie zmienionych linii wynosi ${stats.coveragePct}%. Wróć do feedu, żeby przejrzeć resztę kodu przed publikacją.`,
          backBtn: remainingReels > 0 ? `🎬 Wróć do review (${remainingReels} do przejrzenia)` : '🎬 Wróć do review',
          stopBtn: stoppingGen ? 'Zatrzymywanie…' : '⏹ Nie generuj kolejnych rolek',
        }
      : lang === 'es'
        ? {
            titleGen: `Review en curso — la IA sigue preparando reels (${genPct}% del diff listo)`,
            descGen: `Has revisado ${stats.codeReelsReviewed}/${stats.codeReelsTotal} reels de código${remainingReels > 0 ? ` (${remainingReels} ya listos en cola)` : ''}. Vuelve a los reels para terminar la review o detén la generación si ya quieres publicar.`,
            titlePartial: `Review incompleta — quedan ${remainingReels} reels de código (${stats.codeReelsReviewed}/${stats.codeReelsTotal})`,
            descPartial: `Cobertura de líneas cambiadas: ${stats.coveragePct}%. Vuelve al feed para revisar el resto antes de publicar.`,
            backBtn: remainingReels > 0 ? `🎬 Volver a la review (${remainingReels} pendientes)` : '🎬 Volver a la review',
            stopBtn: stoppingGen ? 'Deteniendo…' : '⏹ Dejar de generar más reels',
          }
        : {
            titleGen: `Review still in progress — AI is preparing more reels (${genPct}% of diff ready)`,
            descGen: `You’ve reviewed ${stats.codeReelsReviewed}/${stats.codeReelsTotal} code reels so far${remainingReels > 0 ? ` (${remainingReels} already queued)` : ''}. Return to the feed to finish the full PR, or stop background generation if you want to publish as-is.`,
            titlePartial: `Review not finished — ${remainingReels} code reel${remainingReels === 1 ? '' : 's'} remaining (${stats.codeReelsReviewed}/${stats.codeReelsTotal})`,
            descPartial: `You’ve covered ${stats.coveragePct}% of changed lines so far. Jump back to the feed to finish reviewing before publishing.`,
            backBtn: remainingReels > 0 ? `🎬 Continue Review (${remainingReels} left)` : '🎬 Back to Review',
            stopBtn: stoppingGen ? 'Stopping…' : '⏹ Stop preparing more reels',
          };

  return (
    <div className="summary summary-v2">
      {/* Nagłówek + przycisk masowego dopracowania AI */}
      <div className="summary-top">
        <div>
          <h2>📋 Report &amp; Send Review</h2>
          <p className="muted">
            {session.pr.owner}/{session.pr.repo}#{session.pr.number} · {session.pr.title}
          </p>
        </div>
        <button className="primary" disabled={generatingAll || stats.totalComments === 0} onClick={generateAllWithAi}>
          {generatingAll ? t.generatingComments : t.generateCommentsBtn}
        </button>
      </div>

      {reviewIncomplete && (
        <div className={`summary-incomplete-card ${isGenerating ? 'is-generating' : ''}`}>
          <div className="sic-copy">
            <strong>
              {isGenerating ? '🍳' : '⏳'} {isGenerating ? incompleteCopy.titleGen : incompleteCopy.titlePartial}
            </strong>
            <span className="muted">{isGenerating ? incompleteCopy.descGen : incompleteCopy.descPartial}</span>
          </div>
          <div className="sic-actions">
            {onBackToFeed && (
              <button type="button" className="cta sic-back-btn" onClick={onBackToFeed}>
                {incompleteCopy.backBtn}
              </button>
            )}
            {isGenerating && (
              <button
                type="button"
                className="ghost"
                disabled={stoppingGen}
                onClick={() => void stopBackgroundGen()}
              >
                {incompleteCopy.stopBtn}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Pasek rozbudowanych statystyk review */}
      <div className="summary-kpi-grid">
        <div className="sum-kpi">
          <span className="sum-kpi-label">Coverage</span>
          <strong className="sum-kpi-val">{stats.coveragePct}%</strong>
          <span className="muted">
            {session.coverage.reviewedLines}/{session.coverage.totalLines} lines · {stats.filesCount} files
          </span>
        </div>
        <div className="sum-kpi">
          <span className="sum-kpi-label">Reels Reviewed</span>
          <strong className="sum-kpi-val">
            {stats.codeReelsReviewed}/{stats.codeReelsTotal}
          </strong>
          <span className="muted">
            ✓ {stats.okReels} OK · ✗ {stats.badReels} flagged
          </span>
        </div>
        <div className="sum-kpi">
          <span className="sum-kpi-label">Comments Ready</span>
          <strong className="sum-kpi-val">{stats.totalComments}</strong>
          <span className="muted">
            🤖 {stats.aiFlags} AI flags · 💬 {stats.customNotes} custom
          </span>
        </div>
        <div className="sum-kpi">
          <span className="sum-kpi-label">Severities</span>
          <div className="sum-sev-row">
            <span className={`sev-pill sev-blocker ${stats.severities.blocker === 0 ? 'zero' : ''}`}>
              blocker {stats.severities.blocker}
            </span>
            <span className={`sev-pill sev-major ${stats.severities.major === 0 ? 'zero' : ''}`}>
              major {stats.severities.major}
            </span>
            <span className={`sev-pill sev-minor ${stats.severities.minor === 0 ? 'zero' : ''}`}>
              minor {stats.severities.minor}
            </span>
            <span className={`sev-pill sev-info ${stats.severities.info === 0 ? 'zero' : ''}`}>
              info {stats.severities.info}
            </span>
          </div>
        </div>
      </div>

      {/* Wyraźne wnioskowanie i wybór werdyktu review (Approve / Comment / Request Changes) */}
      <section className="verdict-panel">
        <div className="verdict-panel-head">
          <div>
            <h3>🧭 Review Verdict Recommendation</h3>
            <p className="verdict-reason">{verdictReason}</p>
          </div>
        </div>
        <div className="verdict-cards" role="radiogroup" aria-label="GitHub review verdict">
          {verdictOptions.map((opt) => {
            const isSelected = selectedVerdict === opt.id;
            const isRecommended = stats.recommended === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                role="radio"
                aria-checked={isSelected}
                disabled={opt.disabled}
                className={`verdict-card ${opt.cls} ${isSelected ? 'selected' : ''} ${opt.disabled ? 'disabled' : ''}`}
                onClick={() => {
                  if (opt.disabled) return;
                  setSelectedVerdict(opt.id);
                  setVerdictTouched(true);
                }}
              >
                <div className="verdict-card-top">
                  <span className="verdict-icon">{opt.icon}</span>
                  <strong>{opt.title}</strong>
                  {isRecommended && <span className="verdict-rec-tag">✨ Recommended</span>}
                </div>
                <span className="muted verdict-card-sub">{opt.subtitle}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Dwukolumnowy workspace: po lewej propozycje komentarzy (Overall + Inline), po prawej przyklejony panel jakości PR, ryzyk i inspiracji */}
      {preview && (
        <div className="summary-workspace">
          <section className="draft-section">
          <div className="draft-card overall-card">
            <div className="draft-card-head">
              <div className="draft-loc">
                <b>📝 {t.overallCommentHeading}</b>
                <span className={`badge verdict-mini ${selectedVerdict.toLowerCase()}`}>{selectedVerdict}</span>
              </div>
              <div className="draft-card-actions">
                <button
                  type="button"
                  className="ghost"
                  disabled={rewritingKey !== null}
                  onClick={() => void rewriteOverall()}
                  title="Regenerate overall review message with AI"
                >
                  {rewritingKey === 'overall' ? '⏳ Rewriting…' : '🔄 Refresh AI'}
                </button>
                <button
                  type="button"
                  className={`ghost ${promptOpenKey === 'overall' ? 'active' : ''}`}
                  disabled={rewritingKey !== null}
                  onClick={() => setPromptOpenKey((cur) => (cur === 'overall' ? null : 'overall'))}
                  title="Give AI a custom prompt to rewrite this message"
                >
                  ✨ AI Prompt
                </button>
                <button type="button" className="ghost" onClick={() => void copyText('summary', bodyText)}>
                  {copiedKey === 'summary' ? t.copied : t.copy}
                </button>
              </div>
            </div>

            {promptOpenKey === 'overall' && (
              <form
                className="ai-prompt-bar"
                onSubmit={(e) => {
                  e.preventDefault();
                  void rewriteOverall(promptDrafts.overall ?? '');
                }}
              >
                <input
                  autoFocus
                  type="text"
                  placeholder="Tell AI how to rewrite the overall comment (e.g. '2 concise sentences, friendly tone, mention @anna-k')…"
                  value={promptDrafts.overall ?? ''}
                  onChange={(e) => setPromptDrafts((prev) => ({ ...prev, overall: e.target.value }))}
                />
                <button type="submit" className="primary" disabled={rewritingKey !== null}>
                  {rewritingKey === 'overall' ? '⏳…' : '✨ Rewrite'}
                </button>
                <button type="button" className="ghost" onClick={() => setPromptOpenKey(null)}>
                  {t.cancel}
                </button>
              </form>
            )}

            <MentionTextarea
              className="draft-textarea"
              rows={Math.min(10, Math.max(4, bodyText.split('\n').length + 1))}
              pr={session.pr}
              value={bodyText}
              onChange={setBodyText}
              placeholder="Write your overall PR review message… type @ to mention someone on GitHub"
            />
          </div>

          {/* Lista komentarzy inline z opcjami Refresh AI + AI Prompt na każdym komentarzu */}
          <div className="draft-inline-header">
            <h3 className="draft-subhead">
              💬 {t.inlineCardsHeading} ({inlineList.length})
            </h3>
            <span className="muted">
              AI synthesizes your review notes into polished comments (never copies rough notes verbatim). Type @ to mention.
            </span>
          </div>

          {inlineList.length === 0 && <p className="muted">{t.noInlineYet}</p>}

          {inlineList.map((c, idx) => {
            const key = `inline-${idx}`;
            const isBusy = rewritingKey === key;
            const isPromptOpen = promptOpenKey === key;
            return (
              <div key={`${c.path}-${c.startLine ?? ''}-${c.line}-${c.side}-${idx}`} className="draft-card">
                <div className="draft-card-head">
                  <div className="draft-loc">
                    <code>{c.path}</code>
                    <span className="badge context">
                      {c.startLine && c.startLine < c.line
                        ? `L${c.startLine}–L${c.line} (${c.side})`
                        : t.lineTargetBadge(c.line, c.side)}
                    </span>
                    {c.severity && <span className={`sev-pill sev-${c.severity}`}>{c.severity}</span>}
                  </div>
                  <div className="draft-card-actions">
                    <button
                      type="button"
                      className="ghost"
                      disabled={rewritingKey !== null}
                      onClick={() => void rewriteInline(idx)}
                      title="Regenerate this comment fresh with AI"
                    >
                      {isBusy ? '⏳…' : '🔄 Refresh'}
                    </button>
                    <button
                      type="button"
                      className={`ghost ${isPromptOpen ? 'active' : ''}`}
                      disabled={rewritingKey !== null}
                      onClick={() => setPromptOpenKey((cur) => (cur === key ? null : key))}
                      title="Rewrite this comment using your own AI prompt"
                    >
                      ✨ AI Prompt
                    </button>
                    <a className="btn" href={`${session.pr.url}/files`} target="_blank" rel="noreferrer">
                      {t.openFileInPr}
                    </a>
                    <button type="button" className="ghost" onClick={() => void copyText(key, c.body)}>
                      {copiedKey === key ? t.copied : t.copy}
                    </button>
                    <button type="button" className="ghost danger-ghost" onClick={() => removeInline(idx)} title="Remove from this review">
                      ✕
                    </button>
                  </div>
                </div>

                {isPromptOpen && (
                  <form
                    className="ai-prompt-bar"
                    onSubmit={(e) => {
                      e.preventDefault();
                      void rewriteInline(idx, promptDrafts[key] ?? '');
                    }}
                  >
                    <input
                      autoFocus
                      type="text"
                      placeholder="Prompt for AI (e.g. 'add a ```suggestion code fix', 'make it softer', 'ask @marek-dev')…"
                      value={promptDrafts[key] ?? ''}
                      onChange={(e) => setPromptDrafts((prev) => ({ ...prev, [key]: e.target.value }))}
                    />
                    <button type="submit" className="primary" disabled={rewritingKey !== null}>
                      {isBusy ? '⏳…' : '✨ Rewrite'}
                    </button>
                    <button type="button" className="ghost" onClick={() => setPromptOpenKey(null)}>
                      {t.cancel}
                    </button>
                  </form>
                )}

                {c.snippet && c.snippet.length > 0 && (
                  <div className="draft-snippet">
                    <table>
                      <tbody>
                        {c.snippet.map((l, j) => {
                          const lo = c.startLine && c.startLine < c.line ? c.startLine : c.line;
                          const sideMatches = (c.side === 'LEFT' && l.kind === 'del') || (c.side === 'RIGHT' && l.kind !== 'del');
                          const isTarget = l.no >= lo && l.no <= c.line && (c.startLine ? true : sideMatches);
                          return (
                            <tr key={j} className={`${l.kind} ${isTarget ? 'target' : ''}`}>
                              <td className="sn-mark">{isTarget ? '→' : ''}</td>
                              <td className="sn-no">{l.no}</td>
                              <td className="sn-sign">{l.kind === 'add' ? '+' : l.kind === 'del' ? '-' : ''}</td>
                              <td className="sn-code">
                                <pre>{l.text || ' '}</pre>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}

                <MentionTextarea
                  className="draft-textarea"
                  rows={Math.min(8, Math.max(3, c.body.split('\n').length + 1))}
                  pr={session.pr}
                  value={c.body}
                  onChange={(next) => updateInlineBody(idx, next)}
                />
              </div>
            );
          })}
          </section>

          {/* Prawy przyklejony panel inspiracji: Ocena jakości PR w kategoriach, ryzyka i notatki z review */}
          {preview.quality && (
            <aside className="summary-inspo-panel" aria-label="PR Quality Scorecard & Inspiration">
              <div className="inspo-card">
                <div className="inspo-head">
                  <div>
                    <h3>🏆 PR Quality Scorecard</h3>
                    <span className="muted">Live assessment from your review</span>
                  </div>
                  <div className={`quality-grade-badge grade-${preview.quality.overallGrade.toLowerCase()}`}>
                    <strong>{preview.quality.overallGrade}</strong>
                    <span>{preview.quality.overallScore}/100</span>
                  </div>
                </div>

                <div className="quality-bars">
                  {preview.quality.categories.map((cat) => {
                    const icon =
                      cat.id === 'architecture'
                        ? '🏗️'
                        : cat.id === 'security'
                          ? '🛡️'
                          : cat.id === 'accuracy'
                            ? '🎯'
                            : cat.id === 'reliability'
                              ? '⚡'
                              : '🎨';
                    return (
                      <div key={cat.id} className="q-row">
                        <div className="q-row-top">
                          <span className="q-label">
                            {icon} {cat.label}
                          </span>
                          <span className={`q-grade grade-${cat.grade.toLowerCase()}`}>
                            {cat.grade} · {cat.score}
                          </span>
                        </div>
                        <div className="q-track">
                          <div className={`q-fill grade-${cat.grade.toLowerCase()}`} style={{ width: `${cat.score}%` }} />
                        </div>
                        <div className="q-note">{cat.note}</div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="inspo-card">
                <h4>🚨 Key Risks ({preview.quality.risks.length})</h4>
                {preview.quality.risks.length === 0 ? (
                  <p className="muted inspo-empty">No high-severity risks flagged in this PR.</p>
                ) : (
                  <ul className="inspo-risk-list">
                    {preview.quality.risks.map((rk, i) => (
                      <li key={i} className={`inspo-risk lvl-${rk.level}`}>
                        <span className="ir-dot">{rk.level === 'high' ? '🔴' : rk.level === 'med' ? '🟠' : '🟡'}</span>
                        <div>
                          <strong>{rk.title}</strong>
                          <p>{rk.detail}</p>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {preview.quality.reviewerTakeaways.length > 0 && (
                <div className="inspo-card">
                  <h4>💡 Your Review Inspiration</h4>
                  <p className="muted inspo-sub">Reference your chapter decisions &amp; rough notes while polishing comments:</p>
                  <ul className="inspo-notes-list">
                    {preview.quality.reviewerTakeaways.map((note, i) => (
                      <li key={i}>{note}</li>
                    ))}
                  </ul>
                </div>
              )}
            </aside>
          )}
        </div>
      )}

      {/* Jasny i czytelny wybór sposobu wysyłki na GitHub (Direct 1-Click vs Terminal gh api) */}
      {preview && (
        <section className="publish-panel">
          <div className="publish-panel-head">
            <h3>🚀 Send to GitHub</h3>
            <div className="summary-tabs" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={sendChannel === 'direct'}
                className={sendChannel === 'direct' ? 'active' : ''}
                onClick={() => setSendChannel('direct')}
              >
                🚀 1-Click Send (Recommended)
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={sendChannel === 'terminal'}
                className={sendChannel === 'terminal' ? 'active' : ''}
                onClick={() => setSendChannel('terminal')}
              >
                💻 Manual Terminal (`gh api`)
              </button>
            </div>
          </div>

          {sendChannel === 'direct' ? (
            <div className="publish-direct-box">
              <p className="muted publish-explain">
                Dopamine Coding calls your local <code>gh</code> CLI for you — choose whether to save a <strong>private Pending Draft</strong> on GitHub first, or <strong>submit publicly right away</strong> as <strong>{selectedVerdict}</strong>.
              </p>

              <div className="delivery-mode-grid" role="radiogroup" aria-label="Publish mode">
                <button
                  type="button"
                  role="radio"
                  aria-checked={deliveryMode === 'pending'}
                  className={`delivery-card ${deliveryMode === 'pending' ? 'selected' : ''}`}
                  onClick={() => setDeliveryMode('pending')}
                >
                  <strong>📝 Save as Private Pending Draft</strong>
                  <span className="muted">
                    Creates a hidden draft on GitHub visible ONLY to you. Open the PR on GitHub.com to do a final check and click “Submit review”.
                  </span>
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={deliveryMode === 'submit'}
                  className={`delivery-card ${deliveryMode === 'submit' ? 'selected' : ''}`}
                  onClick={() => setDeliveryMode('submit')}
                >
                  <strong>🚀 Submit Immediately as {selectedVerdict}</strong>
                  <span className="muted">
                    Publishes your overall comment and all {inlineList.length} inline comment(s) immediately to the PR with verdict <code>{selectedVerdict}</code>.
                  </span>
                </button>
              </div>

              <div className="publish-actions-row">
                <button
                  type="button"
                  className="cta publish-cta"
                  disabled={busy || (stats.totalComments === 0 && !bodyText.trim())}
                  onClick={publish}
                >
                  {busy
                    ? t.publishing
                    : deliveryMode === 'pending'
                      ? `📝 Save Pending Draft on GitHub (${inlineList.length} inline)`
                      : `🚀 Submit ${selectedVerdict} on GitHub (${inlineList.length} inline)`}
                </button>
                <a
                  className="btn"
                  href={api.exportUrl(session.id)}
                  download={IS_DEMO ? `pr-${session.pr.number}-review.md` : undefined}
                  target="_blank"
                  rel="noreferrer"
                >
                  📄 {t.exportMarkdown}
                </a>
              </div>
            </div>
          ) : (
            <div className="publish-terminal-box">
              <p className="muted publish-explain">
                <strong>Manual CLI alternative (nothing is sent automatically):</strong> copy the exact <code>gh api</code> command below and paste it into your own terminal whenever you want full manual control or want to inspect the JSON payload first.
              </p>
              <div className="console-controls">
                <div className="summary-tabs" role="radiogroup">
                  <button
                    type="button"
                    role="radio"
                    aria-checked={deliveryMode === 'pending'}
                    className={deliveryMode === 'pending' ? 'active' : ''}
                    onClick={() => setDeliveryMode('pending')}
                  >
                    📝 Pending Draft
                  </button>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={deliveryMode === 'submit'}
                    className={deliveryMode === 'submit' ? 'active' : ''}
                    onClick={() => setDeliveryMode('submit')}
                  >
                    🚀 Submit ({selectedVerdict})
                  </button>
                </div>
                <button type="button" className="primary" onClick={() => void copyText('ghcmd', ghCommand)}>
                  {copiedKey === 'ghcmd' ? t.copied : t.copyCommand}
                </button>
              </div>
              <pre className="preview console-cmd">{ghCommand}</pre>
            </div>
          )}

          {err && <div className="error">{err}</div>}
          {published && (
            <div className="banner">
              {t.publishedBanner}{' '}
              <a href={published} target="_blank" rel="noreferrer">
                {published}
              </a>{' '}
              {t.publishedBannerTail}
              {IS_DEMO && <div className="muted">{t.demoPublishNotice}</div>}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
