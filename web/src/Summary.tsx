import { useEffect, useState } from 'react';
import type { PublishPreview, Session } from '@dr/shared';
import { api } from './api';
import { confirmDialog } from './confirm';

export function Summary({ session }: { session: Session }) {
  const [preview, setPreview] = useState<PublishPreview | null>(null);
  const [err, setErr] = useState('');
  const [published, setPublished] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.preview(session.id).then(setPreview).catch((e) => setErr(String(e.message ?? e)));
  }, [session.id, session.decisions]);

  const decided = Object.values(session.decisions);
  const bad = session.reels.filter((r) => session.decisions[r.id]?.verdict === 'bad');
  const ok = decided.filter((d) => d.verdict === 'ok').length;
  const total = (preview?.inline.length ?? 0) + (preview?.folded.length ?? 0);

  const publish = async () => {
    if (!preview) return;
    const ok = await confirmDialog({
      title: 'Create a pending review on GitHub?',
      body: `${preview.inline.length} inline comments + ${preview.folded.length} in the review body. It stays a draft until you submit it on GitHub yourself.`,
      confirmLabel: 'Create pending review',
    });
    if (!ok) return;
    setBusy(true);
    setErr('');
    try {
      setPublished((await api.publish(session.id)).url);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="summary">
      <h2>Podsumowanie</h2>
      <p>
        Ocenione rolki: <b>{decided.length}</b> z {session.reels.length} · OK: <b>{ok}</b> · Źle: <b>{bad.length}</b> · Sprawdzone linie: <b>{Math.round(session.coverage.reviewed * 100)}%</b>
      </p>
      {session.coverage.reviewed < 1 && <div className="banner">Nie wszystkie linie zostały jeszcze zreviewowane — wróć do rolek.</div>}

      <h3>Rolki oznaczone jako złe</h3>
      {bad.length === 0 && <p className="muted">Brak.</p>}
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

      <h3>Podgląd review na GitHub</h3>
      {preview && (
        <>
          <pre className="preview">{preview.body}</pre>
          <p className="muted">{preview.inline.length} komentarzy inline, {preview.folded.length} w treści review.</p>
        </>
      )}

      {err && <div className="error">{err}</div>}
      {published && (
        <div className="banner">
          Utworzono PENDING review: <a href={published} target="_blank" rel="noreferrer">{published}</a> — otwórz je na GitHubie i wyślij.
        </div>
      )}
      <div className="row">
        <a className="btn" href={api.exportUrl(session.id)} target="_blank" rel="noreferrer">
          Eksport markdown
        </a>
        <button className="primary" disabled={busy || total === 0} onClick={publish}>
          {busy ? 'Publikuję…' : 'Opublikuj jako pending review'}
        </button>
      </div>
    </div>
  );
}
