import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type {
  AiModelOption,
  AiProvider,
  AiProviderInfo,
  AirflowAiSummaryPreset,
  AirflowAiTaskPreset,
  AirflowCustomAiTaskInput,
  AirflowCustomAiTaskState,
  AirflowEvent,
  AirflowIntroSound,
  AirflowJobId,
  AirflowMeetingPolicy,
  AirflowPatchRequest,
  AirflowSnapshot,
  AirflowVoiceMode,
  AirflowVoiceOption,
  UiLang,
} from '@dr/shared';
import { api, customIntroSoundUrl, subscribeAirflow } from './api';
import { burst, centerOf, toast } from './fx';
import { useLang } from './i18n';
import { playIntroSound, readAudioFileAsBase64 } from './introSounds';
import { clearSpeechActivity, flashMessageActivity, setSpeechActivity } from './speechActivity';
import { useVibe } from './theme';
import './my-prs.css';

const INTERVAL_OPTIONS = [30, 60, 120, 300, 600] as const;
const AI_TASK_INTERVAL_OPTIONS = [60, 300, 900, 1800, 3600, 10_800, 21_600, 43_200, 86_400] as const;

const VOICE_LANG_OPTIONS: { id: UiLang; label: string; flag: string; prefix: string }[] = [
  { id: 'pl', label: 'Polski', flag: '🇵🇱', prefix: 'pl' },
  { id: 'en', label: 'English', flag: '🇬🇧', prefix: 'en' },
  { id: 'es', label: 'Español', flag: '🇪🇸', prefix: 'es' },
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
      { id: 'gemini-4-carbon-high', label: 'Gemini 4 Carbon (High)', emoji: '🧠', group: 'Gemini 4 Carbon' },
      { id: 'gemini-4-neon-medium', label: 'Gemini 4 Neon (Medium)', emoji: '🎯', group: 'Gemini 4 Neon' },
      { id: 'gemini-4-neon-high', label: 'Gemini 4 Neon (High)', emoji: '🧠', group: 'Gemini 4 Neon' },
      { id: 'claude-sonnet-5-5-high', label: 'Claude Sonnet 5.5 (High)', emoji: '🧠', group: 'Claude (via Antigravity)' },
    ],
  },
];

function readSavedReviewTeams(): string[] {
  try {
    const raw = localStorage.getItem('dr.reviewPrs.selectedTeams');
    if (!raw) return [];
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function localeMatchesLang(locale: string, lang: UiLang): boolean {
  const prefix = lang === 'pl' ? 'pl' : lang === 'es' ? 'es' : 'en';
  const loc = locale.toLowerCase();
  return loc === prefix || loc.startsWith(`${prefix}_`) || loc.startsWith(`${prefix}-`);
}

function browserVoiceScore(name: string, locale: string, lang: UiLang): number {
  const lower = name.toLowerCase();
  const loc = locale.toLowerCase();
  let score = 0;
  if (lower.includes('google')) score += 100;
  // W ramach głosów Google preferuj standardowy wariant dla danego języka
  if (lower.includes('google')) {
    if (lang === 'en' && (lower.includes('us english') || loc === 'en-us')) score += 20;
    if (lang === 'pl' && (lower.includes('polski') || loc === 'pl-pl')) score += 20;
    if (lang === 'es' && (lower.includes('español') || loc === 'es-es')) score += 20;
  }
  if (/natural|neural|premium|enhanced/i.test(lower)) score += 40;
  if (/zosia|krzysztof|samantha|monica/i.test(lower)) score += 20;
  return score;
}

function pickDefaultBrowserVoiceName(voices: AirflowVoiceOption[], lang: UiLang): string | undefined {
  const matching = voices.filter((v) => localeMatchesLang(v.locale, lang));
  if (!matching.length) return undefined;
  return [...matching].sort(
    (a, b) => browserVoiceScore(b.name, b.locale, lang) - browserVoiceScore(a.name, a.locale, lang) || a.name.localeCompare(b.name),
  )[0]?.name;
}

/** Krótki dźwięk powiadomienia bez odczytywania tekstu na głos (np. w trakcie wykrytego spotkania). */
export async function playChimeInBrowser(
  text: string,
  introSound?: AirflowIntroSound,
  customSoundUrl?: string,
): Promise<void> {
  if (typeof window === 'undefined') return;
  const effectiveIntro: AirflowIntroSound = introSound && introSound !== 'none' ? introSound : 'airport';
  const activityId = `chime-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const startedAt = new Date().toISOString();
  const cleanText = text.trim();
  try {
    if (cleanText) {
      setSpeechActivity({ id: activityId, text: cleanText, phase: 'intro', source: 'browser', startedAt });
    }
    await playIntroSound(effectiveIntro, customSoundUrl);
  } finally {
    clearSpeechActivity(activityId);
    if (cleanText) flashMessageActivity(cleanText);
  }
}

/** Odczyt komunikatu w przeglądarce przez Web Speech API (z opcjonalnym dźwiękiem intro + domyślnym głosem Google). */
export async function speakInBrowser(
  text: string,
  lang: UiLang,
  customVoice?: string,
  introSound?: AirflowIntroSound,
  customSoundUrl?: string,
): Promise<void> {
  if (typeof window === 'undefined' || !('speechSynthesis' in window) || !text.trim()) return;
  const activityId = `tts-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const startedAt = new Date().toISOString();
  const cleanText = text.trim();
  try {
    if (introSound && introSound !== 'none') {
      setSpeechActivity({ id: activityId, text: cleanText, phase: 'intro', source: 'browser', startedAt });
      await playIntroSound(introSound, customSoundUrl);
    }
    const synth = window.speechSynthesis;
    const utter = new SpeechSynthesisUtterance(cleanText);
    utter.lang = lang === 'pl' ? 'pl-PL' : lang === 'es' ? 'es-ES' : 'en-US';
    const voices = synth.getVoices();
    const chosen = customVoice?.trim()
      ? voices.find((v) => v.name.toLowerCase() === customVoice.trim().toLowerCase())
      : undefined;
    const matching = voices.filter((v) => localeMatchesLang(v.lang, lang));
    const preferred =
      chosen ??
      [...matching].sort(
        (a, b) => browserVoiceScore(b.name, b.lang, lang) - browserVoiceScore(a.name, a.lang, lang) || a.name.localeCompare(b.name),
      )[0];
    if (preferred) {
      utter.voice = preferred;
      utter.lang = preferred.lang;
    }
    utter.rate = 1.02;
    utter.onstart = () =>
      setSpeechActivity({ id: activityId, text: cleanText, phase: 'speaking', source: 'browser', startedAt });
    utter.onend = () => clearSpeechActivity(activityId);
    utter.onerror = () => clearSpeechActivity(activityId);
    synth.speak(utter);
  } catch {
    clearSpeechActivity(activityId);
    /* brak wsparcia TTS w przeglądarce */
  }
}

function listBrowserVoices(): AirflowVoiceOption[] {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return [];
  try {
    const seen = new Set<string>();
    const out: AirflowVoiceOption[] = [];
    for (const v of window.speechSynthesis.getVoices()) {
      const key = v.name.toLowerCase();
      if (!v.name || seen.has(key)) continue;
      seen.add(key);
      out.push({ name: v.name, locale: v.lang || 'unknown' });
    }
    return out.sort((a, b) => a.locale.localeCompare(b.locale) || a.name.localeCompare(b.name));
  } catch {
    return [];
  }
}

interface AutomationsCtx {
  snap: AirflowSnapshot | null;
  unread: number;
  browserVoices: AirflowVoiceOption[];
  busyJob: AirflowJobId | null;
  busyAiTask: string | null;
  testingAi: boolean;
  clearUnread: () => void;
  setViewingBoard: (viewing: boolean) => void;
  patch: (p: AirflowPatchRequest) => Promise<void>;
  runJob: (jobId: AirflowJobId) => Promise<void>;
  testAiSummary: () => Promise<void>;
  createAiTask: (input: AirflowCustomAiTaskInput) => Promise<boolean>;
  updateAiTask: (taskId: string, patch: Partial<AirflowCustomAiTaskInput>) => Promise<boolean>;
  deleteAiTask: (taskId: string) => Promise<void>;
  runAiTask: (taskId: string) => Promise<void>;
  testVoice: () => Promise<void>;
  checkMeetingNow: () => Promise<void>;
  checkingMeeting: boolean;
  uploadIntroSound: (file: File) => Promise<void>;
  deleteIntroSound: () => Promise<void>;
  replayEventVoice: (ev: AirflowEvent) => void;
  clearEvents: () => Promise<void>;
}

const Ctx = createContext<AutomationsCtx>({
  snap: null,
  unread: 0,
  browserVoices: [],
  busyJob: null,
  busyAiTask: null,
  testingAi: false,
  clearUnread: () => undefined,
  setViewingBoard: () => undefined,
  patch: async () => undefined,
  runJob: async () => undefined,
  testAiSummary: async () => undefined,
  createAiTask: async () => false,
  updateAiTask: async () => false,
  deleteAiTask: async () => undefined,
  runAiTask: async () => undefined,
  testVoice: async () => undefined,
  checkMeetingNow: async () => undefined,
  checkingMeeting: false,
  uploadIntroSound: async () => undefined,
  deleteIntroSound: async () => undefined,
  replayEventVoice: () => undefined,
  clearEvents: async () => undefined,
});

export function playCockpitSound(turningOn: boolean, isHacker = false): void {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    if (isHacker) {
      // Tryb Hacker: surowy przekaźnik + cyfrowy handshake terminalowy (ON) lub SIGKILL drop (OFF)
      const tones = turningOn ? [480, 720, 1080] : [320, 190, 95];
      tones.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const t = now + idx * 0.048;
        osc.type = 'square';
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(0.055, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.045);
        osc.connect(gain).connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.048);
      });
      setTimeout(() => void ctx.close().catch(() => undefined), 400);
      return;
    }

    // 1. Mechaniczny "klik / clack" przełącznika lotniczego
    const clickOsc = ctx.createOscillator();
    const clickGain = ctx.createGain();
    clickOsc.type = 'triangle';
    clickOsc.frequency.setValueAtTime(turningOn ? 180 : 140, now);
    clickOsc.frequency.exponentialRampToValueAtTime(55, now + 0.045);
    clickGain.gain.setValueAtTime(0.14, now);
    clickGain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    clickOsc.connect(clickGain).connect(ctx.destination);
    clickOsc.start(now);
    clickOsc.stop(now + 0.055);

    // 2. Efekt rozruchu turbiny / power-up (ON) lub wyciszenia (OFF)
    const sweepOsc = ctx.createOscillator();
    const sweepGain = ctx.createGain();
    sweepOsc.type = 'sine';
    if (turningOn) {
      sweepOsc.frequency.setValueAtTime(260, now + 0.03);
      sweepOsc.frequency.exponentialRampToValueAtTime(520, now + 0.18);
      sweepOsc.frequency.exponentialRampToValueAtTime(880, now + 0.34);
      sweepGain.gain.setValueAtTime(0.001, now + 0.03);
      sweepGain.gain.linearRampToValueAtTime(0.075, now + 0.09);
      sweepGain.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
      sweepOsc.connect(sweepGain).connect(ctx.destination);
      sweepOsc.start(now + 0.03);
      sweepOsc.stop(now + 0.44);
    } else {
      sweepOsc.frequency.setValueAtTime(340, now + 0.03);
      sweepOsc.frequency.exponentialRampToValueAtTime(130, now + 0.22);
      sweepGain.gain.setValueAtTime(0.05, now + 0.03);
      sweepGain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      sweepOsc.connect(sweepGain).connect(ctx.destination);
      sweepOsc.start(now + 0.03);
      sweepOsc.stop(now + 0.25);
    }

    setTimeout(() => void ctx.close().catch(() => undefined), 600);
  } catch {
    /* Web Audio niedostępne */
  }
}

export function playAmpToggleSound(turningOn: boolean, isHacker = false): void {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    if (isHacker) {
      // Tryb Hacker: ostry przekaźnik + krótki terminalowy beep ACK / NACK
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(turningOn ? 920 : 195, now);
      osc.frequency.setValueAtTime(turningOn ? 1240 : 120, now + 0.035);
      gain.gain.setValueAtTime(0.05, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.09);
      setTimeout(() => void ctx.close().catch(() => undefined), 260);
      return;
    }

    // 1. Krótki, metaliczny "pstryk" przełącznika dźwigniowego (wzmacniacz / kokpit)
    const snapOsc = ctx.createOscillator();
    const snapGain = ctx.createGain();
    snapOsc.type = 'square';
    snapOsc.frequency.setValueAtTime(turningOn ? 320 : 210, now);
    snapOsc.frequency.exponentialRampToValueAtTime(turningOn ? 95 : 65, now + 0.032);
    snapGain.gain.setValueAtTime(0.085, now);
    snapGain.gain.exponentialRampToValueAtTime(0.001, now + 0.036);
    snapOsc.connect(snapGain).connect(ctx.destination);
    snapOsc.start(now);
    snapOsc.stop(now + 0.04);

    // 2. Ciepły impuls potwierdzający uzbrojenie (ON) lub odcięcie (OFF)
    const chimeOsc = ctx.createOscillator();
    const chimeGain = ctx.createGain();
    chimeOsc.type = 'triangle';
    if (turningOn) {
      chimeOsc.frequency.setValueAtTime(440, now + 0.02);
      chimeOsc.frequency.exponentialRampToValueAtTime(740, now + 0.16);
      chimeGain.gain.setValueAtTime(0.001, now + 0.02);
      chimeGain.gain.linearRampToValueAtTime(0.06, now + 0.055);
      chimeGain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      chimeOsc.connect(chimeGain).connect(ctx.destination);
      chimeOsc.start(now + 0.02);
      chimeOsc.stop(now + 0.24);
    } else {
      chimeOsc.frequency.setValueAtTime(280, now + 0.02);
      chimeOsc.frequency.exponentialRampToValueAtTime(140, now + 0.12);
      chimeGain.gain.setValueAtTime(0.04, now + 0.02);
      chimeGain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      chimeOsc.connect(chimeGain).connect(ctx.destination);
      chimeOsc.start(now + 0.02);
      chimeOsc.stop(now + 0.15);
    }

    setTimeout(() => void ctx.close().catch(() => undefined), 400);
  } catch {
    /* Web Audio niedostępne */
  }
}

/** Pionowy przełącznik dźwigniowy (góra = ON, dół = OFF) jak we wzmacniaczu / panelu lotniczym. */
export function AmpVerticalSwitch({
  checked,
  label,
  isHacker,
  onChange,
  onFlash,
}: {
  checked: boolean;
  label: string;
  isHacker: boolean;
  onChange: (next: boolean) => void;
  onFlash?: (kind: 'on' | 'off') => void;
}) {
  const [pulse, setPulse] = useState<'on' | 'off' | null>(null);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, []);

  const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    const next = !checked;
    const kind: 'on' | 'off' = next ? 'on' : 'off';
    playAmpToggleSound(next, isHacker);
    const pt = centerOf(e.currentTarget);
    if (pt) {
      if (isHacker) {
        burst(
          pt.x,
          pt.y,
          next ? ['01', '10', '0x1', 'ACK', '>>', 'OK'] : ['00', 'HALT', '0x0', 'KILL', 'STOP'],
          9,
          78,
          next ? 'hacker-burst on' : 'hacker-burst off',
        );
      } else {
        burst(pt.x, pt.y, next ? ['⚡', '✨', '🟢'] : ['🔴', '🛑', '⚡'], 10, 80);
      }
    }
    setPulse(kind);
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => setPulse(null), 680);
    onFlash?.(kind);
    onChange(next);
  };

  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={`${label}: ${checked ? 'ON' : 'OFF'}`}
      className={`amp-switch ${checked ? 'on' : 'off'} ${pulse === 'on' ? 'sparking-on' : pulse === 'off' ? 'sparking-off' : ''}`}
      onClick={handleClick}
      title={`${label} (${checked ? 'ON' : 'OFF'})`}
    >
      <span className="amp-shockwave" aria-hidden />
      <span className="amp-led" aria-hidden />
      <span className="amp-slot" aria-hidden>
        <span className="amp-lever">
          <i />
          <i />
        </span>
      </span>
    </button>
  );
}

/** Kompaktowy suwak podopcji (np. 🤖 AI / 🔊 Voice) dla pojedynczego zadania w tle. */
export function JobFeatureSlider({
  checked,
  icon,
  label,
  title,
  tone,
  isHacker,
  compact = false,
  onChange,
}: {
  checked: boolean;
  icon: string;
  label: string;
  title?: string;
  tone: 'ai' | 'voice';
  isHacker: boolean;
  compact?: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={`${label}: ${checked ? 'ON' : 'OFF'}`}
      title={title ?? label}
      className={`job-slider tone-${tone} ${checked ? 'on' : 'off'} ${compact ? 'compact' : ''}`}
      onClick={() => {
        const next = !checked;
        playAmpToggleSound(next, isHacker);
        onChange(next);
      }}
    >
      <span className="job-slider-icon" aria-hidden>
        {icon}
      </span>
      {!compact && <span className="job-slider-label">{label}</span>}
      <span className="job-slider-track" aria-hidden>
        <span className="job-slider-thumb" />
      </span>
    </button>
  );
}

/** Selektor dźwięku intro przed każdym komunikatem głosowym (6 wbudowanych + odsłuch + wgrywanie własnego). */
export function IntroSoundPicker({ disabled = false }: { disabled?: boolean }) {
  const { t } = useLang();
  const { snap, patch, uploadIntroSound, deleteIntroSound } = useAutomations();
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);

  if (!snap) return null;
  const current: AirflowIntroSound = snap.config.introSound ?? 'airport';
  const customName = snap.config.customIntroSoundName;
  const customUrl = customIntroSoundUrl(snap.config.customIntroSoundUpdatedAt);

  const options: { id: AirflowIntroSound; label: string; disabled?: boolean }[] = [
    { id: 'none', label: t.afIntroSoundNone },
    { id: 'airport', label: t.afIntroSoundAirport },
    { id: 'bell', label: t.afIntroSoundBell },
    { id: 'alarm', label: t.afIntroSoundAlarm },
    { id: 'sonar', label: t.afIntroSoundSonar },
    { id: 'retro_arcade', label: t.afIntroSoundRetro },
    { id: 'radio_beep', label: t.afIntroSoundRadio },
    {
      id: 'custom',
      label: customName ? `${t.afIntroSoundCustom} (${customName})` : `${t.afIntroSoundCustom} (—)`,
      disabled: !customName,
    },
  ];

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploading(true);
    try {
      await uploadIntroSound(file);
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="auto-voice-field grow">
      <span className="auto-field-label">{t.afIntroSoundLabel}</span>
      <div className="auto-voice-select-row">
        <select
          className="auto-voice-select"
          aria-label={t.afIntroSoundLabel}
          disabled={disabled}
          value={current === 'custom' && !customName ? 'airport' : current}
          onChange={(e) => {
            const next = e.target.value as AirflowIntroSound;
            void patch({ introSound: next });
            if (next !== 'none') void playIntroSound(next, customUrl);
          }}
        >
          {options.map((opt) => (
            <option key={opt.id} value={opt.id} disabled={opt.disabled}>
              {opt.label}
            </option>
          ))}
        </select>
        <button
          type="button"
          className="af-icon-btn"
          disabled={disabled || current === 'none'}
          onClick={() => void playIntroSound(current, customUrl)}
          title={t.afIntroSoundPreview}
          aria-label={t.afIntroSoundPreview}
        >
          ▶
        </button>
        <input ref={fileRef} type="file" accept="audio/*" hidden onChange={(e) => void handleFile(e)} />
        <button
          type="button"
          className="af-test-btn"
          disabled={uploading}
          onClick={() => fileRef.current?.click()}
          title={t.afIntroSoundUpload}
        >
          {uploading ? '↻' : '📁'} {t.afIntroSoundUpload}
        </button>
        {customName && (
          <button
            type="button"
            className="af-icon-btn danger"
            onClick={() => void deleteIntroSound()}
            title={t.afIntroSoundRemove}
            aria-label={t.afIntroSoundRemove}
          >
            ✕
          </button>
        )}
      </div>
    </div>
  );
}

/**
 * Globalny provider Automations (headless): utrzymuje połączenie SSE, odtwarza głos w przeglądarce
 * oraz wyświetla toasty niezależnie od tego, na której zakładce aplikacji jest użytkownik.
 */
export function AutomationsProvider({ children }: { children: ReactNode }) {
  const [snap, setSnap] = useState<AirflowSnapshot | null>(null);
  const [unread, setUnread] = useState(0);
  const [busyJob, setBusyJob] = useState<AirflowJobId | null>(null);
  const [busyAiTask, setBusyAiTask] = useState<string | null>(null);
  const [testingAi, setTestingAi] = useState(false);
  const [checkingMeeting, setCheckingMeeting] = useState(false);
  const [browserVoices, setBrowserVoices] = useState<AirflowVoiceOption[]>(listBrowserVoices);
  const viewingRef = useRef(false);
  const snapRef = useRef<AirflowSnapshot | null>(null);
  snapRef.current = snap;

  // Wykrywanie głosów przeglądarki / OS przez speechSynthesis (w Chrome ładują się asynchronicznie)
  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const refreshVoices = () => setBrowserVoices(listBrowserVoices());
    refreshVoices();
    const synth = window.speechSynthesis;
    synth.addEventListener?.('voiceschanged', refreshVoices);
    return () => synth.removeEventListener?.('voiceschanged', refreshVoices);
  }, []);

  const handleIncomingEvents = useCallback((events: AirflowEvent[]) => {
    if (!events.length) return;
    if (!viewingRef.current) setUnread((n) => n + events.length);

    const head = events[0];
    const tone = head.severity === 'ok' ? 'ok' : head.severity === 'bad' || head.severity === 'warn' ? 'warn' : 'info';
    toast(events.length > 1 && head.kind !== 'ai_summary' ? `${head.title} (+${events.length - 1})` : head.title, tone);

    const cfg = snapRef.current?.config;
    const meetingActive = Boolean(snapRef.current?.meetingStatus?.inMeeting);
    const derivedAudioMode =
      head.audioMode ??
      (cfg?.voiceMode === 'silent'
        ? 'mute'
        : meetingActive && cfg?.meetingPolicy === 'mute'
          ? 'mute'
          : meetingActive && cfg?.meetingPolicy === 'chime_only'
            ? 'chime'
            : 'speak');

    if (derivedAudioMode === 'mute' || (cfg?.voiceMode !== 'browser' && cfg?.voiceMode !== 'macos')) {
      flashMessageActivity(head.kind === 'ai_summary' ? head.spokenText || head.title : head.title);
      return;
    }
    if (cfg?.voiceMode === 'browser') {
      const speakable = events.filter((e) => e.autoSpeak !== false);
      if (speakable.length > 0) {
        const spoken =
          speakable[0].kind === 'ai_summary'
            ? speakable[0].spokenText
            : speakable
                .slice(0, 2)
                .map((e) => e.spokenText)
                .join(' ');
        if (derivedAudioMode === 'chime') {
          void playChimeInBrowser(
            head.title || spoken,
            cfg.introSound,
            customIntroSoundUrl(cfg.customIntroSoundUpdatedAt),
          );
        } else {
          void speakInBrowser(
            spoken,
            cfg.lang,
            cfg.voice,
            cfg.introSound,
            customIntroSoundUrl(cfg.customIntroSoundUpdatedAt),
          );
        }
      }
    }
  }, []);

  useEffect(() => {
    let active = true;
    api
      .airflow()
      .then((s) => active && setSnap(s))
      .catch(() => undefined);

    const unsub = subscribeAirflow((msg) => {
      if (!active) return;
      if (msg.type === 'state') {
        setSnap(msg.snapshot);
      } else if (msg.type === 'events') {
        handleIncomingEvents(msg.events);
      } else if (msg.type === 'speech') {
        if (msg.speech) setSpeechActivity(msg.speech);
        else clearSpeechActivity();
      }
    });
    return () => {
      active = false;
      unsub();
    };
  }, [handleIncomingEvents]);

  const setViewingBoard = useCallback((viewing: boolean) => {
    viewingRef.current = viewing;
    if (viewing) setUnread(0);
  }, []);

  const clearUnread = useCallback(() => setUnread(0), []);

  const patch = useCallback(async (p: AirflowPatchRequest) => {
    try {
      const teams = readSavedReviewTeams();
      const updated = await api.airflowPatch({ ...p, selectedTeams: teams });
      setSnap(updated);
    } catch (e) {
      toast(`😬 ${e instanceof Error ? e.message : String(e)}`, 'warn');
    }
  }, []);

  const runJob = useCallback(async (jobId: AirflowJobId) => {
    setBusyJob(jobId);
    try {
      const teams = readSavedReviewTeams();
      if (snapRef.current && JSON.stringify(teams) !== JSON.stringify(snapRef.current.config.selectedTeams)) {
        await api.airflowPatch({ selectedTeams: teams });
      }
      const updated = await api.airflowRunJob(jobId);
      setSnap(updated);
    } catch (e) {
      toast(`😬 ${e instanceof Error ? e.message : String(e)}`, 'warn');
    } finally {
      setBusyJob(null);
    }
  }, []);

  const testAiSummary = useCallback(async () => {
    setTestingAi(true);
    try {
      await api.airflowTestAiSummary();
    } catch (e) {
      toast(`😬 ${e instanceof Error ? e.message : String(e)}`, 'warn');
    } finally {
      setTestingAi(false);
    }
  }, []);

  const createAiTask = useCallback(async (input: AirflowCustomAiTaskInput): Promise<boolean> => {
    try {
      const updated = await api.airflowCreateAiTask(input);
      setSnap(updated);
      return true;
    } catch (e) {
      toast(`😬 ${e instanceof Error ? e.message : String(e)}`, 'warn');
      return false;
    }
  }, []);

  const updateAiTask = useCallback(async (taskId: string, p: Partial<AirflowCustomAiTaskInput>): Promise<boolean> => {
    try {
      const updated = await api.airflowUpdateAiTask(taskId, p);
      setSnap(updated);
      return true;
    } catch (e) {
      toast(`😬 ${e instanceof Error ? e.message : String(e)}`, 'warn');
      return false;
    }
  }, []);

  const deleteAiTask = useCallback(async (taskId: string) => {
    try {
      const updated = await api.airflowDeleteAiTask(taskId);
      setSnap(updated);
    } catch (e) {
      toast(`😬 ${e instanceof Error ? e.message : String(e)}`, 'warn');
    }
  }, []);

  const runAiTask = useCallback(async (taskId: string) => {
    setBusyAiTask(taskId);
    try {
      const updated = await api.airflowRunAiTask(taskId);
      setSnap(updated);
    } catch (e) {
      toast(`😬 ${e instanceof Error ? e.message : String(e)}`, 'warn');
    } finally {
      setBusyAiTask(null);
    }
  }, []);

  const testVoice = useCallback(async () => {
    try {
      const ev = await api.airflowTestVoice();
      const cfg = snapRef.current?.config;
      if (cfg?.voiceMode === 'silent') {
        void speakInBrowser(
          ev.spokenText,
          cfg.lang,
          cfg.voice,
          cfg.introSound,
          customIntroSoundUrl(cfg.customIntroSoundUpdatedAt),
        );
      } else if (ev.audioMode === 'mute') {
        toast(
          cfg?.lang === 'pl'
            ? '🎧 Wykryto spotkanie — komunikat głosowy wyciszony'
            : cfg?.lang === 'es'
              ? '🎧 Reunión activa — aviso de voz silenciado'
              : '🎧 Meeting active — voice alert muted',
          'info',
        );
      } else if (ev.audioMode === 'chime') {
        toast(
          cfg?.lang === 'pl'
            ? '🔔 Wykryto spotkanie — tylko krótki dźwięk (bez czytania)'
            : cfg?.lang === 'es'
              ? '🔔 Reunión activa — solo sonido corto (sin lectura)'
              : '🔔 Meeting active — short chime only (no speech)',
          'info',
        );
      }
    } catch (e) {
      toast(`😬 ${e instanceof Error ? e.message : String(e)}`, 'warn');
    }
  }, []);

  const checkMeetingNow = useCallback(async () => {
    setCheckingMeeting(true);
    try {
      const updated = await api.airflowCheckMeeting();
      setSnap(updated);
    } catch (e) {
      toast(`😬 ${e instanceof Error ? e.message : String(e)}`, 'warn');
    } finally {
      setCheckingMeeting(false);
    }
  }, []);

  const uploadIntroSound = useCallback(async (file: File) => {
    try {
      if (file.size > 3 * 1024 * 1024) {
        throw new Error('Max audio size is 3 MB.');
      }
      const dataBase64 = await readAudioFileAsBase64(file);
      const updated = await api.airflowUploadIntroSound(file.name, file.type || 'audio/mpeg', dataBase64);
      setSnap(updated);
      toast(`🎵 ${file.name}`, 'ok');
      const url = customIntroSoundUrl(updated.config.customIntroSoundUpdatedAt);
      void playIntroSound('custom', url);
    } catch (e) {
      toast(`😬 ${e instanceof Error ? e.message : String(e)}`, 'warn');
    }
  }, []);

  const deleteIntroSound = useCallback(async () => {
    try {
      const updated = await api.airflowDeleteIntroSound();
      setSnap(updated);
    } catch (e) {
      toast(`😬 ${e instanceof Error ? e.message : String(e)}`, 'warn');
    }
  }, []);

  const replayEventVoice = useCallback((ev: AirflowEvent) => {
    const cur = snapRef.current;
    if (cur?.config.voiceMode === 'macos' && cur.macosSpeechAvailable) {
      void api.airflowTestVoice(ev.spokenText);
    } else {
      void speakInBrowser(
        ev.spokenText,
        cur?.config.lang ?? 'pl',
        cur?.config.voice,
        cur?.config.introSound,
        customIntroSoundUrl(cur?.config.customIntroSoundUpdatedAt),
      );
    }
  }, []);

  const clearEvents = useCallback(async () => {
    try {
      setSnap(await api.airflowClearEvents());
      setUnread(0);
    } catch {
      /* ignore */
    }
  }, []);

  const value = useMemo<AutomationsCtx>(
    () => ({
      snap,
      unread,
      browserVoices,
      busyJob,
      busyAiTask,
      testingAi,
      clearUnread,
      setViewingBoard,
      patch,
      runJob,
      testAiSummary,
      createAiTask,
      updateAiTask,
      deleteAiTask,
      runAiTask,
      testVoice,
      checkMeetingNow,
      checkingMeeting,
      uploadIntroSound,
      deleteIntroSound,
      replayEventVoice,
      clearEvents,
    }),
    [
      snap,
      unread,
      browserVoices,
      busyJob,
      busyAiTask,
      testingAi,
      clearUnread,
      setViewingBoard,
      patch,
      runJob,
      testAiSummary,
      createAiTask,
      updateAiTask,
      deleteAiTask,
      runAiTask,
      testVoice,
      checkMeetingNow,
      checkingMeeting,
      uploadIntroSound,
      deleteIntroSound,
      replayEventVoice,
      clearEvents,
    ],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAutomations(): AutomationsCtx {
  return useContext(Ctx);
}

function formatDurationSec(sec: number, lang: UiLang): string {
  if (sec < 60) return `${sec}s`;
  if (sec < 3600) {
    const m = Math.round(sec / 60);
    return lang === 'pl' ? `${m} min` : `${m}m`;
  }
  const h = Math.round(sec / 3600);
  return `${h}h`;
}

function formatCountdown(iso: string | undefined, nowMs: number, lang: UiLang): string {
  if (!iso) return '—';
  const diff = Math.max(0, Math.round((new Date(iso).getTime() - nowMs) / 1000));
  if (diff <= 1) return lang === 'pl' ? 'za chwilę' : lang === 'es' ? 'ahora' : 'now';
  if (diff < 60) return `${diff}s`;
  if (diff < 3600) {
    const m = Math.floor(diff / 60);
    const s = diff % 60;
    return `${m}m ${s.toString().padStart(2, '0')}s`;
  }
  const h = Math.floor(diff / 3600);
  const m = Math.floor((diff % 3600) / 60);
  return `${h}h ${m}m`;
}

function formatAgo(iso: string | undefined, nowMs: number, lang: UiLang): string {
  if (!iso) return '—';
  const diffSec = Math.max(0, Math.floor((nowMs - new Date(iso).getTime()) / 1000));
  if (diffSec < 10) return lang === 'pl' ? 'teraz' : lang === 'es' ? 'ahora' : 'just now';
  if (diffSec < 60) return lang === 'pl' ? `${diffSec}s temu` : lang === 'es' ? `hace ${diffSec}s` : `${diffSec}s ago`;
  const m = Math.floor(diffSec / 60);
  if (m < 60) return lang === 'pl' ? `${m}m temu` : lang === 'es' ? `hace ${m}m` : `${m}m ago`;
  const h = Math.floor(m / 60);
  return lang === 'pl' ? `${h}h temu` : lang === 'es' ? `hace ${h}h` : `${h}h ago`;
}

function groupProviderModels(models: AiModelOption[]): { ungrouped: AiModelOption[]; grouped: [string, AiModelOption[]][] } {
  const ungrouped: AiModelOption[] = [];
  const map = new Map<string, AiModelOption[]>();
  for (const m of models) {
    if (!m.group) {
      ungrouped.push(m);
    } else {
      const list = map.get(m.group) ?? [];
      list.push(m);
      map.set(m.group, list);
    }
  }
  return { ungrouped, grouped: [...map.entries()] };
}

/** Wielokrotnego użytku pełny selektor dostawcy AI + modelu (z grupowaniem modeli). */
function AiProviderModelPicker({
  providers,
  provider,
  model,
  onProviderChange,
  onModelChange,
  providerLabel,
  modelLabel,
}: {
  providers: AiProviderInfo[];
  provider: AiProvider;
  model: string;
  onProviderChange: (next: AiProvider) => void;
  onModelChange: (next: string) => void;
  providerLabel: string;
  modelLabel: string;
}) {
  const activeProv = providers.find((p) => p.id === provider) ?? providers[0];
  const { ungrouped, grouped } = useMemo(() => groupProviderModels(activeProv.models), [activeProv.models]);
  const modelValid = !model || activeProv.models.some((m) => m.id === model);

  return (
    <div className="auto-ai-picker-row">
      <div className="auto-voice-field">
        <span className="auto-field-label">{providerLabel}</span>
        <div className="airflow-voice-modes" role="radiogroup" aria-label={providerLabel}>
          {providers.map((p) => (
            <button
              key={p.id}
              type="button"
              role="radio"
              aria-checked={provider === p.id}
              className={`af-mode-btn ${provider === p.id ? 'on' : ''}`}
              onClick={() => onProviderChange(p.id)}
              title={p.available ? p.label : `${p.label} (CLI not detected)`}
            >
              {p.emoji} {p.label}
              {!p.available && <span className="muted"> · ?</span>}
            </button>
          ))}
        </div>
      </div>

      <div className="auto-voice-field grow">
        <span className="auto-field-label">{modelLabel}</span>
        <select
          className="auto-voice-select"
          aria-label={modelLabel}
          value={modelValid ? model : ''}
          onChange={(e) => onModelChange(e.target.value)}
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
    </div>
  );
}

interface TaskFormDraft {
  editingId: string | null;
  name: string;
  intervalSec: number;
  provider: AiProvider;
  model: string;
  preset: AirflowAiTaskPreset;
  prompt: string;
  cwd: string;
  repoAccess: boolean;
  speakResult: boolean;
}

function emptyTaskDraft(defaultProvider: AiProvider): TaskFormDraft {
  return {
    editingId: null,
    name: '',
    intervalSec: 1800,
    provider: defaultProvider,
    model: '',
    preset: 'custom',
    prompt: '',
    cwd: '',
    repoAccess: false,
    speakResult: true,
  };
}

/** Pełnoekranowa zakładka Automations (zadania w tle, głos, AI Summary, cykliczne zadania AI, log zdarzeń). */
export function AutomationsBoard() {
  const { lang, t } = useLang();
  const { isHacker } = useVibe();
  const {
    snap,
    browserVoices,
    busyJob,
    busyAiTask,
    testingAi,
    setViewingBoard,
    patch,
    runJob,
    testAiSummary,
    createAiTask,
    updateAiTask,
    deleteAiTask,
    runAiTask,
    testVoice,
    checkMeetingNow,
    checkingMeeting,
    replayEventVoice,
    clearEvents,
  } = useAutomations();
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [providers, setProviders] = useState<AiProviderInfo[]>(FALLBACK_PROVIDERS);
  const [summaryPromptDraft, setSummaryPromptDraft] = useState('');
  const [summaryPromptDirty, setSummaryPromptDirty] = useState(false);
  const [jobPromptDrafts, setJobPromptDrafts] = useState<Partial<Record<AirflowJobId, string>>>({});
  const [jobPromptDirty, setJobPromptDirty] = useState<Partial<Record<AirflowJobId, boolean>>>({});
  const [taskFormOpen, setTaskFormOpen] = useState(false);
  const [taskDraft, setTaskDraft] = useState<TaskFormDraft>(() => emptyTaskDraft('claude'));
  const [savingTask, setSavingTask] = useState(false);
  const [masterFx, setMasterFx] = useState<'on' | 'off' | null>(null);
  const [cardFx, setCardFx] = useState<Record<string, 'on' | 'off'>>({});
  const igniteTimerRef = useRef<number | null>(null);
  const armTimersRef = useRef<Map<string, number>>(new Map());

  const flashCard = useCallback((cardKey: string, kind: 'on' | 'off') => {
    setCardFx((prev) => ({ ...prev, [cardKey]: kind }));
    const prevTimer = armTimersRef.current.get(cardKey);
    if (prevTimer) window.clearTimeout(prevTimer);
    const tId = window.setTimeout(() => {
      setCardFx((prev) => {
        if (!(cardKey in prev)) return prev;
        const copy = { ...prev };
        delete copy[cardKey];
        return copy;
      });
      armTimersRef.current.delete(cardKey);
    }, 720);
    armTimersRef.current.set(cardKey, tId);
  }, []);

  useEffect(() => {
    setViewingBoard(true);
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => {
      setViewingBoard(false);
      window.clearInterval(id);
      if (igniteTimerRef.current) window.clearTimeout(igniteTimerRef.current);
      for (const tId of armTimersRef.current.values()) window.clearTimeout(tId);
      armTimersRef.current.clear();
    };
  }, [setViewingBoard]);

  useEffect(() => {
    api
      .providers()
      .then((res) => {
        if (res.providers.length) setProviders(res.providers);
      })
      .catch(() => undefined);
  }, []);

  // Synchronizuj lokalny draft customPrompt z backendem, gdy użytkownik akurat nie edytuje
  const backendSummaryPrompt = snap?.config.aiSummary?.customPrompt ?? '';
  useEffect(() => {
    if (!summaryPromptDirty) {
      setSummaryPromptDraft(backendSummaryPrompt);
    }
  }, [backendSummaryPrompt, summaryPromptDirty]);

  // Synchronizuj lokalne drafty dodatkowego promptu per job
  const myPrsJobPrompt = snap?.config.jobs['my-prs-watch']?.aiPrompt ?? '';
  const revJobPrompt = snap?.config.jobs['review-radar-watch']?.aiPrompt ?? '';
  useEffect(() => {
    setJobPromptDrafts((prev) => ({
      'my-prs-watch': jobPromptDirty['my-prs-watch'] ? prev['my-prs-watch'] : myPrsJobPrompt,
      'review-radar-watch': jobPromptDirty['review-radar-watch'] ? prev['review-radar-watch'] : revJobPrompt,
    }));
  }, [myPrsJobPrompt, revJobPrompt, jobPromptDirty]);

  const activeVoices: AirflowVoiceOption[] = useMemo(() => {
    if (!snap) return [];
    return snap.config.voiceMode === 'macos' && snap.macosSpeechAvailable ? snap.systemVoices : browserVoices;
  }, [snap, browserVoices]);

  const voiceLang = snap?.config.lang ?? lang;
  const matchingVoices = useMemo(() => {
    const filtered = activeVoices.filter((v) => localeMatchesLang(v.locale, voiceLang));
    return [...filtered].sort(
      (a, b) =>
        browserVoiceScore(b.name, b.locale, voiceLang) - browserVoiceScore(a.name, a.locale, voiceLang) ||
        a.name.localeCompare(b.name),
    );
  }, [activeVoices, voiceLang]);
  const defaultAutoVoiceName = useMemo(
    () => (snap?.config.voiceMode === 'browser' ? pickDefaultBrowserVoiceName(activeVoices, voiceLang) : undefined),
    [snap?.config.voiceMode, activeVoices, voiceLang],
  );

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

  const taskPresets: { id: AirflowAiTaskPreset; label: string }[] = useMemo(
    () => [
      { id: 'custom', label: t.afTaskPresetCustom },
      { id: 'pr_digest', label: t.afTaskPresetPrDigest },
      { id: 'review_queue', label: t.afTaskPresetReviewQueue },
      { id: 'repo_health', label: t.afTaskPresetRepoHealth },
      { id: 'standup_prep', label: t.afTaskPresetStandupPrep },
    ],
    [t],
  );

  if (!snap) {
    return (
      <section className="my-prs-board focused automations-board">
        <div className="my-prs-shell">
          <div className="my-prs-skeleton">
            <div className="skel-row" />
            <div className="skel-row" />
          </div>
        </div>
      </section>
    );
  }

  const isOn = snap.config.enabled;
  const aiSummary = snap.config.aiSummary ?? {
    enabled: false,
    provider: 'claude' as const,
    model: '',
    preset: 'voice_brief' as const,
    customPrompt: '',
  };
  const customTasks = snap.customAiTasks ?? [];
  const selectedVoice = snap.config.voice ?? '';
  const selectedVoiceStillExists =
    !selectedVoice || matchingVoices.some((v) => v.name.toLowerCase() === selectedVoice.toLowerCase());

  const handleVoiceLangChange = (nextLang: UiLang) => {
    const prefix = nextLang === 'pl' ? 'pl' : nextLang === 'es' ? 'es' : 'en';
    const curVoiceObj = activeVoices.find((v) => v.name.toLowerCase() === selectedVoice.toLowerCase());
    const loc = curVoiceObj?.locale.toLowerCase() ?? '';
    const matchesNext = loc === prefix || loc.startsWith(`${prefix}_`) || loc.startsWith(`${prefix}-`);
    const resetVoice = Boolean(selectedVoice) && !matchesNext;
    void patch({ lang: nextLang, ...(resetVoice ? { voice: '' } : {}) });
  };

  const handleVoiceModeChange = (nextMode: AirflowVoiceMode) => {
    void patch({ voiceMode: nextMode, voice: '' });
  };

  const commitSummaryPrompt = () => {
    if (!summaryPromptDirty) return;
    setSummaryPromptDirty(false);
    void patch({ aiSummary: { customPrompt: summaryPromptDraft } });
  };

  const commitJobPrompt = (jobId: AirflowJobId) => {
    if (!jobPromptDirty[jobId]) return;
    setJobPromptDirty((prev) => ({ ...prev, [jobId]: false }));
    void patch({ jobs: { [jobId]: { aiPrompt: jobPromptDrafts[jobId] ?? '' } } });
  };

  const openNewTaskForm = () => {
    setTaskDraft(emptyTaskDraft(aiSummary.provider));
    setTaskFormOpen(true);
  };

  const openEditTaskForm = (task: AirflowCustomAiTaskState) => {
    setTaskDraft({
      editingId: task.id,
      name: task.name,
      intervalSec: task.intervalSec,
      provider: task.provider,
      model: task.model,
      preset: task.preset,
      prompt: task.prompt,
      cwd: task.cwd ?? '',
      repoAccess: task.repoAccess,
      speakResult: task.speakResult,
    });
    setTaskFormOpen(true);
  };

  const submitTaskForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskDraft.name.trim() || savingTask) return;
    setSavingTask(true);
    try {
      const payload: AirflowCustomAiTaskInput = {
        name: taskDraft.name.trim(),
        intervalSec: taskDraft.intervalSec,
        provider: taskDraft.provider,
        model: taskDraft.model,
        preset: taskDraft.preset,
        prompt: taskDraft.prompt,
        cwd: taskDraft.cwd.trim() || undefined,
        repoAccess: taskDraft.repoAccess,
        speakResult: taskDraft.speakResult,
      };
      const ok = taskDraft.editingId
        ? await updateAiTask(taskDraft.editingId, payload)
        : await createAiTask({ ...payload, enabled: true });
      if (ok) {
        setTaskFormOpen(false);
        setTaskDraft(emptyTaskDraft(aiSummary.provider));
      }
    } finally {
      setSavingTask(false);
    }
  };

  const providerLabelFor = (provId: AiProvider, modelId?: string) => {
    const prov = providers.find((p) => p.id === provId);
    const modelObj = modelId ? prov?.models.find((m) => m.id === modelId) : undefined;
    const pText = prov ? `${prov.emoji} ${prov.label}` : provId;
    const mText = modelObj ? modelObj.label : modelId || 'Default';
    return `${pText} · ${mText}`;
  };

  const handleMasterToggle = (e: React.MouseEvent<HTMLButtonElement>) => {
    const turningOn = !isOn;
    playCockpitSound(turningOn, isHacker);
    const pt = centerOf(e.currentTarget);
    if (pt) {
      if (isHacker) {
        burst(
          pt.x,
          pt.y,
          turningOn
            ? ['01', '10', '0xFF', 'ARMED', 'SYS_OK', '>>', '1', 'ACK']
            : ['00', 'HALT', 'SIGTERM', '0x00', 'KILL', 'OFF', '0'],
          turningOn ? 18 : 14,
          turningOn ? 155 : 130,
          turningOn ? 'hacker-burst on' : 'hacker-burst off',
        );
      } else {
        burst(
          pt.x,
          pt.y,
          turningOn ? ['✈️', '⚡', '🚀', '💚', '✨', '🔥'] : ['🔴', '🛑', '⚡', '💥'],
          turningOn ? 22 : 16,
          turningOn ? 175 : 145,
        );
      }
    }
    setMasterFx(turningOn ? 'on' : 'off');
    if (igniteTimerRef.current) window.clearTimeout(igniteTimerRef.current);
    igniteTimerRef.current = window.setTimeout(() => setMasterFx(null), 1000);
    void patch({ enabled: turningOn });
  };

  return (
    <section
      id="automations"
      className={`my-prs-board focused automations-board ${isOn ? 'engaged' : ''} ${masterFx === 'on' ? 'igniting' : masterFx === 'off' ? 'shutting-down' : ''}`}
      aria-labelledby="automations-heading"
    >
      <div className="my-prs-shell">
        <div className="my-prs-head">
          <div className="my-prs-head-left">
            <div className="my-prs-title-row">
              <h2 id="automations-heading">
                <span className="my-prs-icon" aria-hidden>
                  {isHacker ? '[AUTO]' : '⚡'}
                </span>
                {t.afTitle}
              </h2>
              <span className={`auto-state-pill ${isOn ? 'on' : ''}`}>
                <span className={`af-dot ${isOn ? 'live' : ''}`} />
                {isOn ? t.afStateOn : t.afStateOff}
              </span>
            </div>
            <p className="my-prs-sub">{t.afSubtitle}</p>
          </div>

          <div className="my-prs-head-actions">
            <button type="button" className="af-test-btn" onClick={() => void testVoice()} title={t.afTestVoiceTitle}>
              🔊 {t.afTestVoice}
            </button>
            <button
              type="button"
              role="switch"
              aria-checked={isOn}
              aria-label={`${t.afTitle}: ${isOn ? 'ON' : 'OFF'}`}
              className={`cockpit-switch ${isOn ? 'on' : 'off'} ${masterFx === 'on' ? 'igniting' : masterFx === 'off' ? 'shutting-down' : ''}`}
              onClick={handleMasterToggle}
            >
              <span className="cockpit-shockwave" aria-hidden />
              <span className="cockpit-shockwave delay" aria-hidden />
              <span className="cockpit-track" aria-hidden>
                <span className={`cockpit-label on ${isOn ? 'active' : ''}`}>ON</span>
                <span className={`cockpit-label off ${!isOn ? 'active' : ''}`}>OFF</span>
              </span>
              <span className="cockpit-knob" aria-hidden>
                <span className="cockpit-led" />
                <span className="cockpit-grip">
                  <i />
                  <i />
                  <i />
                </span>
                <span className="cockpit-plane">{isHacker ? (isOn ? '1' : '0') : isOn ? '✈' : '⏸'}</span>
              </span>
            </button>
          </div>
        </div>

        {/* Panel konfiguracji głosu: tryb, język komunikatów, wykryte głosy systemowe */}
        <div className="auto-voice-card">
          <div className="auto-voice-field">
            <span className="auto-field-label">{t.afVoiceLabel}</span>
            <div className="airflow-voice-modes" role="radiogroup" aria-label={t.afVoiceLabel}>
              {snap.macosSpeechAvailable && (
                <button
                  type="button"
                  role="radio"
                  aria-checked={snap.config.voiceMode === 'macos'}
                  className={`af-mode-btn ${snap.config.voiceMode === 'macos' ? 'on' : ''}`}
                  onClick={() => handleVoiceModeChange('macos')}
                  title={t.afVoiceMacHint}
                >
                  🖥️ macOS say
                </button>
              )}
              <button
                type="button"
                role="radio"
                aria-checked={snap.config.voiceMode === 'browser'}
                className={`af-mode-btn ${snap.config.voiceMode === 'browser' ? 'on' : ''}`}
                onClick={() => handleVoiceModeChange('browser')}
                title={t.afVoiceBrowserHint}
              >
                🌐 {t.afVoiceBrowser}
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={snap.config.voiceMode === 'silent'}
                className={`af-mode-btn ${snap.config.voiceMode === 'silent' ? 'on' : ''}`}
                onClick={() => handleVoiceModeChange('silent')}
              >
                🔇 {t.afVoiceSilent}
              </button>
            </div>
          </div>

          <div className="auto-voice-field">
            <span className="auto-field-label">{t.afVoiceLangLabel}</span>
            <div className="airflow-voice-modes" role="radiogroup" aria-label={t.afVoiceLangLabel}>
              {VOICE_LANG_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  role="radio"
                  aria-checked={voiceLang === opt.id}
                  className={`af-mode-btn ${voiceLang === opt.id ? 'on' : ''}`}
                  onClick={() => handleVoiceLangChange(opt.id)}
                >
                  {opt.flag} {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="auto-voice-field grow">
            <span className="auto-field-label">
              {t.afSystemVoiceLabel}{' '}
              <span className="muted">({t.afVoicesDetected(matchingVoices.length)})</span>
            </span>
            <div className="auto-voice-select-row">
              <select
                className="auto-voice-select"
                aria-label={t.afSystemVoiceLabel}
                disabled={snap.config.voiceMode === 'silent'}
                value={selectedVoiceStillExists ? selectedVoice : ''}
                onChange={(e) => void patch({ voice: e.target.value })}
              >
                <option value="">
                  ✨ {defaultAutoVoiceName ? `${t.afVoiceAuto} · ${defaultAutoVoiceName}` : t.afVoiceAuto}
                </option>
                {matchingVoices.map((v) => (
                  <option key={v.name} value={v.name}>
                    {v.name} ({v.locale})
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="af-test-btn"
                onClick={() => void testVoice()}
                title={t.afTestVoiceTitle}
              >
                🔊 {t.afTestVoice}
              </button>
            </div>
          </div>

          <IntroSoundPicker disabled={snap.config.voiceMode === 'silent'} />

          {/* Wykrywanie aktywnego spotkania (Zoom / Meet / Teams / mikrofon) */}
          <div className="auto-voice-field auto-meeting-field">
            <div className="auto-meeting-head">
              <span className="auto-field-label" title={t.afMeetingHint}>
                🎧 {t.afMeetingLabel}
              </span>
              <span
                className={`auto-meeting-pill ${snap.meetingStatus?.inMeeting ? 'active' : 'idle'}`}
                title={t.afMeetingHint}
              >
                {snap.meetingStatus?.inMeeting
                  ? `🔴 ${t.afMeetingStatusActive(
                      (snap.meetingStatus.signals ?? []).map((s) => s.label).join(', ') || 'Meeting',
                    )}`
                  : `✓ ${t.afMeetingStatusIdle}`}
              </span>
            </div>
            <div className="auto-meeting-controls">
              <div className="airflow-voice-modes" role="radiogroup" aria-label={t.afMeetingLabel}>
                {(
                  [
                    { id: 'allow', icon: '🔊', label: t.afMeetingAllow },
                    { id: 'chime_only', icon: '🔔', label: t.afMeetingChimeOnly },
                    { id: 'mute', icon: '🔇', label: t.afMeetingMute },
                  ] as { id: AirflowMeetingPolicy; icon: string; label: string }[]
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    role="radio"
                    aria-checked={(snap.config.meetingPolicy ?? 'chime_only') === opt.id}
                    disabled={snap.config.voiceMode === 'silent'}
                    className={`af-mode-btn ${(snap.config.meetingPolicy ?? 'chime_only') === opt.id ? 'on' : ''}`}
                    onClick={() => void patch({ meetingPolicy: opt.id })}
                  >
                    {opt.icon} {opt.label}
                  </button>
                ))}
              </div>
              <div className="auto-meeting-actions">
                <button
                  type="button"
                  className={`af-mode-btn ${snap.config.meetingManualActive ? 'on' : ''}`}
                  onClick={() => void patch({ meetingManualActive: !snap.config.meetingManualActive })}
                  title={t.afMeetingHint}
                >
                  🎧 {snap.config.meetingManualActive ? t.afMeetingManualOn : t.afMeetingManualOff}
                </button>
                {snap.meetingStatus?.supported && (
                  <button
                    type="button"
                    className="af-test-btn"
                    disabled={checkingMeeting}
                    onClick={() => void checkMeetingNow()}
                  >
                    {checkingMeeting ? '↻' : '🔍'} {t.afMeetingRecheck}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Globalne ustawienia stylu wypowiadania i silnika AI (wspólne dla wszystkich zadań z włączonym AI) */}
        <div
          className={`auto-ai-card ${snap.jobs.some((j) => Boolean(j.useAi)) || customTasks.length > 0 ? 'enabled' : ''} ${cardFx['ai-summary'] === 'on' ? 'card-armed' : cardFx['ai-summary'] === 'off' ? 'card-disarmed' : ''}`}
        >
          <div className="auto-ai-card-head">
            <div className="af-job-check auto-ai-toggle">
              <div>
                <strong>🤖 {t.afAiSummaryTitle}</strong>
                <div className="auto-ai-sub muted">{t.afAiSummarySub}</div>
              </div>
            </div>
            <div className="auto-ai-head-actions">
              <span className="auto-close-pill" title={t.afTaskAutoCloseNote}>
                🔒 {t.afTaskAutoCloseNote}
              </span>
              <button
                type="button"
                className="af-test-btn"
                disabled={testingAi}
                onClick={() => {
                  commitSummaryPrompt();
                  void testAiSummary();
                }}
              >
                {testingAi ? `↻ ${t.afAiTesting}` : `✨ ${t.afAiTestSummary}`}
              </button>
            </div>
          </div>

          <div className="auto-ai-body">
              <AiProviderModelPicker
                providers={providers}
                provider={aiSummary.provider}
                model={aiSummary.model}
                onProviderChange={(next) => void patch({ aiSummary: { provider: next, model: '' } })}
                onModelChange={(next) => void patch({ aiSummary: { model: next } })}
                providerLabel={t.afAiProviderLabel}
                modelLabel={t.afAiModelLabel}
              />

              <div className="auto-ai-preset-row">
                <div className="auto-voice-field">
                  <span className="auto-field-label">{t.afAiPresetLabel}</span>
                  <select
                    className="auto-voice-select"
                    aria-label={t.afAiPresetLabel}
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

                <div className="auto-voice-field grow">
                  <span className="auto-field-label">{t.afAiCustomPromptLabel}</span>
                  <textarea
                    className="auto-prompt-textarea"
                    rows={2}
                    placeholder={t.afAiCustomPromptPh}
                    value={summaryPromptDraft}
                    onChange={(e) => {
                      setSummaryPromptDraft(e.target.value);
                      setSummaryPromptDirty(true);
                    }}
                    onBlur={commitSummaryPrompt}
                  />
                </div>
              </div>
            </div>
        </div>

        {/* Dwukolumnowy układ: po lewej watchery PR + cykliczne zadania AI, po prawej live feed */}
        <div className="auto-main-grid">
          <div className="auto-col">
            <div className="airflow-section-head">
              <span>{t.afJobsHeading}</span>
              <span className="muted">{t.afBaselineNote}</span>
            </div>
            <div className="airflow-jobs">
              {snap.jobs.map((job) => {
                const running = job.status === 'running' || busyJob === job.id;
                const title = job.id === 'my-prs-watch' ? t.afJobMyPrs : t.afJobReviewRadar;
                const desc = job.id === 'my-prs-watch' ? t.afJobMyPrsDesc : t.afJobReviewRadarDesc;
                const jobFx = cardFx[`job:${job.id}`];
                return (
                  <div
                    key={job.id}
                    className={`af-job ${job.enabled && isOn ? 'active' : ''} ${jobFx === 'on' ? 'card-armed' : jobFx === 'off' ? 'card-disarmed' : ''}`}
                  >
                    <div className="af-job-top">
                      <div className="af-job-check">
                        <AmpVerticalSwitch
                          checked={job.enabled}
                          label={title}
                          isHacker={isHacker}
                          onChange={(next) => void patch({ jobs: { [job.id]: { enabled: next } } })}
                          onFlash={(kind) => flashCard(`job:${job.id}`, kind)}
                        />
                        <strong>{title}</strong>
                      </div>
                      <div className="af-job-controls">
                        <select
                          aria-label={t.afIntervalLabel}
                          className="af-interval-select"
                          value={job.intervalSec}
                          onChange={(e) => void patch({ jobs: { [job.id]: { intervalSec: Number(e.target.value) } } })}
                        >
                          {INTERVAL_OPTIONS.map((sec) => (
                            <option key={sec} value={sec}>
                              ⏱ {formatDurationSec(sec, lang)}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          className="af-run-btn"
                          disabled={running}
                          onClick={() => void runJob(job.id)}
                          title={t.afRunNow}
                        >
                          {running ? '↻' : '▶'}
                        </button>
                      </div>
                    </div>
                    <div className="af-job-desc muted">{desc}</div>
                    <div className="af-job-toggles">
                      <JobFeatureSlider
                        checked={Boolean(job.useAi)}
                        icon={isHacker ? '[AI]' : '🤖'}
                        label={t.afJobAiToggle}
                        title={t.afJobAiHint}
                        tone="ai"
                        isHacker={isHacker}
                        onChange={(next) => void patch({ jobs: { [job.id]: { useAi: next } } })}
                      />
                      <JobFeatureSlider
                        checked={job.voiceEnabled !== false}
                        icon={isHacker ? '[TTS]' : '🔊'}
                        label={t.afJobVoiceToggle}
                        title={t.afJobVoiceHint}
                        tone="voice"
                        isHacker={isHacker}
                        onChange={(next) => void patch({ jobs: { [job.id]: { voiceEnabled: next } } })}
                      />
                    </div>
                    {Boolean(job.useAi) && (
                      <div className="af-job-ai-prompt">
                        <span className="auto-field-label">{t.afJobAiPromptLabel}</span>
                        <textarea
                          className="auto-prompt-textarea compact"
                          rows={2}
                          placeholder={t.afJobAiPromptPh}
                          value={jobPromptDrafts[job.id] ?? ''}
                          onChange={(e) => {
                            const val = e.target.value;
                            setJobPromptDrafts((prev) => ({ ...prev, [job.id]: val }));
                            setJobPromptDirty((prev) => ({ ...prev, [job.id]: true }));
                          }}
                          onBlur={() => commitJobPrompt(job.id)}
                        />
                      </div>
                    )}
                    <div className="af-job-meta">
                      <span className={`af-status st-${running ? 'running' : job.status}`}>
                        {running
                          ? t.afStatusRunning
                          : job.status === 'ok'
                            ? `✓ ${job.trackedCount} PR`
                            : job.status === 'error'
                              ? '⚠ Error'
                              : '○ Idle'}
                      </span>
                      {job.lastRunAt && (
                        <span className="muted">
                          {t.afLastRun}: {formatAgo(job.lastRunAt, nowMs, lang)}
                        </span>
                      )}
                      {isOn && job.enabled && job.nextRunAt && (
                        <span className="muted">
                          · {t.afNextRun}: {formatCountdown(job.nextRunAt, nowMs, lang)}
                        </span>
                      )}
                    </div>
                    {job.lastError && <div className="af-job-err">{job.lastError}</div>}
                  </div>
                );
              })}
            </div>

            {/* Sekcja cyklicznych własnych zadań AI (one-shot, auto-close po wykonaniu) */}
            <div className="auto-custom-tasks-section">
              <div className="airflow-section-head">
                <div>
                  <span>🤖 {t.afCustomTasksHeading} ({customTasks.length})</span>
                  <div className="auto-section-sub muted">{t.afCustomTasksSub}</div>
                </div>
                <button
                  type="button"
                  className="af-test-btn primary"
                  onClick={() => (taskFormOpen && !taskDraft.editingId ? setTaskFormOpen(false) : openNewTaskForm())}
                >
                  {taskFormOpen && !taskDraft.editingId ? t.cancel : t.afAddAiTask}
                </button>
              </div>

              {taskFormOpen && (
                <form className="auto-task-form" onSubmit={(e) => void submitTaskForm(e)}>
                  <div className="auto-task-form-row">
                    <div className="auto-voice-field grow">
                      <span className="auto-field-label">{t.afTaskNameLabel}</span>
                      <input
                        type="text"
                        className="auto-text-input"
                        required
                        maxLength={100}
                        placeholder={t.afTaskNamePh}
                        value={taskDraft.name}
                        onChange={(e) => setTaskDraft((d) => ({ ...d, name: e.target.value }))}
                      />
                    </div>
                    <div className="auto-voice-field">
                      <span className="auto-field-label">{t.afIntervalLabel}</span>
                      <select
                        className="auto-voice-select"
                        value={taskDraft.intervalSec}
                        onChange={(e) => setTaskDraft((d) => ({ ...d, intervalSec: Number(e.target.value) }))}
                      >
                        {AI_TASK_INTERVAL_OPTIONS.map((sec) => (
                          <option key={sec} value={sec}>
                            ⏱ {formatDurationSec(sec, lang)}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <AiProviderModelPicker
                    providers={providers}
                    provider={taskDraft.provider}
                    model={taskDraft.model}
                    onProviderChange={(next) => setTaskDraft((d) => ({ ...d, provider: next, model: '' }))}
                    onModelChange={(next) => setTaskDraft((d) => ({ ...d, model: next }))}
                    providerLabel={t.afAiProviderLabel}
                    modelLabel={t.afAiModelLabel}
                  />

                  <div className="auto-task-form-row">
                    <div className="auto-voice-field grow">
                      <span className="auto-field-label">{t.afTaskPresetLabel}</span>
                      <select
                        className="auto-voice-select"
                        value={taskDraft.preset}
                        onChange={(e) => {
                          const nextPreset = e.target.value as AirflowAiTaskPreset;
                          setTaskDraft((d) => ({
                            ...d,
                            preset: nextPreset,
                            repoAccess: nextPreset === 'repo_health' ? true : d.repoAccess,
                          }));
                        }}
                      >
                        {taskPresets.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="auto-voice-field grow">
                      <span className="auto-field-label">{t.afTaskCwdLabel}</span>
                      <input
                        type="text"
                        className="auto-text-input"
                        placeholder={t.afTaskCwdPh}
                        value={taskDraft.cwd}
                        onChange={(e) => setTaskDraft((d) => ({ ...d, cwd: e.target.value }))}
                      />
                    </div>
                  </div>

                  <div className="auto-voice-field">
                    <span className="auto-field-label">{t.afTaskPromptLabel}</span>
                    <textarea
                      className="auto-prompt-textarea"
                      rows={3}
                      placeholder={t.afTaskPromptPh}
                      value={taskDraft.prompt}
                      onChange={(e) => setTaskDraft((d) => ({ ...d, prompt: e.target.value }))}
                    />
                  </div>

                  <div className="auto-task-checks">
                    <label className="af-job-check">
                      <input
                        type="checkbox"
                        checked={taskDraft.repoAccess}
                        onChange={(e) => setTaskDraft((d) => ({ ...d, repoAccess: e.target.checked }))}
                      />
                      <span>{t.afTaskRepoAccess}</span>
                    </label>
                    <label className="af-job-check">
                      <input
                        type="checkbox"
                        checked={taskDraft.speakResult}
                        onChange={(e) => setTaskDraft((d) => ({ ...d, speakResult: e.target.checked }))}
                      />
                      <span>🔊 {t.afTaskSpeakResult}</span>
                    </label>
                  </div>

                  <div className="auto-task-form-foot">
                    <span className="muted">🔒 {t.afTaskAutoCloseNote}</span>
                    <div className="auto-task-form-btns">
                      <button type="button" className="ghost" onClick={() => setTaskFormOpen(false)}>
                        {t.cancel}
                      </button>
                      <button type="submit" className="af-test-btn primary" disabled={savingTask || !taskDraft.name.trim()}>
                        {taskDraft.editingId ? t.afTaskSave : t.afTaskCreate}
                      </button>
                    </div>
                  </div>
                </form>
              )}

              {customTasks.length === 0 ? (
                <div className="af-events-empty muted">{t.afCustomTasksEmpty}</div>
              ) : (
                <div className="airflow-jobs">
                  {customTasks.map((task) => {
                    const running = task.status === 'running' || busyAiTask === task.id;
                    const presetLabel = taskPresets.find((p) => p.id === task.preset)?.label ?? task.preset;
                    const taskFx = cardFx[`task:${task.id}`];
                    return (
                      <div
                        key={task.id}
                        className={`af-job auto-ai-task-card ${task.enabled && isOn ? 'active' : ''} ${taskFx === 'on' ? 'card-armed' : taskFx === 'off' ? 'card-disarmed' : ''}`}
                      >
                        <div className="af-job-top">
                          <div className="af-job-check">
                            <AmpVerticalSwitch
                              checked={task.enabled}
                              label={task.name}
                              isHacker={isHacker}
                              onChange={(next) => void updateAiTask(task.id, { enabled: next })}
                              onFlash={(kind) => flashCard(`task:${task.id}`, kind)}
                            />
                            <strong>{task.name}</strong>
                          </div>
                          <div className="af-job-controls">
                            <select
                              aria-label={t.afIntervalLabel}
                              className="af-interval-select"
                              value={task.intervalSec}
                              onChange={(e) => void updateAiTask(task.id, { intervalSec: Number(e.target.value) })}
                            >
                              {AI_TASK_INTERVAL_OPTIONS.map((sec) => (
                                <option key={sec} value={sec}>
                                  ⏱ {formatDurationSec(sec, lang)}
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              className="af-run-btn"
                              disabled={running}
                              onClick={() => void runAiTask(task.id)}
                              title={t.afRunNow}
                            >
                              {running ? '↻' : '▶'}
                            </button>
                            <button
                              type="button"
                              className="af-icon-btn"
                              onClick={() => openEditTaskForm(task)}
                              title={t.afTaskEdit}
                              aria-label={t.afTaskEdit}
                            >
                              ✎
                            </button>
                            <button
                              type="button"
                              className="af-icon-btn danger"
                              onClick={() => void deleteAiTask(task.id)}
                              title={t.afTaskDelete}
                              aria-label={t.afTaskDelete}
                            >
                              ✕
                            </button>
                          </div>
                        </div>

                        <div className="auto-task-badges">
                          <span className="auto-mini-pill">{providerLabelFor(task.provider, task.model)}</span>
                          <span className="auto-mini-pill">{presetLabel}</span>
                          {task.repoAccess && <span className="auto-mini-pill">📁 repo</span>}
                          {task.speakResult && <span className="auto-mini-pill">🔊 voice</span>}
                        </div>

                        {task.prompt.trim() && <div className="af-job-desc muted auto-task-prompt-preview">{task.prompt}</div>}

                        <div className="af-job-meta">
                          <span className={`af-status st-${running ? 'running' : task.status}`}>
                            {running
                              ? t.afStatusRunning
                              : task.status === 'ok'
                                ? `✓ ${task.runsCount}×`
                                : task.status === 'error'
                                  ? '⚠ Error'
                                  : '○ Idle'}
                          </span>
                          {task.lastRunAt && (
                            <span className="muted">
                              {t.afLastRun}: {formatAgo(task.lastRunAt, nowMs, lang)}
                            </span>
                          )}
                          {isOn && task.enabled && task.nextRunAt && (
                            <span className="muted">
                              · {t.afNextRun}: {formatCountdown(task.nextRunAt, nowMs, lang)}
                            </span>
                          )}
                          {task.lastDurationMs !== undefined && (
                            <span className="muted">· {(task.lastDurationMs / 1000).toFixed(1)}s</span>
                          )}
                        </div>

                        {task.lastError && <div className="af-job-err">{task.lastError}</div>}

                        {task.lastOutput && (
                          <details className="auto-task-output">
                            <summary>{t.afTaskLastOutput}</summary>
                            <pre className="auto-task-output-pre">{task.lastOutput}</pre>
                          </details>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          <div className="auto-col">
            <div className="airflow-section-head">
              <span>
                {t.afEventsHeading} ({snap.events.length})
              </span>
              {snap.events.length > 0 && (
                <button type="button" className="ghost af-clear-btn" onClick={() => void clearEvents()}>
                  {t.afClearEvents}
                </button>
              )}
            </div>
            {snap.events.length === 0 ? (
              <div className="af-events-empty muted">{t.afEventsEmpty}</div>
            ) : (
              <ul className="af-events-list tall">
                {snap.events.slice(0, 30).map((ev) => (
                  <li key={ev.id} className={`af-event sev-${ev.severity}`}>
                    <div className="af-event-main">
                      <div className="af-event-title">
                        {ev.prUrl ? (
                          <a href={ev.prUrl} target="_blank" rel="noopener noreferrer">
                            {ev.title} ↗
                          </a>
                        ) : (
                          <span>{ev.title}</span>
                        )}
                      </div>
                      <div className="af-event-sub muted">
                        <span>{formatAgo(ev.createdAt, nowMs, lang)}</span>
                        {ev.aiProvider && (
                          <span className="auto-ev-ai-tag">
                            · 🤖 {ev.aiProvider}
                            {ev.aiModel ? ` / ${ev.aiModel}` : ''}
                          </span>
                        )}
                        {ev.prTitle && <span>· {ev.prTitle}</span>}
                      </div>
                      {ev.detail && <div className="auto-event-detail">{ev.detail}</div>}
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
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
