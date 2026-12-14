import { useEffect, useMemo, useRef, useState } from 'react';
import type { AiModelOption, AiProvider, AiProviderInfo, GitHubCliStatus, ReviewPrItem, ReviewTone, SessionSummary } from '@dr/shared';
import { api, DEMO_PR_URL, IS_DEMO } from './api';
import { ArrowRight, CheckIcon, CorporateArt, GitHubIcon, JiraIcon, Logo, PrIcon, ProviderIcon, SarcasticArt } from './icons';
import { burst, centerOf, toast } from './fx';
import { LangToggle, useLang } from './i18n';
import { AiHubBoard } from './AiHubBoard';
import { AiTerminalsBoard } from './AiTerminalsBoard';
import { AutomationsBoard, useAutomations } from './AutomationsBoard';
import { GitHubCliGuide } from './GitHubCliGuide';
import { HomeHub } from './HomeHub';
import { JiraBoard, prefetchJiraOpenCount } from './JiraBoard';
import { MacBookReviewMock } from './MacBookReviewMock';
import { MyPrsBoard, prefetchMyPrsOpen } from './MyPrsBoard';
import { prefetchReviewPrsOpen, ReviewRadarBoard, type ReviewPrefetchSummary } from './ReviewRadarBoard';
import { StartDashboard } from './StartDashboard';
import { prefetchWatchedPrsData, WatchedPrsBoard } from './WatchedPrsBoard';
import { ThemeToggle, useVibe, VibeToggle } from './theme';
import './home.css';

const FALLBACK_PROVIDERS: AiProviderInfo[] = [
  {
    id: 'claude',
    label: 'Claude',
    emoji: '🟠',
    available: true,
    models: [
      { id: '', label: 'Default', emoji: '✨' },
      { id: 'claude-haiku-5-5', label: 'Haiku 5.5', emoji: '⚡' },
      { id: 'claude-sonnet-5-5', label: 'Sonnet 5.5', emoji: '🎯' },
      { id: 'claude-opus-5-5', label: 'Opus 5.5', emoji: '🧠' },
    ],
  },
  {
    id: 'agy',
    label: 'Antigravity',
    emoji: '🚀',
    available: true,
    models: [
      { id: '', label: 'Default', emoji: '✨' },
      { id: 'gemini-4-carbon-low', label: 'Gemini 4 Carbon (Low)', emoji: '⚡', group: 'Gemini 4 Carbon' },
      { id: 'gemini-4-carbon-medium', label: 'Gemini 4 Carbon (Medium)', emoji: '🎯', group: 'Gemini 4 Carbon' },
      { id: 'gemini-4-carbon-high', label: 'Gemini 4 Carbon (High)', emoji: '🧠', group: 'Gemini 4 Carbon' },
      { id: 'gemini-4-neon-medium', label: 'Gemini 4 Neon (Medium)', emoji: '🎯', group: 'Gemini 4 Neon' },
      { id: 'gemini-4-neon-high', label: 'Gemini 4 Neon (High)', emoji: '🧠', group: 'Gemini 4 Neon' },
      { id: 'claude-sonnet-5-5-high', label: 'Claude Sonnet 5.5 (High)', emoji: '🧠', group: 'Claude (via Antigravity)' },
    ],
  },
];
const FLOATERS = ['🚀', '🔥', '✅', '💡', '🐛', '👀', '⚡', '🧠', '✨', '🎯', '💜', '🍿'];
const HACKER_FLOATERS = ['010101', '10110', '0xFF', '>_', '00110', '#!/bin', '1001', '{ }', 'sudo', '0110', 'ssh', '0x0A', '11001', 'λ', '0100', 'grep'];

function readSaved(key: string): string {
  try {
    return localStorage.getItem(key) ?? '';
  } catch {
    return '';
  }
}

function writeSaved(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* ignore storage errors */
  }
}

function parsePr(url: string) {
  const m = url.trim().match(/github\.com\/([^/\s]+)\/([^/\s]+)\/pull\/(\d+)/);
  return m ? { repo: `${m[1]}/${m[2]}`, number: m[3] } : null;
}

export function Home({ onOpen }: { onOpen: (id: string) => void }) {
  const { lang, t } = useLang();
  const { isHacker } = useVibe();
  const { snap: autoSnap, unread: autoUnread } = useAutomations();
  const savedProvider = readSaved('dr.provider');
  const hadPreviousChoice = readSaved('dr.hasChoice') === '1';
  const initialProvider: AiProvider = savedProvider === 'agy' || savedProvider === 'claude' ? savedProvider : 'claude';
  const initialModel = readSaved(`dr.model.${initialProvider}`);
  const savedTone = readSaved('dr.tone');
  const initialTone: ReviewTone = savedTone === 'sarcastic' ? 'sarcastic' : 'corporate';

  const [step, setStep] = useState<'url' | 'setup' | 'tone'>('url');
  const [url, setUrl] = useState(IS_DEMO ? DEMO_PR_URL : '');
  const [skipTests, setSkipTests] = useState(true);
  const [intro, setIntro] = useState(true);
  const [providers, setProviders] = useState<AiProviderInfo[]>(FALLBACK_PROVIDERS);
  const [provider, setProvider] = useState<AiProvider>(initialProvider);
  const [modelsByProvider, setModelsByProvider] = useState<Record<AiProvider, string>>({
    claude: readSaved('dr.model.claude'),
    agy: readSaved('dr.model.agy'),
  });
  const [tone, setTone] = useState<ReviewTone>(initialTone);
  const [modelGroup, setModelGroup] = useState<string>('ALL');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [sessions, setSessions] = useState<SessionSummary[]>([]);
  const [engine, setEngine] = useState('');
  const [profileOpen, setProfileOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [wipeCache, setWipeCache] = useState(false);
  const [resetting, setResetting] = useState(false);
  const profileRef = useRef<HTMLDivElement>(null);
  const [homeView, setHomeView] = useState<'start' | 'panel' | 'ai' | 'terminals' | 'review' | 'prs' | 'jira' | 'automations'>(() =>
    readSaved('dr.hasEnteredPanel') === '1' ? 'panel' : 'start',
  );
  const [jiraCount, setJiraCount] = useState<number | null>(null);
  const [ghStatus, setGhStatus] = useState<GitHubCliStatus | null>(null);
  const [ghChecking, setGhChecking] = useState(false);
  const [activeTerminalsCount, setActiveTerminalsCount] = useState<number>(0);
  const [focusTerminalId, setFocusTerminalId] = useState<string | null>(null);
  const [reviewSub, setReviewSub] = useState<'new' | 'recent'>('new');
  const [prsSub, setPrsSub] = useState<'mine' | 'reviews' | 'both' | 'watch' | 'cli'>(() => {
    const saved = readSaved('dr.prsSub');
    return saved === 'mine' || saved === 'reviews' || saved === 'both' || saved === 'watch' || saved === 'cli' ? saved : 'mine';
  });
  const [myPrsCount, setMyPrsCount] = useState<number | null>(null);
  const [watchedCount, setWatchedCount] = useState<number | null>(null);
  const [reviewSummary, setReviewSummary] = useState<ReviewPrefetchSummary | null>(null);
  const urlInputRef = useRef<HTMLInputElement>(null);
  const setupNextRef = useRef<HTMLButtonElement>(null);
  const startBtnRef = useRef<HTMLButtonElement>(null);

  const parsed = parsePr(url);
  const activeProvider = providers.find((p) => p.id === provider) ?? providers[0];
  const model = modelsByProvider[provider] ?? '';
  const selectedModelOpt = activeProvider.models.find((m) => m.id === model) ?? activeProvider.models[0];

  const groups = useMemo(() => {
    const names = new Set<string>();
    for (const m of activeProvider.models) if (m.group) names.add(m.group);
    return [...names];
  }, [activeProvider.models]);

  const visibleModels: AiModelOption[] = useMemo(() => {
    if (modelGroup === 'ALL' || !groups.includes(modelGroup)) return activeProvider.models;
    return activeProvider.models.filter((m) => m.id === '' || m.group === modelGroup);
  }, [activeProvider.models, modelGroup, groups]);

  const selectProvider = (next: AiProvider) => {
    setProvider(next);
    setModelGroup('ALL');
    writeSaved('dr.provider', next);
  };

  const selectModel = (next: string) => {
    setModelsByProvider((prev) => ({ ...prev, [provider]: next }));
    writeSaved(`dr.model.${provider}`, next);
  };

  const selectTone = (next: ReviewTone) => {
    setTone(next);
    writeSaved('dr.tone', next);
  };

  useEffect(() => {
    api.list().then(setSessions).catch(() => undefined);
    api.health().then((h) => setEngine(h.engine)).catch(() => undefined);
    api
      .terminals()
      .then((snap) => setActiveTerminalsCount(snap.sessions.filter((s) => s.status !== 'exited').length))
      .catch(() => undefined);
    prefetchMyPrsOpen().then((n) => {
      if (n !== null) setMyPrsCount(n);
    });
    prefetchReviewPrsOpen().then((summary) => {
      if (summary !== null) setReviewSummary(summary);
    });
    prefetchWatchedPrsData(false).then((res) => {
      if (res) setWatchedCount(res.totalCount);
    });
    prefetchJiraOpenCount().then((n) => {
      if (n !== null) setJiraCount(n);
    });
    api
      .githubStatus(false)
      .then(setGhStatus)
      .catch(() => undefined);
    api
      .providers()
      .then((info) => {
        if (info.providers.length) setProviders(info.providers);
        setProvider((cur) => {
          const saved = readSaved('dr.provider');
          const preferred: AiProvider = saved === 'agy' || saved === 'claude' ? saved : info.defaultProvider;
          const found = info.providers.find((p) => p.id === preferred);
          if (found && (found.available || info.fakeMode)) return found.id;
          return info.providers.find((p) => p.available)?.id ?? info.defaultProvider ?? cur;
        });
        setModelsByProvider((prev) => {
          const next = { ...prev };
          for (const p of info.providers) {
            if (next[p.id] && !p.models.some((m) => m.id === next[p.id])) next[p.id] = '';
          }
          return next;
        });
      })
      .catch(() => undefined);
  }, []);

  // Fokus na przycisku dalej/start, żeby przy kolejnym PR dało się szybko przeklikać Enterem
  useEffect(() => {
    if (step === 'setup') setupNextRef.current?.focus();
    else if (step === 'tone') startBtnRef.current?.focus();
  }, [step]);

  // Escape cofa krok
  useEffect(() => {
    if (step === 'url') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) setStep(step === 'tone' ? 'setup' : 'url');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [step, busy]);

  // Zamykanie menu Profile po kliknięciu na zewnątrz lub Escape
  useEffect(() => {
    if (!profileOpen) return;
    const onDocDown = (e: MouseEvent) => {
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) {
        setProfileOpen(false);
        setSettingsOpen(false);
        setResetOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setProfileOpen(false);
        setSettingsOpen(false);
        setResetOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocDown);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [profileOpen]);

  const resetAll = async (e: React.MouseEvent) => {
    const p = centerOf(e.currentTarget);
    setResetting(true);
    try {
      const r = await api.resetAll(wipeCache);
      if (p) burst(p.x, p.y, ['🧹', '✨', '🫧', '💨'], 16);
      toast(t.resetAppDone(r.sessions, wipeCache), 'ok');
      setSessions([]);
      setReviewSub('new');
      writeSaved('dr.hasEnteredPanel', '');
      setResetOpen(false);
      setSettingsOpen(false);
      setProfileOpen(false);
      setWipeCache(false);
    } catch (ex) {
      toast(`😬 ${ex instanceof Error ? ex.message : String(ex)}`, 'warn');
    } finally {
      setResetting(false);
    }
  };

  const goToSetup = (e: React.FormEvent) => {
    e.preventDefault();
    if (!parsed) return;
    setErr('');
    setModelGroup('ALL');
    setStep('setup');
  };

  const goToTone = (e: React.FormEvent) => {
    e.preventDefault();
    if (!parsed) return;
    setErr('');
    setStep('tone');
  };

  const launch = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!parsed || busy) return;
    setBusy(true);
    setErr('');
    writeSaved('dr.hasChoice', '1');
    writeSaved('dr.provider', provider);
    writeSaved(`dr.model.${provider}`, model);
    writeSaved('dr.tone', tone);
    try {
      onOpen((await api.create(url, skipTests, provider, model, intro, lang, tone)).id);
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : String(ex));
      setBusy(false);
    }
  };

  const recheckGhStatus = () => {
    setGhChecking(true);
    api
      .githubStatus(true)
      .then((s) => {
        setGhStatus(s);
        if (s.installed && s.authenticated) {
          toast(
            lang === 'pl'
              ? `✅ GitHub CLI (gh) połączone${s.login ? ` jako @${s.login}` : ''}`
              : lang === 'es'
                ? `✅ GitHub CLI (gh) conectado${s.login ? ` como @${s.login}` : ''}`
                : `✅ GitHub CLI (gh) connected${s.login ? ` as @${s.login}` : ''}`,
            'ok',
          );
          prefetchMyPrsOpen().then((n) => {
            if (n !== null) setMyPrsCount(n);
          });
          prefetchReviewPrsOpen().then((summary) => {
            if (summary !== null) setReviewSummary(summary);
          });
          prefetchWatchedPrsData(true).then((res) => {
            if (res) setWatchedCount(res.totalCount);
          });
        }
      })
      .catch(() => undefined)
      .finally(() => setGhChecking(false));
  };

  const selectPrsSub = (next: 'mine' | 'reviews' | 'both' | 'watch' | 'cli') => {
    setPrsSub(next);
    writeSaved('dr.prsSub', next);
  };

  const switchHomeView = (
    next: 'start' | 'panel' | 'ai' | 'terminals' | 'review' | 'prs' | 'jira' | 'automations',
    opts?: { reviewSub?: 'new' | 'recent'; prsSub?: 'mine' | 'reviews' | 'both' | 'watch' | 'cli' },
  ) => {
    setStep('url');
    setHomeView(next);
    if (next === 'panel') {
      writeSaved('dr.hasEnteredPanel', '1');
    }
    if (next === 'review') {
      setReviewSub(opts?.reviewSub ?? 'new');
    }
    if (next === 'prs' && opts?.prsSub) {
      selectPrsSub(opts.prsSub);
    }
    requestAnimationFrame(() => {
      document.querySelector('.landing')?.scrollTo({ top: 0, behavior: 'auto' });
    });
  };

  const sessionByUrl = useMemo(() => {
    const m = new Map<string, SessionSummary>();
    for (const s of sessions) {
      if (s.url) m.set(s.url.trim().replace(/\/+$/, '').toLowerCase(), s);
    }
    return m;
  }, [sessions]);

  const urgentReviewPrs: ReviewPrItem[] = reviewSummary?.urgentPrs ?? [];
  const reviewAttentionCount = reviewSummary ? reviewSummary.attentionCount : null;

  const pickForReview = (prUrl: string) => {
    setUrl(prUrl);
    setHomeView('review');
    setReviewSub('new');
    setStep('url');
    requestAnimationFrame(() => {
      document.querySelector('.landing')?.scrollTo({ top: 0, behavior: 'smooth' });
      urlInputRef.current?.focus();
    });
  };

  return (
    <div className="landing">
      <div className="bg-blobs" aria-hidden>
        <span />
        <span />
        <span />
      </div>
      <div className="bg-grid" aria-hidden />
      <Floaters />

      <nav className="landing-nav">
        <a
          className="nav-brand"
          href="#"
          title={t.startingPageNav}
          onClick={(e) => {
            e.preventDefault();
            switchHomeView('start');
          }}
        >
          <Logo size={30} />
          <span>
            dopamine<b>.coding</b>
          </span>
        </a>
        <span className="nav-spacer" />
        {IS_DEMO && (
          <span className="demo-pill" title={t.demoPillTitle}>
            {t.demoPill}
          </span>
        )}
        {!IS_DEMO && engine === 'fake' && (
          <span className="fake-pill" title={t.fakePillTitle}>
            {t.fakePill}
          </span>
        )}
        <div className="nav-mode-switch" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={homeView === 'panel'}
            className={`nav-mode-btn ${homeView === 'panel' ? 'on' : ''}`}
            onClick={() => switchHomeView('panel')}
          >
            {isHacker ? '[SYS] ' : '🎛️ '}
            {t.dashNav}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={homeView === 'ai'}
            className={`nav-mode-btn ${homeView === 'ai' ? 'on' : ''}`}
            onClick={() => switchHomeView('ai')}
          >
            {isHacker ? '[AI] ' : '🤖 '}
            {t.aiNav}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={homeView === 'terminals'}
            className={`nav-mode-btn ${homeView === 'terminals' ? 'on' : ''}`}
            onClick={() => switchHomeView('terminals')}
          >
            {isHacker ? '[TTY] ' : '🖥️ '}
            {lang === 'pl' ? 'Terminale' : lang === 'es' ? 'Terminales' : 'Terminals'}
            {activeTerminalsCount > 0 && <span className="nav-prs-badge subtle">{activeTerminalsCount}</span>}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={homeView === 'review'}
            className={`nav-mode-btn ${homeView === 'review' ? 'on' : ''}`}
            onClick={() => switchHomeView('review', { reviewSub: 'new' })}
          >
            {isHacker ? '>_ ' : '🎬 '}
            {t.codeReviewNav}
            {sessions.length > 0 && <span className="nav-prs-badge subtle">{sessions.length}</span>}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={homeView === 'prs'}
            className={`nav-mode-btn ${homeView === 'prs' ? 'on' : ''}`}
            onClick={() => switchHomeView('prs')}
          >
            {isHacker ? '[PR] ' : <GitHubIcon size={15} />}
            {' '}{t.prsNav}
            {myPrsCount !== null && <span className="nav-prs-badge subtle">{myPrsCount}</span>}
            {reviewAttentionCount !== null && reviewAttentionCount > 0 && (
              <span className="nav-prs-badge urgent" title={t.reviewRadarNav}>
                {reviewAttentionCount}
              </span>
            )}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={homeView === 'jira'}
            className={`nav-mode-btn ${homeView === 'jira' ? 'on' : ''}`}
            onClick={() => switchHomeView('jira')}
            title="Jira CLI (acli)"
          >
            {isHacker ? '[JRA] ' : <JiraIcon size={15} />}
            {' '}Jira
            {jiraCount !== null && <span className="nav-prs-badge subtle">{jiraCount}</span>}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={homeView === 'automations'}
            className={`nav-mode-btn ${homeView === 'automations' ? 'on' : ''}`}
            onClick={() => switchHomeView('automations')}
            title={t.afPillTitle}
          >
            {autoSnap?.config.enabled && <span className="af-dot live" aria-hidden />}
            {isHacker ? '[AUTO] ' : '⚡ '}
            {t.automationsNav}
            {autoUnread > 0 && <span className="nav-prs-badge urgent">{autoUnread}</span>}
          </button>
        </div>
        <VibeToggle />
        <ThemeToggle />
        <LangToggle />
        <div className={`profile-dropdown ${profileOpen ? 'open' : ''}`} ref={profileRef}>
          <button
            type="button"
            className="profile-trigger"
            onClick={() => {
              setProfileOpen((v) => {
                if (v) {
                  setSettingsOpen(false);
                  setResetOpen(false);
                }
                return !v;
              });
            }}
            aria-haspopup="menu"
            aria-expanded={profileOpen}
            aria-label={lang === 'pl' ? 'Profil i ustawienia' : lang === 'es' ? 'Perfil y ajustes' : 'Profile & settings'}
            title={lang === 'pl' ? 'Profil i ustawienia' : lang === 'es' ? 'Perfil y ajustes' : 'Profile & settings'}
          >
            <svg viewBox="0 0 16 16" width="15" height="15" fill="currentColor" aria-hidden>
              <path d="M10.561 8.073a6.005 6.005 0 0 1 3.432 5.142.75.75 0 1 1-1.498.07 4.5 4.5 0 0 0-8.99 0 .75.75 0 0 1-1.498-.07 6.004 6.004 0 0 1 3.431-5.142 3.999 3.999 0 1 1 5.123 0ZM10.5 5a2.5 2.5 0 1 0-5 0 2.5 2.5 0 0 0 5 0Z" />
            </svg>
            <span className="vibe-caret" aria-hidden>▾</span>
          </button>
          {profileOpen && (
            <div className="profile-menu" role="menu">
              <div className="profile-menu-head">
                <strong>{lang === 'pl' ? 'Profil lokalny' : lang === 'es' ? 'Perfil local' : 'Local profile'}</strong>
                <span>{IS_DEMO ? 'Interactive Demo' : '100% local · gh + AI CLI'}</span>
              </div>
              <button
                type="button"
                role="menuitem"
                className={`profile-item ${settingsOpen ? 'on' : ''}`}
                onClick={() => {
                  setSettingsOpen((v) => {
                    if (v) setResetOpen(false);
                    return !v;
                  });
                }}
                aria-expanded={settingsOpen}
              >
                <span className="profile-item-ico" aria-hidden>⚙️</span>
                <span className="profile-item-label">
                  {lang === 'pl' ? 'Ustawienia' : lang === 'es' ? 'Ajustes' : 'Settings'}
                </span>
                <span className="profile-item-arrow" aria-hidden>{settingsOpen ? '▾' : '▸'}</span>
              </button>
              {settingsOpen && (
                <div className="profile-settings-sub">
                  <button
                    type="button"
                    role="menuitem"
                    className="profile-sub-item"
                    onClick={() => {
                      setProfileOpen(false);
                      setSettingsOpen(false);
                      switchHomeView('automations');
                    }}
                  >
                    <span aria-hidden>⚡</span>
                    <span>
                      {lang === 'pl'
                        ? 'Głos, AI i Automatyzacje'
                        : lang === 'es'
                          ? 'Voz, IA y Automatizaciones'
                          : 'Voice, AI & Automations'}
                    </span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className={`profile-sub-item danger ${resetOpen ? 'on' : ''}`}
                    onClick={() => setResetOpen((v) => !v)}
                    aria-expanded={resetOpen}
                  >
                    <span aria-hidden>{isHacker ? '[rm]' : '🧹'}</span>
                    <span>{t.resetAppData}</span>
                  </button>
                  {resetOpen && (
                    <div className="profile-danger-box" role="dialog" aria-label={t.resetAppTitle}>
                      <h4>{t.resetAppTitle}</h4>
                      <p>{t.resetAppBody(sessions.length)}</p>
                      <label className="check">
                        <input type="checkbox" checked={wipeCache} onChange={(e) => setWipeCache(e.target.checked)} />
                        {t.resetAppWipeCache}
                      </label>
                      <div className="danger-actions">
                        <button type="button" onClick={() => setResetOpen(false)}>
                          {t.cancel}
                        </button>
                        <button type="button" className="bad danger" onClick={resetAll} disabled={resetting}>
                          {resetting ? t.resetAppCleaning : `${isHacker ? '[rm] ' : '🧹 '}${t.resetAppConfirm}`}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </nav>

      {step === 'url' ? (
        homeView === 'start' ? (
          <HomeHub
            myPrsCount={myPrsCount}
            reviewAttentionCount={reviewAttentionCount}
            activeTerminalsCount={activeTerminalsCount}
            sessionsCount={sessions.length}
            desktopPreview={<MacBookReviewMock />}
            onOpenPanel={() => switchHomeView('panel')}
            onOpenAi={() => switchHomeView('ai')}
            onOpenTerminals={() => switchHomeView('terminals')}
            onOpenAutomations={() => switchHomeView('automations')}
            onOpenReview={() => switchHomeView('review', { reviewSub: 'new' })}
            onOpenBoard={() => switchHomeView('prs', { prsSub: 'mine' })}
            onOpenReviews={() => switchHomeView('prs', { prsSub: 'reviews' })}
            onOpenRecent={() => switchHomeView('review', { reviewSub: 'recent' })}
          />
        ) : homeView === 'panel' ? (
          <StartDashboard
            sessions={sessions}
            onOpenSession={onOpen}
            onOpenMyPrs={() => switchHomeView('prs', { prsSub: 'mine' })}
            onOpenToReview={() => switchHomeView('prs', { prsSub: 'reviews' })}
            onOpenWatched={() => switchHomeView('prs', { prsSub: 'watch' })}
            onOpenCodeReview={(prUrl, sub) => {
              if (prUrl) {
                pickForReview(prUrl);
              } else {
                switchHomeView('review', { reviewSub: sub ?? 'new' });
              }
            }}
            onOpenAutomations={() => switchHomeView('automations')}
            onMyPrsCountChange={setMyPrsCount}
          />
        ) : homeView === 'ai' ? (
          <AiHubBoard
            onOpenMyPrs={() => switchHomeView('prs', { prsSub: 'mine' })}
            onOpenToReview={() => switchHomeView('prs', { prsSub: 'reviews' })}
            onOpenCodeReview={(prUrl) => {
              if (prUrl) pickForReview(prUrl);
              else switchHomeView('review', { reviewSub: 'new' });
            }}
            onOpenAutomations={() => switchHomeView('automations')}
          />
        ) : homeView === 'terminals' ? (
          <AiTerminalsBoard
            focusSessionId={focusTerminalId}
            onFocusHandled={() => setFocusTerminalId(null)}
            onActiveCountChange={setActiveTerminalsCount}
          />
        ) : homeView === 'prs' ? (
          <div className="review-mode-wrap prs-hub-wrap">
            <div className="review-subnav-wrap">
              <div className="review-subnav" role="tablist" aria-label={t.prsNav}>
                <button
                  type="button"
                  role="tab"
                  aria-selected={prsSub === 'mine'}
                  className={`review-sub-btn ${prsSub === 'mine' ? 'on' : ''}`}
                  onClick={() => selectPrsSub('mine')}
                >
                  {isHacker ? '[PR] ' : '📋 '}
                  {t.myPrsNav}
                  {myPrsCount !== null && <span className="nav-prs-badge subtle">{myPrsCount}</span>}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={prsSub === 'reviews'}
                  className={`review-sub-btn ${prsSub === 'reviews' ? 'on' : ''}`}
                  onClick={() => selectPrsSub('reviews')}
                >
                  {isHacker ? '[RV] ' : '👀 '}
                  {t.reviewRadarNav}
                  {reviewAttentionCount !== null && (
                    <span className={`nav-prs-badge ${reviewAttentionCount > 0 ? 'urgent' : 'subtle'}`}>
                      {reviewAttentionCount}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={prsSub === 'both'}
                  className={`review-sub-btn ${prsSub === 'both' ? 'on' : ''}`}
                  onClick={() => selectPrsSub('both')}
                >
                  {isHacker ? '[ALL] ' : '⚡ '}
                  {t.prsBothSub}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={prsSub === 'watch'}
                  className={`review-sub-btn ${prsSub === 'watch' ? 'on' : ''}`}
                  onClick={() => selectPrsSub('watch')}
                >
                  {isHacker ? '[WATCH] ' : '👁️ '}
                  {t.prsWatchSub}
                  {watchedCount !== null && watchedCount > 0 && (
                    <span className="nav-prs-badge subtle">{watchedCount}</span>
                  )}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={prsSub === 'cli'}
                  className={`review-sub-btn ${prsSub === 'cli' ? 'on' : ''}`}
                  onClick={() => selectPrsSub('cli')}
                >
                  {isHacker ? '[GH] ' : <GitHubIcon size={14} />}
                  {' '}GitHub CLI
                  {ghStatus && (
                    <span
                      className={`jira-setup-dot ${ghStatus.installed && ghStatus.authenticated ? 'ok' : 'warn'}`}
                    />
                  )}
                </button>
              </div>
            </div>

            {prsSub !== 'cli' && (
              <GitHubCliGuide
                compact
                status={ghStatus}
                checking={ghChecking}
                onRecheck={recheckGhStatus}
                onOpenFullGuide={() => selectPrsSub('cli')}
              />
            )}

            {prsSub === 'cli' ? (
              <GitHubCliGuide
                status={ghStatus}
                checking={ghChecking}
                onRecheck={recheckGhStatus}
                onGoToPrs={() => selectPrsSub('mine')}
              />
            ) : prsSub === 'mine' ? (
              <MyPrsBoard
                focused
                onToggleFocus={() => switchHomeView('panel')}
                onCountChange={setMyPrsCount}
                onPickForReview={pickForReview}
                reviewAttentionCount={reviewAttentionCount}
                onSwitchToReviews={() => selectPrsSub('reviews')}
                onOpenTerminalSession={(sid) => {
                  setFocusTerminalId(sid);
                  switchHomeView('terminals');
                }}
              />
            ) : prsSub === 'reviews' ? (
              <ReviewRadarBoard
                focused
                sessions={sessions}
                myPrsCount={myPrsCount}
                onSummaryChange={setReviewSummary}
                onPickForReview={pickForReview}
                onOpenSession={onOpen}
                onSwitchToMyPrs={() => selectPrsSub('mine')}
              />
            ) : prsSub === 'watch' ? (
              <WatchedPrsBoard onPickForReview={pickForReview} onCountChange={setWatchedCount} />
            ) : (
              <div className="prs-both-stack">
                <ReviewRadarBoard
                  focused
                  sessions={sessions}
                  myPrsCount={myPrsCount}
                  onSummaryChange={setReviewSummary}
                  onPickForReview={pickForReview}
                  onOpenSession={onOpen}
                />
                <MyPrsBoard
                  focused
                  onToggleFocus={() => switchHomeView('panel')}
                  onCountChange={setMyPrsCount}
                  onPickForReview={pickForReview}
                  reviewAttentionCount={reviewAttentionCount}
                  onOpenTerminalSession={(sid) => {
                    setFocusTerminalId(sid);
                    switchHomeView('terminals');
                  }}
                />
              </div>
            )}
          </div>
        ) : homeView === 'jira' ? (
          <JiraBoard onOpenCountChange={setJiraCount} />
        ) : homeView === 'automations' ? (
          <AutomationsBoard />
        ) : (
          <div className="review-mode-wrap">
            <GitHubCliGuide
              compact
              status={ghStatus}
              checking={ghChecking}
              onRecheck={recheckGhStatus}
            />
            {sessions.length > 0 && (
              <div className="review-subnav-wrap">
                <div className="review-subnav" role="tablist" aria-label={t.codeReviewNav}>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={reviewSub === 'new'}
                    className={`review-sub-btn ${reviewSub === 'new' ? 'on' : ''}`}
                    onClick={() => setReviewSub('new')}
                  >
                    {isHacker ? '>_ ' : '✨ '}
                    {t.codeReviewNewSub}
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={reviewSub === 'recent'}
                    className={`review-sub-btn ${reviewSub === 'recent' ? 'on' : ''}`}
                    onClick={() => setReviewSub('recent')}
                  >
                    {isHacker ? '[LOG] ' : '🍿 '}
                    {t.continueWatching}
                    <span className="nav-prs-badge subtle">{sessions.length}</span>
                  </button>
                </div>
              </div>
            )}

            {reviewSub === 'recent' && sessions.length > 0 ? (
              <Stories sessions={sessions} focused />
            ) : (
              <main className="hero">
            <section className="hero-left">
              <div className="eyebrow">
                <span className="live-dot" /> {IS_DEMO ? t.demoBanner : t.eyebrow}
              </div>

              <h1 className="brand">
                <span className="brand-dopa">dopamine</span>
                <span className="brand-dot">.</span>
                <span className="brand-review">review</span>
                <span className="caret" />
              </h1>

              <p className="tagline">
                {t.taglinePrefix} <RotatingWord />
              </p>
              <p className="sub">
                {t.subIntro} <b className="t-ok">{t.subTap}</b> {t.subOr} <b className="t-bad">✗</b>. {t.subTail}
              </p>

              <form className="launch" onSubmit={goToSetup}>
                <div className={`launch-box ${parsed ? 'valid' : ''}`}>
                  <PrIcon size={18} className="launch-icon" />
                  <input
                    ref={urlInputRef}
                    autoFocus
                    aria-label={t.prUrlLabel}
                    placeholder="https://github.com/owner/repo/pull/123"
                    value={url}
                    onChange={(e) => setUrl(e.target.value)}
                  />
                  {parsed && (
                    <span className="parsed-pill" key={parsed.repo + parsed.number}>
                      <CheckIcon size={12} /> {parsed.repo} <b>#{parsed.number}</b>
                    </span>
                  )}
                </div>

                <div className="launch-row">
                  <button
                    type="button"
                    className={`chip ${intro ? 'on' : ''}`}
                    onClick={() => setIntro((v) => !v)}
                    aria-pressed={intro}
                    title={t.introReelsTitle}
                  >
                    🎬 {intro ? t.introReelsOn : t.introReelsOff}
                  </button>
                  <button type="button" className={`chip ${skipTests ? 'on' : ''}`} onClick={() => setSkipTests((v) => !v)} aria-pressed={skipTests}>
                    🧪 {skipTests ? t.skipTestsOn : t.skipTestsOff}
                  </button>
                  <button className="cta" disabled={!parsed}>
                    {IS_DEMO ? t.tryDemoCta : t.continueToAi} <ArrowRight />
                  </button>
                </div>
              </form>
              {err && <div className="launch-error">😬 {err}</div>}

              {urgentReviewPrs.length > 0 && (
                <div className="rr-quick-strip">
                  <div className="rr-quick-head">
                    <span>
                      {isHacker ? '[RV] ' : '🔥 '}
                      {t.rrQuickHeading} ({reviewAttentionCount})
                    </span>
                    <button type="button" className="ghost rr-quick-all" onClick={() => switchHomeView('prs', { prsSub: 'reviews' })}>
                      {t.rrQuickSeeAll} →
                    </button>
                  </div>
                  <div className="rr-quick-list">
                    {urgentReviewPrs.map((pr) => {
                      const activeSess = sessionByUrl.get(pr.url.trim().replace(/\/+$/, '').toLowerCase());
                      const icon =
                        pr.radarStatus === 're_review_needed' ? '🔥' : pr.radarStatus === 'reply_needed' ? '💬' : '👀';
                      return (
                        <button
                          key={pr.id}
                          type="button"
                          className={`rr-quick-item ${url.trim() === pr.url ? 'selected' : ''}`}
                          onClick={() => {
                            if (activeSess) {
                              onOpen(activeSess.id);
                            } else {
                              setUrl(pr.url);
                              setErr('');
                              setModelGroup('ALL');
                              setStep('setup');
                            }
                          }}
                        >
                          <span className="rr-quick-icon" aria-hidden>
                            {activeSess ? '🍿' : icon}
                          </span>
                          <span className="rr-quick-main">
                            <span className="rr-quick-top">
                              <b>{pr.repoName}</b>#{pr.number} · <span className="muted">@{pr.author.login}</span>
                            </span>
                            <span className="rr-quick-title">{pr.title}</span>
                          </span>
                          <span className="rr-quick-reason">{activeSess ? t.rrResumeBtn : t.rrReason(pr.radarReason)}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <ul className="features">
                {t.features.map(([e, text], i) => (
                  <li key={text} style={{ animationDelay: `${0.15 * i}s` }}>
                    <span>{e}</span> {text}
                  </li>
                ))}
              </ul>
            </section>

            <section className="hero-right">
              <MacBookReviewMock compact />
            </section>
              </main>
            )}
          </div>
        )
      ) : step === 'setup' ? (
        <main className="setup-stage">
          <form className="setup-shell" onSubmit={goToTone}>
            <div className="setup-topbar">
              <button type="button" className="ghost" onClick={() => setStep('url')} disabled={busy}>
                ← {t.setupBack}
              </button>
              {parsed && (
                <span className="parsed-pill">
                  <PrIcon size={12} /> {parsed.repo} <b>#{parsed.number}</b>
                </span>
              )}
            </div>

            <div className="setup-head">
              <h2>{t.setupTitle}</h2>
              <p className="muted">{t.setupSubtitle}</p>
            </div>

            {hadPreviousChoice && provider === initialProvider && model === initialModel && (
              <div className="remembered-banner">
                <ProviderIcon provider={provider} size={18} />
                <span>
                  <b>{t.setupLastUsed(activeProvider.label, selectedModelOpt?.label ?? t.setupDefaultDesc)}</b>
                  <span className="muted"> · {t.setupEnterHint}</span>
                </span>
              </div>
            )}

            {/* 2 duże karty dostawców AI obok siebie z dużymi logami */}
            <div className="provider-cards" role="radiogroup" aria-label={t.aiProviderLabel}>
              {providers.map((p) => {
                const unavailable = !p.available && engine !== 'fake' && !IS_DEMO;
                const selected = provider === p.id;
                const desc = p.id === 'agy' ? t.setupProviderAgyDesc : t.setupProviderClaudeDesc;
                return (
                  <button
                    key={p.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    disabled={unavailable || busy}
                    className={`provider-card ${p.id} ${selected ? 'selected' : ''}`}
                    onClick={() => selectProvider(p.id)}
                  >
                    <div className="provider-emblem">
                      <ProviderIcon provider={p.id} size={48} />
                    </div>
                    <div className="provider-info">
                      <div className="provider-title-row">
                        <span className="provider-name">{p.label}</span>
                        {selected && (
                          <span className="provider-check">
                            <CheckIcon size={12} />
                          </span>
                        )}
                        {unavailable && <span className="badge warn">{t.setupNotInstalled}</span>}
                      </div>
                      <span className="provider-desc">{desc}</span>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Wygodny wizualny wybór modelu w ramach wybranego dostawcy na tej samej stronie */}
            <section className="model-picker">
              <div className="model-picker-head">
                <h3>{t.setupModelHeading(activeProvider.label)}</h3>
                {groups.length > 1 && (
                  <div className="model-filter-row" role="tablist">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={modelGroup === 'ALL'}
                      className={`chip ${modelGroup === 'ALL' ? 'on' : ''}`}
                      onClick={() => setModelGroup('ALL')}
                    >
                      {t.setupAllModels}
                    </button>
                    {groups.map((g) => (
                      <button
                        key={g}
                        type="button"
                        role="tab"
                        aria-selected={modelGroup === g}
                        className={`chip ${modelGroup === g ? 'on' : ''}`}
                        onClick={() => setModelGroup(g)}
                      >
                        {g}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="model-grid" role="radiogroup" aria-label={t.modelLabel(activeProvider.label)}>
                {visibleModels.map((m) => {
                  const selected = model === m.id;
                  return (
                    <button
                      key={m.id || 'default'}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      disabled={busy}
                      className={`model-tile ${selected ? 'selected' : ''}`}
                      onClick={() => selectModel(m.id)}
                    >
                      <span className="model-tile-top">
                        <span className="model-tile-emoji">{m.emoji ?? '✨'}</span>
                        <span className="model-tile-label">{m.label}</span>
                        {selected && (
                          <span className="model-tile-check">
                            <CheckIcon size={12} />
                          </span>
                        )}
                      </span>
                      <span className="model-tile-id">{m.id || t.setupDefaultDesc}</span>
                    </button>
                  );
                })}
              </div>
            </section>

            {err && <div className="launch-error">😬 {err}</div>}

            <div className="setup-footer">
              <div className="setup-summary-pill">
                <ProviderIcon provider={provider} size={16} />
                <b>{activeProvider.label}</b>
                <span className="muted">·</span>
                <span>{selectedModelOpt?.label ?? t.setupDefaultDesc}</span>
              </div>
              <button ref={setupNextRef} type="submit" className="cta" disabled={!parsed}>
                {t.continueToTone} <ArrowRight />
              </button>
            </div>
          </form>
        </main>
      ) : (
        <main className="setup-stage">
          <form className="setup-shell" onSubmit={launch}>
            <div className="setup-topbar">
              <button type="button" className="ghost" onClick={() => setStep('setup')} disabled={busy}>
                ← {t.toneBack}
              </button>
              <div className="setup-topbar-pills">
                <span className="setup-summary-pill compact">
                  <ProviderIcon provider={provider} size={14} />
                  <b>{activeProvider.label}</b>
                  <span className="muted">·</span>
                  <span>{selectedModelOpt?.label ?? t.setupDefaultDesc}</span>
                </span>
                {parsed && (
                  <span className="parsed-pill">
                    <PrIcon size={12} /> {parsed.repo} <b>#{parsed.number}</b>
                  </span>
                )}
              </div>
            </div>

            <div className="setup-head">
              <h2>{t.toneTitle}</h2>
              <p className="muted">{t.toneSubtitle}</p>
            </div>

            {hadPreviousChoice && tone === initialTone && (
              <div className="remembered-banner">
                <span>{tone === 'sarcastic' ? '🌶️' : '👔'}</span>
                <span>
                  <b>{t.toneRemembered(tone === 'sarcastic' ? t.sarcasticName : t.corporateName)}</b>
                  <span className="muted"> · {t.setupEnterHint}</span>
                </span>
              </div>
            )}

            {/* 2 duże karty obok siebie: po lewej Corporate Mode, po prawej Sarcastic Mode */}
            <div className="tone-cards" role="radiogroup" aria-label={t.toneTitle}>
              <button
                type="button"
                role="radio"
                aria-checked={tone === 'corporate'}
                disabled={busy}
                className={`tone-card corporate ${tone === 'corporate' ? 'selected' : ''}`}
                onClick={() => selectTone('corporate')}
              >
                <div className="tone-art-wrap">
                  <CorporateArt className="tone-art" />
                </div>
                <div className="tone-card-body">
                  <div className="provider-title-row">
                    <span className="provider-name">{t.corporateName}</span>
                    {tone === 'corporate' && (
                      <span className="provider-check">
                        <CheckIcon size={12} />
                      </span>
                    )}
                  </div>
                  <span className="tone-tag">{t.corporateTag}</span>
                  <p className="tone-desc">{t.corporateDesc}</p>
                  <blockquote className="tone-sample">{t.corporateSample}</blockquote>
                </div>
              </button>

              <button
                type="button"
                role="radio"
                aria-checked={tone === 'sarcastic'}
                disabled={busy}
                className={`tone-card sarcastic ${tone === 'sarcastic' ? 'selected' : ''}`}
                onClick={() => selectTone('sarcastic')}
              >
                <div className="tone-art-wrap">
                  <SarcasticArt className="tone-art" />
                </div>
                <div className="tone-card-body">
                  <div className="provider-title-row">
                    <span className="provider-name">{t.sarcasticName}</span>
                    {tone === 'sarcastic' && (
                      <span className="provider-check">
                        <CheckIcon size={12} />
                      </span>
                    )}
                  </div>
                  <span className="tone-tag spicy">{t.sarcasticTag}</span>
                  <p className="tone-desc">{t.sarcasticDesc}</p>
                  <blockquote className="tone-sample">{t.sarcasticSample}</blockquote>
                </div>
              </button>
            </div>

            {err && <div className="launch-error">😬 {err}</div>}

            <div className="setup-footer">
              <div className="setup-summary-pill">
                <span>{tone === 'sarcastic' ? '🌶️' : '👔'}</span>
                <b>{tone === 'sarcastic' ? t.sarcasticName : t.corporateName}</b>
              </div>
              <button ref={startBtnRef} type="submit" className="cta" disabled={busy || !parsed}>
                {busy ? (
                  <>
                    {t.summoningReels}
                    <span className="dots" />
                  </>
                ) : (
                  <>
                    {t.startFeed} <ArrowRight />
                  </>
                )}
              </button>
            </div>
          </form>
        </main>
      )}
    </div>
  );
}

function RotatingWord() {
  const { t } = useLang();
  const { isZen } = useVibe();
  const [i, setI] = useState(0);
  useEffect(() => {
    if (isZen) return;
    const timer = setInterval(() => setI((x) => (x + 1) % t.words.length), 2200);
    return () => clearInterval(timer);
  }, [t.words.length, isZen]);
  if (isZen) {
    return (
      <span className="rotator rotator-static">
        <span className="rotator-word">{t.words[0]}</span>
      </span>
    );
  }
  return (
    <span className="rotator">
      <span key={`${t.words[0]}-${i}`} className="rotator-word">
        {t.words[i % t.words.length]}
      </span>
    </span>
  );
}

function Floaters() {
  const { isHacker, isZen } = useVibe();
  const items = useMemo(
    () =>
      isZen
        ? []
        : Array.from({ length: isHacker ? 24 : 16 }, (_, i) => ({
            e: isHacker ? HACKER_FLOATERS[i % HACKER_FLOATERS.length] : FLOATERS[i % FLOATERS.length],
            left: (i * 37 + (isHacker ? 7 : 0)) % 96,
            delay: (i * 1.4) % 14,
            dur: isHacker ? 10 + ((i * 3) % 9) : 14 + ((i * 5) % 10),
            size: isHacker ? 12 + ((i * 3) % 7) : 16 + ((i * 7) % 18),
          })),
    [isHacker, isZen],
  );
  if (isZen) return null;
  return (
    <div className={`floaters ${isHacker ? 'hacker-rain' : ''}`} aria-hidden>
      {items.map((f, i) => (
        <span key={`${isHacker ? 'h' : 'd'}-${i}`} style={{ left: `${f.left}%`, animationDelay: `${f.delay}s`, animationDuration: `${f.dur}s`, fontSize: f.size }}>
          {f.e}
        </span>
      ))}
    </div>
  );
}

/** Ostatnie sesje jako „stories": pierścień = ile kodu już sprawdzone. */
function Stories({ sessions, focused = false }: { sessions: SessionSummary[]; focused?: boolean }) {
  const { t } = useLang();
  return (
    <section id="recent" className={`stories ${focused ? 'focused' : ''}`}>
      <h2>🍿 {t.continueWatching}</h2>
      <div className="story-row">
        {sessions.map((s) => {
          const pct = Math.round(s.reviewed * 100);
          const m = s.title.match(/^([^/]+)\/(\S+?)#(\d+)\s+(.*)$/);
          const repo = m ? m[2] : '';
          const num = m ? m[3] : '';
          const title = m ? m[4] : s.title;
          return (
            <a key={s.id} className="story" href={`#/s/${s.id}`} title={s.title}>
              <span className={`story-ring ${pct >= 100 ? 'done' : ''}`} style={{ ['--pct' as string]: `${pct}%` }}>
                <span className="story-inner">
                  <span className="story-num">#{num.slice(-4) || '?'}</span>
                  <span className="story-pct">{pct >= 100 ? '🏆' : `${pct}%`}</span>
                </span>
              </span>
              <span className="story-repo">{repo}</span>
              <span className="story-title">{title}</span>
              <span className="story-meta">{t.round(s.currentRound)}</span>
            </a>
          );
        })}
      </div>
    </section>
  );
}
