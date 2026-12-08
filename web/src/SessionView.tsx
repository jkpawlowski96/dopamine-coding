import { useCallback, useEffect, useState } from 'react';
import type { Session } from '@dr/shared';
import { api, IS_DEMO, setDemoLang, subscribe } from './api';
import { useAutomations } from './AutomationsBoard';
import { ProgressBar } from './ProgressBar';
import { ReelFeed } from './ReelFeed';
import { Summary } from './Summary';
import { confirmDialog } from './confirm';
import { LangToggle, useLang } from './i18n';
import { Logo, ProviderIcon } from './icons';
import { ThemeToggle, VibeToggle } from './theme';

export function SessionView({ id, onHome }: { id: string; onHome: () => void }) {
  const { lang, setUiTone, t } = useLang();
  const { snap: autoSnap, unread: autoUnread, patch: patchAuto } = useAutomations();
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

  useEffect(() => {
    setUiTone(session?.options.tone ?? 'corporate');
  }, [session?.options.tone, setUiTone]);

  useEffect(() => () => setUiTone('corporate'), [setUiTone]);

  // W trybie demo zmiana języka natychmiast tłumaczy też treść rolek AI
  useEffect(() => {
    if (!IS_DEMO) return;
    setDemoLang(id, lang);
    refresh();
  }, [id, lang, refresh]);

  const reset = async () => {
    if (!session) return;
    const decided = Object.keys(session.decisions).length;
    const ok = await confirmDialog({
      title: t.resetDialogTitle,
      body: t.resetDialogBody(session.reels.length, decided),
      confirmLabel: t.resetDialogConfirm,
      danger: true,
    });
    if (!ok) return;
    try {
      setSession(await api.reset(session.id, { lang }));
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
        <button onClick={onHome}>← {t.home}</button>
      </div>
    );
  }
  if (!session) return <div className="home muted">{t.loading}</div>;

  const activeProvider = session.options.provider ?? (engine === 'agy-cli' ? 'agy' : 'claude');

  return (
    <div className="shell">
      <header>
        <button className="ghost sess-brand" onClick={onHome} title={t.home}>
          <Logo size={24} />
        </button>
        <div className="title">
          <a href={session.pr.url} target="_blank" rel="noreferrer">
            {session.pr.owner}/{session.pr.repo}#{session.pr.number}
          </a>{' '}
          {session.pr.title}
        </div>
        {engine !== 'fake' && (
          <span
            className="badge ai-badge"
            title={`${t.aiProviderLabel}: ${activeProvider === 'agy' ? 'Antigravity' : 'Claude'}${session.options.model ? ` · ${session.options.model}` : ''}`}
          >
            <ProviderIcon provider={activeProvider} size={13} />
            <span>
              {activeProvider === 'agy' ? 'Antigravity' : 'Claude'}
              {session.options.model ? ` · ${session.options.model}` : ''}
            </span>
          </span>
        )}
        {session.options.tone === 'sarcastic' && (
          <span className="badge intro tone-badge" title={t.sarcasticDesc}>
            {t.sarcasticBadge}
          </span>
        )}
        <ProgressBar session={session} />
        <nav>
          <button className={tab === 'feed' ? 'active' : ''} onClick={() => setTab('feed')}>
            🎬 {t.reelsTab}
          </button>
          <button className={tab === 'summary' ? 'active' : ''} onClick={() => setTab('summary')}>
            📋 {t.summaryTab}
          </button>
          {autoSnap && (
            <button
              type="button"
              className={`ghost sess-auto-btn ${autoSnap.config.enabled ? 'on' : ''}`}
              onClick={() => void patchAuto({ enabled: !autoSnap.config.enabled })}
              title={`${t.automationsNav}: ${autoSnap.config.enabled ? t.afStateOn : t.afStateOff}`}
            >
              <span className={`af-dot ${autoSnap.config.enabled ? 'live' : ''}`} aria-hidden />
              ⚡{autoUnread > 0 ? ` ${autoUnread}` : ''}
            </button>
          )}
          <button className="ghost" onClick={reset} title={t.resetBtnTitle}>
            ⟳ {t.resetBtn}
          </button>
          <VibeToggle />
          <LangToggle />
          <ThemeToggle />
        </nav>
      </header>

      {IS_DEMO && <div className="banner">🎬 {t.demoBanner}</div>}
      {engine === 'fake' && <div className="engine-banner">{t.fakeBanner}</div>}
      {session.status === 'error' && <div className="banner error">{session.statusDetail}</div>}
      {session.status === 'preparing' && <div className="banner">{session.statusDetail ?? t.preparing}</div>}
      {session.status === 'ready' && session.statusDetail && <div className="banner">{session.statusDetail}</div>}

      {tab === 'feed' ? (
        <ReelFeed key={session.generation ?? 0} session={session} onSession={setSession} onSummary={() => setTab('summary')} />
      ) : (
        <Summary session={session} />
      )}
    </div>
  );
}
