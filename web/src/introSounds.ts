import type { AirflowIntroSound } from '@dr/shared';

interface NoteSpec {
  startSec: number;
  durSec: number;
  freq: number;
  freqEnd?: number;
  type: OscillatorType;
  gain: number;
}

const PRESET_SPECS: Record<Exclude<AirflowIntroSound, 'none' | 'custom'>, { totalMs: number; notes: NoteSpec[] }> = {
  // 1. Gong lotniskowy (Airport PA 3-tonowy)
  airport: {
    totalMs: 680,
    notes: [
      { startSec: 0.0, durSec: 0.26, freq: 523.25, type: 'sine', gain: 0.18 },
      { startSec: 0.16, durSec: 0.28, freq: 659.25, type: 'sine', gain: 0.18 },
      { startSec: 0.34, durSec: 0.34, freq: 783.99, type: 'sine', gain: 0.2 },
    ],
  },
  // 2. Dzwonek biurkowy / hotelowy
  bell: {
    totalMs: 600,
    notes: [
      { startSec: 0.0, durSec: 0.56, freq: 1046.5, type: 'sine', gain: 0.2 },
      { startSec: 0.0, durSec: 0.4, freq: 2093.0, type: 'sine', gain: 0.08 },
    ],
  },
  // 3. Wyraźny dwutonowy alarm
  alarm: {
    totalMs: 520,
    notes: [
      { startSec: 0.0, durSec: 0.12, freq: 880, type: 'square', gain: 0.11 },
      { startSec: 0.14, durSec: 0.12, freq: 660, type: 'square', gain: 0.11 },
      { startSec: 0.28, durSec: 0.15, freq: 880, type: 'square', gain: 0.12 },
    ],
  },
  // 4. Radar / Sonar ping z echem
  sonar: {
    totalMs: 640,
    notes: [
      { startSec: 0.0, durSec: 0.3, freq: 1320, freqEnd: 1260, type: 'sine', gain: 0.2 },
      { startSec: 0.24, durSec: 0.34, freq: 1320, freqEnd: 1260, type: 'sine', gain: 0.085 },
    ],
  },
  // 5. Retro arcade / level-up
  retro_arcade: {
    totalMs: 460,
    notes: [
      { startSec: 0.0, durSec: 0.09, freq: 523.25, type: 'triangle', gain: 0.19 },
      { startSec: 0.09, durSec: 0.09, freq: 659.25, type: 'triangle', gain: 0.19 },
      { startSec: 0.18, durSec: 0.09, freq: 783.99, type: 'triangle', gain: 0.19 },
      { startSec: 0.27, durSec: 0.17, freq: 1046.5, type: 'triangle', gain: 0.2 },
    ],
  },
  // 6. Sygnał radiowy / cockpit roger beep
  radio_beep: {
    totalMs: 300,
    notes: [
      { startSec: 0.0, durSec: 0.08, freq: 1100, type: 'square', gain: 0.095 },
      { startSec: 0.11, durSec: 0.13, freq: 1480, type: 'square', gain: 0.11 },
    ],
  },
};

function playCustomAudioUrl(url: string): Promise<void> {
  if (typeof window === 'undefined' || !url) return Promise.resolve();
  return new Promise<void>((resolve) => {
    try {
      const audio = new Audio(url);
      audio.volume = 0.85;
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        window.clearTimeout(cap);
        resolve();
      };
      // Bezpieczny limit max 5s, żeby długi plik nie zablokował lektora
      const cap = window.setTimeout(() => {
        try {
          audio.pause();
        } catch {
          /* ignore */
        }
        finish();
      }, 5000);
      audio.addEventListener('ended', finish, { once: true });
      audio.addEventListener('error', finish, { once: true });
      void audio.play().catch(finish);
    } catch {
      resolve();
    }
  });
}

/**
 * Odtwarza wybrany dźwięk intro przed komunikatem głosowym (6 wbudowanych syntezowanych + własny plik audio).
 * Zwraca Promise, który kończy się tuż po zakończeniu sygnału, żeby głos mógł wejść czysto zaraz po nim.
 */
export async function playIntroSound(sound: AirflowIntroSound | undefined, customUrl?: string): Promise<void> {
  if (typeof window === 'undefined' || !sound || sound === 'none') return;
  if (sound === 'custom') {
    if (customUrl) await playCustomAudioUrl(customUrl);
    return;
  }

  const spec = PRESET_SPECS[sound];
  if (!spec) return;

  try {
    const AudioCtx =
      window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    if (ctx.state === 'suspended') {
      await ctx.resume().catch(() => undefined);
    }
    const now = ctx.currentTime + 0.01;

    for (const n of spec.notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = n.type;
      osc.frequency.setValueAtTime(n.freq, now + n.startSec);
      if (n.freqEnd) {
        osc.frequency.exponentialRampToValueAtTime(n.freqEnd, now + n.startSec + n.durSec);
      }
      gain.gain.setValueAtTime(0.0001, now + n.startSec);
      gain.gain.linearRampToValueAtTime(n.gain, now + n.startSec + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + n.startSec + n.durSec);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now + n.startSec);
      osc.stop(now + n.startSec + n.durSec + 0.02);
    }

    await new Promise<void>((resolve) => {
      window.setTimeout(() => {
        void ctx.close().catch(() => undefined);
        resolve();
      }, spec.totalMs);
    });
  } catch {
    /* Web Audio niedostępne — przechodzimy od razu do mowy */
  }
}

/** Odczytuje wybrany plik z dysku jako Base64 gotowy do wysłania na backend. */
export function readAudioFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = typeof reader.result === 'string' ? reader.result : '';
      resolve(res);
    };
    reader.onerror = () => reject(new Error('Failed to read audio file'));
    reader.readAsDataURL(file);
  });
}
