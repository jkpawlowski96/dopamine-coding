import { useEffect, useMemo, useState } from 'react';
import type { PublishInlineComment, PublishPreview, Session } from '@dr/shared';
import { api, IS_DEMO } from './api';
import { confirmDialog } from './confirm';
import { toast } from './fx';
import { useLang } from './i18n';

type ReviewEvent = '' | 'COMMENT' | 'REQUEST_CHANGES' | 'APPROVE';

function formatGhApiCommand(
  session: Session,
  body: string,
  inline: PublishInlineComment[],
  event: ReviewEvent,
): string {
  const { owner, repo, number, headSha } = session.pr;
  const payloadObj: Record<string, unknown> = {
    commit_id: headSha,
    body,
    comments: inline.map((c) => ({ path: c.path, line: c.line, side: c.side, body: c.body })),
  };
  if (event) payloadObj.event = event;
  const json = JSON.stringify(payloadObj, null, 2);
  let marker = 'DR_REVIEW_EOF';
  while (json.includes(marker)) marker += '_END';
  return `gh api -X POST repos/${owner}/${repo}/pulls/${number}/reviews --input - <<'${marker}'\n${json}\n${marker}`;
}

export function Summary({ session }: { session: Session }) {
  const { lang, t } = useLang();
  const [preview, setPreview] = useState<PublishPreview | null>(null);
  const [bodyText, setBodyText] = useState('');
  const [inlineList, setInlineList] = useState<PublishInlineComment[]>([]);
  const [mode, setMode] = useState<'inline' | 'console'>('inline');
  const [eventType, setEventType] = useState<ReviewEvent>('');
  const [generating, setGenerating] = useState(false);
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
      })
      .catch((e) => setErr(String(e.message ?? e)));
  }, [session.id, session.decisions, session.options.lang]);

  const decided = Object.values(session.decisions);
  const bad = session.reels.filter((r) => session.decisions[r.id]?.verdict === 'bad');
  const ok = decided.filter((d) => d.verdict === 'ok').length;
  const total = inlineList.length + (preview?.folded.length ?? 0);

  const ghCommand = useMemo(
    () => formatGhApiCommand(session, bodyText, inlineList, eventType),
    [session, bodyText, inlineList, eventType],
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

  const generateAiComments = async () => {
    setGenerating(true);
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
      setGenerating(false);
    }
  };

  const updateInlineBody = (idx: number, next: string) => {
    setInlineList((prev) => prev.map((c, i) => (i === idx ? { ...c, body: next } : c)));
  };

  const publish = async () => {
    if (!preview) return;
    const confirmed = await confirmDialog({
      title: t.publishConfirmTitle,
      body: t.publishConfirmBody(inlineList.length, preview.folded.length),
      confirmLabel: t.publishConfirmBtn,
    });
    if (!confirmed) return;
    setBusy(true);
    setErr('');
    try {
      const res = await api.publish(session.id, {
        body: bodyText,
        inline: inlineList.map(({ path, line, side, body }) => ({ path, line, side, body })),
      });
      setPublished(res.url);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="summary">
      <div className="summary-top">
        <div>
          <h2>{t.summaryTitle}</h2>
          <p>{t.summaryStats(decided.length, session.reels.length, ok, bad.length, Math.round(session.coverage.reviewed * 100))}</p>
        </div>
        <button className="primary" disabled={generating || total === 0} onClick={generateAiComments}>
          {generating ? t.generatingComments : t.generateCommentsBtn}
        </button>
      </div>
      {session.coverage.reviewed < 1 && <div className="banner">{t.summaryIncomplete}</div>}

      <h3>{t.badReelsHeading}</h3>
      {bad.length === 0 && <p className="muted">{t.none}</p>}
      <ul className="badlist">
        {bad.map((r) => {
          const d = session.decisions[r.id];
          return (
            <li key={r.id}>
              <b>{r.title}</b>
              <ul>
                {r.suggestions.filter((s) => d.chosenSuggestionIds.includes(s.id)).map((s) => (
                  <li key={s.id}>
                    {s.title} <i className="sev">{s.severity}</i>
                  </li>
                ))}
                {d.customComments.map((c) => (
                  <li key={c.id}>
                    💬 <code>{c.file}:{c.line}</code> {c.body}
                  </li>
                ))}
              </ul>
            </li>
          );
        })}
      </ul>

      <div className="summary-head-row">
        <h3>{t.githubPreviewHeading}</h3>
        <div className="summary-tabs" role="tablist">
          <button type="button" role="tab" aria-selected={mode === 'inline'} className={mode === 'inline' ? 'active' : ''} onClick={() => setMode('inline')}>
            {t.tabInlinePaste} ({inlineList.length})
          </button>
          <button type="button" role="tab" aria-selected={mode === 'console'} className={mode === 'console' ? 'active' : ''} onClick={() => setMode('console')}>
            {t.tabConsoleApi}
          </button>
        </div>
      </div>

      {preview && mode === 'inline' && (
        <div className="draft-section">
          <div className="draft-card">
            <div className="draft-card-head">
              <b>{t.overallCommentHeading}</b>
              <button type="button" className="ghost" onClick={() => void copyText('summary', bodyText)}>
                {copiedKey === 'summary' ? t.copied : t.copy}
              </button>
            </div>
            <textarea className="draft-textarea" rows={4} value={bodyText} onChange={(e) => setBodyText(e.target.value)} />
          </div>

          <h4 className="draft-subhead">{t.inlineCardsHeading}</h4>
          {inlineList.length === 0 && <p className="muted">{t.noInlineYet}</p>}
          {inlineList.map((c, idx) => (
            <div key={`${c.path}-${c.line}-${c.side}-${idx}`} className="draft-card">
              <div className="draft-card-head">
                <div className="draft-loc">
                  <code>{c.path}</code>
                  <span className="badge context">{t.lineTargetBadge(c.line, c.side)}</span>
                </div>
                <div className="draft-card-actions">
                  <a className="btn" href={`${session.pr.url}/files`} target="_blank" rel="noreferrer">
                    {t.openFileInPr}
                  </a>
                  <button type="button" onClick={() => void copyText(`inline-${idx}`, c.body)}>
                    {copiedKey === `inline-${idx}` ? t.copied : t.copy}
                  </button>
                </div>
              </div>
              {c.snippet && c.snippet.length > 0 && (
                <div className="draft-snippet">
                  <table>
                    <tbody>
                      {c.snippet.map((l, j) => {
                        const isTarget = l.no === c.line && ((c.side === 'LEFT' && l.kind === 'del') || (c.side === 'RIGHT' && l.kind !== 'del'));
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
              <textarea
                className="draft-textarea"
                rows={Math.min(8, Math.max(3, c.body.split('\n').length + 1))}
                value={c.body}
                onChange={(e) => updateInlineBody(idx, e.target.value)}
              />
            </div>
          ))}
          <p className="muted">{t.previewCounts(inlineList.length, preview.folded.length)}</p>
        </div>
      )}

      {preview && mode === 'console' && (
        <div className="draft-section">
          <p className="muted">{t.consoleHint}</p>
          <div className="console-controls">
            <div className="summary-tabs" role="radiogroup">
              {(
                [
                  ['', t.modePending],
                  ['COMMENT', t.modeComment],
                  ['REQUEST_CHANGES', t.modeRequestChanges],
                  ['APPROVE', t.modeApprove],
                ] as [ReviewEvent, string][]
              ).map(([val, label]) => (
                <button
                  key={val || 'pending'}
                  type="button"
                  role="radio"
                  aria-checked={eventType === val}
                  className={eventType === val ? 'active' : ''}
                  onClick={() => setEventType(val)}
                >
                  {label}
                </button>
              ))}
            </div>
            <button type="button" className="primary" onClick={() => void copyText('ghcmd', ghCommand)}>
              {copiedKey === 'ghcmd' ? t.copied : t.copyCommand}
            </button>
          </div>
          <pre className="preview console-cmd">{ghCommand}</pre>
          <p className="muted">{t.previewCounts(inlineList.length, preview.folded.length)}</p>
        </div>
      )}

      {err && <div className="error">{err}</div>}
      {published && (
        <div className="banner">
          {t.publishedBanner} <a href={published} target="_blank" rel="noreferrer">{published}</a> {t.publishedBannerTail}
          {IS_DEMO && <div className="muted">{t.demoPublishNotice}</div>}
        </div>
      )}
      <div className="row">
        <a className="btn" href={api.exportUrl(session.id)} download={IS_DEMO ? `pr-${session.pr.number}-review.md` : undefined} target="_blank" rel="noreferrer">
          {t.exportMarkdown}
        </a>
        <button className="primary" disabled={busy || total === 0} onClick={publish}>
          {busy ? t.publishing : t.publishPending}
        </button>
      </div>
    </div>
  );
}
