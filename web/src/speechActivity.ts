import { useSyncExternalStore } from 'react';
import type { AirflowSpeechState } from '@dr/shared';

/**
 * Global store of "what the app is saying right now" — fed by macOS `say` (server SSE),
 * browser Web Speech API and plain incoming messages. Rendered by VoiceActivityBar.
 */
export type SpeechActivity = AirflowSpeechState;

let current: SpeechActivity | null = null;
let messageTimer: number | null = null;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((fn) => fn());
}

export function setSpeechActivity(next: SpeechActivity | null): void {
  if (messageTimer !== null) {
    window.clearTimeout(messageTimer);
    messageTimer = null;
  }
  current = next;
  emit();
}

export function clearSpeechActivity(id?: string): void {
  if (id && current?.id !== id) return;
  setSpeechActivity(null);
}

/** Silent message (no TTS): show text briefly with a calm waveform, then fade out. */
export function flashMessageActivity(text: string, ms = 6500): void {
  const clean = text.trim();
  if (!clean) return;
  // Never override real speech in progress
  if (current && current.source !== 'message') return;
  const id = `msg-${Date.now()}`;
  setSpeechActivity({ id, text: clean, phase: 'speaking', source: 'message', startedAt: new Date().toISOString() });
  messageTimer = window.setTimeout(() => {
    messageTimer = null;
    if (current?.id === id) {
      current = null;
      emit();
    }
  }, ms);
}

function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function useSpeechActivity(): SpeechActivity | null {
  return useSyncExternalStore(subscribe, () => current, () => null);
}
