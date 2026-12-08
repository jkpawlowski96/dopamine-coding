import { useEffect, useState } from 'react';
import { useLang } from './i18n';

interface MacBookReviewMockProps {
  compact?: boolean;
}

/**
 * Realistyczny podgląd desktopowego Code Review w ramce MacBooka Pro:
 * przełącza się płynnie między widokiem 12×8 Code Reel (wieloliniowy komentarz + @mention + Edge Cases)
 * a widokiem Report & Send (Verdict Recommendation + Refresh AI / AI Prompt).
 */
export function MacBookReviewMock({ compact = false }: MacBookReviewMockProps) {
  const { lang } = useLang();
  const [scene, setScene] = useState<'reel' | 'summary'>('reel');
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (paused) return;
    const timer = setInterval(() => {
      setScene((cur) => (cur === 'reel' ? 'summary' : 'reel'));
    }, 5200);
    return () => clearInterval(timer);
  }, [paused]);

  const copy =
    lang === 'pl'
      ? {
          tabReel: '💻 12×8 Code Reel',
          tabSummary: '📋 Report & Send',
          selectedBadge: 'Zaznaczono L8–L10',
          mentionNote: 'Zabezpiecz nieidempotentny git push przed retry!',
          edgeTitle: '⚡ EDGE CASES',
          edge1: 'HTTP 502 / 503 / ECONNRESET',
          edge2: 'URL pull/503 daje false-positive',
          suggHead: 'Co może być nie tak?',
          sugg1: 'Gołe "502"/"503" łapie numery PR',
          sugg2: 'Kody CLI trafiają do err.stderr',
          verdictTitle: '🧭 Rekomendacja werdyktu',
          verdictReason: '1 major + 1 uwaga wieloliniowa → Request Changes',
          overallText: 'Świetna robota! Zostawiłem 2 konkretne uwagi inline przed mergem.',
          sendPending: '💾 Pending Draft (1 klik)',
          sendSubmit: '🚀 Submit Review',
        }
      : lang === 'es'
        ? {
            tabReel: '💻 12×8 Code Reel',
            tabSummary: '📋 Report & Send',
            selectedBadge: 'L8–L10 seleccionadas',
            mentionNote: '¡Protege comandos git no idempotentes antes de reintentar!',
            edgeTitle: '⚡ EDGE CASES',
            edge1: 'HTTP 502 / 503 / ECONNRESET',
            edge2: 'URL pull/503 da falso positivo',
            suggHead: '¿Qué podría fallar?',
            sugg1: '"502"/"503" coincide con #PR en URLs',
            sugg2: 'Los códigos CLI salen por err.stderr',
            verdictTitle: '🧭 Veredicto recomendado',
            verdictReason: '1 major + 1 nota multilínea → Request Changes',
            overallText: '¡Buen trabajo! Dejé 2 notas inline concretas antes del merge.',
            sendPending: '💾 Pending Draft (1 clic)',
            sendSubmit: '🚀 Submit Review',
          }
        : {
            tabReel: '💻 12×8 Code Reel',
            tabSummary: '📋 Report & Send',
            selectedBadge: 'L8–L10 selected',
            mentionNote: 'Guard non-idempotent git calls before retrying!',
            edgeTitle: '⚡ EDGE CASES',
            edge1: 'HTTP 502 / 503 / ECONNRESET',
            edge2: 'PR URL pull/503 false-positive',
            suggHead: 'What may be wrong?',
            sugg1: 'Bare "502"/"503" matches PR paths',
            sugg2: 'CLI error codes live in err.stderr',
            verdictTitle: '🧭 Verdict Recommendation',
            verdictReason: '1 major + 1 multi-line note → Request Changes',
            overallText: 'Nice work! Left 2 targeted inline comments before merge.',
            sendPending: '💾 Pending Draft (1-click)',
            sendSubmit: '🚀 Submit Review',
          };

  return (
    <div
      className={`macbook ${compact ? 'compact' : ''}`}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      <div className="macbook-lid">
        <div className="macbook-cam" aria-hidden />
        <div className="macbook-screen">
          {/* Pasek okna macOS + nawigacja sesji */}
          <div className="mb-topbar">
            <span className="dummy-dot r" />
            <span className="dummy-dot y" />
            <span className="dummy-dot g" />
            <span className="mb-pr-slug">acme/payments-api#418</span>
            <span className="mb-cov-pill">🏆 100%</span>
            <div className="mb-scene-tabs" onClick={(e) => e.stopPropagation()}>
              <button
                type="button"
                className={`mb-scene-tab ${scene === 'reel' ? 'on' : ''}`}
                onClick={() => {
                  setScene('reel');
                  setPaused(true);
                }}
              >
                {copy.tabReel}
              </button>
              <button
                type="button"
                className={`mb-scene-tab ${scene === 'summary' ? 'on' : ''}`}
                onClick={() => {
                  setScene('summary');
                  setPaused(true);
                }}
              >
                {copy.tabSummary}
              </button>
            </div>
          </div>

          {scene === 'reel' ? (
            <div className="mb-workspace">
              {/* Lewa strona: diff kodu z zaznaczeniem wieloliniowym + komentarz z @mention */}
              <div className="mb-code-col">
                <div className="mb-code-card">
                  <div className="mb-code-head">
                    <code>src/retry.ts</code>
                    <span className="mb-range-pill">{copy.selectedBadge}</span>
                  </div>
                  <div className="mb-code-lines">
                    <div className="mb-line ctx">
                      <i>6</i>
                      <b> </b>
                      <span>const TRANSIENT = [&apos;timeout&apos;, &apos;502&apos;, &apos;503&apos;];</span>
                    </div>
                    <div className="mb-line del">
                      <i>7</i>
                      <b>-</b>
                      <span>return callGh(args);</span>
                    </div>
                    <div className="mb-line add sel">
                      <i>8</i>
                      <b>+</b>
                      <span>for (let i = 0; i &lt; attempts; i++) &#123;</span>
                    </div>
                    <div className="mb-line add sel">
                      <i>9</i>
                      <b>+</b>
                      <span>&nbsp;&nbsp;if (isTransient(err)) await sleep(backoff);</span>
                    </div>
                    <div className="mb-line add sel">
                      <i>10</i>
                      <b>+</b>
                      <span>&nbsp;&nbsp;return await callGh(args);</span>
                    </div>
                    <div className="mb-line ctx">
                      <i>11</i>
                      <b> </b>
                      <span>&#125;</span>
                    </div>
                  </div>
                  <div className="mb-inline-comment">
                    <span className="mb-comment-loc">L8–L10</span>
                    <span className="mb-comment-body">
                      <em className="mb-mention">@anna-k</em> {copy.mentionNote}
                    </span>
                  </div>
                </div>
              </div>

              {/* Prawa strona: Edge Cases + Sugestie AI */}
              <div className="mb-side-col">
                <div className="mb-widget">
                  <div className="mb-widget-head">{copy.edgeTitle}</div>
                  <div className="mb-edge ok">✓ {copy.edge1}</div>
                  <div className="mb-edge warn">! {copy.edge2}</div>
                </div>

                <div className="mb-sugg-box">
                  <div className="mb-sugg-head">{copy.suggHead}</div>
                  <div className="mb-sugg-row on">
                    <span>☑ {copy.sugg1}</span>
                    <em>major</em>
                  </div>
                  <div className="mb-sugg-row">
                    <span>☐ {copy.sugg2}</span>
                    <em className="minor">minor</em>
                  </div>
                </div>
              </div>

              {/* Pionowy pasek decyzji jak w prawdziwej apce */}
              <div className="mb-rail" aria-hidden>
                <span className="mb-rail-dot ok">✓</span>
                <span className="mb-rail-dot bad">✗</span>
                <span className="mb-rail-dot">🤷</span>
                <span className="mb-rail-dot cmt">💬1</span>
              </div>
            </div>
          ) : (
            <div className="mb-summary-view">
              <div className="mb-sum-kpis">
                <div className="mb-kpi">
                  <span>Coverage</span>
                  <strong>100%</strong>
                </div>
                <div className="mb-kpi">
                  <span>Reels</span>
                  <strong>6/6</strong>
                </div>
                <div className="mb-kpi">
                  <span>Comments</span>
                  <strong>2</strong>
                </div>
                <div className="mb-kpi">
                  <span>Severity</span>
                  <strong className="bad">1 major</strong>
                </div>
              </div>

              <div className="mb-verdict-box">
                <div className="mb-verdict-head">
                  <strong>{copy.verdictTitle}</strong>
                  <span className="mb-verdict-chip">🛑 Request Changes · ✨</span>
                </div>
                <div className="mb-verdict-sub">{copy.verdictReason}</div>
              </div>

              <div className="mb-overall-box">
                <div className="mb-overall-head">
                  <span>📝 Overall comment</span>
                  <span className="mb-ai-mini">🔄 Refresh AI</span>
                  <span className="mb-ai-mini accent">✨ AI Prompt</span>
                </div>
                <p>{copy.overallText}</p>
              </div>

              <div className="mb-send-row">
                <span className="mb-send-btn pri">{copy.sendPending}</span>
                <span className="mb-send-btn">{copy.sendSubmit}</span>
              </div>
            </div>
          )}
        </div>
      </div>
      <div className="macbook-base" aria-hidden>
        <div className="macbook-notch-lip" />
      </div>
    </div>
  );
}
