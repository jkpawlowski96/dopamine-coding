import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { toast } from './fx';
import { useLang } from './i18n';
import { useVibe } from './theme';

const DURATION_MS = 4200;

const CHAOS_CREATURES = [
  '🦄', '🦖', '🦕', '🦄', '🦖', '🦕', '💥', '🎆', '🎇', '🚀',
  '🪩', '⚡', '🔥', '🌈', '🦄', '🦖', '🦕', '👽', '💀', '🎉',
  '🧨', '🌶️', '💎', '🤖', '🦄', '🦖', '💥', '✨', '⚡', '🌈',
];

const RAVE_WORDS: Record<'en' | 'pl' | 'es', string[]> = {
  en: ['DOPAMINE OVERLOAD!!', '🦄 LASER DINOS 🦖', 'SHIP IT!!', '10X REVIEWER!!'],
  pl: ['DOPAMINA MAX!!', '🦄 LASER DINOZAURY 🦖', 'LECI NA PRODA!!', '10X REVIEWER!!'],
  es: ['¡¡DOPAMINA MÁXIMA!!', '🦄 DINOS LÁSER 🦖', '¡¡A PRODUCCIÓN!!', '¡¡10X REVISOR!!'],
};

const AFTER_TOAST: Record<'en' | 'pl' | 'es', string> = {
  en: '…anyway, back to the code.',
  pl: '…no dobra, wracamy do kodu.',
  es: '…bueno, de vuelta al código.',
};

/**
 * Proceduralny syntezator Web Audio API: 150 BPM techno kick + acid bass + hi-hat +
 * airhorn rave + lasery pew-pew + wybuchy fajerwerków. Zero plików zewnętrznych, tnie się ostro na końcu.
 */
function startDopamineAudio(durationMs: number): () => void {
  const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return () => undefined;
  const ctx = new Ctx();
  const master = ctx.createGain();
  master.gain.value = 0.28;
  master.connect(ctx.destination);

  const now = ctx.currentTime;
  const end = now + durationMs / 1000;

  // bufor białego szumu (hi-haty i wybuchy fajerwerków)
  const noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 0.6, ctx.sampleRate);
  const data = noiseBuf.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

  // 1) Techno 150 BPM four-on-the-floor kick + offbeat hi-hat + acid 303 bassline
  const beat = 0.4; // 150 BPM
  const bassNotes = [65.41, 65.41, 77.78, 98.0, 116.54, 98.0, 87.31, 77.78]; // C2 minor rave riff
  let step = 0;
  for (let t = now; t < end - 0.1; t += beat / 2) {
    const isBeat = step % 2 === 0;
    if (isBeat) {
      // Kick drum
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(160, t);
      osc.frequency.exponentialRampToValueAtTime(36, t + 0.13);
      g.gain.setValueAtTime(0.95, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      osc.connect(g).connect(master);
      osc.start(t);
      osc.stop(t + 0.24);
    } else {
      // Offbeat rave hi-hat
      const src = ctx.createBufferSource();
      src.buffer = noiseBuf;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 7500;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.32, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
      src.connect(hp).connect(g).connect(master);
      src.start(t);
      src.stop(t + 0.09);
    }

    // Acid 303 bassline
    const bass = ctx.createOscillator();
    const filt = ctx.createBiquadFilter();
    const bg = ctx.createGain();
    bass.type = 'sawtooth';
    bass.frequency.setValueAtTime(bassNotes[step % bassNotes.length], t);
    filt.type = 'lowpass';
    filt.Q.value = 10;
    filt.frequency.setValueAtTime(1900, t);
    filt.frequency.exponentialRampToValueAtTime(220, t + 0.17);
    bg.gain.setValueAtTime(0.32, t);
    bg.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    bass.connect(filt).connect(bg).connect(master);
    bass.start(t);
    bass.stop(t + 0.19);
    step++;
  }

  // 2) Rave airhorn / supersaw chord stabs
  for (const stabAt of [now + 0.04, now + 1.6, now + 3.2]) {
    if (stabAt >= end - 0.2) break;
    for (const freq of [523.25, 622.25, 783.99, 1046.5]) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq * 0.96, stabAt);
      osc.frequency.linearRampToValueAtTime(freq, stabAt + 0.04);
      g.gain.setValueAtTime(0.11, stabAt);
      g.gain.exponentialRampToValueAtTime(0.001, stabAt + 0.45);
      osc.connect(g).connect(master);
      osc.start(stabAt);
      osc.stop(stabAt + 0.48);
    }
  }

  // 3) Lasery PEW-PEW
  for (let t = now + 0.15; t < end - 0.25; t += 0.34) {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(1600 + Math.random() * 900, t);
    osc.frequency.exponentialRampToValueAtTime(140, t + 0.16);
    g.gain.setValueAtTime(0.16, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.17);
    osc.connect(g).connect(master);
    osc.start(t);
    osc.stop(t + 0.18);
  }

  // 4) Fajerwerki & wybuchy (boom + trzask)
  for (let t = now + 0.25; t < end - 0.3; t += 0.55) {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(900, t);
    bp.frequency.exponentialRampToValueAtTime(120, t + 0.45);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.55, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.48);
    src.connect(bp).connect(g).connect(master);
    src.start(t);
    src.stop(t + 0.5);
  }

  // Ostre odcięcie dokładnie na końcu erupcji
  master.gain.setValueAtTime(0.28, Math.max(now, end - 0.04));
  master.gain.linearRampToValueAtTime(0.0001, end);

  return () => {
    try {
      void ctx.close();
    } catch {
      /* ignore */
    }
  };
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  size: number;
  life: number;
  maxLife: number;
}

interface Ring {
  x: number;
  y: number;
  r: number;
  color: string;
  alpha: number;
}

const NEON = ['#fe2c55', '#25f4ee', '#feda75', '#39ff14', '#bf00ff', '#fa7e1e', '#ff00c8', '#00f0ff'];

interface Actor {
  id: number;
  emoji: string;
  top: number;
  left: number;
  dx: number;
  dy: number;
  size: number;
  delay: number;
  dur: number;
  spin: number;
}

function makeActors(): Actor[] {
  return Array.from({ length: 34 }, (_, i) => ({
    id: i,
    emoji: CHAOS_CREATURES[i % CHAOS_CREATURES.length],
    top: 5 + Math.random() * 88,
    left: 5 + Math.random() * 88,
    dx: (Math.random() - 0.5) * 140,
    dy: (Math.random() - 0.5) * 120,
    size: 34 + Math.round(Math.random() * 48),
    delay: Math.random() * 0.7,
    dur: 0.75 + Math.random() * 0.9,
    spin: (Math.random() > 0.5 ? 1 : -1) * (360 + Math.round(Math.random() * 720)),
  }));
}

const HACKER_CREATURES = [
  '010101', '10110', '0xFF', '>_', 'ROOT', 'sudo', '0011', '1001', 'SSH', '0xDEAD',
  '#!/bin', '{01}', '11001', 'λ', '0x42', 'ACK', '0101', 'SYN', 'HEX', 'EOF',
];

const HACKER_WORDS = ['010101 OVERDRIVE', 'ACCESS GRANTED', 'ROOT_FLOW :: 100%', 'MATRIX LOCKED'];

/** Kompaktowa cząsteczka dopaminy w stylu logo aplikacji — kolory sterowane zmiennymi CSS motywu. */
function DopamineMoleculeIcon() {
  const uid = useId().replace(/:/g, '');
  const mainGradId = `dopa-btn-mol-${uid}`;
  const tailGradId = `dopa-btn-tail-${uid}`;

  return (
    <svg
      viewBox="0 0 160 88"
      width="32"
      height="18"
      aria-hidden
      className="dn-molecule-svg"
    >
      <defs>
        <linearGradient id={mainGradId} x1="16" y1="22" x2="104" y2="66" gradientUnits="userSpaceOnUse">
          <stop offset="0%" style={{ stopColor: 'var(--dopa-mol-1)' }} />
          <stop offset="52%" style={{ stopColor: 'var(--dopa-mol-2)' }} />
          <stop offset="100%" style={{ stopColor: 'var(--dopa-mol-tail)' }} />
        </linearGradient>
        <linearGradient id={tailGradId} x1="94" y1="32" x2="140" y2="20" gradientUnits="userSpaceOnUse">
          <stop offset="0%" style={{ stopColor: 'var(--dopa-mol-tail)' }} />
          <stop offset="100%" style={{ stopColor: 'var(--dopa-mol-spark)' }} />
        </linearGradient>
      </defs>

      {/* Lewe wiązania katecholowe */}
      <path
        d="M52 31 L38 22 L24 31"
        fill="none"
        stroke={`url(#${mainGradId})`}
        strokeWidth="5.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M52 57 L38 66 L24 57"
        fill="none"
        stroke={`url(#${mainGradId})`}
        strokeWidth="5.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Węzły grup hydroksylowych po lewej */}
      <circle cx="38" cy="22" r="5.4" style={{ fill: 'var(--dopa-mol-node)', stroke: 'var(--dopa-mol-2)' }} strokeWidth="2.4" />
      <circle cx="24" cy="31" r="5.6" style={{ fill: 'var(--dopa-mol-node)', stroke: 'var(--dopa-mol-1)' }} strokeWidth="2.4" />
      <circle cx="38" cy="66" r="5.4" style={{ fill: 'var(--dopa-mol-node)', stroke: 'var(--dopa-mol-1)' }} strokeWidth="2.4" />
      <circle cx="24" cy="57" r="5.6" fill="var(--bg, #0d1117)" style={{ stroke: 'var(--dopa-mol-1)' }} strokeWidth="3.2" />

      {/* Centralny pierścień z nawiasów `{` `}` i ukośników `/` */}
      <path
        d="M66 21 L54 28.5 L54 39.2 L48.5 44 L54 48.8 L54 59.5 L66 67"
        fill="none"
        stroke={`url(#${mainGradId})`}
        strokeWidth="6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M82 21 L94 28.5 L94 39.2 L99.5 44 L94 48.8 L94 59.5 L82 67"
        fill="none"
        stroke={`url(#${mainGradId})`}
        strokeWidth="6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <line x1="78.5" y1="11.5" x2="70.5" y2="29" stroke={`url(#${mainGradId})`} strokeWidth="5.8" strokeLinecap="round" />
      <line x1="77.5" y1="59" x2="69.5" y2="76.5" stroke={`url(#${mainGradId})`} strokeWidth="5.8" strokeLinecap="round" />

      {/* Prompt `>_` wewnątrz pierścienia */}
      <path
        d="M64 36.8 L73.2 44 L64 51.2"
        fill="none"
        stroke={`url(#${mainGradId})`}
        strokeWidth="5.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <line x1="76.5" y1="51.2" x2="86.5" y2="51.2" stroke={`url(#${tailGradId})`} strokeWidth="5.2" strokeLinecap="round" />

      {/* Prawy łańcuch etyloaminowy + węzeł iskry */}
      <path
        d="M94 31 L108.5 22 L122.5 31.5 L138 22"
        fill="none"
        stroke={`url(#${tailGradId})`}
        strokeWidth="5.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="138" cy="22" r="10.5" style={{ fill: 'var(--dopa-mol-spark)' }} opacity="0.28" />
      <circle cx="138" cy="22" r="5.6" style={{ fill: 'var(--dopa-mol-spark)' }} />
    </svg>
  );
}

export function DopamineButton() {
  const { lang } = useLang();
  const { isHacker } = useVibe();
  const [active, setActive] = useState(false);
  const [actors, setActors] = useState<Actor[]>([]);
  const [wordIdx, setWordIdx] = useState(0);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stopAudioRef = useRef<(() => void) | null>(null);

  const trigger = () => {
    if (active) return;
    setActors(
      makeActors().map((a, i) =>
        isHacker ? { ...a, emoji: HACKER_CREATURES[i % HACKER_CREATURES.length], size: 18 + (i % 14) } : a,
      ),
    );
    setWordIdx(0);
    setActive(true);
    document.body.classList.add('dopamine-chaos');
    stopAudioRef.current = startDopamineAudio(DURATION_MS);
  };

  useEffect(() => {
    if (!active) return;
    const words = RAVE_WORDS[lang] ?? RAVE_WORDS.en;
    const wordTimer = setInterval(() => setWordIdx((i) => (i + 1) % words.length), 680);

    // Canvas: fajerwerki + fale uderzeniowe
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    let raf = 0;
    const particles: Particle[] = [];
    const rings: Ring[] = [];

    const resize = () => {
      if (!canvas) return;
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    };
    resize();
    window.addEventListener('resize', resize);

    const explode = (x: number, y: number) => {
      const color = NEON[Math.floor(Math.random() * NEON.length)];
      rings.push({ x, y, r: 8, color, alpha: 1 });
      for (let i = 0; i < 42; i++) {
        const a = (Math.PI * 2 * i) / 42 + Math.random() * 0.2;
        const speed = 3 + Math.random() * 11;
        particles.push({
          x,
          y,
          vx: Math.cos(a) * speed,
          vy: Math.sin(a) * speed,
          color: NEON[Math.floor(Math.random() * NEON.length)],
          size: 3 + Math.random() * 5,
          life: 0,
          maxLife: 28 + Math.random() * 24,
        });
      }
    };

    // Natychmiastowe 3 wybuchy na start
    explode(window.innerWidth * 0.25, window.innerHeight * 0.35);
    explode(window.innerWidth * 0.75, window.innerHeight * 0.3);
    explode(window.innerWidth * 0.5, window.innerHeight * 0.55);

    const boomInterval = setInterval(() => {
      explode(window.innerWidth * (0.12 + Math.random() * 0.76), window.innerHeight * (0.12 + Math.random() * 0.72));
    }, 240);

    const loop = () => {
      if (ctx && canvas) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        for (let i = rings.length - 1; i >= 0; i--) {
          const r = rings[i];
          r.r += 14;
          r.alpha -= 0.045;
          if (r.alpha <= 0) {
            rings.splice(i, 1);
            continue;
          }
          ctx.beginPath();
          ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2);
          ctx.strokeStyle = r.color;
          ctx.globalAlpha = r.alpha;
          ctx.lineWidth = 5;
          ctx.stroke();
        }
        for (let i = particles.length - 1; i >= 0; i--) {
          const p = particles[i];
          p.x += p.vx;
          p.y += p.vy;
          p.vy += 0.18;
          p.life++;
          if (p.life >= p.maxLife) {
            particles.splice(i, 1);
            continue;
          }
          ctx.globalAlpha = 1 - p.life / p.maxLife;
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);

    const endTimer = setTimeout(() => {
      document.body.classList.remove('dopamine-chaos');
      stopAudioRef.current?.();
      stopAudioRef.current = null;
      setActive(false);
      toast(AFTER_TOAST[lang] ?? AFTER_TOAST.en, 'info');
    }, DURATION_MS);

    return () => {
      clearInterval(wordTimer);
      clearInterval(boomInterval);
      clearTimeout(endTimer);
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
      document.body.classList.remove('dopamine-chaos');
      stopAudioRef.current?.();
      stopAudioRef.current = null;
    };
  }, [active, lang]);

  const words = isHacker ? HACKER_WORDS : RAVE_WORDS[lang] ?? RAVE_WORDS.en;

  return (
    <>
      <button
        type="button"
        className={`dopamine-nuke-btn ${active ? 'firing' : ''}`}
        onClick={trigger}
        aria-label={isHacker ? '01 Matrix Overdrive' : 'Dopamine Overdrive'}
        title={isHacker ? '>_ 010101 MATRIX OVERDRIVE' : 'Dopamine Overdrive (audio + strobe + lasers)'}
      >
        <span className="dn-icon" aria-hidden>
          <DopamineMoleculeIcon />
        </span>
      </button>

      {active &&
        createPortal(
          <div className="dopamine-overlay" aria-hidden>
            <div className="dopamine-strobe" />
            <div className="dopamine-lasers">
              <span className="laser l1" />
              <span className="laser l2" />
              <span className="laser l3" />
              <span className="laser l4" />
              <span className="laser l5" />
              <span className="laser l6" />
            </div>
            <canvas ref={canvasRef} className="dopamine-canvas" />
            <div className="dopamine-actors">
              {actors.map((a) => (
                <span
                  key={a.id}
                  className="dopamine-actor"
                  style={{
                    top: `${a.top}%`,
                    left: `${a.left}%`,
                    fontSize: `${a.size}px`,
                    animationDelay: `${a.delay}s`,
                    animationDuration: `${a.dur}s`,
                    ['--dx' as string]: `${a.dx}vw`,
                    ['--dy' as string]: `${a.dy}vh`,
                    ['--spin' as string]: `${a.spin}deg`,
                  }}
                >
                  {a.emoji}
                </span>
              ))}
            </div>
            <div className="dopamine-banner" key={wordIdx}>
              {words[wordIdx % words.length]}
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
