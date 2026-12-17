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

function formatTokens(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return String(n);
}

function formatCost(usd: number): string {
  if (usd <= 0) return '$0.00';
  if (usd < 0.01) return `$${usd.toFixed(4)}`;
  return `$${usd.toFixed(2)}`;
}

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
  const codeReels = session.reels.filter((r) => r.kind !== 'intro' && r.kind !== 'stage');
  const codeDone = codeReels.filter((r) => !!session.decisions[r.id]).length;
  const remainingCode = Math.max(0, codeReels.length - codeDone);
  const isGenerating = session.generatingRound !== null;
  const isReviewComplete = !isGenerating && codeReels.length > 0 && remainingCode === 0 && session.coverage.reviewed >= 1;
  const summaryTabTitle = isReviewComplete
    ? t.summaryAndPublish
    : isGenerating
      ? lang === 'pl'
        ? `Review w toku — AI nadal przygotowuje rolki (${codeDone}/${codeReels.length} przejrzanych)`
        : lang === 'es'
          ? `Review en curso — la IA sigue preparando reels (${codeDone}/${codeReels.length} revisados)`
          : `Review in progress — AI is still preparing reels (${codeDone}/${codeReels.length} reviewed)`
      : lang === 'pl'
        ? `Review nieukończone — zostało ${remainingCode} rolek kodu (${codeDone}/${codeReels.length})`
        : lang === 'es'
          ? `Review incompleta — quedan ${remainingCode} reels de código (${codeDone}/${codeReels.length})`
          : `Review incomplete — ${remainingCode} code reel${remainingCode === 1 ? '' : 's'} remaining (${codeDone}/${codeReels.length})`;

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
        {session.aiUsage && session.aiUsage.calls > 0 && (() => {
          const u = session.aiUsage;
          const totalTok = u.inputTokens + u.outputTokens + u.cacheReadTokens;
          const costLabel = u.costUsd > 0 ? formatCost(u.costUsd) : `${u.calls}× AI`;
          const tokPart = totalTok > 0 ? ` · ${formatTokens(totalTok)} tok` : '';
          const tip = [
            `AI calls: ${u.calls}`,
            `Cost: ${formatCost(u.costUsd)}`,
            ...(totalTok > 0
              ? [
                  `Input: ${formatTokens(u.inputTokens)}`,
                  ...(u.cacheReadTokens > 0 ? [`Cache read: ${formatTokens(u.cacheReadTokens)}`] : []),
                  `Output: ${formatTokens(u.outputTokens)}`,
                ]
              : []),
          ].join(' · ');
          return (
            <span className="badge ai-usage-badge" title={tip}>
              💰 {costLabel}
              {tokPart}
            </span>
          );
        })()}
        <ProgressBar session={session} />
        <nav>
          <button className={tab === 'feed' ? 'active' : ''} onClick={() => setTab('feed')}>
            🎬 {t.reelsTab}
          </button>
          <button
            className={
              tab === 'summary'
                ? 'active'
                : isReviewComplete
                  ? 'summary-tab-ready'
                  : 'ghost summary-tab-early'
            }
            onClick={() => setTab('summary')}
            title={summaryTabTitle}
          >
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
          <ThemeToggle />
          <LangToggle />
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
        <Summary session={session} onSession={setSession} onBackToFeed={() => setTab('feed')} />
      )}
    </div>
  );
}
