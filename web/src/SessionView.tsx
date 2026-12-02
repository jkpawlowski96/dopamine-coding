import { useCallback, useEffect, useState } from 'react';
import type { Session } from '@dr/shared';
import { api, subscribe } from './api';
import { ProgressBar } from './ProgressBar';
import { ReelFeed } from './ReelFeed';
import { Summary } from './Summary';
import { confirmDialog } from './confirm';
import { Logo } from './icons';
import { ThemeToggle } from './theme';

export function SessionView({ id, onHome }: { id: string; onHome: () => void }) {
  const [session, setSession] = useState<Session | null>(null);
  const [err, setErr] = useState('');
  const [tab, setTab] = useState<'feed' | 'summary'>('feed');
  const [engine, setEngine] = useState<string>('');

  useEffect(() => {
    api.health().then((h) => setEngine(h.engine)).catch(() => undefined);
  }, []);

  const refresh = useCallback(() => {
    api.get(id).then(setSession).catch((e) => setErr(String(e.message ?? e)));
  }, [id]);

  useEffect(() => {
    refresh();
    return subscribe(id, refresh);
  }, [id, refresh]);

  const reset = async () => {
    if (!session) return;
    const decided = Object.keys(session.decisions).length;
    const ok = await confirmDialog({
      title: '⟳ Reset this PR review?',
      body: `${session.reels.length} reels and ${decided} answers will be discarded. The PR is fetched again (including new commits) and the AI prepares everything from scratch.`,
      confirmLabel: 'Reset and start over',
      danger: true,
    });
    if (!ok) return;
    try {
      setSession(await api.reset(session.id));
      setTab('feed');
      setErr('');
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  };

  if (err) {
    return (
      <div className="home">
        <div className="error">{err}</div>
        <button onClick={onHome}>← Home</button>
      </div>
    );
  }
  if (!session) return <div className="home muted">Loading…</div>;

  return (
    <div className="shell">
      <header>
        <button className="ghost sess-brand" onClick={onHome} title="Home">
          <Logo size={24} />
        </button>
        <div className="title">
          <a href={session.pr.url} target="_blank" rel="noreferrer">
            {session.pr.owner}/{session.pr.repo}#{session.pr.number}
          </a>{' '}
          {session.pr.title}
        </div>
        <ProgressBar session={session} />
        <nav>
          <button className={tab === 'feed' ? 'active' : ''} onClick={() => setTab('feed')}>
            🎬 Reels
          </button>
          <button className={tab === 'summary' ? 'active' : ''} onClick={() => setTab('summary')}>
            📋 Summary
          </button>
          <button className="ghost" onClick={reset} title="Reset: fetch the PR again and let the AI prepare all reels from scratch">
            ⟳ Reset
          </button>
          <ThemeToggle />
        </nav>
      </header>

      {engine === 'fake' && (
        <div className="engine-banner">
          ⚠ FAKE ENGINE — the server was started with DR_ENGINE=fake, so no AI is used and texts are placeholders. Restart it with npm run dev.
        </div>
      )}
      {session.status === 'error' && <div className="banner error">{session.statusDetail}</div>}
      {session.status === 'preparing' && <div className="banner">{session.statusDetail ?? 'Preparing…'}</div>}
      {session.status === 'ready' && session.statusDetail && <div className="banner">{session.statusDetail}</div>}

      {tab === 'feed' ? (
        <ReelFeed key={session.generation ?? 0} session={session} onSession={setSession} onSummary={() => setTab('summary')} />
      ) : (
        <Summary session={session} />
      )}
    </div>
  );
}
