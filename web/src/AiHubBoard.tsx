import { useEffect, useMemo, useState } from 'react';
import type {
  AiModelOption,
  AiProvider,
  AiProviderInfo,
  AirflowAiSummaryPreset,
  AirflowBriefingResponse,
  AirflowBriefingScope,
  AirflowPrStatusFocus,
  AirflowPrStatusResponse,
  AirflowVoiceMode,
  AirflowVoiceOption,
  UiLang,
} from '@dr/shared';
import { api } from './api';
import { IntroSoundPicker, useAutomations } from './AutomationsBoard';
import { burst, centerOf, toast } from './fx';
import { useLang } from './i18n';
import { useVibe } from './theme';
import './dashboard.css';

export interface AiHubBoardProps {
  onOpenMyPrs: () => void;
  onOpenToReview: () => void;
  onOpenCodeReview: (prUrl?: string) => void;
  onOpenAutomations: () => void;
}

const VOICE_LANG_OPTIONS: { id: UiLang; label: string; flag: string }[] = [
  { id: 'pl', label: 'Polski', flag: '🇵🇱' },
  { id: 'en', label: 'English', flag: '🇬🇧' },
  { id: 'es', label: 'Español', flag: '🇪🇸' },
];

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
      { id: 'gemini-4-neon-medium', label: 'Gemini 4 Neon (Medium)', emoji: '🎯', group: 'Gemini 4 Neon' },
      { id: 'claude-sonnet-5-5-high', label: 'Claude Sonnet 5.5 (High)', emoji: '🧠', group: 'Claude (via Antigravity)' },
    ],
  },
];

function localeMatchesLang(locale: string, lang: UiLang): boolean {
  const prefix = lang === 'pl' ? 'pl' : lang === 'es' ? 'es' : 'en';
  const loc = locale.toLowerCase();
  return loc === prefix || loc.startsWith(`${prefix}_`) || loc.startsWith(`${prefix}-`);
}

function voiceSortScore(name: string, locale: string, lang: UiLang): number {
  const lower = name.toLowerCase();
  const loc = locale.toLowerCase();
  let score = 0;
  if (lower.includes('google')) {
    score += 100;
    if (lang === 'en' && (lower.includes('us english') || loc === 'en-us')) score += 20;
    if (lang === 'pl' && (lower.includes('polski') || loc === 'pl-pl')) score += 20;
    if (lang === 'es' && (lower.includes('español') || loc === 'es-es')) score += 20;
  }
  if (/natural|neural|premium|enhanced/i.test(lower)) score += 40;
  return score;
}

function groupProviderModels(models: AiModelOption[]): { ungrouped: AiModelOption[]; grouped: [string, AiModelOption[]][] } {
  const ungrouped: AiModelOption[] = [];
  const map = new Map<string, AiModelOption[]>();
  for (const m of models) {
    if (!m.group) ungrouped.push(m);
    else {
      const list = map.get(m.group) ?? [];
      list.push(m);
      map.set(m.group, list);
    }
  }
  return { ungrouped, grouped: [...map.entries()] };
}

function formatAgo(iso: string, nowMs: number, lang: UiLang): string {
  const diffSec = Math.max(0, Math.floor((nowMs - new Date(iso).getTime()) / 1000));
  if (diffSec < 10) return lang === 'pl' ? 'teraz' : lang === 'es' ? 'ahora' : 'just now';
  if (diffSec < 60) return lang === 'pl' ? `${diffSec}s temu` : lang === 'es' ? `hace ${diffSec}s` : `${diffSec}s ago`;
  const m = Math.floor(diffSec / 60);
  if (m < 60) return lang === 'pl' ? `${m}m temu` : lang === 'es' ? `hace ${m}m` : `${m}m ago`;
  const h = Math.floor(m / 60);
  return lang === 'pl' ? `${h}h temu` : lang === 'es' ? `hace ${h}h` : `${h}h ago`;
}

/** Zakładka AI z modułowymi widgetami (pierwszy: Live GitHub PR Voice Briefing). */
export function AiHubBoard({
  onOpenMyPrs,
  onOpenToReview,
  onOpenCodeReview,
  onOpenAutomations,
}: AiHubBoardProps) {
  const { lang, t } = useLang();
  const { isHacker } = useVibe();
  const { snap, browserVoices, patch, replayEventVoice, testVoice } = useAutomations();

  const [providers, setProviders] = useState<AiProviderInfo[]>(FALLBACK_PROVIDERS);
  const [scope, setScope] = useState<AirflowBriefingScope>('all');
  const [extraPrompt, setExtraPrompt] = useState('');
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<AirflowBriefingResponse | null>(null);
  const [err, setErr] = useState('');
  const [prUrlInput, setPrUrlInput] = useState('');
  const [prStatusRunning, setPrStatusRunning] = useState(false);
  const [prStatusResult, setPrStatusResult] = useState<AirflowPrStatusResponse | null>(null);
  const [prStatusErr, setPrStatusErr] = useState('');
  const [prPromptDraft, setPrPromptDraft] = useState('');
  const [prPromptDirty, setPrPromptDirty] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    api
      .providers()
      .then((res) => {
        if (res.providers.length) setProviders(res.providers);
      })
      .catch(() => undefined);
    const id = window.setInterval(() => setNowMs(Date.now()), 15_000);
    return () => window.clearInterval(id);
  }, []);

  const voiceLang = snap?.config.lang ?? lang;
  const activeVoices: AirflowVoiceOption[] = useMemo(() => {
    if (!snap) return [];
    const base = snap.config.voiceMode === 'macos' && snap.macosSpeechAvailable ? snap.systemVoices : browserVoices;
    return base
      .filter((v) => localeMatchesLang(v.locale, voiceLang))
      .sort(
        (a, b) =>
          voiceSortScore(b.name, b.locale, voiceLang) - voiceSortScore(a.name, a.locale, voiceLang) ||
          a.name.localeCompare(b.name),
      );
  }, [snap, browserVoices, voiceLang]);

  const summaryPresets: { id: AirflowAiSummaryPreset; label: string }[] = useMemo(
    () => [
      { id: 'voice_brief', label: t.afSummaryPresetVoiceBrief },
      { id: 'action_plan', label: t.afSummaryPresetActionPlan },
      { id: 'risk_triage', label: t.afSummaryPresetRiskTriage },
      { id: 'standup_note', label: t.afSummaryPresetStandupNote },
      { id: 'sarcastic_radio', label: t.afSummaryPresetSarcasticRadio },
      { id: 'custom', label: t.afSummaryPresetCustom },
    ],
    [t],
  );

  const aiSummary = snap?.config.aiSummary ?? {
    enabled: false,
    provider: 'claude' as AiProvider,
    model: '',
    preset: 'voice_brief' as AirflowAiSummaryPreset,
    customPrompt: '',
  };

  const prStatusOpts = snap?.config.prStatusOptions ?? {
    focus: 'auto' as AirflowPrStatusFocus,
    includeComments: true,
    includeChecks: true,
    includeCommits: true,
    speakResult: true,
    customPrompt: '',
  };

  const backendPrPrompt = prStatusOpts.customPrompt ?? '';
  useEffect(() => {
    if (!prPromptDirty) setPrPromptDraft(backendPrPrompt);
  }, [backendPrPrompt, prPromptDirty]);

  const commitPrPrompt = () => {
    if (!prPromptDirty) return;
    setPrPromptDirty(false);
    void patch({ prStatusOptions: { customPrompt: prPromptDraft } });
  };

  const prFocusOptions: { id: AirflowPrStatusFocus; label: string }[] = useMemo(
    () => [
      { id: 'auto', label: t.aiPrStatusFocusAuto },
      { id: 'action_needed', label: t.aiPrStatusFocusAction },
      { id: 'discussion', label: t.aiPrStatusFocusDiscussion },
      { id: 'ci_and_risks', label: t.aiPrStatusFocusCi },
      { id: 'quick_tldr', label: t.aiPrStatusFocusTldr },
    ],
    [t],
  );

  const runSinglePrStatus = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = prUrlInput.trim();
    if (!trimmed || prStatusRunning) return;
    commitPrPrompt();
    setPrStatusRunning(true);
    setPrStatusErr('');
    try {
      const res = await api.airflowPrStatus({
        prUrl: trimmed,
        options: { ...prStatusOpts, customPrompt: prPromptDraft },
      });
      setPrStatusResult(res);
    } catch (ex) {
      const msg = ex instanceof Error ? ex.message : String(ex);
      setPrStatusErr(msg);
      toast(`😬 ${msg}`, 'warn');
    } finally {
      setPrStatusRunning(false);
    }
  };

  const activeProv = providers.find((p) => p.id === aiSummary.provider) ?? providers[0];
  const { ungrouped, grouped } = useMemo(() => groupProviderModels(activeProv.models), [activeProv.models]);
  const modelValid = !aiSummary.model || activeProv.models.some((m) => m.id === aiSummary.model);

  const aiHistory = useMemo(
    () => (snap?.events ?? []).filter((ev) => ev.kind === 'ai_summary' || ev.kind === 'ai_task').slice(0, 15),
    [snap?.events],
  );

  const runBriefing = async (e: React.MouseEvent<HTMLButtonElement>) => {
    if (running) return;
    const pt = centerOf(e.currentTarget);
    setRunning(true);
    setErr('');
    try {
      const res = await api.airflowRunBriefing({
        scope,
        extraPrompt: extraPrompt.trim() || undefined,
      });
      setResult(res);
      if (pt) {
        if (isHacker) {
          burst(pt.x, pt.y, ['01', '10', 'SYNC_OK', '0xFF', 'AI_DONE', '>>'], 14, 140, 'hacker-burst on');
        } else {
          burst(pt.x, pt.y, ['🎙️', '🤖', '✨', '⚡', '✅'], 16, 150);
        }
      }
    } catch (ex) {
      const msg = ex instanceof Error ? ex.message : String(ex);
      setErr(msg);
      toast(`😬 ${msg}`, 'warn');
    } finally {
      setRunning(false);
    }
  };

  const selectedVoice = snap?.config.voice ?? '';
  const selectedVoiceValid = !selectedVoice || activeVoices.some((v) => v.name.toLowerCase() === selectedVoice.toLowerCase());
  const autoVoiceHint = snap?.config.voiceMode === 'browser' ? activeVoices[0]?.name : undefined;

  return (
    <section className="dash-root ai-hub-root" aria-labelledby="ai-hub-heading">
      <div className="dash-shell">
        <header className="dash-header">
          <div className="dash-header-left">
            <div className="dash-title-row">
              <h1 id="ai-hub-heading">
                <span className="dash-title-icon" aria-hidden>
                  {isHacker ? '[AI]' : '🤖'}
                </span>
                {t.aiHubTitle}
              </h1>
              <span className="dash-user-pill">
                {activeProv.emoji} {activeProv.label}
                {aiSummary.model ? ` · ${aiSummary.model}` : ''}
              </span>
            </div>
            <p className="dash-sub">{t.aiHubSub}</p>
          </div>

          <div className="dash-header-actions">
            <button type="button" className="af-test-btn" onClick={() => void testVoice()}>
              🔊 {t.afTestVoice}
            </button>
            <button type="button" className="ghost dash-open-tab" onClick={onOpenAutomations}>
              ⚡ {t.automationsNav} →
            </button>
          </div>
        </header>

        <div className="dash-bento-grid">
          {/* LEWA KOLUMNA: Hero Widget #1 — Odśwież GH, przejrzyj PR-y i powiedz zbiorczy status */}
          <div className="dash-side-stack">
            <section className={`dash-widget ai-briefing-hero ${running ? 'is-running' : ''}`}>
              <div className="dash-widget-head">
                <div>
                  <h2>
                    {isHacker ? '[BRIEF] ' : '🎙️ '}
                    {t.aiBriefingTitle}
                  </h2>
                  <p className="muted dash-widget-sub">{t.aiBriefingDesc}</p>
                </div>
                <span className="auto-close-pill" title={t.afTaskAutoCloseNote}>
                  🔒 {t.afTaskAutoCloseNote}
                </span>
              </div>

              <div className="ai-briefing-controls">
                <div className="airflow-voice-modes" role="radiogroup" aria-label="Scope">
                  {(
                    [
                      ['all', t.aiBriefingScopeAll],
                      ['my_prs', `${isHacker ? '[PR] ' : '📋 '}${t.aiBriefingScopeMy}`],
                      ['to_review', `${isHacker ? '[RV] ' : '👀 '}${t.aiBriefingScopeReview}`],
                    ] as [AirflowBriefingScope, string][]
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      role="radio"
                      aria-checked={scope === id}
                      className={`af-mode-btn ${scope === id ? 'on' : ''}`}
                      onClick={() => setScope(id)}
                      disabled={running}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <input
                  type="text"
                  className="auto-text-input"
                  placeholder={t.aiBriefingFocusPh}
                  value={extraPrompt}
                  onChange={(e) => setExtraPrompt(e.target.value)}
                  disabled={running}
                />

                <button
                  type="button"
                  className={`ai-briefing-launch ${running ? 'running' : ''}`}
                  disabled={running}
                  onClick={(e) => void runBriefing(e)}
                >
                  <span className="ai-briefing-btn-icon" aria-hidden>
                    {running ? '↻' : isHacker ? '>>' : '🎙️'}
                  </span>
                  <span>{running ? t.aiBriefingRunning : t.aiBriefingBtn}</span>
                </button>

                <div className="ai-briefing-sync-note muted">
                  <span>
                    {snap?.config.voiceMode === 'silent' ? '🔇' : '🔊'} {t.aiBriefingSyncedNote}
                    {snap ? ` (${snap.config.voiceMode} · ${voiceLang.toUpperCase()}${selectedVoice ? ` · ${selectedVoice}` : autoVoiceHint ? ` · ${autoVoiceHint}` : ''})` : ''}
                  </span>
                </div>
              </div>

              {err && <div className="af-job-err">😬 {err}</div>}

              {result && (
                <div className={`ai-briefing-result sev-${result.event.severity}`}>
                  <div className="ai-briefing-stats-row">
                    {scope !== 'to_review' && (
                      <>
                        <button type="button" className="dash-mini-pill info" onClick={onOpenMyPrs}>
                          📋 {result.stats.myOpenPrs} open
                        </button>
                        <button type="button" className="dash-mini-pill ok" onClick={onOpenMyPrs}>
                          ✅ {t.dashKpiReady(result.stats.myReadyToMerge)}
                        </button>
                        {result.stats.myBlockers > 0 && (
                          <button type="button" className="dash-mini-pill bad" onClick={onOpenMyPrs}>
                            ⚠️ {t.dashKpiBlockers(result.stats.myBlockers)}
                          </button>
                        )}
                      </>
                    )}
                    {scope !== 'my_prs' && (
                      <button type="button" className="dash-mini-pill warn" onClick={onOpenToReview}>
                        👀 {t.dashKpiNeedsYou(result.stats.reviewUrgent)}
                      </button>
                    )}
                    <span className="dash-mini-pill muted">⏱ {(result.durationMs / 1000).toFixed(1)}s</span>
                  </div>

                  <div className="ai-briefing-headline-row">
                    <h3>{result.event.title}</h3>
                    <button
                      type="button"
                      className="af-test-btn"
                      onClick={() => replayEventVoice(result.event)}
                      title={t.afReplayVoice}
                    >
                      🔊 {t.afReplayVoice}
                    </button>
                  </div>

                  {result.event.detail && <div className="ai-briefing-summary">{result.event.detail}</div>}

                  <div className="ai-briefing-spoken">
                    <span className="auto-field-label">🗣️ {t.aiBriefingSpokenLabel}</span>
                    <p>„{result.event.spokenText}”</p>
                  </div>

                  <div className="dash-event-switcher">
                    <span className="dash-jump-hint">{t.dashJumpLabel}:</span>
                    <button type="button" className="dash-jump-btn primary" onClick={onOpenMyPrs}>
                      {isHacker ? '[PR] ' : '📋 '}
                      {t.myPrsNav}
                    </button>
                    <button type="button" className="dash-jump-btn primary" onClick={onOpenToReview}>
                      {isHacker ? '[RV] ' : '👀 '}
                      {t.reviewRadarNav}
                    </button>
                    <button type="button" className="dash-jump-btn" onClick={() => onOpenCodeReview()}>
                      {isHacker ? '>_ ' : '🎬 '}
                      {t.codeReviewNav}
                    </button>
                  </div>
                </div>
              )}
            </section>

            {/* WIDGET #2: AI Status konkretnego PR (Link + pełna personalizacja opcji) */}
            <section className="dash-widget ai-pr-status-widget">
              <div className="dash-widget-head">
                <div>
                  <h2>
                    {isHacker ? '[PR_AI] ' : '🔍 '}
                    {t.aiPrStatusWidgetTitle}
                  </h2>
                  <p className="muted dash-widget-sub">{t.aiPrStatusWidgetDesc}</p>
                </div>
              </div>

              <form className="ai-pr-status-form" onSubmit={(e) => void runSinglePrStatus(e)}>
                <div className="dash-quick-form">
                  <input
                    type="text"
                    className="auto-text-input"
                    placeholder={t.aiPrStatusUrlPh}
                    value={prUrlInput}
                    onChange={(e) => setPrUrlInput(e.target.value)}
                    disabled={prStatusRunning}
                  />
                  <button
                    type="submit"
                    className="af-test-btn primary ai-pr-run-btn"
                    disabled={prStatusRunning || !prUrlInput.trim()}
                  >
                    {prStatusRunning ? `↻ ${t.aiPrStatusBusy}` : `🤖 ${t.aiPrStatusRunBtn}`}
                  </button>
                </div>

                <div className="ai-pr-opts-grid">
                  <div className="auto-voice-field grow">
                    <span className="auto-field-label">{t.aiPrStatusFocusLabel}</span>
                    <select
                      className="auto-voice-select"
                      value={prStatusOpts.focus}
                      onChange={(e) => void patch({ prStatusOptions: { focus: e.target.value as AirflowPrStatusFocus } })}
                    >
                      {prFocusOptions.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="auto-task-checks">
                  <label className="af-job-check">
                    <input
                      type="checkbox"
                      checked={prStatusOpts.includeComments}
                      onChange={(e) => void patch({ prStatusOptions: { includeComments: e.target.checked } })}
                    />
                    <span>💬 {t.aiPrStatusOptComments}</span>
                  </label>
                  <label className="af-job-check">
                    <input
                      type="checkbox"
                      checked={prStatusOpts.includeChecks}
                      onChange={(e) => void patch({ prStatusOptions: { includeChecks: e.target.checked } })}
                    />
                    <span>🧪 {t.aiPrStatusOptChecks}</span>
                  </label>
                  <label className="af-job-check">
                    <input
                      type="checkbox"
                      checked={prStatusOpts.includeCommits}
                      onChange={(e) => void patch({ prStatusOptions: { includeCommits: e.target.checked } })}
                    />
                    <span>📦 {t.aiPrStatusOptCommits}</span>
                  </label>
                  <label className="af-job-check">
                    <input
                      type="checkbox"
                      checked={prStatusOpts.speakResult}
                      onChange={(e) => void patch({ prStatusOptions: { speakResult: e.target.checked } })}
                    />
                    <span>🔊 {t.aiPrStatusOptSpeak}</span>
                  </label>
                </div>

                <div className="auto-voice-field">
                  <span className="auto-field-label">{t.aiPrStatusCustomPromptLabel}</span>
                  <textarea
                    className="auto-prompt-textarea compact"
                    rows={2}
                    placeholder={t.aiPrStatusCustomPromptPh}
                    value={prPromptDraft}
                    onChange={(e) => {
                      setPrPromptDraft(e.target.value);
                      setPrPromptDirty(true);
                    }}
                    onBlur={commitPrPrompt}
                  />
                </div>
              </form>

              {prStatusErr && <div className="af-job-err">😬 {prStatusErr}</div>}

              {prStatusResult && (
                <div className={`ai-briefing-result sev-${prStatusResult.event.severity}`}>
                  <div className="ai-briefing-stats-row">
                    <span className={`dash-mini-pill ${prStatusResult.actionRequired ? 'warn' : 'ok'}`}>
                      {prStatusResult.actionRequired ? `⚡ ${t.aiPrStatusActionNeeded}` : `✅ ${t.aiPrStatusNoAction}`}
                    </span>
                    <span className="dash-mini-pill info">
                      {prStatusResult.pr.repo}#{prStatusResult.pr.number} · {prStatusResult.pr.viewerRole}
                    </span>
                    {prStatusResult.pr.unresolvedThreads > 0 && (
                      <span className="dash-mini-pill warn">💬 {prStatusResult.pr.unresolvedThreads}</span>
                    )}
                    {prStatusResult.pr.failedChecks.length > 0 && (
                      <span className="dash-mini-pill bad">❌ CI ({prStatusResult.pr.failedChecks.length})</span>
                    )}
                    <span className="dash-mini-pill muted">⏱ {(prStatusResult.durationMs / 1000).toFixed(1)}s</span>
                  </div>

                  <div className="ai-briefing-headline-row">
                    <h3>{prStatusResult.event.title}</h3>
                    <button
                      type="button"
                      className="af-test-btn"
                      onClick={() => replayEventVoice(prStatusResult.event)}
                    >
                      🔊 {t.afReplayVoice}
                    </button>
                  </div>

                  {prStatusResult.event.detail && <div className="ai-briefing-summary">{prStatusResult.event.detail}</div>}

                  <div className="ai-briefing-spoken">
                    <span className="auto-field-label">🗣️ {t.aiBriefingSpokenLabel}</span>
                    <p>„{prStatusResult.event.spokenText}”</p>
                  </div>

                  <div className="dash-event-switcher">
                    <button
                      type="button"
                      className="dash-jump-btn primary"
                      onClick={() => onOpenCodeReview(prStatusResult.pr.url)}
                    >
                      {isHacker ? '>_ ' : '🎬 '}
                      {t.codeReviewNav}
                    </button>
                    <a
                      className="dash-gh-link"
                      href={prStatusResult.pr.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      title="GitHub"
                    >
                      ↗
                    </a>
                  </div>
                </div>
              )}
            </section>

            {/* WIDGET #3: Historia ostatnich briefingów i uruchomień AI */}
            <section className="dash-widget">
              <div className="dash-widget-head compact">
                <h2>
                  {isHacker ? '[LOG] ' : '🕒 '}
                  {t.aiHistoryWidgetTitle} ({aiHistory.length})
                </h2>
              </div>

              {aiHistory.length === 0 ? (
                <div className="dash-empty compact muted">{t.aiHistoryEmpty}</div>
              ) : (
                <ul className="dash-event-list ai-history-list">
                  {aiHistory.map((ev) => (
                    <li key={ev.id} className={`dash-event-card sev-${ev.severity}`}>
                      <div className="dash-event-top">
                        <div className="dash-event-title-wrap">
                          <span className="dash-event-title">{ev.title}</span>
                          <div className="dash-event-meta muted">
                            <span>{formatAgo(ev.createdAt, nowMs, lang)}</span>
                            {ev.aiProvider && (
                              <span className="auto-ev-ai-tag">
                                · 🤖 {ev.aiProvider}
                                {ev.aiModel ? ` / ${ev.aiModel}` : ''}
                              </span>
                            )}
                          </div>
                        </div>
                        <button
                          type="button"
                          className="af-replay-btn"
                          onClick={() => replayEventVoice(ev)}
                          title={t.afReplayVoice}
                          aria-label={t.afReplayVoice}
                        >
                          🔊
                        </button>
                      </div>
                      {ev.detail && <div className="auto-event-detail">{ev.detail}</div>}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          {/* PRAWA KOLUMNA: Widget #3 (wspólne ustawienia Voice + AI z Automations) + Widget #4 (link do cyklicznych AI) */}
          <div className="dash-side-stack">
            <section className="dash-widget">
              <div className="dash-widget-head compact">
                <h2>
                  {isHacker ? '[CFG] ' : '⚙️ '}
                  {t.aiProfileWidgetTitle}
                </h2>
                <button type="button" className="ghost dash-open-tab" onClick={onOpenAutomations}>
                  ⚡ {t.automationsNav} →
                </button>
              </div>

              {snap && (
                <div className="ai-shared-settings">
                  <div className="auto-voice-field">
                    <span className="auto-field-label">{t.afAiProviderLabel}</span>
                    <div className="airflow-voice-modes" role="radiogroup">
                      {providers.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          role="radio"
                          aria-checked={aiSummary.provider === p.id}
                          className={`af-mode-btn ${aiSummary.provider === p.id ? 'on' : ''}`}
                          onClick={() => void patch({ aiSummary: { provider: p.id, model: '' } })}
                        >
                          {p.emoji} {p.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="auto-voice-field">
                    <span className="auto-field-label">{t.afAiModelLabel}</span>
                    <select
                      className="auto-voice-select"
                      value={modelValid ? aiSummary.model : ''}
                      onChange={(e) => void patch({ aiSummary: { model: e.target.value } })}
                    >
                      {ungrouped.map((m) => (
                        <option key={`u:${m.id}`} value={m.id}>
                          {m.emoji ? `${m.emoji} ` : ''}
                          {m.label}
                        </option>
                      ))}
                      {grouped.map(([groupName, list]) => (
                        <optgroup key={groupName} label={groupName}>
                          {list.map((m) => (
                            <option key={`g:${m.id}`} value={m.id}>
                              {m.emoji ? `${m.emoji} ` : ''}
                              {m.label}
                            </option>
                          ))}
                        </optgroup>
                      ))}
                    </select>
                  </div>

                  <div className="auto-voice-field">
                    <span className="auto-field-label">{t.afAiPresetLabel}</span>
                    <select
                      className="auto-voice-select"
                      value={aiSummary.preset}
                      onChange={(e) => void patch({ aiSummary: { preset: e.target.value as AirflowAiSummaryPreset } })}
                    >
                      {summaryPresets.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="auto-voice-field">
                    <span className="auto-field-label">{t.afVoiceLabel}</span>
                    <div className="airflow-voice-modes" role="radiogroup">
                      {snap.macosSpeechAvailable && (
                        <button
                          type="button"
                          role="radio"
                          aria-checked={snap.config.voiceMode === 'macos'}
                          className={`af-mode-btn ${snap.config.voiceMode === 'macos' ? 'on' : ''}`}
                          onClick={() => void patch({ voiceMode: 'macos' as AirflowVoiceMode, voice: '' })}
                        >
                          🖥️ macOS say
                        </button>
                      )}
                      <button
                        type="button"
                        role="radio"
                        aria-checked={snap.config.voiceMode === 'browser'}
                        className={`af-mode-btn ${snap.config.voiceMode === 'browser' ? 'on' : ''}`}
                        onClick={() => void patch({ voiceMode: 'browser' as AirflowVoiceMode, voice: '' })}
                      >
                        🌐 {t.afVoiceBrowser}
                      </button>
                      <button
                        type="button"
                        role="radio"
                        aria-checked={snap.config.voiceMode === 'silent'}
                        className={`af-mode-btn ${snap.config.voiceMode === 'silent' ? 'on' : ''}`}
                        onClick={() => void patch({ voiceMode: 'silent' as AirflowVoiceMode, voice: '' })}
                      >
                        🔇 {t.afVoiceSilent}
                      </button>
                    </div>
                  </div>

                  <div className="auto-voice-field">
                    <span className="auto-field-label">{t.afVoiceLangLabel}</span>
                    <div className="airflow-voice-modes" role="radiogroup">
                      {VOICE_LANG_OPTIONS.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          role="radio"
                          aria-checked={voiceLang === opt.id}
                          className={`af-mode-btn ${voiceLang === opt.id ? 'on' : ''}`}
                          onClick={() => void patch({ lang: opt.id, voice: '' })}
                        >
                          {opt.flag} {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="auto-voice-field">
                    <span className="auto-field-label">
                      {t.afSystemVoiceLabel} <span className="muted">({t.afVoicesDetected(activeVoices.length)})</span>
                    </span>
                    <select
                      className="auto-voice-select"
                      disabled={snap.config.voiceMode === 'silent'}
                      value={selectedVoiceValid ? selectedVoice : ''}
                      onChange={(e) => void patch({ voice: e.target.value })}
                    >
                      <option value="">
                        ✨ {autoVoiceHint ? `${t.afVoiceAuto} · ${autoVoiceHint}` : t.afVoiceAuto}
                      </option>
                      {activeVoices.map((v) => (
                        <option key={v.name} value={v.name}>
                          {v.name} ({v.locale})
                        </option>
                      ))}
                    </select>
                  </div>

                  <IntroSoundPicker disabled={snap.config.voiceMode === 'silent'} />
                </div>
              )}
            </section>

            <section className="dash-widget">
              <div className="dash-widget-head compact">
                <h2>
                  {isHacker ? '[CRON] ' : '⚡ '}
                  {t.aiMoreWidgetsTitle}
                </h2>
                <button type="button" className="ghost dash-open-tab" onClick={onOpenAutomations}>
                  {t.dashOpenTab}
                </button>
              </div>
              <p className="muted dash-widget-sub">{t.aiMoreWidgetsDesc}</p>
              <div className="dash-kpi-pills">
                <span className="dash-mini-pill muted">
                  {t.dashKpiAiTasks((snap?.customAiTasks ?? []).length)}
                </span>
                <span className={`dash-mini-pill ${snap?.config.enabled ? 'ok' : 'muted'}`}>
                  {t.automationsNav}: {snap?.config.enabled ? t.afStateOn : t.afStateOff}
                </span>
              </div>
            </section>
          </div>
        </div>
      </div>
    </section>
  );
}
