import { useEffect, useState, type ReactNode } from 'react';
import { ArrowRight, GitHubIcon, LinkedInIcon, Logo } from './icons';
import { useLang } from './i18n';
import { useVibe } from './theme';

const REPO_URL = 'https://github.com/jkpawlowski96/dopamine-coding';
const AUTHOR_URL = 'https://github.com/jkpawlowski96';
const LINKEDIN_URL = 'https://www.linkedin.com/in/jakubp';
const HACKER_PILLAR_TAGS = ['01', '0x', '>_', '//'];
const HACKER_LOOP_TAGS = ['[01]', '[02]', '[03]', '[04]'];
const HACKER_WORDS = ['010101_FLOW', 'ROOT_ACCESS', 'VOICE_OPS', 'LOCAL_SHELL', 'MATRIX_MODE'];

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
  activeTerminalsCount?: number;
  sessionsCount: number;
  desktopPreview: ReactNode;
  onOpenPanel: () => void;
  onOpenAi: () => void;
  onOpenTerminals: () => void;
  onOpenAutomations: () => void;
  onOpenReview: () => void;
  onOpenBoard: () => void;
  onOpenReviews: () => void;
  onOpenRecent: () => void;
}

export function HomeHub({
  myPrsCount,
  reviewAttentionCount,
  activeTerminalsCount = 0,
  sessionsCount,
  desktopPreview,
  onOpenPanel,
  onOpenAi,
  onOpenTerminals,
  onOpenAutomations,
  onOpenReview,
  onOpenBoard,
  onOpenReviews,
  onOpenRecent,
}: HomeHubProps) {
  const { lang, t } = useLang();
  const { isHacker, isZen } = useVibe();

  const extra =
    lang === 'pl'
      ? {
          ctaAiVoice: 'AI & Głos',
          ctaTerminals: 'Terminals',
          ctaAuto: 'Automations',
          termBadge: 'Moduł 02 · Live AI Terminals & Local Shell',
          termTitle: 'Prawdziwe terminale Claude, Antigravity i Shell w siatce',
          termDesc:
            'Uruchamiaj wiele interaktywnych sesji claude, agy i lokalnego zsh/bash w przeglądarce przez prawdziwy POSIX PTY — działają w tle, pamiętają układ dzielonego ekranu i pokazują na żywo nazwę sesji, czas i koszt AI.',
          termPoints: [
            'Graficzny przełącznik siatki (1×1, 2×1, 1×2, 2×2, 3×1, 1×3), pełna szerokość okna i zamiana okien przeciąganiem',
            'Licznik czasu otwarcia (⏱), koszt sesji AI (💰) i automatyczna nazwa sesji z Claude Code / Antigravity',
            'Systemowy wybór katalogu (Finder / eksplorator), grupowanie wg typu lub repozytorium i 1-klik PR Fix',
          ],
          termCta: 'Otwórz AI Terminals',
          termBarTitle: '🖥️ AI Terminals · POSIX PTY · 2×1 Split',
          voiceBadge: 'Moduł 03 · Głos, AI Hub i Automatyzacje',
          voiceTitle: 'Alerty głosowe, AI Briefingi i watchery w tle',
          voiceDesc:
            'Przestań ręcznie odświeżać GitHuba. Watchery w tle pilnują Twoich PR-ów i kolejki zespołu, lokalne AI streszcza co się zmieniło i czyta alerty na głos — nawet przy zamkniętej przeglądarce na macOS.',
          voicePoints: [
            'Natywny głos macOS (say) lub Web Speech (Linux/macOS) po EN / PL / ES',
            '6 wbudowanych gongów (Airport PA, Bell, Sonar, Arcade…) + własny plik MP3/WAV',
            'AI Command Hub: głosowe briefingi PR, inspektor pojedynczego PR-a i własne cykliczne zadania AI',
          ],
          voiceCtaAuto: 'Otwórz Automations i Głos',
          voiceCtaAi: 'Otwórz AI Command Hub',
          voiceBarTitle: '🎙️ Voice Engine & AI Hub · LIVE',
          voiceSpeaking: 'Mówię przez macOS say · gong Airport PA',
          voiceQuote:
            '„Uwaga! PR #204 w web-checkout ma konflikt z main, a @marek-dev prosi o re-review na payments-api#418.”',
          voiceWatch1: 'My PRs Watcher · co 2 min',
          voiceWatch2: 'Review Radar + Teams · co 3 min',
          voiceBriefPill: '🎙️ Live PR Voice Briefing',
          voiceInspectPill: '🔍 Single PR AI Status',
          voiceTaskPill: '⏱️ Custom Scheduled AI Tasks',
          panelBadge: 'Moduł 05 · Panel, Vibe’y i Changelog',
          panelTitle: 'Jeden kokpit sterowania + 3 style wizualne i auto-aktualizacja',
          panelDesc:
            'Startuj dzień w Panelu z KPI na żywo i strumieniem zdarzeń. Przełączaj jednym kliknięciem styl Dopamine, 01 Hacker lub spokojny Zen (VS Code / GitHub bez ruchomych efektów tła), motyw Dark / Light oraz przeglądaj Changelog.',
          panelPoints: [
            'Panel sterowania: otwarte PR-y, kolejka do review, Watchlist i log zdarzeń SSE',
            '3 tryby wizualne (Dopamine, 01 Hacker, Zen VS Code/GitHub), Dark/Light i język EN / PL / ES',
            'Klikalna wersja w rogu: historia Changelogu + aktualizacja przez 1-klik skrypt, AI lub terminal',
          ],
          panelCta: 'Otwórz Command Panel',
          panelBarTitle: '🎛️ Command Dashboard (Panel)',
          panelKpi1: 'Moje PR-y',
          panelKpi2: 'Do review',
          panelKpi3: 'Obserwowane',
          panelKpi4: 'Alerty głosowe',
          panelEv1: '🔔 payments-api#418 · 12/12 CI przeszło — gotowe do merge',
          panelEv2: '🎙️ Voice Briefing · Przeczytano podsumowanie 3 pilnych PR-ów',
          panelEv3: '📜 Changelog · Synchronizacja z GitHub main (1-klik update)',
          radarCta: 'Otwórz Review Radar',
          boardPreviewPoint:
            'Dynamiczny podgląd PR w aplikacji: opis Markdown, Dyskusja (z tabelami i <details>), checki CI i pełny widok zmian w plikach z komentarzami inline',
        }
      : lang === 'es'
        ? {
            ctaAiVoice: 'IA y Voz',
            ctaTerminals: 'Terminals',
            ctaAuto: 'Automatizaciones',
            termBadge: 'Módulo 02 · AI Terminals y Shell Local',
            termTitle: 'Terminales reales de Claude, Antigravity y Shell en cuadrícula',
            termDesc:
              'Ejecuta sesiones interactivas reales de claude, agy y zsh/bash en el navegador con POSIX PTY — siguen vivas en segundo plano, recuerdan tu cuadrícula y muestran nombre de sesión, tiempo y coste IA en vivo.',
            termPoints: [
              'Selector gráfico de cuadrícula (1×1, 2×1, 1×2, 2×2, 3×1, 1×3), ancho completo y arrastrar para intercambiar',
              'Temporizador activo (⏱), coste de sesión IA (💰) y detección automática del nombre de sesión en Claude / Agy',
              'Selector nativo de carpetas, agrupación por tipo o repo y lanzamiento directo desde PR Fix',
            ],
            termCta: 'Abrir AI Terminals',
            termBarTitle: '🖥️ AI Terminals · POSIX PTY · 2×1 Split',
            voiceBadge: 'Módulo 03 · Voz, AI Hub y Automatizaciones',
            voiceTitle: 'Alertas por voz, Briefings IA y vigilantes en segundo plano',
            voiceDesc:
              'Deja de recargar GitHub a mano. Los watchers vigilan tus PRs y la cola del equipo, la IA local resume lo que cambió y lo anuncia en voz alta — incluso con el navegador cerrado en macOS.',
            voicePoints: [
              'Voz nativa de macOS (say) o Web Speech (Linux/macOS) en EN / PL / ES',
              '6 sonidos intro (Airport PA, Bell, Sonar, Arcade…) + subida de audio MP3/WAV propio',
              'AI Command Hub: briefings de voz en vivo, inspector de un PR y tareas IA programadas',
            ],
            voiceCtaAuto: 'Abrir Automatizaciones y Voz',
            voiceCtaAi: 'Abrir AI Command Hub',
            voiceBarTitle: '🎙️ Motor de Voz y AI Hub · EN VIVO',
            voiceSpeaking: 'Hablando por macOS say · tono Airport PA',
            voiceQuote:
              '«¡Aviso! PR #204 en web-checkout tiene conflicto con main y @marek-dev pidió tu re-review en payments-api#418.»',
            voiceWatch1: 'My PRs Watcher · cada 2 min',
            voiceWatch2: 'Review Radar + Teams · cada 3 min',
            voiceBriefPill: '🎙️ Briefing de Voz en Vivo',
            voiceInspectPill: '🔍 Inspector IA de PR',
            voiceTaskPill: '⏱️ Tareas IA Programadas',
            panelBadge: 'Módulo 05 · Panel, Estilos y Changelog',
            panelTitle: 'Cabina de mando unificada + 3 estilos visuales y auto-actualización',
            panelDesc:
              'Empieza el día en el Panel con KPIs en vivo y flujo de eventos. Cambia al instante entre Dopamine, 01 Hacker y el modo tranquilo Zen (VS Code / GitHub sin animaciones ambientales), Dark / Light y Changelog.',
            panelPoints: [
              'Panel de mando: PRs abiertos, cola de review, Watchlist y feed SSE en vivo',
              '3 estilos visuales (Dopamine, 01 Hacker, Zen VS Code/GitHub), Dark/Light e idiomas EN / PL / ES',
              'Versión clicable: historial de Changelog + actualización con Script 1-clic, IA o terminal',
            ],
            panelCta: 'Abrir Command Panel',
            panelBarTitle: '🎛️ Command Dashboard (Panel)',
            panelKpi1: 'Mis PRs',
            panelKpi2: 'Por revisar',
            panelKpi3: 'Observados',
            panelKpi4: 'Voz activa',
            panelEv1: '🔔 payments-api#418 · 12/12 CI verde — listo para merge',
            panelEv2: '🎙️ Voice Briefing · Resumen hablado de 3 PRs urgentes',
            panelEv3: '📜 Changelog · Sincronizado con GitHub main (update 1 clic)',
            radarCta: 'Abrir Review Radar',
            boardPreviewPoint:
              'Vista previa dinámica de PR dentro de la app: descripción Markdown, Discusión con HTML/tablas/<details>, checks CI y visor completo de diffs con comentarios inline',
          }
        : {
            ctaAiVoice: 'AI & Voice',
            ctaTerminals: 'Terminals',
            ctaAuto: 'Automations',
            termBadge: 'Module 02 · Live AI Terminals & Local Shell',
            termTitle: 'Real Claude Code, Antigravity & Local Shell in a Multi-Pane Grid',
            termDesc:
              'Run live interactive claude, agy, and zsh/bash sessions right inside the browser over real POSIX PTY + WebSockets — staying alive across tabs with persisted split grids, live uptime, AI cost, and auto-detected session names.',
            termPoints: [
              'Graphical multi-grid switcher (1×1, 2×1, 1×2, 2×2, 3×1, 1×3), full-width stage & drag-to-swap tiles',
              'Live uptime timer (⏱), real-time AI session cost (💰) & automatic Claude / Agy session names',
              'Native OS folder picker, sidebar grouping by Type or Repo, and 1-click launch from PR Fix',
            ],
            termCta: 'Open AI Terminals',
            termBarTitle: '🖥️ AI Terminals · POSIX PTY · 2×1 Split',
            voiceBadge: 'Module 03 · Voice Alerts, AI Hub & Automations',
            voiceTitle: 'Spoken Voice Alerts, AI Briefings & Background Watchers',
            voiceDesc:
              'Stop manually refreshing GitHub. Background watchers track your PRs and team review queues, local AI summarizes what actually changed, and announces updates aloud — even with the browser closed on macOS.',
            voicePoints: [
              'Native macOS voice (say) or Browser Web Speech (Linux & macOS) in EN / PL / ES',
              '6 built-in intro chimes (Airport PA, Bell, Sonar, Retro Arcade…) + custom MP3/WAV upload',
              'AI Command Hub: Live GitHub PR Voice Briefings, Single PR AI Status Inspector & Scheduled AI Tasks',
            ],
            voiceCtaAuto: 'Open Automations & Voice',
            voiceCtaAi: 'Open AI Command Hub',
            voiceBarTitle: '🎙️ Voice Engine & AI Hub · LIVE',
            voiceSpeaking: 'Speaking via macOS say · Airport PA chime',
            voiceQuote:
              '“Heads up! PR #204 in web-checkout has a merge conflict, and @marek-dev requested your re-review on payments-api#418.”',
            voiceWatch1: 'My PRs Watcher · every 2m',
            voiceWatch2: 'Review Radar + Teams · every 3m',
            voiceBriefPill: '🎙️ Live PR Voice Briefing',
            voiceInspectPill: '🔍 Single PR AI Inspector',
            voiceTaskPill: '⏱️ Custom Scheduled AI Tasks',
            panelBadge: 'Module 05 · Command Panel, 3 Visual Vibes & Changelog',
            panelTitle: 'Unified Mission Control + 3 Visual Vibes & Live Changelog',
            panelDesc:
              'Start every morning in Panel with live KPIs and a real-time event feed. Switch via the dropdown between Dopamine, 01 Hacker, and calm Zen (VS Code / GitHub with zero idle animations), Dark / Light themes, and built-in Changelog.',
            panelPoints: [
              'Command Panel: open PRs, review queue, PR Watchlist & live SSE event stream',
              '3 visual vibes (Dopamine, 01 Hacker, Zen VS Code/GitHub), Dark/Light & EN / PL / ES i18n',
              'Clickable version badge: release history + guided updates via 1-Click Script, AI, or Terminal',
            ],
            panelCta: 'Open Command Panel',
            panelBarTitle: '🎛️ Command Dashboard (Panel)',
            panelKpi1: 'Open PRs',
            panelKpi2: 'To Review',
            panelKpi3: 'Watched',
            panelKpi4: 'Voice Watch',
            panelEv1: '🔔 payments-api#418 · 12/12 CI passed — ready to merge',
            panelEv2: '🎙️ Voice Briefing · Spoken digest for 3 urgent PRs completed',
            panelEv3: '📜 Changelog · Synced with GitHub main (1-click self-update)',
            radarCta: 'Open Review Radar',
            boardPreviewPoint:
              'Built-in PR Preview window: click any PR for live Files Changed diffs with inline comments, Discussion (safe GitHub HTML, tables & <details>), CI Checks & 1-click Open on GitHub',
          };

  const loopSteps: { emoji: string; title: string; desc: string; target: 'panel' | 'auto' | 'prs' | 'terminals' | 'review' }[] =
    lang === 'pl'
      ? [
          {
            emoji: '🎙️',
            title: '1. Alerty głosowe i Panel',
            desc: 'Watchery w tle wykrywają konflikty, CI i prośby o review — AI od razu ogłasza je głosem z gongiem.',
            target: 'auto',
          },
          {
            emoji: '📋',
            title: '2. Boardy PR i Podgląd Diffów',
            desc: 'Moje PR-y, Review Radar (Teams) i Watchlist + klik w dowolny PR otwiera diffy z komentarzami inline.',
            target: 'prs',
          },
          {
            emoji: '🖥️',
            title: '3. Live AI Terminals (1 klik)',
            desc: 'Siatka prawdziwych terminali Claude / Agy / Shell w przeglądarce z kosztem AI, czasem i nazwami sesji.',
            target: 'terminals',
          },
          {
            emoji: '💻',
            title: '4. Desktopowe Code Review Reels',
            desc: 'Rolki 12×8, komentarze wieloliniowe z @wzmiankami, Report & Send z AI Prompt i wysyłka na GitHuba.',
            target: 'review',
          },
        ]
      : lang === 'es'
        ? [
            {
              emoji: '🎙️',
              title: '1. Alertas de Voz y Panel',
              desc: 'Watchers en segundo plano detectan conflictos, CI y peticiones de review — la IA los anuncia por voz.',
              target: 'auto',
            },
            {
              emoji: '📋',
              title: '2. Tableros PR y Vista de Diffs',
              desc: 'Mis PRs, Review Radar y Watchlist + haz clic en cualquier PR para ver diffs y comentarios inline.',
              target: 'prs',
            },
            {
              emoji: '🖥️',
              title: '3. AI Terminals en Vivo (1 clic)',
              desc: 'Cuadrícula de terminales reales Claude / Agy / Shell en el navegador con coste IA, tiempo y nombres.',
              target: 'terminals',
            },
            {
              emoji: '💻',
              title: '4. Code Review Reels de Escritorio',
              desc: 'Reels 12×8, comentarios multilínea con @menciones, Report & Send con IA y envío directo a GitHub.',
              target: 'review',
            },
          ]
        : [
            {
              emoji: '🎙️',
              title: '1. Voice Alerts & Mission Panel',
              desc: 'Background watchers catch conflicts, failing CI & team reviews — AI announces real changes aloud.',
              target: 'auto',
            },
            {
              emoji: '📋',
              title: '2. PR Boards & Live Diff Preview',
              desc: 'My PRs, Review Radar (Teams) & Watchlist — click any PR for live file diffs, inline comments & checks.',
              target: 'prs',
            },
            {
              emoji: '🖥️',
              title: '3. Live AI Terminals (1 Click)',
              desc: 'Multi-pane Claude, Antigravity & Shell workspace in your browser with live cost, uptime & session names.',
              target: 'terminals',
            },
            {
              emoji: '💻',
              title: '4. Desktop Code Review Reels',
              desc: '12×8 code reels, multi-line @mention comments, AI verdict reasoning & 1-click GitHub publishing.',
              target: 'review',
            },
          ];

  const handleLoopClick = (target: 'panel' | 'auto' | 'prs' | 'terminals' | 'review') => {
    if (target === 'panel') onOpenPanel();
    else if (target === 'auto') onOpenAutomations();
    else if (target === 'prs') onOpenBoard();
    else if (target === 'terminals') onOpenTerminals();
    else onOpenReview();
  };

  return (
    <main className="hub">
      {/* Ogólny hero: idea całego narzędzia Dopamine Coding */}
      <section className="hub-hero">
        <div className="hub-hero-emblem">
          <Logo size={96} animated={!isZen} className="hub-molecule-logo" />
          <h1 className="brand hub-brand hub-brand-stacked">
            <span className="hub-brand-main">DOPAMINE</span>
            <span className="hub-brand-code">&lt;CODING/&gt;</span>
          </h1>
        </div>

        <p className="tagline hub-tagline">
          {t.hubTaglinePrefix} <HubRotatingWord isHacker={isHacker} isZen={isZen} />
        </p>
        <p className="hub-sub">{t.hubSubtitle}</p>

        <div className="hub-cta-row">
          <button type="button" className="cta" onClick={onOpenPanel}>
            {isHacker ? '[SYS] ' : '🎛️ '}
            {t.hubCtaPanel} <ArrowRight />
          </button>
          <button type="button" className="hub-cta-secondary" onClick={onOpenTerminals}>
            {isHacker ? '[PTY] ' : '🖥️ '}
            {extra.ctaTerminals}
            {activeTerminalsCount > 0 && <span className="nav-prs-badge">{activeTerminalsCount}</span>}
            <ArrowRight />
          </button>
          <button type="button" className="hub-cta-secondary" onClick={onOpenAutomations}>
            {isHacker ? '[VOX] ' : '🎙️ '}
            {extra.ctaAiVoice} <ArrowRight />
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

      {/* Przykłady działania wszystkich głównych modułów kokpitu */}
      <section className="hub-showcase">
        <div className="hub-section-head">
          <h2>{t.hubShowcaseHeading}</h2>
          <p className="muted">{t.hubShowcaseSub}</p>
        </div>

        <div className="hub-cards">
          {/* Karta 1: Desktopowe Code Review Reels w ramce MacBooka Pro */}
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
                  💻 {t.hubCardReviewCta} <ArrowRight />
                </button>
              </div>
            </div>

            <div
              className="hub-card-visual macbook-stage"
              onClick={onOpenReview}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => e.key === 'Enter' && onOpenReview()}
            >
              {desktopPreview}
            </div>
          </article>

          {/* Karta 2: Live AI Terminals & Local Shell (POSIX PTY, Multi-Grid, Costs & Session Names) */}
          <article className="hub-card terminals-card">
            <div className="hub-card-copy">
              <span className="hub-card-badge terminals">{extra.termBadge}</span>
              <h3>{extra.termTitle}</h3>
              <p className="hub-card-desc">{extra.termDesc}</p>
              <ul className="hub-card-list">
                {extra.termPoints.map((pt) => (
                  <li key={pt}>
                    <span className="t-ok">✓</span> {pt}
                  </li>
                ))}
              </ul>
              <div className="hub-card-foot">
                <button type="button" className="cta" onClick={onOpenTerminals}>
                  🖥️ {extra.termCta} <ArrowRight />
                </button>
              </div>
            </div>

            <div
              className="hub-card-visual dummy-stage"
              onClick={onOpenTerminals}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => e.key === 'Enter' && onOpenTerminals()}
            >
              <div className="dummy-board dummy-terminals" aria-hidden>
                <div className="dummy-board-bar">
                  <span className="dummy-dot r" />
                  <span className="dummy-dot y" />
                  <span className="dummy-dot g" />
                  <span className="dummy-bar-title">{extra.termBarTitle}</span>
                  <span className="dummy-bar-pill live-pill">1×1 · 2×1 · 2×2 · 3×1</span>
                  <span className="dummy-bar-pill">⋮⋮ Drag Swap</span>
                </div>

                <div className="dummy-term-grid">
                  <div className="dummy-term-pane">
                    <div className="dummy-tp-head">
                      <span className="dummy-tp-name">✳ fix webhook retry</span>
                      <span className="dummy-tp-meta">⏱ 2:14 · 💰 ~$0.07</span>
                    </div>
                    <div className="dummy-tp-body">
                      <div><span className="t-ok">Claude Code</span> · ~/workspace/payments</div>
                      <div className="muted">&gt; /rename fix webhook retry</div>
                      <div><span className="t-ok">✓</span> Found PR #418 &amp; fixed webhook idempotency</div>
                    </div>
                  </div>
                  <div className="dummy-term-pane">
                    <div className="dummy-tp-head">
                      <span className="dummy-tp-name">✦ Inspect retry backoff</span>
                      <span className="dummy-tp-meta">⏱ 3:04 · 💰 $0.042</span>
                    </div>
                    <div className="dummy-tp-body">
                      <div><span className="t-acc">Antigravity CLI</span> · payments-api#418</div>
                      <div className="muted">agy ❯ npm test -- retry.test.ts</div>
                      <div><span className="t-ok">✓</span> 12/12 unit tests passed (0.8s)</div>
                    </div>
                  </div>
                </div>

                <div className="dummy-voice-pills">
                  <span className="dummy-ai-chip">💻 + Terminal / + Agy / + Claude</span>
                  <span className="dummy-ai-chip">📂 Native Folder Picker</span>
                  <span className="dummy-ai-chip">⊞ Type / 📁 Repo Group</span>
                </div>
              </div>
            </div>
          </article>

          {/* Karta 3: Alerty Głosowe, AI Command Hub i Automatyzacje */}
          <article className="hub-card voice-card">
            <div className="hub-card-copy">
              <span className="hub-card-badge voice">{extra.voiceBadge}</span>
              <h3>{extra.voiceTitle}</h3>
              <p className="hub-card-desc">{extra.voiceDesc}</p>
              <ul className="hub-card-list">
                {extra.voicePoints.map((pt) => (
                  <li key={pt}>
                    <span className="t-ok">✓</span> {pt}
                  </li>
                ))}
              </ul>
              <div className="hub-card-foot hub-card-foot-row">
                <button type="button" className="cta" onClick={onOpenAutomations}>
                  ⚡ {extra.voiceCtaAuto} <ArrowRight />
                </button>
                <button type="button" className="hub-cta-secondary" onClick={onOpenAi}>
                  🤖 {extra.voiceCtaAi}
                </button>
              </div>
            </div>

            <div
              className="hub-card-visual dummy-stage"
              onClick={onOpenAutomations}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => e.key === 'Enter' && onOpenAutomations()}
            >
              <div className="dummy-board dummy-voice" aria-hidden>
                <div className="dummy-board-bar">
                  <span className="dummy-dot r" />
                  <span className="dummy-dot y" />
                  <span className="dummy-dot g" />
                  <span className="dummy-bar-title">{extra.voiceBarTitle}</span>
                  <span className="dummy-bar-pill live-pill">● ON</span>
                  <span className="dummy-bar-pill">EN · PL · ES</span>
                </div>

                {/* Live Voice Alert card z animowaną falą dźwiękową */}
                <div className="dummy-voice-hero">
                  <div className="dummy-voice-top">
                    <div className="voice-wave" aria-hidden>
                      <span />
                      <span />
                      <span />
                      <span />
                      <span />
                      <span />
                    </div>
                    <div className="dummy-voice-meta">
                      <strong>{extra.voiceSpeaking}</strong>
                      <span className="muted">🔔 Airport PA · Bell · Sonar · Retro Arcade · Custom MP3</span>
                    </div>
                  </div>
                  <blockquote className="dummy-voice-quote">{extra.voiceQuote}</blockquote>
                </div>

                {/* Aktywne watchery i zadania AI */}
                <div className="dummy-voice-watchers">
                  <div className="dummy-watcher-row">
                    <span className="af-dot live" />
                    <b>{extra.voiceWatch1}</b>
                    <span className="dummy-bar-pill">🎙️ Voice + AI</span>
                  </div>
                  <div className="dummy-watcher-row">
                    <span className="af-dot live" />
                    <b>{extra.voiceWatch2}</b>
                    <span className="dummy-bar-pill">🔔 Chime + AI</span>
                  </div>
                </div>

                <div className="dummy-voice-pills">
                  <span className="dummy-ai-chip">{extra.voiceBriefPill}</span>
                  <span className="dummy-ai-chip">{extra.voiceInspectPill}</span>
                  <span className="dummy-ai-chip">{extra.voiceTaskPill}</span>
                </div>
              </div>
            </div>
          </article>

          {/* Karta 3: GitHub PR Boards (My PRs, Review Radar Teams, Watchlist + 1-Click Fix) */}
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
                <li>
                  <span className="t-ok">✓</span> {extra.boardPreviewPoint}
                </li>
              </ul>
              <div className="hub-card-foot hub-card-foot-row">
                <button type="button" className="cta" onClick={onOpenBoard}>
                  📋 {t.hubCardBoardCta} <ArrowRight />
                </button>
                <button type="button" className="hub-cta-secondary" onClick={onOpenReviews}>
                  👀 {extra.radarCta}
                </button>
              </div>
            </div>

            <div
              className="hub-card-visual dummy-stage"
              onClick={onOpenBoard}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => e.key === 'Enter' && onOpenBoard()}
            >
              <div className="dummy-board" aria-hidden>
                <div className="dummy-board-bar">
                  <span className="dummy-dot r" />
                  <span className="dummy-dot y" />
                  <span className="dummy-dot g" />
                  <span className="dummy-bar-title">📋 {t.myPrsTitle} · @dev</span>
                  <span className="dummy-bar-pill live-pill">📄 Live Diff + 💬 Inline</span>
                  <span className="dummy-bar-pill">👀 Teams Radar</span>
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

          {/* Karta 4: Command Panel, Dual Vibes & Live Changelog */}
          <article className="hub-card panel-card">
            <div className="hub-card-copy">
              <span className="hub-card-badge panel">{extra.panelBadge}</span>
              <h3>{extra.panelTitle}</h3>
              <p className="hub-card-desc">{extra.panelDesc}</p>
              <ul className="hub-card-list">
                {extra.panelPoints.map((pt) => (
                  <li key={pt}>
                    <span className="t-ok">✓</span> {pt}
                  </li>
                ))}
              </ul>
              <div className="hub-card-foot">
                <button type="button" className="cta" onClick={onOpenPanel}>
                  🎛️ {extra.panelCta} <ArrowRight />
                </button>
              </div>
            </div>

            <div
              className="hub-card-visual dummy-stage"
              onClick={onOpenPanel}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => e.key === 'Enter' && onOpenPanel()}
            >
              <div className="dummy-board dummy-panel" aria-hidden>
                <div className="dummy-board-bar">
                  <span className="dummy-dot r" />
                  <span className="dummy-dot y" />
                  <span className="dummy-dot g" />
                  <span className="dummy-bar-title">{extra.panelBarTitle}</span>
                  <span className="dummy-bar-pill">🍬 Dopamine | 01 Hacker</span>
                </div>

                <div className="dummy-panel-kpis">
                  <div className="dummy-panel-kpi">
                    <span>{extra.panelKpi1}</span>
                    <strong>5</strong>
                  </div>
                  <div className="dummy-panel-kpi warn">
                    <span>{extra.panelKpi2}</span>
                    <strong>3</strong>
                  </div>
                  <div className="dummy-panel-kpi">
                    <span>{extra.panelKpi3}</span>
                    <strong>2</strong>
                  </div>
                  <div className="dummy-panel-kpi ok">
                    <span>{extra.panelKpi4}</span>
                    <strong>LIVE</strong>
                  </div>
                </div>

                <div className="dummy-panel-feed">
                  <div className="dummy-panel-ev">{extra.panelEv1}</div>
                  <div className="dummy-panel-ev">{extra.panelEv2}</div>
                  <div className="dummy-panel-ev">{extra.panelEv3}</div>
                </div>
              </div>
            </div>
          </article>
        </div>
      </section>

      {/* 4-krokowa pętla dopaminowa obejmująca cały workflow */}
      <section className="hub-loop">
        <h2>{t.hubLoopHeading}</h2>
        <div className="hub-loop-grid four">
          {loopSteps.map((s, idx) => (
            <button
              key={s.title}
              type="button"
              className="hub-loop-card"
              onClick={() => handleLoopClick(s.target)}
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

function HubRotatingWord({ isHacker, isZen }: { isHacker: boolean; isZen: boolean }) {
  const { t } = useLang();
  const words = isHacker ? HACKER_WORDS : t.hubWords;
  const [i, setI] = useState(0);
  useEffect(() => {
    if (isZen) return;
    const timer = setInterval(() => setI((x) => (x + 1) % words.length), 2300);
    return () => clearInterval(timer);
  }, [words.length, isZen]);
  if (isZen) {
    return (
      <span className="rotator rotator-static">
        <span className="rotator-word">{words[0]}</span>
      </span>
    );
  }
  return (
    <span className="rotator">
      <span key={`${words[0]}-${i}`} className="rotator-word">
        {words[i % words.length]}
      </span>
    </span>
  );
}
