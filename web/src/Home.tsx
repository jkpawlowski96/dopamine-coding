import { useEffect, useMemo, useState } from 'react';
import type { SessionSummary } from '@dr/shared';
import { api } from './api';
import { ArrowRight, CheckIcon, Logo, PrIcon } from './icons';
import { burst, centerOf, toast } from './fx';
import { ThemeToggle } from './theme';
import './home.css';

const WORDS = ['TikTok 📱', 'Reels 🎬', 'Stories ✨', 'your feed 🔥', 'Shorts ⚡'];
const MODELS = [
  { id: '', label: 'Default', emoji: '✨' },
  { id: 'claude-haiku-5-5', label: 'Haiku', emoji: '⚡' },
  { id: 'claude-sonnet-5-5', label: 'Sonnet', emoji: '🎯' },
  { id: 'claude-opus-5-5', label: 'Opus', emoji: '🧠' },
];
const FEATURES = [
  ['🎯', '100% of changed lines, guaranteed'],
  ['↷', 'Skip = a fresh AI take'],
  ['🔗', 'Arrows between the exact lines'],
  ['🤖', 'Your local Claude'],
  ['🔒', 'Nothing hosted, runs on your machine'],
];
const FLOATERS = ['🚀', '🔥', '✅', '💡', '🐛', '👀', '⚡', '🧠', '✨', '🎯', '💜', '🍿'];

function parsePr(url: string) {
  const m = url.trim().match(/github\.com\/([^/\s]+)\/([^/\s]+)\/pull\/(\d+)/);
  return m ? { repo: `${m[1]}/${m[2]}`, number: m[3] } : null;
}

export function Home({ onOpen }: { onOpen: (id: string) => void }) {
  const [url, setUrl] = useState('');
  const [skipTests, setSkipTests] = useState(true);
  const [intro, setIntro] = useState(true);
  const [model, setModel] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [sessions, setSessions] = useState<SessionSummary[]>([]);
  const [engine, setEngine] = useState('');
  const [resetOpen, setResetOpen] = useState(false);
  const [wipeCache, setWipeCache] = useState(false);
  const [resetting, setResetting] = useState(false);
  const parsed = parsePr(url);

  useEffect(() => {
    api.list().then(setSessions).catch(() => undefined);
    api.health().then((h) => setEngine(h.engine)).catch(() => undefined);
  }, []);

  const resetAll = async (e: React.MouseEvent) => {
    const p = centerOf(e.currentTarget);
    setResetting(true);
    try {
      const r = await api.resetAll(wipeCache);
      if (p) burst(p.x, p.y, ['🧹', '✨', '🫧', '💨'], 16);
      toast(`🧹 Clean slate — ${r.sessions} session${r.sessions === 1 ? '' : 's'} removed${wipeCache ? ', repo cache cleared' : ''}`, 'ok');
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
      onOpen((await api.create(url, skipTests, model, intro)).id);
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
        {engine === 'fake' && (
          <span className="fake-pill" title="Server started with DR_ENGINE=fake — no AI. Restart with npm run dev.">
            ⚠ fake engine
          </span>
        )}
        {sessions.length > 0 && (
          <a className="nav-link" href="#recent">
            🍿 Continue watching
          </a>
        )}
        <div className="reset-wrap">
          <button className="ghost" onClick={() => setResetOpen((v) => !v)} aria-expanded={resetOpen}>
            🧹 Reset app data
          </button>
          {resetOpen && (
            <div className="danger-panel" role="dialog" aria-label="Reset app data">
              <h3>Reset app data</h3>
              <p>
                Deletes <b>all {sessions.length} session{sessions.length === 1 ? '' : 's'}</b>: reels, answers, comments and skips. This can't be undone.
              </p>
              <label className="check">
                <input type="checkbox" checked={wipeCache} onChange={(e) => setWipeCache(e.target.checked)} />
                Also delete cached repo clones (the next PR clones again)
              </label>
              <div className="danger-actions">
                <button onClick={() => setResetOpen(false)}>Cancel</button>
                <button className="bad danger" onClick={resetAll} disabled={resetting}>
                  {resetting ? 'Cleaning…' : '🧹 Delete everything'}
                </button>
              </div>
            </div>
          )}
        </div>
        <ThemeToggle />
      </nav>

      <main className="hero">
        <section className="hero-left">
          <div className="eyebrow">
            <span className="live-dot" /> AI code review · runs locally · built for flow
          </div>

          <h1 className="brand">
            <span className="brand-dopa">dopamine</span>
            <span className="brand-dot">.</span>
            <span className="brand-review">review</span>
            <span className="caret" />
          </h1>

          <p className="tagline">
            Review pull requests like you scroll <RotatingWord />
          </p>
          <p className="sub">
            Paste a PR and get a feed of bite-sized reels: context, the exact lines, arrows between them and the AI's suspicions.
            Tap <b className="t-ok">✓</b> or <b className="t-bad">✗</b>. Skip for a fresh take. Every changed line gets seen.
          </p>

          <form className="launch" onSubmit={start}>
            <div className={`launch-box ${parsed ? 'valid' : ''}`}>
              <PrIcon size={18} className="launch-icon" />
              <input
                autoFocus
                aria-label="Pull request URL"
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
                title="3–9 quick intro reels from the PR description while the code reels load"
              >
                🎬 {intro ? 'Intro reels' : 'No intro'}
              </button>
              <button type="button" className={`chip ${skipTests ? 'on' : ''}`} onClick={() => setSkipTests((v) => !v)} aria-pressed={skipTests}>
                🧪 {skipTests ? 'Skipping unit tests' : 'Including unit tests'}
              </button>
              <div className="chip-group" role="radiogroup" aria-label="Claude model">
                {MODELS.map((m) => (
                  <button
                    type="button"
                    key={m.id || 'default'}
                    role="radio"
                    aria-checked={model === m.id}
                    className={`chip ${model === m.id ? 'on' : ''}`}
                    onClick={() => setModel(m.id)}
                  >
                    {m.emoji} {m.label}
                  </button>
                ))}
              </div>
              <button className="cta" disabled={busy || !parsed}>
                {busy ? (
                  <>
                    Summoning reels<span className="dots" />
                  </>
                ) : (
                  <>
                    Start the feed <ArrowRight />
                  </>
                )}
              </button>
            </div>
          </form>
          {err && <div className="launch-error">😬 {err}</div>}

          <ul className="features">
            {FEATURES.map(([e, t], i) => (
              <li key={t} style={{ animationDelay: `${0.15 * i}s` }}>
                <span>{e}</span> {t}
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

function RotatingWord() {
  const [i, setI] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setI((x) => (x + 1) % WORDS.length), 2200);
    return () => clearInterval(t);
  }, []);
  return (
    <span className="rotator">
      <span key={i} className="rotator-word">
        {WORDS[i]}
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
  return (
    <section id="recent" className="stories">
      <h2>🍿 Continue watching</h2>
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
              <span className="story-meta">round {s.currentRound}</span>
            </a>
          );
        })}
      </div>
    </section>
  );
}
