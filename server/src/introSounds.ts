import { existsSync, mkdirSync, readFileSync, readdirSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { AirflowIntroSound } from '@dr/shared';

const MAX_CUSTOM_AUDIO_BYTES = 3 * 1024 * 1024; // 3 MB

const MIME_TO_EXT: Record<string, string> = {
  'audio/mpeg': '.mp3',
  'audio/mp3': '.mp3',
  'audio/wav': '.wav',
  'audio/x-wav': '.wav',
  'audio/wave': '.wav',
  'audio/ogg': '.ogg',
  'audio/mp4': '.m4a',
  'audio/x-m4a': '.m4a',
  'audio/aac': '.aac',
  'audio/webm': '.webm',
  'audio/aiff': '.aiff',
  'audio/x-aiff': '.aiff',
};

const EXT_TO_MIME: Record<string, string> = {
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.webm': 'audio/webm',
  '.aiff': 'audio/aiff',
};

const ALLOWED_EXTS = new Set(Object.keys(EXT_TO_MIME));

interface ToneNote {
  startSec: number;
  durSec: number;
  freq: number;
  freqEnd?: number;
  wave: 'sine' | 'triangle' | 'square';
  gain: number;
}

const PRESET_NOTES: Record<Exclude<AirflowIntroSound, 'none' | 'custom'>, { totalSec: number; notes: ToneNote[] }> = {
  // 1. Klasyczny lotniskowy 3-tonowy gong "ding-dong-ding"
  airport: {
    totalSec: 0.72,
    notes: [
      { startSec: 0.0, durSec: 0.24, freq: 523.25, wave: 'sine', gain: 0.32 },
      { startSec: 0.16, durSec: 0.26, freq: 659.25, wave: 'sine', gain: 0.32 },
      { startSec: 0.34, durSec: 0.36, freq: 783.99, wave: 'sine', gain: 0.34 },
    ],
  },
  // 2. Czysty dzwonek biurkowy / hotelowy
  bell: {
    totalSec: 0.62,
    notes: [
      { startSec: 0.0, durSec: 0.58, freq: 1046.5, wave: 'sine', gain: 0.34 },
      { startSec: 0.0, durSec: 0.42, freq: 2093.0, wave: 'sine', gain: 0.14 },
    ],
  },
  // 3. Wyraźny dwutonowy alarm
  alarm: {
    totalSec: 0.54,
    notes: [
      { startSec: 0.0, durSec: 0.12, freq: 880, wave: 'square', gain: 0.22 },
      { startSec: 0.14, durSec: 0.12, freq: 660, wave: 'square', gain: 0.22 },
      { startSec: 0.28, durSec: 0.14, freq: 880, wave: 'square', gain: 0.24 },
    ],
  },
  // 4. Radar / Sonar ping z echem
  sonar: {
    totalSec: 0.68,
    notes: [
      { startSec: 0.0, durSec: 0.32, freq: 1320, freqEnd: 1260, wave: 'sine', gain: 0.34 },
      { startSec: 0.24, durSec: 0.36, freq: 1320, freqEnd: 1260, wave: 'sine', gain: 0.14 },
    ],
  },
  // 5. Retro arcade / level-up
  retro_arcade: {
    totalSec: 0.46,
    notes: [
      { startSec: 0.0, durSec: 0.09, freq: 523.25, wave: 'triangle', gain: 0.32 },
      { startSec: 0.09, durSec: 0.09, freq: 659.25, wave: 'triangle', gain: 0.32 },
      { startSec: 0.18, durSec: 0.09, freq: 783.99, wave: 'triangle', gain: 0.32 },
      { startSec: 0.27, durSec: 0.18, freq: 1046.5, wave: 'triangle', gain: 0.34 },
    ],
  },
  // 6. Sygnał radiowy / cockpit roger beep
  radio_beep: {
    totalSec: 0.3,
    notes: [
      { startSec: 0.0, durSec: 0.08, freq: 1100, wave: 'square', gain: 0.18 },
      { startSec: 0.11, durSec: 0.13, freq: 1480, wave: 'square', gain: 0.2 },
    ],
  },
};

function sampleWave(wave: ToneNote['wave'], phase: number): number {
  if (wave === 'sine') return Math.sin(phase);
  const norm = ((phase / (2 * Math.PI)) % 1 + 1) % 1;
  if (wave === 'square') return norm < 0.5 ? 1 : -1;
  // triangle
  return 4 * Math.abs(norm - 0.5) - 1;
}

/** Syntezuje czysty plik WAV (16-bit PCM mono 22050Hz) dla jednego z 6 wbudowanych dźwięków intro. */
export function synthesizePresetWav(preset: Exclude<AirflowIntroSound, 'none' | 'custom'>): Buffer {
  const spec = PRESET_NOTES[preset];
  const sampleRate = 22_050;
  const numSamples = Math.ceil(spec.totalSec * sampleRate);
  const pcm = new Int16Array(numSamples);

  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    let acc = 0;
    for (const n of spec.notes) {
      if (t < n.startSec || t > n.startSec + n.durSec) continue;
      const localT = t - n.startSec;
      const progress = localT / n.durSec;
      const freq = n.freqEnd ? n.freq + (n.freqEnd - n.freq) * progress : n.freq;
      const attack = Math.min(1, localT / 0.012);
      const decay = Math.pow(1 - progress, 1.5);
      const env = attack * decay;
      acc += sampleWave(n.wave, 2 * Math.PI * freq * localT) * n.gain * env;
    }
    const clamped = Math.max(-0.95, Math.min(0.95, acc));
    pcm[i] = Math.round(clamped * 32_767);
  }

  const dataBytes = pcm.length * 2;
  const buf = Buffer.alloc(44 + dataBytes);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataBytes, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16); // PCM chunk size
  buf.writeUInt16LE(1, 20); // PCM format
  buf.writeUInt16LE(1, 22); // mono
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28); // byte rate
  buf.writeUInt16LE(2, 32); // block align
  buf.writeUInt16LE(16, 34); // bits per sample
  buf.write('data', 36);
  buf.writeUInt32LE(dataBytes, 40);
  for (let i = 0; i < pcm.length; i++) {
    buf.writeInt16LE(pcm[i], 44 + i * 2);
  }
  return buf;
}

export function ensurePresetWavFile(baseDir: string, preset: Exclude<AirflowIntroSound, 'none' | 'custom'>): string {
  const dir = path.join(baseDir, 'intro-sounds');
  mkdirSync(dir, { recursive: true });
  const filePath = path.join(dir, `${preset}.wav`);
  if (!existsSync(filePath)) {
    writeFileSync(filePath, synthesizePresetWav(preset));
  }
  return filePath;
}

export function findCustomIntroSoundFile(baseDir: string): { filePath: string; mimeType: string } | null {
  if (!existsSync(baseDir)) return null;
  try {
    const entries = readdirSync(baseDir);
    for (const name of entries) {
      if (!name.startsWith('custom-intro-sound.')) continue;
      const ext = path.extname(name).toLowerCase();
      if (!ALLOWED_EXTS.has(ext)) continue;
      return { filePath: path.join(baseDir, name), mimeType: EXT_TO_MIME[ext] ?? 'application/octet-stream' };
    }
  } catch {
    /* ignore */
  }
  return null;
}

export function deleteCustomIntroSoundFiles(baseDir: string): void {
  if (!existsSync(baseDir)) return;
  try {
    for (const name of readdirSync(baseDir)) {
      if (name.startsWith('custom-intro-sound.')) {
        try {
          unlinkSync(path.join(baseDir, name));
        } catch {
          /* ignore */
        }
      }
    }
  } catch {
    /* ignore */
  }
}

export function saveCustomIntroSoundFile(
  baseDir: string,
  input: { filename: string; mimeType?: string; dataBase64: string },
): { filePath: string; displayName: string; sizeBytes: number } {
  const cleanB64 = input.dataBase64.replace(/^data:[^;]+;base64,/, '').trim();
  const buf = Buffer.from(cleanB64, 'base64');
  if (buf.length === 0) throw new Error('Audio file is empty.');
  if (buf.length > MAX_CUSTOM_AUDIO_BYTES) {
    throw new Error('Audio file is too large (max 3 MB).');
  }

  const rawExt = path.extname(input.filename || '').toLowerCase();
  const mimeExt = input.mimeType ? MIME_TO_EXT[input.mimeType.toLowerCase().split(';')[0].trim()] : undefined;
  const ext = ALLOWED_EXTS.has(rawExt) ? rawExt : mimeExt;
  if (!ext) {
    throw new Error('Unsupported audio format. Use MP3, WAV, OGG, M4A, AAC, WebM, or AIFF.');
  }

  mkdirSync(baseDir, { recursive: true });
  deleteCustomIntroSoundFiles(baseDir);
  const filePath = path.join(baseDir, `custom-intro-sound${ext}`);
  writeFileSync(filePath, buf);
  const displayName = path.basename(input.filename || `custom${ext}`).slice(0, 80);
  return { filePath, displayName, sizeBytes: buf.length };
}

export function readCustomIntroSoundBuffer(baseDir: string): { buffer: Buffer; mimeType: string } | null {
  const found = findCustomIntroSoundFile(baseDir);
  if (!found || !existsSync(found.filePath)) return null;
  return { buffer: readFileSync(found.filePath), mimeType: found.mimeType };
}
