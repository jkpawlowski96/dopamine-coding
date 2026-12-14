import { describe, expect, it } from 'vitest';
import {
  MeetingDetector,
  parsePmsetAssertionsForMeetings,
  parseProcessListForMeetings,
} from '../src/meetingDetector.js';
import { AirflowScheduler } from '../src/airflow.js';

describe('meetingDetector parsers', () => {
  it('detects active Zoom meeting via CptHost process', () => {
    const out = `/Applications/zoom.us.app/Contents/MacOS/zoom.us\n/Applications/zoom.us.app/Contents/Frameworks/CptHost.app/Contents/MacOS/CptHost\n/usr/sbin/coreaudiod\n`;
    expect(parseProcessListForMeetings(out)).toEqual([{ source: 'zoom', label: 'Zoom' }]);
  });

  it('ignores idle Zoom process without CptHost', () => {
    const out = `/Applications/zoom.us.app/Contents/MacOS/zoom.us\n/usr/sbin/coreaudiod\n`;
    expect(parseProcessListForMeetings(out)).toEqual([]);
  });

  it('detects Zoom, Teams, FaceTime, Slack Huddle, Browser WebRTC, and CoreAudio audio-in from pmset assertions', () => {
    const sample = `
Listed by owning process:
   pid 101(zoom.us): [0x00001] 00:05:12 PreventUserIdleDisplaySleep named: "Zoom Meeting"
   pid 202(MSTeams): [0x00002] 00:02:00 PreventUserIdleDisplaySleep named: "Teams Call"
   pid 303(avconferenced): [0x00003] 00:01:00 PreventUserIdleSystemSleep named: "FaceTime"
   pid 404(Slack): [0x00004] 00:03:00 PreventUserIdleDisplaySleep named: "Huddle"
   pid 505(Google Chrome Helper): [0x00005] 00:04:00 PreventUserIdleDisplaySleep named: "WebRTC MediaStream"
   pid 606(coreaudiod): [0x00006] 00:04:00 PreventUserIdleSystemSleep named: "com.apple.audio.context.audio-in"
   pid 707(coreaudiod): [0x00007] 00:10:00 PreventUserIdleSystemSleep named: "com.apple.audio.context.audio-out"
`;
    const signals = parsePmsetAssertionsForMeetings(sample);
    const sources = signals.map((s) => s.source);
    expect(sources).toContain('zoom');
    expect(sources).toContain('teams');
    expect(sources).toContain('facetime');
    expect(sources).toContain('slack');
    expect(sources).toContain('call');
    expect(sources).toContain('microphone');
  });

  it('does not false-positive on Spotify/YouTube audio-out playback', () => {
    const sample = `
Listed by owning process:
   pid 707(coreaudiod): [0x00007] 00:10:00 PreventUserIdleSystemSleep named: "com.apple.audio.context.audio-out"
   pid 808(Spotify): [0x00008] 00:10:00 PreventUserIdleSystemSleep named: "Playing audio"
`;
    expect(parsePmsetAssertionsForMeetings(sample)).toEqual([]);
  });

  it('reports manual meeting status when manualActive is enabled', () => {
    const detector = new MeetingDetector({ platform: 'linux' });
    const status = detector.getCachedStatus(true);
    expect(status.inMeeting).toBe(true);
    expect(status.manual).toBe(true);
    expect(status.signals).toEqual([{ source: 'manual', label: 'Manual' }]);
  });
});

describe('AirflowScheduler meetingPolicy', () => {
  it('enforces chime_only and mute during manual meeting mode', async () => {
    const calls: { text: string; chimeOnly?: boolean }[] = [];
    const scheduler = new AirflowScheduler({
      platform: 'darwin',
      configPath: null,
      listVoices: async () => [],
      speak: async (text, _lang, _voice, _introSound, opts) => {
        calls.push({ text, chimeOnly: opts?.chimeOnly });
      },
    });

    try {
      scheduler.updateConfig({
        voiceMode: 'macos',
        meetingPolicy: 'chime_only',
        meetingManualActive: true,
      });

      const ev1 = await scheduler.triggerTestVoice('Hello meeting');
      expect(ev1.audioMode).toBe('chime');
      expect(calls).toHaveLength(1);
      expect(calls[0].chimeOnly).toBe(true);

      scheduler.updateConfig({ meetingPolicy: 'mute' });
      const ev2 = await scheduler.triggerTestVoice('Muted meeting');
      expect(ev2.audioMode).toBe('mute');
      expect(calls).toHaveLength(1);

      scheduler.updateConfig({ meetingPolicy: 'allow' });
      const ev3 = await scheduler.triggerTestVoice('Allowed meeting');
      expect(ev3.audioMode).toBe('speak');
      expect(calls).toHaveLength(2);
      expect(calls[1].chimeOnly).toBe(false);
    } finally {
      scheduler.dispose();
    }
  });
});
