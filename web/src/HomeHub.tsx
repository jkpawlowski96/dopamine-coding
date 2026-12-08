import { useEffect, useState, type ReactNode } from 'react';
import { ArrowRight, GitHubIcon, LinkedInIcon, Logo } from './icons';
import { useLang } from './i18n';
import { useVibe } from './theme';

const REPO_URL = 'https://github.com/jkpawlowski96/dopamine-coding';
const AUTHOR_URL = 'https://github.com/jkpawlowski96';
const LINKEDIN_URL = 'https://www.linkedin.com/in/jakubp';
const HACKER_PILLAR_TAGS = ['01', '0x', '>_', '//'];
const HACKER_LOOP_TAGS = ['[01]', '[02]', '[03]'];
const HACKER_WORDS = ['010101_FLOW', 'ROOT_ACCESS', 'ZERO_LATENCY', 'LOCAL_SHELL', 'MATRIX_MODE'];

interface DummyRow {
  statusClass: string;
  statusIcon: string;
  statusKey: 'ready_to_merge' | 'conflicts' | 'ci_failing' | 'ci_running';
  repo: string;
  num: number;
  title: string;
  checksClass: string;
  checksText: string;
  urgent?: boolean;
}

const DUMMY_BOARD_ROWS: DummyRow[] = [
  {
    statusClass: 'st-ready_to_merge',
    statusIcon: '✅',
    statusKey: 'ready_to_merge',
    repo: 'acme/payments-api',
    num: 418,
    title: 'Idempotent Stripe webhook outbox queue',
    checksClass: 'ch-success',
    checksText: '✓ 12/12',
  },
  {
    statusClass: 'st-conflicts',
    statusIcon: '⚠️',
    statusKey: 'conflicts',
    repo: 'acme/web-checkout',
    num: 204,
    title: 'Upgrade Vite 6 & unify CSS tokens',
    checksClass: 'ch-success',
    checksText: '✓ 4/4',
    urgent: true,
  },
  {
    statusClass: 'st-ci_failing',
    statusIcon: '❌',
    statusKey: 'ci_failing',
    repo: 'acme/core-sdk',
    num: 89,
    title: 'Fix retry backoff jitter on 429 burst',
    checksClass: 'ch-failure',
    checksText: '✗ 7/8',
    urgent: true,
  },
  {
    statusClass: 'st-ci_running',
    statusIcon: '⏳',
    statusKey: 'ci_running',
    repo: 'acme/dopamine-coding',
    num: 12,
    title: 'Add candy icon & dopamine coding hub',
    checksClass: 'ch-pending',
    checksText: '⏳ 3/5',
  },
];

export interface HomeHubProps {
  myPrsCount: number | null;
  reviewAttentionCount: number | null;
  sessionsCount: number;
  phonePreview: ReactNode;
  onOpenPanel: () => void;
  onOpenReview: () => void;
  onOpenBoard: () => void;
  onOpenReviews: () => void;
  onOpenRecent: () => void;
}

export function HomeHub({
  myPrsCount,
  reviewAttentionCount,
  sessionsCount,
  phonePreview,
  onOpenPanel,
  onOpenReview,
  onOpenBoard,
  onOpenReviews,
  onOpenRecent,
}: HomeHubProps) {
  const { t } = useLang();
  const { isHacker } = useVibe();

  return (
    <main className="hub">
      {/* Ogólny hero: idea całego narzędzia Dopamine Coding */}
      <section className="hub-hero">
        <div className="eyebrow">
          <span className="live-dot" /> {isHacker ? '[010101] local_dev_cockpit :: root_flow_enabled' : t.hubEyebrow}
        </div>

        <h1 className="brand hub-brand">
          <Logo size={68} className="hub-candy" />
          <span className="brand-dopa">dopamine</span>
          <span className="brand-dot">.</span>
          <span className="brand-review">coding</span>
          <span className="caret" />
        </h1>

        <p className="tagline hub-tagline">
          {t.hubTaglinePrefix} <HubRotatingWord isHacker={isHacker} />
        </p>
        <p className="hub-sub">{t.hubSubtitle}</p>

        <div className="hub-cta-row">
          <button type="button" className="cta" onClick={onOpenPanel}>
            {isHacker ? '[SYS] ' : '🎛️ '}
            {t.hubCtaPanel} <ArrowRight />
          </button>
          <button type="button" className="hub-cta-secondary" onClick={onOpenReview}>
            {isHacker ? '>_ ' : '🎬 '}
            {t.hubCtaReview} <ArrowRight />
          </button>
          <button type="button" className="hub-cta-secondary" onClick={onOpenBoard}>
            {isHacker ? '[PR] ' : '📋 '}
            {t.hubCtaBoard}
            {myPrsCount !== null && <span className="nav-prs-badge">{myPrsCount}</span>}
            <ArrowRight />
          </button>
          <button type="button" className="hub-cta-secondary" onClick={onOpenReviews}>
            {isHacker ? '[RV] ' : '👀 '}
            {t.hubCtaReviewRadar}
            {reviewAttentionCount !== null && (
              <span className={`nav-prs-badge ${reviewAttentionCount > 0 ? 'urgent' : 'subtle'}`}>
                {reviewAttentionCount}
              </span>
            )}
            <ArrowRight />
          </button>
          <a className="hub-cta-repo" href={REPO_URL} target="_blank" rel="noopener noreferrer">
            <GitHubIcon size={15} />
            {t.hubGithubRepo} ↗
          </a>
          {sessionsCount > 0 && (
            <button type="button" className="ghost hub-cta-ghost" onClick={onOpenRecent}>
              {isHacker ? '[LOG] ' : '🍿 '}
              {t.continueWatching} ({sessionsCount})
            </button>
          )}
        </div>

        <div className="hub-pillars">
          {t.hubPillars.map(([emoji, title, desc], i) => (
            <div className="hub-pillar" key={title} style={{ animationDelay: `${0.08 * i}s` }}>
              {isHacker ? (
                <span className="hacker-tag" aria-hidden>
                  {HACKER_PILLAR_TAGS[i % HACKER_PILLAR_TAGS.length]}
                </span>
              ) : (
                <span className="hub-pillar-emoji" aria-hidden>
                  {emoji}
                </span>
              )}
              <div>
                <strong>{title}</strong>
                <p>{desc}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Przykłady działania (dummy podglądy) z bezpośrednimi odnośnikami do modułów */}
      <section className="hub-showcase">
        <div className="hub-section-head">
          <h2>{t.hubShowcaseHeading}</h2>
          <p className="muted">{t.hubShowcaseSub}</p>
        </div>

        <div className="hub-cards">
          {/* Karta 1: Code Review Reels */}
          <article className="hub-card review-card">
            <div className="hub-card-copy">
              <span className="hub-card-badge">{t.hubCardReviewBadge}</span>
              <h3>{t.hubCardReviewTitle}</h3>
              <p className="hub-card-desc">{t.hubCardReviewDesc}</p>
              <ul className="hub-card-list">
                {t.hubCardReviewPoints.map((pt) => (
                  <li key={pt}>
                    <span className="t-ok">✓</span> {pt}
                  </li>
                ))}
              </ul>
              <div className="hub-card-foot">
                <button type="button" className="cta" onClick={onOpenReview}>
                  🎬 {t.hubCardReviewCta} <ArrowRight />
                </button>
              </div>
            </div>

            <div className="hub-card-visual phone-stage" onClick={onOpenReview} role="button" tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && onOpenReview()}>
              <div className="hub-phone-scale">{phonePreview}</div>
            </div>
          </article>

          {/* Karta 2: My PRs Board + 1-click Terminal/AI Fix (zahardcodowane dummy) */}
          <article className="hub-card board-card">
            <div className="hub-card-copy">
              <span className="hub-card-badge board">{t.hubCardBoardBadge}</span>
              <h3>{t.hubCardBoardTitle}</h3>
              <p className="hub-card-desc">{t.hubCardBoardDesc}</p>
              <ul className="hub-card-list">
                {t.hubCardBoardPoints.map((pt) => (
                  <li key={pt}>
                    <span className="t-ok">✓</span> {pt}
                  </li>
                ))}
              </ul>
              <div className="hub-card-foot">
                <button type="button" className="cta" onClick={onOpenBoard}>
                  📋 {t.hubCardBoardCta} <ArrowRight />
                </button>
              </div>
            </div>

            <div className="hub-card-visual dummy-stage" onClick={onOpenBoard} role="button" tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && onOpenBoard()}>
              <div className="dummy-board" aria-hidden>
                <div className="dummy-board-bar">
                  <span className="dummy-dot r" />
                  <span className="dummy-dot y" />
                  <span className="dummy-dot g" />
                  <span className="dummy-bar-title">📋 {t.myPrsTitle} · @dev</span>
                  <span className="dummy-bar-pill">🟢 Open</span>
                  <span className="dummy-bar-pill">📦 4 repos</span>
                </div>

                <div className="dummy-rows">
                  {DUMMY_BOARD_ROWS.map((row) => (
                    <div className="dummy-row" key={row.repo + row.num}>
                      <span className={`board-pill ${row.statusClass}`}>
                        {row.statusIcon} {t.myPrsStatus[row.statusKey]}
                      </span>
                      <div className="dummy-row-main">
                        <span className="dummy-row-repo">
                          {row.repo} <b>#{row.num}</b>
                        </span>
                        <span className="dummy-row-title">{row.title}</span>
                      </div>
                      <span className={`checks-pill ${row.checksClass}`}>{row.checksText}</span>
                      <span className={`dummy-act ${row.urgent ? 'urgent' : ''}`}>
                        {row.urgent ? `🛠️ ${t.fixBtnUrgent}` : `⚡ ${t.fixBtnDefault}`}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="dummy-terminal">
                  <div className="dummy-term-head">
                    <span>⚡ {t.hubDummyTerminalHint}</span>
                    <div className="dummy-term-btns">
                      <span className="dummy-term-btn ai">{t.hubDummyRunAi}</span>
                      <span className="dummy-term-btn">{t.hubDummyOpenTerm}</span>
                    </div>
                  </div>
                  <code>
                    $ cd ~/workspace/web-checkout &amp;&amp; gh pr checkout 204 &amp;&amp; claude -- &apos;Resolve merge conflicts against main...&apos;
                  </code>
                </div>
              </div>
            </div>
          </article>
        </div>
      </section>

      {/* 3-krokowa pętla dopaminowa */}
      <section className="hub-loop">
        <h2>{t.hubLoopHeading}</h2>
        <div className="hub-loop-grid">
          {t.hubLoopSteps.map((s, idx) => (
            <button
              key={s.title}
              type="button"
              className="hub-loop-card"
              onClick={s.target === 'prs' ? onOpenBoard : onOpenReview}
            >
              {isHacker ? (
                <span className="hacker-tag" aria-hidden>
                  {HACKER_LOOP_TAGS[idx % HACKER_LOOP_TAGS.length]}
                </span>
              ) : (
                <span className="hub-loop-emoji" aria-hidden>
                  {s.emoji}
                </span>
              )}
              <strong>{s.title}</strong>
              <p>{s.desc}</p>
            </button>
          ))}
        </div>
      </section>

      {/* Stopka: autor + link do repozytorium */}
      <footer className="hub-footer">
        <div className="hub-footer-author">
          <img
            src="https://github.com/jkpawlowski96.png?size=96"
            alt="Jakub Pawłowski"
            className="hub-author-avatar"
          />
          <div className="hub-author-info">
            <div className="hub-author-line">
              <span>{isHacker ? t.hubFooterBuiltBy.replace('🍬', '010101') : t.hubFooterBuiltBy}</span>{' '}
              <a href={AUTHOR_URL} target="_blank" rel="noopener noreferrer" className="hub-author-name">
                Jakub Pawłowski
              </a>{' '}
              <span className="muted">(@jkpawlowski96)</span>
            </div>
            <p className="hub-author-bio">{t.hubFooterAbout}</p>
          </div>
        </div>

        <div className="hub-footer-links">
          <a className="hub-footer-btn" href={AUTHOR_URL} target="_blank" rel="noopener noreferrer">
            <GitHubIcon size={15} />
            {t.hubFooterProfile} ↗
          </a>
          <a className="hub-footer-btn" href={LINKEDIN_URL} target="_blank" rel="noopener noreferrer">
            <LinkedInIcon size={15} />
            LinkedIn ↗
          </a>
          <a className="hub-footer-btn primary" href={REPO_URL} target="_blank" rel="noopener noreferrer">
            <GitHubIcon size={15} />
            {t.hubFooterStarRepo} · dopamine-coding ↗
          </a>
        </div>
      </footer>
    </main>
  );
}

function HubRotatingWord({ isHacker }: { isHacker: boolean }) {
  const { t } = useLang();
  const list = isHacker ? HACKER_WORDS : t.hubWords;
  const [i, setI] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setI((x) => (x + 1) % list.length), 2200);
    return () => clearInterval(timer);
  }, [list.length]);
  return (
    <span className="rotator">
      <span key={`${list[0]}-${i}`} className="rotator-word">
        {list[i % list.length]}
      </span>
    </span>
  );
}
