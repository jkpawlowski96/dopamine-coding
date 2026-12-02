import { useEffect, useMemo, useState } from 'react';
import type { AiModelOption, AiProvider, AiProviderInfo, SessionSummary } from '@dr/shared';
import { api, DEMO_PR_URL, IS_DEMO } from './api';
import { ArrowRight, CheckIcon, Logo, PrIcon, ProviderIcon } from './icons';
import { burst, centerOf, toast } from './fx';
import { LangToggle, useLang } from './i18n';
import { ThemeToggle } from './theme';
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
      { id: 'gemini-4-neon-high', label: 'Gemini 4 Neon (High)', emoji: '🧠', group: 'Gemini 4 Neon' },
      { id: 'claude-sonnet-5-5-high', label: 'Claude Sonnet 5.5 (High)', emoji: '🧠', group: 'Claude (via Antigravity)' },
    ],
  },
];
const FLOATERS = ['🚀', '🔥', '✅', '💡', '🐛', '👀', '⚡', '🧠', '✨', '🎯', '💜', '🍿'];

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

function groupModels(models: AiModelOption[]): { defaultOpt?: AiModelOption; groups: [string, AiModelOption[]][] } {
  const defaultOpt = models.find((m) => m.id === '');
  const map = new Map<string, AiModelOption[]>();
  for (const m of models) {
    if (m.id === '') continue;
    const g = m.group ?? 'Models';
    const arr = map.get(g) ?? [];
    arr.push(m);
    map.set(g, arr);
  }
  return { defaultOpt, groups: [...map.entries()] };
}

function parsePr(url: string) {
  const m = url.trim().match(/github\.com\/([^/\s]+)\/([^/\s]+)\/pull\/(\d+)/);
  return m ? { repo: `${m[1]}/${m[2]}`, number: m[3] } : null;
}

export function Home({ onOpen }: { onOpen: (id: string) => void }) {
  const { lang, t } = useLang();
  const savedProvider = readSaved('dr.provider');
  const initialProvider: AiProvider = savedProvider === 'agy' || savedProvider === 'claude' ? savedProvider : 'claude';
  const [url, setUrl] = useState(IS_DEMO ? DEMO_PR_URL : '');
  const [skipTests, setSkipTests] = useState(true);
  const [intro, setIntro] = useState(true);
  const [providers, setProviders] = useState<AiProviderInfo[]>(FALLBACK_PROVIDERS);
  const [provider, setProvider] = useState<AiProvider>(initialProvider);
  const [modelsByProvider, setModelsByProvider] = useState<Record<AiProvider, string>>({
    claude: readSaved('dr.model.claude'),
    agy: readSaved('dr.model.agy'),
  });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [sessions, setSessions] = useState<SessionSummary[]>([]);
  const [engine, setEngine] = useState('');
  const [resetOpen, setResetOpen] = useState(false);
  const [wipeCache, setWipeCache] = useState(false);
  const [resetting, setResetting] = useState(false);
  const parsed = parsePr(url);

  const activeProvider = providers.find((p) => p.id === provider) ?? providers[0];
  const model = modelsByProvider[provider] ?? '';

  const selectProvider = (next: AiProvider) => {
    setProvider(next);
    writeSaved('dr.provider', next);
  };

  const selectModel = (next: string) => {
    setModelsByProvider((prev) => ({ ...prev, [provider]: next }));
    writeSaved(`dr.model.${provider}`, next);
  };

  useEffect(() => {
    api.list().then(setSessions).catch(() => undefined);
    api.health().then((h) => setEngine(h.engine)).catch(() => undefined);
    api
      .providers()
      .then((info) => {
        if (info.providers.length) setProviders(info.providers);
        setProvider((cur) => {
          const saved = readSaved('dr.provider');
          const preferred: AiProvider = saved === 'agy' || saved === 'claude' ? saved : info.defaultProvider;
          const found = info.providers.find((p) => p.id === preferred);
          if (found && (found.available || info.fakeMode)) return found.id;
          const fallback = info.providers.find((p) => p.available)?.id ?? info.defaultProvider ?? cur;
          return fallback;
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

  const resetAll = async (e: React.MouseEvent) => {
    const p = centerOf(e.currentTarget);
    setResetting(true);
    try {
      const r = await api.resetAll(wipeCache);
      if (p) burst(p.x, p.y, ['🧹', '✨', '🫧', '💨'], 16);
      toast(t.resetAppDone(r.sessions, wipeCache), 'ok');
      setSessions([]);
      setResetOpen(false);
      setWipeCache(false);
    } catch (ex) {
      toast(`😬 ${ex instanceof Error ? ex.message : String(ex)}`, 'warn');
    } finally {
      setResetting(false);
    }
  };

  const start = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!parsed) return;
    setBusy(true);
    setErr('');
    try {
      onOpen((await api.create(url, skipTests, provider, model, intro, lang)).id);
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : String(ex));
      setBusy(false);
    }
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
        <a className="nav-brand" href="#">
          <Logo size={30} />
          <span>
            dopamine<b>.review</b>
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
        {sessions.length > 0 && (
          <a className="nav-link" href="#recent">
            🍿 {t.continueWatching}
          </a>
        )}
        <div className="reset-wrap">
          <button className="ghost" onClick={() => setResetOpen((v) => !v)} aria-expanded={resetOpen}>
            🧹 {t.resetAppData}
          </button>
          {resetOpen && (
            <div className="danger-panel" role="dialog" aria-label={t.resetAppTitle}>
              <h3>{t.resetAppTitle}</h3>
              <p>{t.resetAppBody(sessions.length)}</p>
              <label className="check">
                <input type="checkbox" checked={wipeCache} onChange={(e) => setWipeCache(e.target.checked)} />
                {t.resetAppWipeCache}
              </label>
              <div className="danger-actions">
                <button onClick={() => setResetOpen(false)}>{t.cancel}</button>
                <button className="bad danger" onClick={resetAll} disabled={resetting}>
                  {resetting ? t.resetAppCleaning : `🧹 ${t.resetAppConfirm}`}
                </button>
              </div>
            </div>
          )}
        </div>
        <LangToggle />
        <ThemeToggle />
      </nav>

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

          <form className="launch" onSubmit={start}>
            <div className={`launch-box ${parsed ? 'valid' : ''}`}>
              <PrIcon size={18} className="launch-icon" />
              <input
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
              <div className="chip-group" role="radiogroup" aria-label={t.aiProviderLabel}>
                {providers.map((p) => {
                  const unavailable = !p.available && engine !== 'fake' && !IS_DEMO;
                  return (
                    <button
                      type="button"
                      key={p.id}
                      role="radio"
                      aria-checked={provider === p.id}
                      disabled={unavailable}
                      title={unavailable ? t.providerUnavailable(p.label) : t.providerTooltip(p.label)}
                      className={`chip ${provider === p.id ? 'on' : ''}`}
                      onClick={() => selectProvider(p.id)}
                    >
                      <ProviderIcon provider={p.id} size={14} /> {p.label}
                    </button>
                  );
                })}
              </div>

              {activeProvider.id !== 'agy' && activeProvider.models.length <= 5 ? (
                <div className="chip-group" role="radiogroup" aria-label={t.modelLabel(activeProvider.label)}>
                  {activeProvider.models.map((m) => (
                    <button
                      type="button"
                      key={m.id || 'default'}
                      role="radio"
                      aria-checked={model === m.id}
                      className={`chip ${model === m.id ? 'on' : ''}`}
                      onClick={() => selectModel(m.id)}
                    >
                      {m.emoji ? `${m.emoji} ` : ''}
                      {m.label}
                    </button>
                  ))}
                </div>
              ) : (
                <ModelSelect
                  providerLabel={activeProvider.label}
                  models={activeProvider.models}
                  value={model}
                  onChange={selectModel}
                />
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
              <button className="cta" disabled={busy || !parsed}>
                {busy ? (
                  <>
                    {t.summoningReels}
                    <span className="dots" />
                  </>
                ) : (
                  <>
                    {IS_DEMO ? t.tryDemoCta : t.startFeed} <ArrowRight />
                  </>
                )}
              </button>
            </div>
          </form>
          {err && <div className="launch-error">😬 {err}</div>}

          <ul className="features">
            {t.features.map(([e, text], i) => (
              <li key={text} style={{ animationDelay: `${0.15 * i}s` }}>
                <span>{e}</span> {text}
              </li>
            ))}
          </ul>
        </section>

        <section className="hero-right" aria-hidden>
          <PhoneMock />
        </section>
      </main>

      {sessions.length > 0 && <Stories sessions={sessions} />}
    </div>
  );
}

function ModelSelect({
  providerLabel,
  models,
  value,
  onChange,
}: {
  providerLabel: string;
  models: AiModelOption[];
  value: string;
  onChange: (id: string) => void;
}) {
  const { t } = useLang();
  const { defaultOpt, groups } = useMemo(() => groupModels(models), [models]);
  const selected = models.find((m) => m.id === value) ?? defaultOpt ?? models[0];
  return (
    <label className="chip-select-wrap" title={t.chooseModelTitle(providerLabel)}>
      <span className="chip-select-icon" aria-hidden>
        {selected?.emoji ?? '✨'}
      </span>
      <select
        className="chip-select"
        aria-label={t.modelLabel(providerLabel)}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        {defaultOpt && <option value="">{t.defaultModel(providerLabel)}</option>}
        {groups.map(([group, items]) => (
          <optgroup key={group} label={group}>
            {items.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
    </label>
  );
}

function RotatingWord() {
  const { t } = useLang();
  const [i, setI] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setI((x) => (x + 1) % t.words.length), 2200);
    return () => clearInterval(timer);
  }, [t.words.length]);
  return (
    <span className="rotator">
      <span key={`${t.words[0]}-${i}`} className="rotator-word">
        {t.words[i % t.words.length]}
      </span>
    </span>
  );
}

function Floaters() {
  const items = useMemo(
    () =>
      Array.from({ length: 16 }, (_, i) => ({
        e: FLOATERS[i % FLOATERS.length],
        left: (i * 37) % 100,
        delay: (i * 1.7) % 14,
        dur: 14 + ((i * 5) % 10),
        size: 16 + ((i * 7) % 18),
      })),
    [],
  );
  return (
    <div className="floaters" aria-hidden>
      {items.map((f, i) => (
        <span key={i} style={{ left: `${f.left}%`, animationDelay: `${f.delay}s`, animationDuration: `${f.dur}s`, fontSize: f.size }}>
          {f.e}
        </span>
      ))}
    </div>
  );
}

/** Telefon z przewijającym się w kółko feedem przykładowych rolek. */
function PhoneMock() {
  const reels = [
    {
      title: 'retry on 429',
      lines: [
        ['ctx', 'for attempt in range(3):'],
        ['del', '    resp = call()'],
        ['add', '    resp = call(timeout=5)'],
        ['add', '    if resp.status == 429:'],
        ['add', '        sleep(backoff(attempt))'],
      ],
      react: '🐛',
      sugg: ['No jitter on backoff', 'Timeout too short?'],
      tag: 'data flow',
      tone: 'data',
    },
    {
      title: 'new status reason',
      lines: [
        ['ctx', 'class Reason(str, Enum):'],
        ['ctx', '    REPLIED = "replied"'],
        ['add', '    NO_RESPONSE = "no_response"'],
        ['ctx', '    WAITING = "waiting"'],
      ],
      react: '✅',
      sugg: ['Callers miss the new value', 'Migration needed?'],
      tag: 'depends on',
      tone: 'depends',
    },
    {
      title: 'cache bypass',
      lines: [
        ['add', 'if force or expired(entry):'],
        ['add', '    return fetch_fresh(key)'],
        ['ctx', 'return entry.value'],
        ['del', '# TODO: expiry'],
      ],
      react: '🔥',
      sugg: ['Force skips the cache', 'Stale TODO removed'],
      tag: 'calls',
      tone: 'calls',
    },
  ];
  return (
    <div className="phone">
      <div className="phone-notch" />
      <div className="phone-screen">
        <div className="phone-track">
          {[...reels, reels[0]].map((r, i) => (
            <div className="mini-reel" key={i}>
              <div className="mini-head">
                <span className="mini-badge">fragment</span> {r.title}
              </div>
              <div className="mini-intro">
                <i>WHAT</i> one tight change <br />
                <i className="w">CHECK</i> the edge case
              </div>
              <div className="mini-code">
                {r.lines.map(([k, t], j) => (
                  <div key={j} className={`mini-line ${k}`}>
                    <span>{k === 'add' ? '+' : k === 'del' ? '-' : ' '}</span>
                    {t}
                  </div>
                ))}
              </div>
              <div className={`mini-link ${r.tone}`}>
                <svg viewBox="0 0 120 30" preserveAspectRatio="none">
                  <path d="M2,4 C60,4 60,26 116,26" />
                </svg>
                <em>{r.tag}</em>
              </div>
              <div className="mini-sugg">
                <div>What may be wrong?</div>
                <div className="on">☑ {r.sugg[0]}<b>major</b></div>
                <div>☐ {r.sugg[1]}</div>
              </div>
              <div className="mini-actions">
                <span className="mb bad">✗</span>
                <span className="mb ok">✓ OK</span>
                <span className="mb">↷</span>
              </div>
              <div className="mini-react">{r.react}</div>
            </div>
          ))}
        </div>
        <div className="phone-rail">
          <span>💜</span>
          <span>✅</span>
          <span>🐛</span>
          <span>↷</span>
        </div>
      </div>
    </div>
  );
}

/** Ostatnie sesje jako „stories": pierścień = ile kodu już sprawdzone. */
function Stories({ sessions }: { sessions: SessionSummary[] }) {
  const { t } = useLang();
  return (
    <section id="recent" className="stories">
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
