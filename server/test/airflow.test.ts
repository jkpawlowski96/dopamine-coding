import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import type { MyPrItem, ReviewPrItem } from '@dr/shared';
import {
  AirflowScheduler,
  buildSpokenBatch,
  diffMyPrSnapshots,
  diffReviewPrSnapshots,
  parseMacSayVoices,
  pickDefaultMacVoice,
} from '../src/airflow.js';
import {
  buildAiSummaryPrompt,
  buildCustomAiTaskPrompt,
  sanitizeSpokenText,
  terminateChildSafely,
  type AutomationAiRequest,
  type AutomationAiResult,
} from '../src/automationAi.js';
import { synthesizePresetWav } from '../src/introSounds.js';

function myPr(overrides: Partial<MyPrItem> = {}): MyPrItem {
  return {
    id: 'PR_1',
    number: 42,
    title: 'Add webhook retries',
    url: 'https://github.com/acme/payments-api/pull/42',
    repo: 'acme/payments-api',
    owner: 'acme',
    repoName: 'payments-api',
    isPrivate: true,
    state: 'OPEN',
    isDraft: false,
    boardStatus: 'awaiting_review',
    reviewDecision: 'REVIEW_REQUIRED',
    mergeable: 'MERGEABLE',
    mergeStateStatus: 'BLOCKED',
    checks: { state: 'SUCCESS', passed: 5, failed: 0, pending: 0, total: 5 },
    reviewers: [],
    labels: [],
    unresolvedThreads: 0,
    totalComments: 1,
    additions: 50,
    deletions: 10,
    changedFiles: 2,
    headRefName: 'feat/retries',
    baseRefName: 'main',
    createdAt: '2026-12-01T10:00:00Z',
    updatedAt: '2026-12-01T10:00:00Z',
    ...overrides,
  };
}

function revPr(overrides: Partial<ReviewPrItem> = {}): ReviewPrItem {
  return {
    ...myPr({ id: 'REV_1', number: 101, repo: 'acme/web-checkout', repoName: 'web-checkout' }),
    author: { login: 'anna' },
    headSha: 'sha1',
    radarStatus: 'waiting_author',
    radarReason: { kind: 'waiting_changes' },
    needsMyAttention: false,
    isDirectlyRequested: false,
    requestedTeams: [],
    matchedTeams: [],
    myLastReviewState: 'CHANGES_REQUESTED',
    commitsSinceMyReview: 0,
    myUnresolvedThreads: 1,
    threadsAwaitingMyReply: 0,
    ...overrides,
  };
}

describe('Airflow background PR watcher & voice notifier', () => {
  it('detects status transitions, CI changes, approvals, new comments, and merged/closed PRs on My PRs', () => {
    const prev = [
      myPr({ id: 'A', number: 10, boardStatus: 'awaiting_review', totalComments: 1, unresolvedThreads: 0 }),
      myPr({ id: 'B', number: 20, boardStatus: 'ci_failing', checks: { state: 'FAILURE', passed: 4, failed: 1, pending: 0, total: 5 } }),
      myPr({ id: 'C', number: 30, boardStatus: 'ready_to_merge' }),
    ];
    const next = [
      myPr({
        id: 'A',
        number: 10,
        boardStatus: 'ready_to_merge',
        totalComments: 3,
        unresolvedThreads: 1,
        reviewers: [{ login: 'kasia', state: 'APPROVED' }],
      }),
      myPr({
        id: 'B',
        number: 20,
        boardStatus: 'awaiting_review',
        checks: { state: 'SUCCESS', passed: 5, failed: 0, pending: 0, total: 5 },
      }),
      // C zniknął z otwartych -> merged lub closed
    ];

    const events = diffMyPrSnapshots(prev, next, 'pl');
    expect(events.map((e) => e.kind)).toEqual(['pr_ready', 'pr_comment', 'pr_ci_passed', 'pr_closed_or_merged']);
    expect(events[0].spokenText).toContain('10');
    expect(events[0].spokenText).toContain('payments api');
    expect(events[1].title).toContain('2 nowe komentarze');
  });

  it('detects new review requests, re-reviews after new commits, author replies, and done transitions', () => {
    const prev = [
      revPr({ id: 'R1', number: 10, radarStatus: 'waiting_author', commitsSinceMyReview: 0, threadsAwaitingMyReply: 0 }),
      revPr({ id: 'R2', number: 11, radarStatus: 'waiting_author', threadsAwaitingMyReply: 0 }),
      revPr({ id: 'R3', number: 12, radarStatus: 'review_requested', needsMyAttention: true }),
    ];
    const next = [
      revPr({ id: 'R1', number: 10, radarStatus: 're_review_needed', needsMyAttention: true, commitsSinceMyReview: 2 }),
      revPr({ id: 'R2', number: 11, radarStatus: 'reply_needed', needsMyAttention: true, threadsAwaitingMyReply: 1 }),
      revPr({ id: 'R3', number: 12, radarStatus: 'done', needsMyAttention: false }),
      revPr({ id: 'R4', number: 13, radarStatus: 'review_requested', needsMyAttention: true, author: { login: 'marek' } }),
    ];

    const events = diffReviewPrSnapshots(prev, next, 'en');
    expect(events.map((e) => e.kind)).toEqual(['review_rereview', 'review_reply', 'review_done', 'review_new']);
    expect(events[3].spokenText).toContain('marek');
  });

  it('summarizes batches of 3+ events into a concise spoken announcement', () => {
    const events = diffMyPrSnapshots(
      [myPr({ id: '1', number: 1 }), myPr({ id: '2', number: 2 }), myPr({ id: '3', number: 3 })],
      [],
      'pl',
    );
    const spoken = buildSpokenBatch(events, 'pl');
    expect(spoken).toContain('Plus 1 inna aktualizacja');
  });

  it('parses macOS say -v ? output and prefers Enhanced/Premium voices for each language', () => {
    const sample = [
      'Bad News            en_US    # Hello! My name is Bad News.',
      'Samantha            en_US    # Hello! My name is Samantha.',
      'Zosia               pl_PL    # Witaj, nazywam się Zosia.',
      'Zosia (Enhanced)    pl_PL    # Witaj, nazywam się Zosia.',
      'Monica              es_ES    # Hola, me llamo Mónica.',
    ].join('\n');

    const voices = parseMacSayVoices(sample);
    expect(voices).toHaveLength(5);
    expect(voices.find((v) => v.name === 'Zosia (Enhanced)')?.locale).toBe('pl_PL');
    expect(pickDefaultMacVoice(voices, 'pl')).toBe('Zosia (Enhanced)');
    expect(pickDefaultMacVoice(voices, 'en')).toBe('Samantha');
    expect(pickDefaultMacVoice(voices, 'es')).toBe('Monica');
  });

  it('captures silent baseline on first run, then speaks with selected system voice only on real changes', async () => {
    let call = 0;
    const speak = vi.fn(async (_text: string, _lang: string, _voice?: string) => undefined);
    const scheduler = new AirflowScheduler({
      platform: 'darwin',
      configPath: null,
      listVoices: async () => [{ name: 'Zosia (Enhanced)', locale: 'pl_PL' }],
      speak,
      fetchMyPrs: async () => {
        call++;
        return {
          viewer: { login: 'jakub' },
          state: 'open',
          totalCount: 1,
          fetchedAt: new Date().toISOString(),
          prs: [
            call === 1
              ? myPr({ id: 'P1', number: 77, boardStatus: 'awaiting_review', totalComments: 0 })
              : myPr({ id: 'P1', number: 77, boardStatus: 'conflicts', totalComments: 2 }),
          ],
        };
      },
      fetchReviewPrs: async () => ({
        viewer: { login: 'jakub' },
        state: 'open',
        selectedTeams: [],
        myTeams: [],
        totalCount: 0,
        attentionCount: 0,
        fetchedAt: new Date().toISOString(),
        prs: [],
      }),
    });

    try {
      scheduler.updateConfig({ enabled: true, voiceMode: 'macos', lang: 'pl', voice: 'Zosia (Enhanced)' });
      const snapWithVoices = await scheduler.getSnapshotAsync();
      expect(snapWithVoices.systemVoices).toEqual([{ name: 'Zosia (Enhanced)', locale: 'pl_PL' }]);
      // Pierwszy przebieg: tylko zbiera baseline — brak zdarzeń i brak głosu
      const s1 = await scheduler.runJobNow('my-prs-watch');
      expect(s1.events).toHaveLength(0);
      expect(s1.jobs.find((j) => j.id === 'my-prs-watch')?.hasBaseline).toBe(true);
      expect(speak).not.toHaveBeenCalled();

      // Drugi przebieg: wykrywa konflikty + 2 komentarze -> loguje i czyta wybranym głosem!
      const s2 = await scheduler.runJobNow('my-prs-watch');
      expect(s2.events.map((e) => e.kind)).toContain('pr_conflicts');
      expect(s2.events.map((e) => e.kind)).toContain('pr_comment');
      expect(speak).toHaveBeenCalledTimes(1);
      expect(speak.mock.calls[0][0]).toContain('77');
      expect(speak.mock.calls[0][2]).toBe('Zosia (Enhanced)');

      // Test voice działa zawsze na żądanie
      await scheduler.triggerTestVoice();
      expect(speak).toHaveBeenCalledTimes(2);
    } finally {
      scheduler.dispose();
    }
  });

  it('uses selected AI provider, model, preset & custom prompt for AI Summary and speaks only the AI summary', async () => {
    let call = 0;
    const speak = vi.fn(async (_text: string, _lang: string, _voice?: string) => undefined);
    const runAi = vi.fn(
      async (_req: AutomationAiRequest): Promise<AutomationAiResult> => ({
        title: '🧭 AI Action Plan: Fix conflicts in #77 first',
        summary: '1. Rebase payments-api#77.\n2. Reply to the 2 comments.',
        spokenText: 'Plan działania AI: najpierw rozwiąż konflikty w pull request 77.',
        severity: 'warn',
        costUsd: 0.002,
      }),
    );

    const scheduler = new AirflowScheduler({
      platform: 'darwin',
      configPath: null,
      listVoices: async () => [],
      speak,
      runAi,
      fetchMyPrs: async () => {
        call++;
        return {
          viewer: { login: 'jakub' },
          state: 'open',
          totalCount: 1,
          fetchedAt: new Date().toISOString(),
          prs: [
            call === 1
              ? myPr({ id: 'P1', number: 77, boardStatus: 'awaiting_review', totalComments: 0 })
              : myPr({ id: 'P1', number: 77, boardStatus: 'conflicts', totalComments: 2 }),
          ],
        };
      },
      fetchReviewPrs: async () => ({
        viewer: { login: 'jakub' },
        state: 'open',
        selectedTeams: [],
        myTeams: [],
        totalCount: 0,
        attentionCount: 0,
        fetchedAt: new Date().toISOString(),
        prs: [],
      }),
    });

    try {
      scheduler.updateConfig({
        enabled: true,
        voiceMode: 'macos',
        lang: 'pl',
        aiSummary: {
          enabled: true,
          provider: 'agy',
          model: 'gemini-4-neon-medium',
          preset: 'action_plan',
          customPrompt: 'Always start with the single highest-priority blocker.',
        },
      });

      await scheduler.runJobNow('my-prs-watch'); // baseline
      const snap = await scheduler.runJobNow('my-prs-watch');

      expect(runAi).toHaveBeenCalledTimes(1);
      const aiReq = runAi.mock.calls[0][0];
      expect(aiReq.provider).toBe('agy');
      expect(aiReq.model).toBe('gemini-4-neon-medium');
      expect(aiReq.repoAccess).toBe(false);
      expect(aiReq.prompt).toContain('action_plan');
      expect(aiReq.prompt).toContain('highest-priority blocker');

      const summaryEvent = snap.events.find((e) => e.kind === 'ai_summary');
      expect(summaryEvent).toBeDefined();
      expect(summaryEvent?.detail).toContain('Rebase payments-api#77');
      expect(summaryEvent?.aiProvider).toBe('agy');
      expect(summaryEvent?.aiModel).toBe('gemini-4-neon-medium');

      // Lektor powinien przeczytać tylko AI summary (bez dublowania surowych zdarzeń)
      expect(speak).toHaveBeenCalledTimes(1);
      expect(speak.mock.calls[0][0]).toBe('Plan działania AI: najpierw rozwiąż konflikty w pull request 77.');
    } finally {
      scheduler.dispose();
    }
  });

  it('respects independent per-job useAi and voiceEnabled switches (silent AI vs vocal non-AI)', async () => {
    let myCall = 0;
    let revCall = 0;
    const speak = vi.fn(async (_text: string, _lang: string, _voice?: string) => undefined);
    const runAi = vi.fn(
      async (_req: AutomationAiRequest): Promise<AutomationAiResult> => ({
        title: '🤖 Silent AI digest',
        summary: 'Processed silently without voice.',
        spokenText: 'To zdanie nie powinno zostać przeczytane przy voiceEnabled=false.',
        severity: 'info',
        costUsd: 0.001,
      }),
    );

    const scheduler = new AirflowScheduler({
      platform: 'darwin',
      configPath: null,
      listVoices: async () => [],
      speak,
      runAi,
      fetchMyPrs: async () => {
        myCall++;
        return {
          viewer: { login: 'jakub' },
          state: 'open',
          totalCount: 1,
          fetchedAt: new Date().toISOString(),
          prs: [
            myCall === 1
              ? myPr({ id: 'P1', number: 55, boardStatus: 'awaiting_review' })
              : myPr({ id: 'P1', number: 55, boardStatus: 'ready_to_merge' }),
          ],
        };
      },
      fetchReviewPrs: async () => {
        revCall++;
        return {
          viewer: { login: 'jakub' },
          state: 'open',
          selectedTeams: [],
          myTeams: [],
          totalCount: revCall === 1 ? 0 : 1,
          attentionCount: revCall === 1 ? 0 : 1,
          fetchedAt: new Date().toISOString(),
          prs:
            revCall === 1
              ? []
              : [revPr({ id: 'R9', number: 202, radarStatus: 'review_requested', needsMyAttention: true, author: { login: 'ola' } })],
        };
      },
    });

    try {
      // my-prs-watch: AI ON, Voice OFF -> AI przetwarza event, ale lektor MILCZY
      // review-radar-watch: AI OFF, Voice ON -> brak wywołania AI, ale lektor MÓWI surowy komunikat
      scheduler.updateConfig({
        enabled: true,
        voiceMode: 'macos',
        lang: 'pl',
        jobs: {
          'my-prs-watch': { useAi: true, voiceEnabled: false, aiPrompt: 'Ignore minor comments, report merge readiness.' },
          'review-radar-watch': { useAi: false, voiceEnabled: true },
        },
      });

      await scheduler.runJobNow('my-prs-watch'); // baseline
      const sMy = await scheduler.runJobNow('my-prs-watch');
      expect(runAi).toHaveBeenCalledTimes(1);
      expect(runAi.mock.calls[0][0].prompt).toContain('Ignore minor comments, report merge readiness.');
      expect(speak).not.toHaveBeenCalled();
      const silentAiEvent = sMy.events.find((e) => e.kind === 'ai_summary');
      expect(silentAiEvent?.autoSpeak).toBe(false);

      await scheduler.runJobNow('review-radar-watch'); // baseline
      await scheduler.runJobNow('review-radar-watch');
      expect(runAi).toHaveBeenCalledTimes(1); // nadal 1 — review-radar-watch ma useAi=false
      expect(speak).toHaveBeenCalledTimes(1); // lektor przeczytał surowy komunikat dla review-radar-watch
      expect(speak.mock.calls[0][0]).toContain('202');
    } finally {
      scheduler.dispose();
    }
  });

  it('supports CRUD, persistence, live PR context, and one-shot execution of custom recurring AI tasks', async () => {
    const tmpDir = mkdtempSync(path.join(tmpdir(), 'dr-airflow-test-'));
    const cfgPath = path.join(tmpDir, 'airflow.json');
    const speak = vi.fn(async (_text: string, _lang: string, _voice?: string) => undefined);
    const runAi = vi.fn(
      async (req: AutomationAiRequest): Promise<AutomationAiResult> => ({
        title: `🤖 Report (${req.provider})`,
        summary: 'All open PRs checked.',
        spokenText: 'Raport PR gotowy.',
        severity: 'ok',
        costUsd: 0.001,
      }),
    );

    const scheduler = new AirflowScheduler({
      platform: 'darwin',
      configPath: cfgPath,
      listVoices: async () => [],
      speak,
      runAi,
      fetchMyPrs: async () => ({
        viewer: { login: 'jakub' },
        state: 'open',
        totalCount: 1,
        fetchedAt: new Date().toISOString(),
        prs: [myPr({ id: 'M1', number: 99, title: 'Ship checkout v2', boardStatus: 'ready_to_merge' })],
      }),
      fetchReviewPrs: async () => ({
        viewer: { login: 'jakub' },
        state: 'open',
        selectedTeams: [],
        myTeams: [],
        totalCount: 0,
        attentionCount: 0,
        fetchedAt: new Date().toISOString(),
        prs: [],
      }),
    });

    try {
      // Domyślny silnik głosu to teraz Browser (Google Web Speech API)
      expect(scheduler.getSnapshot().config.voiceMode).toBe('browser');
      scheduler.updateConfig({ voiceMode: 'macos' });

      const s1 = scheduler.createCustomAiTask({
        name: 'Hourly PR Digest',
        intervalSec: 3600,
        provider: 'claude',
        model: 'claude-sonnet-5-5',
        preset: 'pr_digest',
        prompt: 'Highlight anything ready to merge right now.',
        repoAccess: false,
        speakResult: false,
      });
      expect(s1.customAiTasks).toHaveLength(1);
      const taskId = s1.customAiTasks[0].id;

      // Uruchomienie ciche (speakResult: false) z kontekstem PR
      const s2 = await scheduler.runCustomAiTaskNow(taskId);
      expect(runAi).toHaveBeenCalledTimes(1);
      expect(runAi.mock.calls[0][0].provider).toBe('claude');
      expect(runAi.mock.calls[0][0].model).toBe('claude-sonnet-5-5');
      expect(runAi.mock.calls[0][0].prompt).toContain('Ship checkout v2');
      expect(runAi.mock.calls[0][0].prompt).toContain('Highlight anything ready to merge');
      expect(s2.customAiTasks[0].runsCount).toBe(1);
      expect(s2.customAiTasks[0].lastOutput).toBe('All open PRs checked.');
      expect(speak).not.toHaveBeenCalled();

      // Włączenie speakResult + edycja modelu -> ponowne uruchomienie ogłasza głosem
      scheduler.updateCustomAiTask(taskId, { speakResult: true, provider: 'agy', model: 'gemini-4-carbon-low' });
      await scheduler.runCustomAiTaskNow(taskId);
      expect(speak).toHaveBeenCalledTimes(1);
      expect(speak.mock.calls[0][0]).toBe('Raport PR gotowy.');

      // Weryfikacja trwałości konfiguracji (reload z pliku JSON)
      const reloaded = new AirflowScheduler({ platform: 'darwin', configPath: cfgPath, listVoices: async () => [] });
      try {
        expect(reloaded.getSnapshot().customAiTasks).toHaveLength(1);
        expect(reloaded.getSnapshot().customAiTasks[0].provider).toBe('agy');
        expect(reloaded.getSnapshot().customAiTasks[0].model).toBe('gemini-4-carbon-low');
      } finally {
        reloaded.dispose();
      }

      // Usunięcie zadania
      const s3 = scheduler.deleteCustomAiTask(taskId);
      expect(s3.customAiTasks).toHaveLength(0);
    } finally {
      scheduler.dispose();
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('builds localized AI prompts and terminates spawned AI child processes cleanly', async () => {
    const sumPrompt = buildAiSummaryPrompt(
      { enabled: true, provider: 'claude', model: 'claude-haiku-5-5', preset: 'custom', customPrompt: 'Only bullet points.' },
      diffMyPrSnapshots([myPr({ id: '1', number: 5, boardStatus: 'awaiting_review' })], [myPr({ id: '1', number: 5, boardStatus: 'ready_to_merge' })], 'pl'),
      'pl',
    );
    expect(sumPrompt.systemPrompt).toContain('Polish');
    expect(sumPrompt.prompt).toContain('Only bullet points.');

    const taskPrompt = buildCustomAiTaskPrompt(
      {
        id: 't1',
        name: 'Audit TODOs',
        enabled: true,
        intervalSec: 600,
        provider: 'claude',
        model: '',
        preset: 'repo_health',
        prompt: 'Find new FIXME comments.',
        repoAccess: true,
        speakResult: true,
        timeoutSec: 60,
      },
      'en',
    );
    expect(taskPrompt.systemPrompt).toContain('Read, Grep, Glob');
    expect(taskPrompt.prompt).toContain('Find new FIXME comments.');

    // Weryfikacja, że terminateChildSafely faktycznie zamyka uruchomiony proces potomny
    const child = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 30000)'], { stdio: 'ignore' });
    const closed = new Promise<void>((resolve) => child.once('close', () => resolve()));
    terminateChildSafely(child);
    await closed;
    expect(child.exitCode !== null || child.signalCode !== null).toBe(true);
  });

  it('runs on-demand Live GitHub PR Status Briefing using global Automations voice, language & AI style', async () => {
    const speak = vi.fn(async (_text: string, _lang: string, _voice?: string) => undefined);
    const fetchMy = vi.fn(async (_state: 'open', _force: boolean) => ({
      viewer: { login: 'jakub' },
      state: 'open' as const,
      totalCount: 3,
      fetchedAt: new Date().toISOString(),
      prs: [
        myPr({ id: 'M1', number: 11, title: 'Ready feature', boardStatus: 'ready_to_merge' }),
        myPr({ id: 'M2', number: 12, title: 'Broken CI fix', boardStatus: 'ci_failing' }),
        myPr({ id: 'M3', number: 13, title: 'WIP draft', isDraft: true, boardStatus: 'draft' }),
      ],
    }));
    const fetchRev = vi.fn(async () => ({
      viewer: { login: 'jakub' },
      state: 'open' as const,
      selectedTeams: [],
      myTeams: [],
      totalCount: 1,
      attentionCount: 1,
      fetchedAt: new Date().toISOString(),
      prs: [revPr({ id: 'R1', number: 205, radarStatus: 're_review_needed', needsMyAttention: true })],
    }));
    const runAi = vi.fn(
      async (_req: AutomationAiRequest): Promise<AutomationAiResult> => ({
        title: '🎙️ Zbiorczy status PR: 1 gotowy, 1 bloker, 1 re-review',
        summary: '• #11 gotowy do merge\n• #12 padło CI\n• #205 czeka na re-review',
        spokenText: 'Zbiorczy status: masz jeden pull request gotowy do merge, jeden z błędem CI i jeden pilny re-review.',
        severity: 'warn',
        costUsd: 0.002,
      }),
    );

    const scheduler = new AirflowScheduler({
      platform: 'darwin',
      configPath: null,
      listVoices: async () => [],
      speak,
      runAi,
      fetchMyPrs: fetchMy,
      fetchReviewPrs: fetchRev,
    });

    try {
      scheduler.updateConfig({
        voiceMode: 'macos',
        lang: 'pl',
        voice: 'Zosia (Enhanced)',
        aiSummary: {
          provider: 'agy',
          model: 'gemini-4-neon-medium',
          preset: 'sarcastic_radio',
          customPrompt: 'Keep it punchy.',
        },
      });

      const res = await scheduler.runPrStatusBriefing({ scope: 'all', extraPrompt: 'Focus on blockers' });

      // Zawsze robi forceRefresh=true z GitHuba
      expect(fetchMy).toHaveBeenCalledWith('open', true);
      expect(fetchRev).toHaveBeenCalledTimes(1);

      // Drafty wykluczone z myOpenPrs
      expect(res.stats.myOpenPrs).toBe(2);
      expect(res.stats.myReadyToMerge).toBe(1);
      expect(res.stats.myBlockers).toBe(1);
      expect(res.stats.myDrafts).toBe(1);
      expect(res.stats.reviewUrgent).toBe(1);

      // Przekazane globalne ustawienia AI + język + styl wypowiadania + fokus
      const aiReq = runAi.mock.calls[0][0];
      expect(aiReq.provider).toBe('agy');
      expect(aiReq.model).toBe('gemini-4-neon-medium');
      expect(aiReq.systemPrompt).toContain('Polish');
      expect(aiReq.prompt).toContain('sarcastic_radio');
      expect(aiReq.prompt).toContain('Keep it punchy.');
      expect(aiReq.prompt).toContain('Focus on blockers');
      expect(aiReq.prompt).toContain('Ready feature');
      expect(aiReq.prompt).not.toContain('WIP draft');

      // Ogłoszone głosem tym samym głosem i językiem co w Automations
      expect(speak).toHaveBeenCalledTimes(1);
      expect(speak.mock.calls[0][0]).toContain('Zbiorczy status');
      expect(speak.mock.calls[0][1]).toBe('pl');
      expect(speak.mock.calls[0][2]).toBe('Zosia (Enhanced)');
    } finally {
      scheduler.dispose();
    }
  });

  it('sanitizes TTS spokenText to strip links, hash signs, and long PR numbers while avoiding #1234 in AI prompts', () => {
    const cleanPl = sanitizeSpokenText(
      'Sprawdź https://github.com/acme/payments-api/pull/12345 oraz acme/payments-api#12345 i #9876 w `checkout`.',
      'pl',
    );
    expect(cleanPl).not.toContain('http');
    expect(cleanPl).not.toContain('#');
    expect(cleanPl).not.toContain('12345');
    expect(cleanPl).toContain('payments api z końcówką 45');
    expect(cleanPl).toContain('z końcówką 76');

    const cleanEn = sanitizeSpokenText('Check acme/web-app#45678 at https://github.com/acme/web-app/pull/45678', 'en');
    expect(cleanEn).not.toContain('#');
    expect(cleanEn).not.toContain('http');
    expect(cleanEn).toContain('web app ending in 78');

    const promptObj = buildAiSummaryPrompt(
      { enabled: true, provider: 'claude', model: '', preset: 'voice_brief', customPrompt: '' },
      diffMyPrSnapshots([myPr({ id: '1', number: 12345, title: 'Add webhook retries', boardStatus: 'awaiting_review' })], [myPr({ id: '1', number: 12345, title: 'Add webhook retries', boardStatus: 'ready_to_merge' })], 'pl'),
      'pl',
    );
    expect(promptObj.systemPrompt).toContain('NEVER include URLs/links');
    expect(promptObj.prompt).not.toContain('#12345');
    expect(promptObj.prompt).toContain('Add webhook retries');
    expect(promptObj.prompt).toContain('ending 45');
  });

  it('inspects any single PR URL with personalized PR Status options and speaks sanitized verdict', async () => {
    const speak = vi.fn(async (_text: string, _lang: string, _voice?: string) => undefined);
    const runAi = vi.fn(
      async (_req: AutomationAiRequest): Promise<AutomationAiResult> => ({
        title: '⚡ Potrzebna Twoja odpowiedź w Add webhook retries',
        summary: '• Anna zapytała o limit retry w retry.ts\n• CI przeszło na zielono\n• Odpowiedz w wątku, aby dostać approve',
        spokenText: 'W pull requeście Add webhook retries z końcówką 42 Anna zapytała o limit prób. Odpowiedz w jej wątku.',
        severity: 'warn',
        costUsd: 0.0015,
      }),
    );

    const scheduler = new AirflowScheduler({
      platform: 'darwin',
      configPath: null,
      listVoices: async () => [],
      speak,
      runAi,
      inspectPr: async (prUrl) => ({
        meta: {
          repo: 'acme/payments-api',
          number: 12342,
          title: 'Add webhook retries',
          url: prUrl,
          author: 'jakub',
          viewerRole: 'author',
          state: 'OPEN',
          isDraft: false,
          mergeable: 'MERGEABLE',
          reviewDecision: 'CHANGES_REQUESTED',
          unresolvedThreads: 1,
          failedChecks: [],
          pendingChecks: 0,
        },
        bodySnippet: 'Adds exponential backoff retries.',
        recentCommits: [{ headline: 'feat: add retry loop' }],
        reviews: [{ author: 'anna', state: 'CHANGES_REQUESTED', body: 'Please cap retries at 5' }],
        comments: [],
        unresolvedThreads: [
          {
            path: 'src/retry.ts',
            line: 42,
            comments: [{ author: 'anna', body: 'Should we cap max retries?' }],
          },
        ],
        requestedReviewers: [],
      }),
    });

    try {
      scheduler.updateConfig({
        voiceMode: 'macos',
        lang: 'pl',
        voice: 'Zosia',
        prStatusOptions: {
          focus: 'discussion',
          includeComments: true,
          includeChecks: true,
          includeCommits: false,
          speakResult: true,
          customPrompt: 'Always mention who is blocking merge.',
        },
      });

      const res = await scheduler.runPrStatusCheck({ prUrl: 'https://github.com/acme/payments-api/pull/12342' });
      expect(res.actionRequired).toBe(true);
      expect(res.pr.viewerRole).toBe('author');
      expect(res.pr.unresolvedThreads).toBe(1);

      const aiReq = runAi.mock.calls[0][0];
      expect(aiReq.prompt).toContain('discussion');
      expect(aiReq.prompt).toContain('Always mention who is blocking merge.');
      expect(aiReq.prompt).toContain('Should we cap max retries?');
      expect(aiReq.prompt).not.toContain('feat: add retry loop'); // includeCommits: false

      expect(speak).toHaveBeenCalledTimes(1);
      expect(speak.mock.calls[0][0]).toContain('Add webhook retries');
      expect(speak.mock.calls[0][2]).toBe('Zosia');
    } finally {
      scheduler.dispose();
    }
  });

  it('synthesizes all 6 built-in WAV intro sounds and manages custom uploaded intro audio', async () => {
    for (const preset of ['airport', 'bell', 'alarm', 'sonar', 'retro_arcade', 'radio_beep'] as const) {
      const wav = synthesizePresetWav(preset);
      expect(wav.toString('ascii', 0, 4)).toBe('RIFF');
      expect(wav.toString('ascii', 8, 12)).toBe('WAVE');
      expect(wav.length).toBeGreaterThan(1000);
    }

    const tmpDir = mkdtempSync(path.join(tmpdir(), 'dr-sound-test-'));
    const cfgPath = path.join(tmpDir, 'airflow.json');
    const speak = vi.fn(async (_text: string, _lang: string, _voice?: string, _intro?: string) => undefined);
    const scheduler = new AirflowScheduler({
      platform: 'darwin',
      configPath: cfgPath,
      listVoices: async () => [],
      speak,
    });

    try {
      const sampleWav = synthesizePresetWav('bell');
      const s1 = scheduler.uploadCustomIntroSound({
        filename: 'chime.wav',
        mimeType: 'audio/wav',
        dataBase64: `data:audio/wav;base64,${sampleWav.toString('base64')}`,
      });
      expect(s1.config.introSound).toBe('custom');
      expect(s1.config.customIntroSoundName).toBe('chime.wav');
      expect(scheduler.readCustomIntroSound()?.mimeType).toBe('audio/wav');

      scheduler.updateConfig({ voiceMode: 'macos' });
      await scheduler.triggerTestVoice('Hello test');
      expect(speak).toHaveBeenCalledTimes(1);
      expect(speak.mock.calls[0][3]).toBe('custom');

      const s2 = scheduler.deleteCustomIntroSound();
      expect(s2.config.introSound).toBe('airport');
      expect(s2.config.customIntroSoundName).toBeUndefined();
      expect(scheduler.readCustomIntroSound()).toBeNull();
    } finally {
      scheduler.dispose();
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
