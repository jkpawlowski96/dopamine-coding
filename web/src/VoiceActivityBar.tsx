import { useEffect, useRef, useState } from 'react';
import { useLang } from './i18n';
import { useSpeechActivity, type SpeechActivity } from './speechActivity';
import { useVibe } from './theme';

const LABELS = {
  en: { speaking: 'AI speaking', intro: 'Incoming', message: 'Message' },
  pl: { speaking: 'AI mówi', intro: 'Komunikat', message: 'Wiadomość' },
  es: { speaking: 'IA habla', intro: 'Entrante', message: 'Mensaje' },
} as const;

function readVar(el: Element, name: string, fallback: string): string {
  const v = getComputedStyle(el).getPropertyValue(name).trim();
  return v || fallback;
}

/** Sci-fi waveform: mirrored bars + oscilloscope line, procedurally modulated like speech syllables. */
function Waveform({ activity }: { activity: SpeechActivity }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const activityRef = useRef(activity);
  activityRef.current = activity;
  const { vibe, hackerAccent } = useVibe();

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const resize = () => {
      const r = canvas.getBoundingClientRect();
      canvas.width = Math.max(1, Math.round(r.width * dpr));
      canvas.height = Math.max(1, Math.round(r.height * dpr));
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    const c1 = readVar(canvas, '--voice-c1', '#a855f7');
    const c2 = readVar(canvas, '--voice-c2', '#ff2e88');
    const c3 = readVar(canvas, '--voice-c3', '#22d3ee');
    const calm = vibe === 'zen';

    let raf = 0;
    let level = 0;
    const t0 = performance.now();
    const draw = (now: number) => {
      const a = activityRef.current;
      const t = (now - t0) / 1000;
      const w = canvas.width;
      const h = canvas.height;
      const mid = h / 2;
      ctx.clearRect(0, 0, w, h);

      // Speech-like envelope: syllables (~5 Hz) × words (~1.6 Hz) + jitter; intro = soft pulse
      let target: number;
      if (a.phase === 'intro') target = 0.25 + 0.2 * Math.sin(t * 9);
      else if (a.source === 'message') target = 0.32 + 0.12 * Math.sin(t * 2.2);
      else {
        const syll = Math.abs(Math.sin(t * Math.PI * 5.1));
        const word = 0.55 + 0.45 * Math.sin(t * Math.PI * 1.6 + Math.sin(t * 0.7) * 2);
        target = Math.max(0.12, syll * word * (0.85 + Math.random() * 0.3));
      }
      level += (target - level) * 0.22;
      const amp = calm ? level * 0.7 : level;

      const grad = ctx.createLinearGradient(0, 0, w, 0);
      grad.addColorStop(0, c1);
      grad.addColorStop(0.5, c2);
      grad.addColorStop(1, c3);

      // 1) mirrored frequency bars, tallest in the centre
      const barW = 2 * dpr;
      const gap = 2 * dpr;
      const n = Math.floor(w / (barW + gap));
      ctx.fillStyle = grad;
      ctx.globalAlpha = calm ? 0.45 : 0.55;
      for (let i = 0; i < n; i++) {
        const x = i * (barW + gap);
        const p = i / Math.max(1, n - 1);
        const bell = Math.exp(-Math.pow((p - 0.5) * 2.4, 2));
        const wobble =
          0.5 + 0.5 * Math.sin(i * 0.55 + t * 7.3) * Math.cos(i * 0.21 - t * 4.1) + (calm ? 0 : Math.random() * 0.18);
        const bh = Math.max(1 * dpr, bell * wobble * amp * (h * 0.92));
        ctx.fillRect(x, mid - bh / 2, barW, bh);
      }

      // 2) oscilloscope line on top
      ctx.globalAlpha = 1;
      ctx.strokeStyle = grad;
      ctx.lineWidth = 1.4 * dpr;
      if (!calm) {
        ctx.shadowColor = c2;
        ctx.shadowBlur = 6 * dpr;
      }
      ctx.beginPath();
      for (let x = 0; x <= w; x += 2 * dpr) {
        const p = x / w;
        const env = Math.sin(Math.PI * p);
        const y =
          mid +
          env *
            amp *
            (h * 0.38) *
            (Math.sin(p * 38 + t * 11) * 0.6 + Math.sin(p * 91 - t * 17) * 0.3 + Math.sin(p * 13 + t * 3) * 0.4);
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.shadowBlur = 0;

      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
    // re-read theme colours when the vibe / accent / theme changes
  }, [vibe, hackerAccent]);

  return <canvas ref={canvasRef} className="voice-wave-canvas" aria-hidden />;
}

/** Whole message, fully visible, painted in the waveform's theme colours. */
function SpokenText({ activity }: { activity: SpeechActivity }) {
  return (
    <div className={`voice-text ${activity.source === 'message' ? 'is-message' : ''}`} title={activity.text}>
      {activity.text}
    </div>
  );
}

/** Centre section of the bottom bar (~2/3 width): what the app is saying and how it sounds. */
export function VoiceActivityBar() {
  const activity = useSpeechActivity();
  const { lang } = useLang();
  const [shown, setShown] = useState<SpeechActivity | null>(activity);
  const [leaving, setLeaving] = useState(false);

  // Keep the last activity rendered for a short fade-out
  useEffect(() => {
    if (activity) {
      setShown(activity);
      setLeaving(false);
      return;
    }
    if (!shown) return;
    setLeaving(true);
    const id = window.setTimeout(() => {
      setShown(null);
      setLeaving(false);
    }, 420);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activity]);

  if (!shown) return <div className="voice-bar idle" aria-hidden />;

  const labels = LABELS[lang] ?? LABELS.en;
  const label = shown.source === 'message' ? labels.message : shown.phase === 'intro' ? labels.intro : labels.speaking;

  return (
    <div
      className={`voice-bar active phase-${shown.phase} src-${shown.source} ${leaving ? 'leaving' : ''}`}
      role="status"
      aria-live="polite"
    >
      <span className="voice-badge">
        <span className="voice-badge-dot" aria-hidden />
        {label}
      </span>
      <div className="voice-wave-wrap">
        <Waveform activity={shown} />
      </div>
      <SpokenText activity={shown} />
    </div>
  );
}
