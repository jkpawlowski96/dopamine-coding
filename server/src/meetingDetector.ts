import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { AirflowMeetingSignal, AirflowMeetingStatus } from '@dr/shared';

const execFileAsync = promisify(execFile);

const CACHE_TTL_MS = 4_000;

/**
 * Lekki skrypt Python (ctypes -> CoreAudio.framework) sprawdzający bez żadnych uprawnień,
 * czy jakikolwiek mikrofon w macOS jest aktualnie używany (Zoom, Google Meet, Teams, Slack Huddle, FaceTime itp.).
 * Działa również wtedy, gdy użytkownik kliknie „Mute” wewnątrz aplikacji spotkaniowej, bo strumień wejściowy nadal jest otwarty.
 */
const MAC_COREAUDIO_MIC_SCRIPT = `
import ctypes, struct, sys

try:
    ca = ctypes.CDLL("/System/Library/Frameworks/CoreAudio.framework/CoreAudio")
except Exception:
    print("0")
    sys.exit(0)

class Addr(ctypes.Structure):
    _fields_ = [
        ("mSelector", ctypes.c_uint32),
        ("mScope", ctypes.c_uint32),
        ("mElement", ctypes.c_uint32),
    ]

def fourcc(s):
    return struct.unpack(">I", s.encode("ascii"))[0]

kObjSys = 1
kScopeGlobal = fourcc("glob")
kScopeInput = fourcc("inpt")
kScopeOutput = fourcc("outp")
kDevices = fourcc("dev#")
kRunningSomewhere = fourcc("gone")
kStreams = fourcc("stm#")

addr = Addr(kDevices, kScopeGlobal, 0)
sz = ctypes.c_uint32(0)
if ca.AudioObjectGetPropertyDataSize(kObjSys, ctypes.byref(addr), 0, None, ctypes.byref(sz)) != 0 or sz.value == 0:
    print("0")
    sys.exit(0)

count = sz.value // 4
devs = (ctypes.c_uint32 * count)()
if ca.AudioObjectGetPropertyData(kObjSys, ctypes.byref(addr), 0, None, ctypes.byref(sz), devs) != 0:
    print("0")
    sys.exit(0)

def is_running(dev_id, scope):
    r_addr = Addr(kRunningSomewhere, scope, 0)
    if not ca.AudioObjectHasProperty(dev_id, ctypes.byref(r_addr)):
        return False
    val = ctypes.c_uint32(0)
    r_sz = ctypes.c_uint32(4)
    st = ca.AudioObjectGetPropertyData(dev_id, ctypes.byref(r_addr), 0, None, ctypes.byref(r_sz), ctypes.byref(val))
    return st == 0 and val.value != 0

active = 0
for d in devs:
    in_addr = Addr(kStreams, kScopeInput, 0)
    in_sz = ctypes.c_uint32(0)
    ca.AudioObjectGetPropertyDataSize(d, ctypes.byref(in_addr), 0, None, ctypes.byref(in_sz))
    if in_sz.value == 0:
        continue

    out_addr = Addr(kStreams, kScopeOutput, 0)
    out_sz = ctypes.c_uint32(0)
    ca.AudioObjectGetPropertyDataSize(d, ctypes.byref(out_addr), 0, None, ctypes.byref(out_sz))
    has_output = out_sz.value > 0

    if not has_output:
        if is_running(d, kScopeGlobal) or is_running(d, kScopeInput):
            active += 1
    else:
        # Urządzenie combo (wejście+wyjście): sprawdzamy wyłącznie scope input,
        # aby samo odtwarzanie muzyki/YouTube nie dawało fałszywych trafień.
        if is_running(d, kScopeInput):
            active += 1

print("1" if active > 0 else "0")
`.trim();

function dedupeSignals(signals: AirflowMeetingSignal[]): AirflowMeetingSignal[] {
  const seen = new Set<string>();
  const out: AirflowMeetingSignal[] = [];
  for (const s of signals) {
    const key = `${s.source}:${s.label.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(s);
  }
  return out;
}

/** Parsuje wynik `ps -eo comm=` pod kątem procesów aktywnego spotkania (np. Zoom CptHost). */
export function parseProcessListForMeetings(stdout: string): AirflowMeetingSignal[] {
  const signals: AirflowMeetingSignal[] = [];
  for (const rawLine of stdout.split('\n')) {
    const line = rawLine.trim();
    if (!line) continue;
    const base = line.includes('/') ? line.slice(line.lastIndexOf('/') + 1) : line;
    // Zoom uruchamia CptHost dopiero po wejściu na aktywne spotkanie / webinar
    if (base === 'CptHost') {
      signals.push({ source: 'zoom', label: 'Zoom' });
    }
  }
  return dedupeSignals(signals);
}

/** Parsuje wynik `pmset -g assertions` na macOS i wyciąga aktywne blokady z aplikacji spotkaniowych / WebRTC / audio-in. */
export function parsePmsetAssertionsForMeetings(stdout: string): AirflowMeetingSignal[] {
  const signals: AirflowMeetingSignal[] = [];
  for (const rawLine of stdout.split('\n')) {
    const line = rawLine.trim();
    if (!line.startsWith('pid ')) continue;
    const m = /^pid\s+\d+\(([^)]+)\):\s*(.+)$/i.exec(line);
    if (!m) continue;
    const proc = m[1].trim();
    const rest = m[2].trim();
    const procLow = proc.toLowerCase();
    const restLow = rest.toLowerCase();

    // Zoom: aktywna blokada usypiania z zoom.us (np. "Zoom Meeting" / PreventUserIdleDisplaySleep)
    if (procLow.includes('zoom.us') || procLow === 'zoom' || procLow === 'cpthost') {
      signals.push({ source: 'zoom', label: 'Zoom' });
      continue;
    }

    // Microsoft Teams
    if (procLow.includes('msteams') || procLow.includes('microsoft teams')) {
      signals.push({ source: 'teams', label: 'Microsoft Teams' });
      continue;
    }

    // FaceTime / połączenia Continuity
    if (procLow === 'avconferenced' || procLow.includes('facetime')) {
      signals.push({ source: 'facetime', label: 'FaceTime' });
      continue;
    }

    // Webex
    if (procLow.includes('webex') || procLow.includes('ciscocollab')) {
      signals.push({ source: 'webex', label: 'Webex' });
      continue;
    }

    // Slack (Huddle / Call)
    if (
      procLow.includes('slack') &&
      (restLow.includes('huddle') ||
        restLow.includes('call') ||
        restLow.includes('webrtc') ||
        restLow.includes('audio-in') ||
        restLow.includes('meeting') ||
        restLow.includes('preventuseridledisplaysleep'))
    ) {
      signals.push({ source: 'slack', label: 'Slack' });
      continue;
    }

    // Discord (Voice / Call)
    if (
      procLow.includes('discord') &&
      (restLow.includes('voice') ||
        restLow.includes('call') ||
        restLow.includes('webrtc') ||
        restLow.includes('audio-in') ||
        restLow.includes('preventuseridledisplaysleep'))
    ) {
      signals.push({ source: 'discord', label: 'Discord' });
      continue;
    }

    // Przeglądarki (Google Meet, Zoom Web, Teams Web, WebRTC)
    const isBrowser =
      procLow.includes('chrome') ||
      procLow.includes('arc') ||
      procLow.includes('brave') ||
      procLow.includes('safari') ||
      procLow.includes('firefox') ||
      procLow.includes('edge') ||
      procLow.includes('opera');
    if (
      isBrowser &&
      (restLow.includes('webrtc') ||
        restLow.includes('audio-in') ||
        restLow.includes('mediastream') ||
        restLow.includes('capture') ||
        restLow.includes('google meet') ||
        restLow.includes('zoom') ||
        restLow.includes('teams') ||
        restLow.includes('camera'))
    ) {
      signals.push({
        source: restLow.includes('meet') ? 'meet' : 'call',
        label: restLow.includes('meet') ? 'Google Meet' : 'Browser Call',
      });
      continue;
    }

    // CoreAudio: wyłącznie wejście audio (audio-in), bez wyjścia (Spotify/YouTube mają audio-out)
    if (procLow === 'coreaudiod' && restLow.includes('audio-in')) {
      signals.push({ source: 'microphone', label: 'Microphone' });
    }
  }
  return dedupeSignals(signals);
}

async function checkMacProcesses(): Promise<AirflowMeetingSignal[]> {
  try {
    const { stdout } = await execFileAsync('ps', ['-eo', 'comm='], { timeout: 2000, maxBuffer: 512 * 1024 });
    return parseProcessListForMeetings(stdout);
  } catch {
    return [];
  }
}

async function checkMacPmsetAssertions(): Promise<AirflowMeetingSignal[]> {
  try {
    const { stdout } = await execFileAsync('pmset', ['-g', 'assertions'], { timeout: 2000, maxBuffer: 512 * 1024 });
    return parsePmsetAssertionsForMeetings(stdout);
  } catch {
    return [];
  }
}

async function checkMacMicrophoneActive(): Promise<AirflowMeetingSignal[]> {
  try {
    const { stdout } = await execFileAsync('python3', ['-c', MAC_COREAUDIO_MIC_SCRIPT], { timeout: 2500 });
    if (stdout.trim() === '1') {
      return [{ source: 'microphone', label: 'Microphone' }];
    }
    return [];
  } catch {
    return [];
  }
}

export interface MeetingDetectorOptions {
  platform?: string;
  cacheTtlMs?: number;
}

export class MeetingDetector {
  private readonly platform: string;
  private readonly cacheTtlMs: number;
  private cachedDetected: { signals: AirflowMeetingSignal[]; checkedAtMs: number; checkedAt: string } | null = null;
  private inflight: Promise<{ signals: AirflowMeetingSignal[]; checkedAtMs: number; checkedAt: string }> | null = null;

  constructor(opts?: MeetingDetectorOptions) {
    this.platform = opts?.platform ?? process.platform;
    this.cacheTtlMs = opts?.cacheTtlMs ?? CACHE_TTL_MS;
  }

  isSupported(): boolean {
    return this.platform === 'darwin';
  }

  /** Zwraca ostatni znany status synchronicznie (z uwzględnieniem ręcznego przełącznika). */
  getCachedStatus(manualActive: boolean): AirflowMeetingStatus {
    const detectedSignals = this.cachedDetected?.signals ?? [];
    const signals: AirflowMeetingSignal[] = manualActive
      ? dedupeSignals([{ source: 'manual', label: 'Manual' }, ...detectedSignals])
      : detectedSignals;
    const detected = detectedSignals.length > 0;
    return {
      inMeeting: manualActive || detected,
      manual: manualActive,
      detected,
      supported: this.isSupported(),
      signals,
      checkedAt: this.cachedDetected?.checkedAt ?? new Date().toISOString(),
    };
  }

  /** Sprawdza stan spotkania (z krótkim cache lub wymuszonym odświeżeniem). */
  async check(manualActive: boolean, forceRefresh = false): Promise<AirflowMeetingStatus> {
    const now = Date.now();
    if (!this.isSupported()) {
      const checkedAt = new Date().toISOString();
      this.cachedDetected = { signals: [], checkedAtMs: now, checkedAt };
      return this.getCachedStatus(manualActive);
    }

    if (!forceRefresh && this.cachedDetected && now - this.cachedDetected.checkedAtMs < this.cacheTtlMs) {
      return this.getCachedStatus(manualActive);
    }

    if (!this.inflight) {
      this.inflight = this.runDetection()
        .then((signals) => {
          const entry = { signals, checkedAtMs: Date.now(), checkedAt: new Date().toISOString() };
          this.cachedDetected = entry;
          return entry;
        })
        .finally(() => {
          this.inflight = null;
        });
    }

    await this.inflight;
    return this.getCachedStatus(manualActive);
  }

  private async runDetection(): Promise<AirflowMeetingSignal[]> {
    const [procSignals, pmsetSignals, micSignals] = await Promise.all([
      checkMacProcesses(),
      checkMacPmsetAssertions(),
      checkMacMicrophoneActive(),
    ]);
    return dedupeSignals([...procSignals, ...pmsetSignals, ...micSignals]);
  }
}
