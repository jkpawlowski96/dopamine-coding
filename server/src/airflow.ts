import { execFile, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import type {
  AiProvider,
  AirflowAiSummaryConfig,
  AirflowAiSummaryPreset,
  AirflowAiTaskPreset,
  AirflowBriefingRequest,
  AirflowBriefingResponse,
  AirflowBriefingStats,
  AirflowConfig,
  AirflowCustomAiTaskConfig,
  AirflowCustomAiTaskInput,
  AirflowCustomAiTaskState,
  AirflowEvent,
  AirflowEventAudioMode,
  AirflowEventKind,
  AirflowEventSeverity,
  AirflowIntroSound,
  AirflowJobConfig,
  AirflowJobId,
  AirflowJobState,
  AirflowMeetingPolicy,
  AirflowMeetingStatus,
  AirflowPatchRequest,
  AirflowPrStatusFocus,
  AirflowPrStatusOptions,
  AirflowPrStatusRequest,
  AirflowPrStatusResponse,
  AirflowSnapshot,
  AirflowSpeechState,
  AirflowVoiceMode,
  AirflowVoiceOption,
  MyPrItem,
  MyPrsResponse,
  ReviewPrItem,
  ReviewPrsResponse,
  UiLang,
} from '@dr/shared';
import {
  buildAiSummaryPrompt,
  buildCustomAiTaskPrompt,
  buildPrBriefingPrompt,
  buildSinglePrStatusPrompt,
  formatPrContextForAi,
  killAllAutomationAiProcesses,
  runAutomationAi,
  sanitizeSpokenText,
  type AutomationAiRunner,
} from './automationAi.js';
import { resolveDefaultProvider } from './engine/providers.js';
import { DATA_DIR } from './github.js';
import {
  deleteCustomIntroSoundFiles,
  ensurePresetWavFile,
  findCustomIntroSoundFile,
  readCustomIntroSoundBuffer,
  saveCustomIntroSoundFile,
} from './introSounds.js';
import { fetchMyPrs } from './myPrs.js';
import { MeetingDetector } from './meetingDetector.js';
import { fetchSinglePrInspection, formatSinglePrDossierForAi, type PrInspectionDossier } from './prStatusInspect.js';
import { fetchReviewPrs } from './reviewPrs.js';

const execFileAsync = promisify(execFile);

const MAX_EVENTS = 60;
const MAX_CUSTOM_AI_TASKS = 20;
const MIN_INTERVAL_SEC = 30;
const MAX_INTERVAL_SEC = 3600;
const DEFAULT_INTERVAL_SEC = 120;
const MIN_AI_TASK_INTERVAL_SEC = 60;
const MAX_AI_TASK_INTERVAL_SEC = 86_400;
const DEFAULT_AI_TASK_INTERVAL_SEC = 1800;
const MIN_AI_TIMEOUT_SEC = 15;
const MAX_AI_TIMEOUT_SEC = 600;
const DEFAULT_AI_TIMEOUT_SEC = 120;

const JOB_IDS: readonly AirflowJobId[] = ['my-prs-watch', 'review-radar-watch'];
const SUMMARY_PRESETS: readonly AirflowAiSummaryPreset[] = [
  'voice_brief',
  'action_plan',
  'risk_triage',
  'standup_note',
  'sarcastic_radio',
  'custom',
];
const TASK_PRESETS: readonly AirflowAiTaskPreset[] = [
  'custom',
  'pr_digest',
  'review_queue',
  'repo_health',
  'standup_prep',
];
const PR_STATUS_FOCUSES: readonly AirflowPrStatusFocus[] = [
  'auto',
  'action_needed',
  'discussion',
  'ci_and_risks',
  'quick_tldr',
];
const INTRO_SOUNDS: readonly AirflowIntroSound[] = [
  'none',
  'airport',
  'bell',
  'alarm',
  'sonar',
  'retro_arcade',
  'radio_beep',
  'custom',
];
const MEETING_POLICIES: readonly AirflowMeetingPolicy[] = ['allow', 'chime_only', 'mute'];
const MEETING_POLL_INTERVAL_MS = 10_000;

export function defaultPrStatusOptions(): AirflowPrStatusOptions {
  return {
    focus: 'auto',
    includeComments: true,
    includeChecks: true,
    includeCommits: true,
    speakResult: true,
    customPrompt: '',
  };
}

export function defaultAiSummaryConfig(): AirflowAiSummaryConfig {
  return {
    enabled: false,
    provider: resolveDefaultProvider(),
    model: '',
    preset: 'voice_brief',
    customPrompt: '',
  };
}

export function defaultAirflowConfig(_platform: string = process.platform): AirflowConfig {
  return {
    enabled: false,
    voiceMode: 'browser',
    lang: 'pl',
    introSound: 'airport',
    meetingPolicy: 'chime_only',
    meetingManualActive: false,
    selectedTeams: [],
    jobs: {
      'my-prs-watch': { id: 'my-prs-watch', enabled: true, intervalSec: DEFAULT_INTERVAL_SEC, useAi: false, voiceEnabled: true },
      'review-radar-watch': {
        id: 'review-radar-watch',
        enabled: true,
        intervalSec: DEFAULT_INTERVAL_SEC,
        useAi: false,
        voiceEnabled: true,
      },
    },
    aiSummary: defaultAiSummaryConfig(),
    prStatusOptions: defaultPrStatusOptions(),
    customAiTasks: [],
  };
}

/** Zamienia np. "acme/payments-api" na czytelne do przeczytania głosem "payments api". */
function speakableRepo(repo: string): string {
  const short = repo.includes('/') ? repo.split('/').pop() ?? repo : repo;
  return short.replace(/[-_]+/g, ' ').trim();
}

function makeEvent(input: {
  jobId: AirflowJobId | string;
  kind: AirflowEventKind;
  severity: AirflowEventSeverity;
  repo: string;
  prNumber?: number;
  prTitle?: string;
  prUrl?: string;
  title: string;
  spokenText: string;
  detail?: string;
  aiProvider?: AiProvider;
  aiModel?: string;
  autoSpeak?: boolean;
}): AirflowEvent {
  return {
    id: randomUUID(),
    ...input,
    createdAt: new Date().toISOString(),
  };
}

/** Porównuje dwa snapshoty Moich PR-ów i wykrywa istotne zmiany do zgłoszenia (status, CI, review, komentarze). */
export function diffMyPrSnapshots(prev: MyPrItem[], next: MyPrItem[], lang: UiLang = 'pl'): AirflowEvent[] {
  const prevById = new Map(prev.map((p) => [p.id, p]));
  const nextById = new Map(next.map((p) => [p.id, p]));
  const out: AirflowEvent[] = [];

  for (const cur of next) {
    const old = prevById.get(cur.id);
    if (!old) continue; // własny nowo otwarty PR — nie trzeba o nim krzyczeć

    const repoShort = cur.repoName || cur.repo.split('/').pop() || cur.repo;
    const spokenRepo = speakableRepo(cur.repo);
    const num = cur.number;
    let announcedReady = false;

    // 1. Zmiana głównego statusu na boardzie
    if (old.boardStatus !== cur.boardStatus) {
      if (cur.boardStatus === 'ready_to_merge') {
        announcedReady = true;
        out.push(
          makeEvent({
            jobId: 'my-prs-watch',
            kind: 'pr_ready',
            severity: 'ok',
            repo: cur.repo,
            prNumber: num,
            prTitle: cur.title,
            prUrl: cur.url,
            title:
              lang === 'pl'
                ? `✅ ${repoShort}#${num} jest gotowy do merge!`
                : lang === 'es'
                  ? `✅ ¡${repoShort}#${num} está listo para merge!`
                  : `✅ ${repoShort}#${num} is ready to merge!`,
            spokenText:
              lang === 'pl'
                ? `Twój pull request numer ${num} w ${spokenRepo} jest gotowy do merge.`
                : lang === 'es'
                  ? `Tu pull request número ${num} en ${spokenRepo} está listo para merge.`
                  : `Your pull request ${num} in ${spokenRepo} is ready to merge.`,
          }),
        );
      } else if (cur.boardStatus === 'conflicts') {
        out.push(
          makeEvent({
            jobId: 'my-prs-watch',
            kind: 'pr_conflicts',
            severity: 'bad',
            repo: cur.repo,
            prNumber: num,
            prTitle: cur.title,
            prUrl: cur.url,
            title:
              lang === 'pl'
                ? `⚠️ Konflikty w ${repoShort}#${num}`
                : lang === 'es'
                  ? `⚠️ Conflictos en ${repoShort}#${num}`
                  : `⚠️ Merge conflicts in ${repoShort}#${num}`,
            spokenText:
              lang === 'pl'
                ? `Uwaga, pojawiły się konflikty w pull request numer ${num} w ${spokenRepo}.`
                : lang === 'es'
                  ? `Atención, aparecieron conflictos en el pull request número ${num} en ${spokenRepo}.`
                  : `Heads up, merge conflicts appeared in pull request ${num} in ${spokenRepo}.`,
          }),
        );
      } else if (cur.boardStatus === 'changes_requested') {
        out.push(
          makeEvent({
            jobId: 'my-prs-watch',
            kind: 'pr_changes_requested',
            severity: 'warn',
            repo: cur.repo,
            prNumber: num,
            prTitle: cur.title,
            prUrl: cur.url,
            title:
              lang === 'pl'
                ? `🛠️ Poproszono o zmiany w ${repoShort}#${num}`
                : lang === 'es'
                  ? `🛠️ Se pidieron cambios en ${repoShort}#${num}`
                  : `🛠️ Changes requested on ${repoShort}#${num}`,
            spokenText:
              lang === 'pl'
                ? `Poproszono o zmiany w Twoim pull request numer ${num} w ${spokenRepo}.`
                : lang === 'es'
                  ? `Se pidieron cambios en tu pull request número ${num} en ${spokenRepo}.`
                  : `Changes were requested on your pull request ${num} in ${spokenRepo}.`,
          }),
        );
      } else if (cur.boardStatus === 'ci_failing') {
        out.push(
          makeEvent({
            jobId: 'my-prs-watch',
            kind: 'pr_ci_failed',
            severity: 'bad',
            repo: cur.repo,
            prNumber: num,
            prTitle: cur.title,
            prUrl: cur.url,
            title:
              lang === 'pl'
                ? `❌ Padło CI w ${repoShort}#${num}`
                : lang === 'es'
                  ? `❌ Falló el CI en ${repoShort}#${num}`
                  : `❌ CI failed on ${repoShort}#${num}`,
            spokenText:
              lang === 'pl'
                ? `Padły testy CI w Twoim pull request numer ${num} w ${spokenRepo}.`
                : lang === 'es'
                  ? `Falló el CI en tu pull request número ${num} en ${spokenRepo}.`
                  : `CI failed on your pull request ${num} in ${spokenRepo}.`,
          }),
        );
      }
    }

    // 2. CI wróciło na zielono po wcześniejszym błędzie
    if (!announcedReady && old.checks.state === 'FAILURE' && cur.checks.state === 'SUCCESS') {
      out.push(
        makeEvent({
          jobId: 'my-prs-watch',
          kind: 'pr_ci_passed',
          severity: 'ok',
          repo: cur.repo,
          prNumber: num,
          prTitle: cur.title,
          prUrl: cur.url,
          title:
            lang === 'pl'
              ? `🟢 CI przeszło w ${repoShort}#${num}`
              : lang === 'es'
                ? `🟢 El CI pasó en ${repoShort}#${num}`
                : `🟢 CI passed on ${repoShort}#${num}`,
          spokenText:
            lang === 'pl'
              ? `Testy CI w pull request numer ${num} w ${spokenRepo} są już zielone.`
              : lang === 'es'
                ? `El CI en el pull request número ${num} en ${spokenRepo} ya está en verde.`
                : `CI is now green on pull request ${num} in ${spokenRepo}.`,
        }),
      );
    }

    // 3. Nowy approve od reviewera (jeśli nie ogłosiliśmy już ready_to_merge)
    if (!announcedReady) {
      const oldApproved = new Set(old.reviewers.filter((r) => r.state === 'APPROVED').map((r) => r.login.toLowerCase()));
      const newApprovers = cur.reviewers.filter((r) => r.state === 'APPROVED' && !oldApproved.has(r.login.toLowerCase()));
      if (newApprovers.length > 0) {
        const who = newApprovers[0].login;
        out.push(
          makeEvent({
            jobId: 'my-prs-watch',
            kind: 'pr_approved',
            severity: 'ok',
            repo: cur.repo,
            prNumber: num,
            prTitle: cur.title,
            prUrl: cur.url,
            title:
              lang === 'pl'
                ? `👍 @${who} zatwierdził(a) ${repoShort}#${num}`
                : lang === 'es'
                  ? `👍 @${who} aprobó ${repoShort}#${num}`
                  : `👍 @${who} approved ${repoShort}#${num}`,
            spokenText:
              lang === 'pl'
                ? `${who} zatwierdził Twój pull request numer ${num} w ${spokenRepo}.`
                : lang === 'es'
                  ? `${who} aprobó tu pull request número ${num} en ${spokenRepo}.`
                  : `${who} approved your pull request ${num} in ${spokenRepo}.`,
          }),
        );
      }
    }

    // 4. Nowe komentarze lub otwarte wątki
    const threadDelta = Math.max(0, cur.unresolvedThreads - old.unresolvedThreads);
    const commentDelta = Math.max(0, cur.totalComments - old.totalComments);
    const newNotes = Math.max(threadDelta, commentDelta);
    if (newNotes > 0) {
      out.push(
        makeEvent({
          jobId: 'my-prs-watch',
          kind: 'pr_comment',
          severity: 'info',
          repo: cur.repo,
          prNumber: num,
          prTitle: cur.title,
          prUrl: cur.url,
          title:
            lang === 'pl'
              ? `💬 ${newNotes === 1 ? 'Nowy komentarz' : `${newNotes} nowe komentarze`} w ${repoShort}#${num}`
              : lang === 'es'
                ? `💬 ${newNotes === 1 ? 'Nuevo comentario' : `${newNotes} nuevos comentarios`} en ${repoShort}#${num}`
                : `💬 ${newNotes === 1 ? 'New comment' : `${newNotes} new comments`} on ${repoShort}#${num}`,
          spokenText:
            lang === 'pl'
              ? `${newNotes === 1 ? 'Ktoś dodał komentarz' : `Pojawiły się ${newNotes} nowe komentarze`} w Twoim pull request numer ${num} w ${spokenRepo}.`
              : lang === 'es'
                ? `${newNotes === 1 ? 'Hay un nuevo comentario' : `Hay ${newNotes} nuevos comentarios`} en tu pull request número ${num} en ${spokenRepo}.`
                : `${newNotes === 1 ? 'New comment' : `${newNotes} new comments`} on your pull request ${num} in ${spokenRepo}.`,
        }),
      );
    }
  }

  // 5. Śledzony otwarty PR zniknął z listy otwartych (zmergowany lub zamknięty)
  for (const old of prev) {
    if (nextById.has(old.id)) continue;
    const repoShort = old.repoName || old.repo.split('/').pop() || old.repo;
    const spokenRepo = speakableRepo(old.repo);
    out.push(
      makeEvent({
        jobId: 'my-prs-watch',
        kind: 'pr_closed_or_merged',
        severity: 'ok',
        repo: old.repo,
        prNumber: old.number,
        prTitle: old.title,
        prUrl: old.url,
        title:
          lang === 'pl'
            ? `🟣 ${repoShort}#${old.number} został zmergowany lub zamknięty`
            : lang === 'es'
              ? `🟣 ${repoShort}#${old.number} fue fusionado o cerrado`
              : `🟣 ${repoShort}#${old.number} was merged or closed`,
        spokenText:
          lang === 'pl'
            ? `Twój pull request numer ${old.number} w ${spokenRepo} został zmergowany lub zamknięty.`
            : lang === 'es'
              ? `Tu pull request número ${old.number} en ${spokenRepo} fue fusionado o cerrado.`
              : `Your pull request ${old.number} in ${spokenRepo} was merged or closed.`,
      }),
    );
  }

  return out;
}

/** Porównuje dwa snapshoty Review Radaru i zgłasza nowe prośby o review, re-review oraz odpowiedzi autora. */
export function diffReviewPrSnapshots(prev: ReviewPrItem[], next: ReviewPrItem[], lang: UiLang = 'pl'): AirflowEvent[] {
  const prevById = new Map(prev.map((p) => [p.id, p]));
  const out: AirflowEvent[] = [];

  for (const cur of next) {
    const old = prevById.get(cur.id);
    const repoShort = cur.repoName || cur.repo.split('/').pop() || cur.repo;
    const spokenRepo = speakableRepo(cur.repo);
    const num = cur.number;

    if (!old) {
      if (cur.needsMyAttention) {
        out.push(
          makeEvent({
            jobId: 'review-radar-watch',
            kind: 'review_new',
            severity: 'warn',
            repo: cur.repo,
            prNumber: num,
            prTitle: cur.title,
            prUrl: cur.url,
            title:
              lang === 'pl'
                ? `👀 Nowe review dla Ciebie: ${repoShort}#${num} (@${cur.author.login})`
                : lang === 'es'
                  ? `👀 Nueva revisión para ti: ${repoShort}#${num} (@${cur.author.login})`
                  : `👀 New review request: ${repoShort}#${num} (@${cur.author.login})`,
            spokenText:
              lang === 'pl'
                ? `Nowy pull request do review: numer ${num} w ${spokenRepo} od ${cur.author.login}.`
                : lang === 'es'
                  ? `Nuevo pull request para revisar: número ${num} en ${spokenRepo} de ${cur.author.login}.`
                  : `New pull request for your review: number ${num} in ${spokenRepo} from ${cur.author.login}.`,
          }),
        );
      } else if (cur.radarStatus === 'team_review') {
        out.push(
          makeEvent({
            jobId: 'review-radar-watch',
            kind: 'review_team_new',
            severity: 'info',
            repo: cur.repo,
            prNumber: num,
            prTitle: cur.title,
            prUrl: cur.url,
            title:
              lang === 'pl'
                ? `👥 Nowy PR dla teamu: ${repoShort}#${num}`
                : lang === 'es'
                  ? `👥 Nuevo PR para tu equipo: ${repoShort}#${num}`
                  : `👥 New team review PR: ${repoShort}#${num}`,
            spokenText:
              lang === 'pl'
                ? `Nowy pull request dla Twojego teamu: numer ${num} w ${spokenRepo}.`
                : lang === 'es'
                  ? `Nuevo pull request para tu equipo: número ${num} en ${spokenRepo}.`
                  : `New pull request for your team: number ${num} in ${spokenRepo}.`,
          }),
        );
      }
      continue;
    }

    // 1. Potrzebny re-review (nowe commity po Twoim review albo ponowna prośba)
    const becameReReview = old.radarStatus !== 're_review_needed' && cur.radarStatus === 're_review_needed';
    const moreCommits = cur.myLastReviewState !== 'NONE' && cur.commitsSinceMyReview > old.commitsSinceMyReview;
    if (becameReReview || moreCommits) {
      out.push(
        makeEvent({
          jobId: 'review-radar-watch',
          kind: 'review_rereview',
          severity: 'warn',
          repo: cur.repo,
          prNumber: num,
          prTitle: cur.title,
          prUrl: cur.url,
          title:
            lang === 'pl'
              ? `🔥 Potrzebny re-review w ${repoShort}#${num}`
              : lang === 'es'
                ? `🔥 Re-review necesario en ${repoShort}#${num}`
                : `🔥 Re-review needed on ${repoShort}#${num}`,
          spokenText:
            lang === 'pl'
              ? `Potrzebny Twój re-review w pull request numer ${num} w ${spokenRepo}. Autor dodał nowe zmiany.`
              : lang === 'es'
                ? `Se necesita tu re-review en el pull request número ${num} en ${spokenRepo}.`
                : `Re-review needed on pull request ${num} in ${spokenRepo}. The author pushed updates.`,
        }),
      );
      continue;
    }

    // 2. Autor odpowiedział w Twoim otwartym wątku
    if (cur.threadsAwaitingMyReply > old.threadsAwaitingMyReply) {
      out.push(
        makeEvent({
          jobId: 'review-radar-watch',
          kind: 'review_reply',
          severity: 'warn',
          repo: cur.repo,
          prNumber: num,
          prTitle: cur.title,
          prUrl: cur.url,
          title:
            lang === 'pl'
              ? `💬 Odpowiedź w Twoim wątku w ${repoShort}#${num}`
              : lang === 'es'
                ? `💬 Nueva respuesta en tu hilo en ${repoShort}#${num}`
                : `💬 New reply in your thread on ${repoShort}#${num}`,
          spokenText:
            lang === 'pl'
              ? `Masz nową odpowiedź na swój komentarz w pull request numer ${num} w ${spokenRepo}.`
              : lang === 'es'
                ? `Tienes una nueva respuesta en tu comentario del pull request número ${num} en ${spokenRepo}.`
                : `New reply to your review comment on pull request ${num} in ${spokenRepo}.`,
        }),
      );
    } else if (cur.totalComments > old.totalComments) {
      out.push(
        makeEvent({
          jobId: 'review-radar-watch',
          kind: 'review_activity',
          severity: 'info',
          repo: cur.repo,
          prNumber: num,
          prTitle: cur.title,
          prUrl: cur.url,
          title:
            lang === 'pl'
              ? `💬 Nowy komentarz w ${repoShort}#${num}`
              : lang === 'es'
                ? `💬 Nuevo comentario en ${repoShort}#${num}`
                : `💬 New comment on ${repoShort}#${num}`,
          spokenText:
            lang === 'pl'
              ? `Nowy komentarz w śledzonym pull request numer ${num} w ${spokenRepo}.`
              : lang === 'es'
                ? `Nuevo comentario en el pull request número ${num} en ${spokenRepo}.`
                : `New comment on pull request ${num} in ${spokenRepo}.`,
        }),
      );
    }

    // 3. Przestałeś być potrzebny (ktoś inny zatwierdził)
    if (old.needsMyAttention && !cur.needsMyAttention && cur.radarStatus === 'done') {
      out.push(
        makeEvent({
          jobId: 'review-radar-watch',
          kind: 'review_done',
          severity: 'ok',
          repo: cur.repo,
          prNumber: num,
          prTitle: cur.title,
          prUrl: cur.url,
          title:
            lang === 'pl'
              ? `✅ ${repoShort}#${num} nie wymaga już Twojego review`
              : lang === 'es'
                ? `✅ ${repoShort}#${num} ya no necesita tu revisión`
                : `✅ ${repoShort}#${num} no longer needs your review`,
          spokenText:
            lang === 'pl'
              ? `Pull request numer ${num} w ${spokenRepo} nie wymaga już Twojego review.`
              : lang === 'es'
                ? `El pull request número ${num} en ${spokenRepo} ya no necesita tu revisión.`
                : `Pull request ${num} in ${spokenRepo} no longer needs your review.`,
        }),
      );
    }
  }

  return out;
}

/** Łączy paczkę zdarzeń w zwięzły komunikat głosowy (max 2 pełne zdania + podsumowanie reszty). */
export function buildSpokenBatch(events: AirflowEvent[], lang: UiLang): string {
  if (!events.length) return '';
  if (events.length <= 2) return events.map((e) => e.spokenText).join(' ');
  const top = events
    .slice(0, 2)
    .map((e) => e.spokenText)
    .join(' ');
  const rest = events.length - 2;
  const tail =
    lang === 'pl'
      ? `Plus ${rest} ${rest === 1 ? 'inna aktualizacja' : 'inne aktualizacje'} w zakładce Automations.`
      : lang === 'es'
        ? `Y ${rest} ${rest === 1 ? 'actualización más' : 'actualizaciones más'} en Automations.`
        : `Plus ${rest} more update${rest === 1 ? '' : 's'} in Automations.`;
  return `${top} ${tail}`;
}

export type SpeakFn = (
  text: string,
  lang: UiLang,
  voice?: string,
  introSound?: AirflowIntroSound,
  opts?: { chimeOnly?: boolean },
) => Promise<void>;

/** Parsuje wyjście `say -v '?'` z macOS do czystej listy wykrytych głosów systemowych. */
export function parseMacSayVoices(stdout: string): AirflowVoiceOption[] {
  const seen = new Set<string>();
  const out: AirflowVoiceOption[] = [];
  for (const rawLine of stdout.split('\n')) {
    const m = rawLine.match(/^(.+?)\s+([a-z]{2,3}[_-][A-Za-z0-9_-]+)\s+#\s*(.*)$/);
    if (!m) continue;
    const name = m[1].trim();
    const locale = m[2].trim();
    const sample = m[3].trim();
    const key = name.toLowerCase();
    if (!name || seen.has(key)) continue;
    seen.add(key);
    out.push({ name, locale, ...(sample ? { sample } : {}) });
  }
  return out.sort((a, b) => a.locale.localeCompare(b.locale) || a.name.localeCompare(b.name));
}

let cachedSystemVoices: AirflowVoiceOption[] | null = null;
let voicesLoading: Promise<AirflowVoiceOption[]> | null = null;

export async function listMacSystemVoices(force = false): Promise<AirflowVoiceOption[]> {
  if (process.platform !== 'darwin') return [];
  if (!force && cachedSystemVoices) return cachedSystemVoices;
  if (!force && voicesLoading) return voicesLoading;
  voicesLoading = execFileAsync('say', ['-v', '?'], { timeout: 3000 })
    .then(({ stdout }) => {
      cachedSystemVoices = parseMacSayVoices(stdout);
      return cachedSystemVoices;
    })
    .catch(() => {
      cachedSystemVoices = [];
      return [];
    })
    .finally(() => {
      voicesLoading = null;
    });
  return voicesLoading;
}

export function pickDefaultMacVoice(voices: AirflowVoiceOption[], lang: UiLang): string | undefined {
  const prefix = lang === 'pl' ? 'pl_' : lang === 'es' ? 'es_' : 'en_';
  const preferred =
    lang === 'pl'
      ? ['Zosia (Premium)', 'Zosia (Enhanced)', 'Zosia', 'Krzysztof (Enhanced)', 'Krzysztof']
      : lang === 'es'
        ? ['Monica (Enhanced)', 'Monica', 'Paulina (Enhanced)', 'Paulina', 'Jorge']
        : ['Samantha (Enhanced)', 'Samantha', 'Alex', 'Daniel'];

  for (const p of preferred) {
    const hit = voices.find((v) => v.name.toLowerCase() === p.toLowerCase());
    if (hit) return hit.name;
  }
  const byLocale = voices.filter((v) => v.locale.toLowerCase().startsWith(prefix));
  const enhanced = byLocale.find((v) => /premium|enhanced/i.test(v.name));
  return enhanced?.name ?? byLocale[0]?.name;
}

/** Kolejka mowy macOS (`say`): opcjonalnie odtwarza dźwięk intro (`afplay`), a potem mówi bez nakładania komunikatów. */
class MacOsSpeechQueue {
  private chain: Promise<void> = Promise.resolve();
  private currentId: string | null = null;

  constructor(
    private soundsDir: string,
    private onSpeechChange?: (speech: AirflowSpeechState | null) => void,
  ) {}

  private playAudioFile(filePath: string): Promise<void> {
    return new Promise<void>((resolve) => {
      const child = spawn('afplay', [filePath], { stdio: 'ignore' });
      const timer = setTimeout(() => {
        try {
          child.kill('SIGTERM');
        } catch {
          /* ignore */
        }
        resolve();
      }, 6000);
      child.on('error', () => {
        clearTimeout(timer);
        resolve();
      });
      child.on('close', () => {
        clearTimeout(timer);
        resolve();
      });
    });
  }

  enqueue(
    text: string,
    lang: UiLang,
    customVoice?: string,
    introSound: AirflowIntroSound = 'none',
    opts?: { chimeOnly?: boolean },
  ): Promise<void> {
    if (!text.trim() || process.platform !== 'darwin') return Promise.resolve();
    const id = randomUUID();
    const cleanText = text.trim();
    const chimeOnly = Boolean(opts?.chimeOnly);
    const effectiveIntro: AirflowIntroSound =
      chimeOnly && (!introSound || introSound === 'none') ? 'airport' : introSound;
    const task = this.chain.then(async () => {
      const startedAt = new Date().toISOString();
      this.currentId = id;
      try {
        // 1. Najpierw krótki dźwięk intro (jeśli ustawiony, albo domyślny chime w trybie chimeOnly)
        if (effectiveIntro && effectiveIntro !== 'none') {
          this.onSpeechChange?.({ id, text: cleanText, phase: 'intro', source: 'macos', startedAt });
          try {
            const soundFile =
              effectiveIntro === 'custom'
                ? findCustomIntroSoundFile(this.soundsDir)?.filePath
                : ensurePresetWavFile(this.soundsDir, effectiveIntro);
            if (soundFile) await this.playAudioFile(soundFile);
          } catch {
            /* brak dźwięku nie blokuje komunikatu głosowego */
          }
        }

        // Tryb spotkania „tylko krótki dźwięk”: pomijamy czytanie na głos przez `say`
        if (chimeOnly) return;

        // 2. Następnie odczyt tekstu przez `say`
        let voice = customVoice?.trim();
        if (!voice) {
          const voices = await listMacSystemVoices();
          voice = pickDefaultMacVoice(voices, lang);
        }
        this.onSpeechChange?.({ id, text: cleanText, phase: 'speaking', source: 'macos', startedAt });
        const args = voice ? ['-v', voice, cleanText] : [cleanText];
        await new Promise<void>((resolve) => {
          const child = spawn('say', args, { stdio: 'ignore' });
          child.on('error', () => resolve());
          child.on('close', () => resolve());
        });
      } finally {
        if (this.currentId === id) {
          this.currentId = null;
          this.onSpeechChange?.(null);
        }
      }
    });
    this.chain = task.catch(() => undefined);
    return task;
  }
}

export interface AirflowDeps {
  fetchMyPrs: (state: 'open', forceRefresh: boolean) => Promise<MyPrsResponse>;
  fetchReviewPrs: (state: 'open', forceRefresh: boolean, selectedTeams: string[]) => Promise<ReviewPrsResponse>;
  inspectPr: (prUrl: string) => Promise<PrInspectionDossier>;
  listVoices: () => Promise<AirflowVoiceOption[]>;
  speak: SpeakFn;
  runAi: AutomationAiRunner;
  platform: string;
  configPath: string | null;
}

/**
 * Lekki harmonogram Automations działający w tle na lokalnym serwerze:
 * - cykliczne watchery PR-ów (detekcja realnych zmian bez spamu na pierwszym skanie),
 * - opcjonalne podsumowania zmian przez AI (wybrany provider, model, preset i własny prompt),
 * - własne cykliczne zadania AI (uruchamiane one-shot, z automatycznym zamknięciem procesu po pracy),
 * - wypychanie zdarzeń w czasie rzeczywistym (SSE) + komunikaty głosowe (macOS `say` / Browser Web Speech).
 */
export class AirflowScheduler {
  readonly bus = new EventEmitter();
  private config: AirflowConfig;
  private jobs = new Map<AirflowJobId, AirflowJobState>();
  private timers = new Map<AirflowJobId, ReturnType<typeof setTimeout>>();
  private inFlight = new Set<AirflowJobId>();
  private customTasks = new Map<string, AirflowCustomAiTaskState>();
  private customTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private customInFlight = new Set<string>();
  private myPrsBaseline: MyPrItem[] | null = null;
  private reviewPrsBaseline: ReviewPrItem[] | null = null;
  private eventLog: AirflowEvent[] = [];
  private activeSpeech: AirflowSpeechState | null = null;
  private systemVoices: AirflowVoiceOption[] = [];
  private voicesReady: Promise<void>;
  private meetingDetector: MeetingDetector;
  private meetingPollTimer: ReturnType<typeof setInterval> | null = null;
  private lastMeetingKey = '';
  private deps: AirflowDeps;
  private disposed = false;

  private soundsDir(): string {
    return this.deps.configPath ? path.dirname(this.deps.configPath) : DATA_DIR;
  }

  constructor(deps?: Partial<AirflowDeps>) {
    const configPath = deps?.configPath !== undefined ? deps.configPath : path.join(DATA_DIR, 'airflow.json');
    const soundsBaseDir = configPath ? path.dirname(configPath) : DATA_DIR;
    const speaker = new MacOsSpeechQueue(soundsBaseDir, (speech) => {
      this.activeSpeech = speech;
      this.bus.emit('speech', speech);
    });
    const platform = deps?.platform ?? process.platform;
    this.deps = {
      fetchMyPrs: deps?.fetchMyPrs ?? ((st, force) => fetchMyPrs(st, force)),
      fetchReviewPrs: deps?.fetchReviewPrs ?? ((st, force, teams) => fetchReviewPrs(st, force, teams)),
      inspectPr: deps?.inspectPr ?? ((prUrl) => fetchSinglePrInspection(prUrl)),
      listVoices: deps?.listVoices ?? (() => listMacSystemVoices()),
      speak: deps?.speak ?? ((text, lang, voice, introSound, opts) => speaker.enqueue(text, lang, voice, introSound, opts)),
      runAi: deps?.runAi ?? runAutomationAi,
      platform,
      configPath,
    };
    this.meetingDetector = new MeetingDetector({ platform });

    this.config = this.loadConfig();
    for (const id of JOB_IDS) {
      const jc = this.config.jobs[id];
      this.jobs.set(id, {
        ...jc,
        status: 'idle',
        hasBaseline: false,
        trackedCount: 0,
        runsCount: 0,
      });
    }
    for (const task of this.config.customAiTasks) {
      this.customTasks.set(task.id, {
        ...task,
        status: 'idle',
        runsCount: 0,
      });
    }

    this.voicesReady =
      platform === 'darwin'
        ? this.deps
            .listVoices()
            .then((list) => {
              this.systemVoices = list;
            })
            .catch(() => undefined)
        : Promise.resolve();

    if (this.config.enabled) {
      this.rescheduleAll(true);
    }

    // Okresowe lekkie sprawdzanie stanu spotkania (Zoom / Meet / Teams / mikrofon), aby UI pokazywał badge na żywo
    if (this.meetingDetector.isSupported()) {
      void this.pollMeetingStatus(false);
      this.meetingPollTimer = setInterval(() => {
        if (!this.disposed) void this.pollMeetingStatus(false);
      }, MEETING_POLL_INTERVAL_MS);
      this.meetingPollTimer.unref?.();
    }
  }

  private loadConfig(): AirflowConfig {
    const def = defaultAirflowConfig(this.deps.platform);
    if (!this.deps.configPath || !existsSync(this.deps.configPath)) return def;
    try {
      const parsed = JSON.parse(readFileSync(this.deps.configPath, 'utf8')) as Partial<AirflowConfig>;
      const voiceMode: AirflowVoiceMode =
        parsed.voiceMode === 'macos' || parsed.voiceMode === 'browser' || parsed.voiceMode === 'silent'
          ? parsed.voiceMode === 'macos' && this.deps.platform !== 'darwin'
            ? 'browser'
            : parsed.voiceMode
          : def.voiceMode;
      const lang: UiLang = parsed.lang === 'en' || parsed.lang === 'pl' || parsed.lang === 'es' ? parsed.lang : def.lang;
      const legacyAiEnabled = Boolean(parsed.aiSummary?.enabled);
      const jobs: Record<AirflowJobId, AirflowJobConfig> = {
        'my-prs-watch': {
          id: 'my-prs-watch',
          enabled: parsed.jobs?.['my-prs-watch']?.enabled ?? def.jobs['my-prs-watch'].enabled,
          intervalSec: clampInterval(parsed.jobs?.['my-prs-watch']?.intervalSec ?? def.jobs['my-prs-watch'].intervalSec),
          useAi: parsed.jobs?.['my-prs-watch']?.useAi ?? legacyAiEnabled,
          voiceEnabled: parsed.jobs?.['my-prs-watch']?.voiceEnabled ?? def.jobs['my-prs-watch'].voiceEnabled,
          aiPrompt:
            typeof parsed.jobs?.['my-prs-watch']?.aiPrompt === 'string'
              ? parsed.jobs['my-prs-watch'].aiPrompt.slice(0, 2000)
              : '',
        },
        'review-radar-watch': {
          id: 'review-radar-watch',
          enabled: parsed.jobs?.['review-radar-watch']?.enabled ?? def.jobs['review-radar-watch'].enabled,
          intervalSec: clampInterval(
            parsed.jobs?.['review-radar-watch']?.intervalSec ?? def.jobs['review-radar-watch'].intervalSec,
          ),
          useAi: parsed.jobs?.['review-radar-watch']?.useAi ?? legacyAiEnabled,
          voiceEnabled: parsed.jobs?.['review-radar-watch']?.voiceEnabled ?? def.jobs['review-radar-watch'].voiceEnabled,
          aiPrompt:
            typeof parsed.jobs?.['review-radar-watch']?.aiPrompt === 'string'
              ? parsed.jobs['review-radar-watch'].aiPrompt.slice(0, 2000)
              : '',
        },
      };
      const rawSummary = parsed.aiSummary;
      const aiSummary: AirflowAiSummaryConfig = {
        enabled: Boolean(rawSummary?.enabled),
        provider: isAiProvider(rawSummary?.provider) ? rawSummary.provider : def.aiSummary.provider,
        model: typeof rawSummary?.model === 'string' ? rawSummary.model.trim().slice(0, 120) : '',
        preset: isSummaryPreset(rawSummary?.preset) ? rawSummary.preset : def.aiSummary.preset,
        customPrompt: typeof rawSummary?.customPrompt === 'string' ? rawSummary.customPrompt.slice(0, 4000) : '',
      };

      const rawPrStatus = parsed.prStatusOptions;
      const prStatusOptions: AirflowPrStatusOptions = {
        focus: isPrStatusFocus(rawPrStatus?.focus) ? rawPrStatus.focus : def.prStatusOptions.focus,
        includeComments: rawPrStatus?.includeComments !== false,
        includeChecks: rawPrStatus?.includeChecks !== false,
        includeCommits: rawPrStatus?.includeCommits !== false,
        speakResult: rawPrStatus?.speakResult !== false,
        customPrompt: typeof rawPrStatus?.customPrompt === 'string' ? rawPrStatus.customPrompt.slice(0, 3000) : '',
      };

      const customAiTasks: AirflowCustomAiTaskConfig[] = [];
      if (Array.isArray(parsed.customAiTasks)) {
        const seen = new Set<string>();
        for (const item of parsed.customAiTasks.slice(0, MAX_CUSTOM_AI_TASKS)) {
          if (!item || typeof item !== 'object') continue;
          const id = typeof item.id === 'string' && item.id.trim() ? item.id.trim() : randomUUID();
          if (seen.has(id)) continue;
          seen.add(id);
          const name = typeof item.name === 'string' && item.name.trim() ? item.name.trim().slice(0, 100) : 'AI Task';
          customAiTasks.push({
            id,
            name,
            enabled: item.enabled !== false,
            intervalSec: clampAiTaskInterval(item.intervalSec ?? DEFAULT_AI_TASK_INTERVAL_SEC),
            provider: isAiProvider(item.provider) ? item.provider : def.aiSummary.provider,
            model: typeof item.model === 'string' ? item.model.trim().slice(0, 120) : '',
            preset: isTaskPreset(item.preset) ? item.preset : 'custom',
            prompt: typeof item.prompt === 'string' ? item.prompt.slice(0, 6000) : '',
            cwd: typeof item.cwd === 'string' && item.cwd.trim() ? item.cwd.trim().slice(0, 500) : undefined,
            repoAccess: Boolean(item.repoAccess),
            speakResult: item.speakResult !== false,
            timeoutSec: clampAiTimeout(item.timeoutSec ?? DEFAULT_AI_TIMEOUT_SEC),
          });
        }
      }

      return {
        enabled: Boolean(parsed.enabled),
        voiceMode,
        lang,
        voice: typeof parsed.voice === 'string' && parsed.voice.trim() ? parsed.voice.trim() : undefined,
        introSound: isIntroSound(parsed.introSound) ? parsed.introSound : def.introSound,
        customIntroSoundName:
          typeof parsed.customIntroSoundName === 'string' && parsed.customIntroSoundName.trim()
            ? parsed.customIntroSoundName.trim().slice(0, 80)
            : undefined,
        customIntroSoundUpdatedAt:
          typeof parsed.customIntroSoundUpdatedAt === 'string' ? parsed.customIntroSoundUpdatedAt : undefined,
        meetingPolicy: isMeetingPolicy(parsed.meetingPolicy) ? parsed.meetingPolicy : def.meetingPolicy,
        meetingManualActive: Boolean(parsed.meetingManualActive),
        selectedTeams: Array.isArray(parsed.selectedTeams)
          ? parsed.selectedTeams.filter((t): t is string => typeof t === 'string')
          : [],
        jobs,
        aiSummary,
        prStatusOptions,
        customAiTasks,
      };
    } catch {
      return def;
    }
  }

  private saveConfig(): void {
    if (!this.deps.configPath) return;
    try {
      mkdirSync(path.dirname(this.deps.configPath), { recursive: true });
      writeFileSync(this.deps.configPath, JSON.stringify(this.config, null, 2), 'utf8');
    } catch {
      /* ignore write errors */
    }
  }

  async getSnapshotAsync(): Promise<AirflowSnapshot> {
    await this.voicesReady;
    return this.getSnapshot();
  }

  private getMeetingStatus(): AirflowMeetingStatus {
    return this.meetingDetector.getCachedStatus(this.config.meetingManualActive);
  }

  private async pollMeetingStatus(forceRefresh: boolean): Promise<AirflowMeetingStatus> {
    const status = await this.meetingDetector.check(this.config.meetingManualActive, forceRefresh);
    const key = `${status.inMeeting}:${status.manual}:${status.signals.map((s) => `${s.source}:${s.label}`).join(',')}`;
    if (key !== this.lastMeetingKey) {
      this.lastMeetingKey = key;
      if (!this.disposed) this.emitState();
    }
    return status;
  }

  async refreshMeetingStatus(): Promise<AirflowSnapshot> {
    await this.meetingDetector.check(this.config.meetingManualActive, true);
    const status = this.getMeetingStatus();
    this.lastMeetingKey = `${status.inMeeting}:${status.manual}:${status.signals.map((s) => `${s.source}:${s.label}`).join(',')}`;
    this.emitState();
    return this.getSnapshot();
  }

  getSnapshot(): AirflowSnapshot {
    return {
      config: structuredClone(this.config),
      platform: this.deps.platform,
      macosSpeechAvailable: this.deps.platform === 'darwin',
      systemVoices: [...this.systemVoices],
      meetingStatus: this.getMeetingStatus(),
      jobs: JOB_IDS.map((id) => ({ ...this.jobs.get(id)! })),
      customAiTasks: this.config.customAiTasks
        .map((c) => this.customTasks.get(c.id))
        .filter((s): s is AirflowCustomAiTaskState => Boolean(s))
        .map((s) => ({ ...s })),
      events: [...this.eventLog],
    };
  }

  private emitState(): void {
    this.bus.emit('state', this.getSnapshot());
  }

  getActiveSpeech(): AirflowSpeechState | null {
    return this.activeSpeech;
  }

  private resolveAudioMode(): AirflowEventAudioMode {
    if (this.config.voiceMode === 'silent') return 'mute';
    const meeting = this.getMeetingStatus();
    if (meeting.inMeeting) {
      if (this.config.meetingPolicy === 'mute') return 'mute';
      if (this.config.meetingPolicy === 'chime_only') return 'chime';
    }
    return 'speak';
  }

  private pushEvents(events: AirflowEvent[], opts?: { forceSpeak?: boolean; speakOverride?: string }): AirflowEvent[] {
    if (!events.length) return [];
    const baseAudioMode = this.resolveAudioMode();
    const annotated = events.map((e) => ({
      ...e,
      audioMode: e.autoSpeak === false ? ('mute' as const) : baseAudioMode,
    }));
    this.eventLog = [...[...annotated].reverse(), ...this.eventLog].slice(0, MAX_EVENTS);
    this.bus.emit('events', annotated);
    this.emitState();

    const shouldSpeak =
      this.config.voiceMode === 'macos' &&
      this.deps.platform === 'darwin' &&
      baseAudioMode !== 'mute' &&
      (this.config.enabled || opts?.forceSpeak);
    if (!shouldSpeak) return annotated;

    const speech =
      opts?.speakOverride !== undefined
        ? opts.speakOverride
        : buildSpokenBatch(
            annotated.filter((e) => e.autoSpeak !== false),
            this.config.lang,
          );
    if (speech.trim()) {
      void this.deps.speak(speech, this.config.lang, this.config.voice, this.config.introSound, {
        chimeOnly: baseAudioMode === 'chime',
      });
    }
    return annotated;
  }

  updateConfig(patch: AirflowPatchRequest): AirflowSnapshot {
    const wasEnabled = this.config.enabled;
    const prevTeamsKey = [...this.config.selectedTeams].sort().join(',').toLowerCase();

    if (typeof patch.enabled === 'boolean') this.config.enabled = patch.enabled;
    if (patch.voiceMode) {
      this.config.voiceMode =
        patch.voiceMode === 'macos' && this.deps.platform !== 'darwin' ? 'browser' : patch.voiceMode;
    }
    if (patch.lang) this.config.lang = patch.lang;
    if (typeof patch.voice === 'string') {
      this.config.voice = patch.voice.trim() || undefined;
    }
    if (isIntroSound(patch.introSound)) {
      this.config.introSound = patch.introSound;
    }
    if (isMeetingPolicy(patch.meetingPolicy)) {
      this.config.meetingPolicy = patch.meetingPolicy;
    }
    if (typeof patch.meetingManualActive === 'boolean') {
      this.config.meetingManualActive = patch.meetingManualActive;
    }
    if (Array.isArray(patch.selectedTeams)) {
      this.config.selectedTeams = patch.selectedTeams.filter((t) => typeof t === 'string' && t.trim().length > 0);
    }
    if (patch.jobs) {
      for (const id of JOB_IDS) {
        const jp = patch.jobs[id];
        if (!jp) continue;
        const cur = this.config.jobs[id];
        if (typeof jp.enabled === 'boolean') cur.enabled = jp.enabled;
        if (typeof jp.intervalSec === 'number') cur.intervalSec = clampInterval(jp.intervalSec);
        if (typeof jp.useAi === 'boolean') cur.useAi = jp.useAi;
        if (typeof jp.voiceEnabled === 'boolean') cur.voiceEnabled = jp.voiceEnabled;
        if (typeof jp.aiPrompt === 'string') cur.aiPrompt = jp.aiPrompt.slice(0, 2000);
        const st = this.jobs.get(id)!;
        st.enabled = cur.enabled;
        st.intervalSec = cur.intervalSec;
        st.useAi = cur.useAi;
        st.voiceEnabled = cur.voiceEnabled;
        st.aiPrompt = cur.aiPrompt;
      }
      this.config.aiSummary.enabled = JOB_IDS.some((id) => this.config.jobs[id].useAi);
    }
    if (patch.aiSummary) {
      const s = this.config.aiSummary;
      if (typeof patch.aiSummary.enabled === 'boolean') {
        s.enabled = patch.aiSummary.enabled;
        // Jeśli wywołano stary globalny przełącznik bez patch.jobs, zsynchronizuj go z zadaniami
        if (!patch.jobs) {
          for (const id of JOB_IDS) {
            this.config.jobs[id].useAi = patch.aiSummary.enabled;
            this.jobs.get(id)!.useAi = patch.aiSummary.enabled;
          }
        }
      }
      if (isAiProvider(patch.aiSummary.provider)) s.provider = patch.aiSummary.provider;
      if (typeof patch.aiSummary.model === 'string') s.model = patch.aiSummary.model.trim().slice(0, 120);
      if (isSummaryPreset(patch.aiSummary.preset)) s.preset = patch.aiSummary.preset;
      if (typeof patch.aiSummary.customPrompt === 'string') s.customPrompt = patch.aiSummary.customPrompt.slice(0, 4000);
    }
    if (patch.prStatusOptions) {
      const p = this.config.prStatusOptions;
      if (isPrStatusFocus(patch.prStatusOptions.focus)) p.focus = patch.prStatusOptions.focus;
      if (typeof patch.prStatusOptions.includeComments === 'boolean') p.includeComments = patch.prStatusOptions.includeComments;
      if (typeof patch.prStatusOptions.includeChecks === 'boolean') p.includeChecks = patch.prStatusOptions.includeChecks;
      if (typeof patch.prStatusOptions.includeCommits === 'boolean') p.includeCommits = patch.prStatusOptions.includeCommits;
      if (typeof patch.prStatusOptions.speakResult === 'boolean') p.speakResult = patch.prStatusOptions.speakResult;
      if (typeof patch.prStatusOptions.customPrompt === 'string') {
        p.customPrompt = patch.prStatusOptions.customPrompt.slice(0, 3000);
      }
    }

    const nextTeamsKey = [...this.config.selectedTeams].sort().join(',').toLowerCase();
    if (prevTeamsKey !== nextTeamsKey) {
      // Zmiana wybranych teamów — resetujemy baseline, żeby nie zaspamować głosem przy zmianie filtra
      this.reviewPrsBaseline = null;
      const st = this.jobs.get('review-radar-watch')!;
      st.hasBaseline = false;
    }

    this.saveConfig();

    if (!this.config.enabled) {
      this.clearAllTimers();
      for (const st of this.jobs.values()) st.nextRunAt = undefined;
      for (const ct of this.customTasks.values()) ct.nextRunAt = undefined;
    } else {
      // Po włączeniu odpalamy szybki pierwszy przebieg watcherów (zebranie baseline), a custom AI taski na ich interwale
      this.rescheduleAll(!wasEnabled);
    }

    this.emitState();
    return this.getSnapshot();
  }

  private clearAllTimers(): void {
    for (const timer of this.timers.values()) clearTimeout(timer);
    this.timers.clear();
    for (const timer of this.customTimers.values()) clearTimeout(timer);
    this.customTimers.clear();
  }

  private rescheduleAll(runImmediatelyIfNoBaseline: boolean): void {
    this.clearAllTimers();
    if (this.disposed || !this.config.enabled) return;

    for (const id of JOB_IDS) {
      const st = this.jobs.get(id)!;
      if (!st.enabled) {
        st.nextRunAt = undefined;
        continue;
      }
      const delayMs = runImmediatelyIfNoBaseline && !st.hasBaseline ? 500 : st.intervalSec * 1000;
      this.scheduleJob(id, delayMs);
    }

    for (const task of this.customTasks.values()) {
      if (!task.enabled) {
        task.nextRunAt = undefined;
        continue;
      }
      this.scheduleCustomAiTask(task.id, task.intervalSec * 1000);
    }
  }

  private scheduleJob(id: AirflowJobId, delayMs: number): void {
    const prev = this.timers.get(id);
    if (prev) clearTimeout(prev);
    const st = this.jobs.get(id)!;
    if (this.disposed || !this.config.enabled || !st.enabled) {
      st.nextRunAt = undefined;
      return;
    }
    st.nextRunAt = new Date(Date.now() + delayMs).toISOString();
    const timer = setTimeout(() => {
      this.timers.delete(id);
      void this.runJobNow(id);
    }, delayMs);
    timer.unref?.();
    this.timers.set(id, timer);
  }

  private scheduleCustomAiTask(taskId: string, delayMs: number): void {
    const prev = this.customTimers.get(taskId);
    if (prev) clearTimeout(prev);
    const st = this.customTasks.get(taskId);
    if (!st || this.disposed || !this.config.enabled || !st.enabled) {
      if (st) st.nextRunAt = undefined;
      return;
    }
    st.nextRunAt = new Date(Date.now() + delayMs).toISOString();
    const timer = setTimeout(() => {
      this.customTimers.delete(taskId);
      void this.runCustomAiTaskNow(taskId);
    }, delayMs);
    timer.unref?.();
    this.customTimers.set(taskId, timer);
  }

  private async maybeBuildAiSummaryEvent(
    jobId: AirflowJobId,
    detected: AirflowEvent[],
    useAi: boolean,
    voiceEnabled: boolean,
    jobExtraPrompt?: string,
  ): Promise<AirflowEvent | null> {
    if (!useAi || !detected.length) return null;
    const cfg = this.config.aiSummary;
    try {
      const { systemPrompt, prompt } = buildAiSummaryPrompt(cfg, detected, this.config.lang, jobExtraPrompt);
      const res = await this.deps.runAi({
        provider: cfg.provider,
        model: cfg.model || undefined,
        lang: this.config.lang,
        prompt,
        systemPrompt,
        repoAccess: false,
        timeoutMs: 90_000,
      });
      return makeEvent({
        jobId,
        kind: 'ai_summary',
        severity: res.severity,
        repo: detected[0]?.repo ?? 'dopamine.coding',
        prNumber: detected.length === 1 ? detected[0].prNumber : undefined,
        prTitle: detected.length === 1 ? detected[0].prTitle : undefined,
        prUrl: detected.length === 1 ? detected[0].prUrl : undefined,
        title: res.title,
        spokenText: sanitizeSpokenText(res.spokenText, this.config.lang) || res.spokenText,
        detail: res.summary,
        aiProvider: cfg.provider,
        aiModel: cfg.model || undefined,
        autoSpeak: voiceEnabled,
      });
    } catch {
      // Jeśli AI chwilowo zawiedzie, nie gubimy powiadomień o zmianach w PR-ach
      return null;
    }
  }

  async runJobNow(id: AirflowJobId): Promise<AirflowSnapshot> {
    const st = this.jobs.get(id);
    if (!st) throw new Error(`Unknown Airflow job: ${id}`);
    if (this.inFlight.has(id)) return this.getSnapshot();

    this.inFlight.add(id);
    st.status = 'running';
    st.lastError = undefined;
    this.emitState();

    const t0 = Date.now();
    try {
      let detected: AirflowEvent[] = [];
      if (id === 'my-prs-watch') {
        const res = await this.deps.fetchMyPrs('open', true);
        if (this.myPrsBaseline !== null) {
          detected = diffMyPrSnapshots(this.myPrsBaseline, res.prs, this.config.lang);
        }
        this.myPrsBaseline = res.prs;
        st.hasBaseline = true;
        st.trackedCount = res.prs.length;
      } else if (id === 'review-radar-watch') {
        const res = await this.deps.fetchReviewPrs('open', true, this.config.selectedTeams);
        if (this.reviewPrsBaseline !== null) {
          detected = diffReviewPrSnapshots(this.reviewPrsBaseline, res.prs, this.config.lang);
        }
        this.reviewPrsBaseline = res.prs;
        st.hasBaseline = true;
        st.trackedCount = res.prs.length;
      }

      st.status = 'ok';
      st.lastRunAt = new Date().toISOString();
      st.lastDurationMs = Date.now() - t0;
      st.runsCount += 1;

      if (detected.length) {
        const aiSummaryEvent = await this.maybeBuildAiSummaryEvent(id, detected, st.useAi, st.voiceEnabled, st.aiPrompt);
        if (aiSummaryEvent) {
          const mutedRaw = detected.map((e) => ({ ...e, autoSpeak: false }));
          this.pushEvents([aiSummaryEvent, ...mutedRaw], {
            speakOverride: st.voiceEnabled ? aiSummaryEvent.spokenText : '',
          });
        } else {
          const normalized = st.voiceEnabled ? detected : detected.map((e) => ({ ...e, autoSpeak: false }));
          this.pushEvents(normalized, st.voiceEnabled ? undefined : { speakOverride: '' });
        }
      }
    } catch (err) {
      st.status = 'error';
      st.lastRunAt = new Date().toISOString();
      st.lastDurationMs = Date.now() - t0;
      st.lastError = err instanceof Error ? err.message : String(err);
    } finally {
      this.inFlight.delete(id);
      if (this.config.enabled && st.enabled && !this.disposed) {
        this.scheduleJob(id, st.intervalSec * 1000);
      } else {
        st.nextRunAt = undefined;
      }
      this.emitState();
    }

    return this.getSnapshot();
  }

  /**
   * Zagląda na żywo do konkretnego PR-a (własnego albo obcego) na GitHubie, analizuje komentarze/CI/review przez AI
   * i mówi, na czym stanęło oraz czy użytkownik musi coś zrobić.
   */
  async runPrStatusCheck(req: AirflowPrStatusRequest): Promise<AirflowPrStatusResponse> {
    const t0 = Date.now();
    const mergedOpts: AirflowPrStatusOptions = {
      ...this.config.prStatusOptions,
      ...(req.options ?? {}),
      focus: isPrStatusFocus(req.options?.focus) ? req.options.focus : this.config.prStatusOptions.focus,
      customPrompt:
        typeof req.options?.customPrompt === 'string'
          ? req.options.customPrompt.slice(0, 3000)
          : this.config.prStatusOptions.customPrompt,
    };

    const dossier = await this.deps.inspectPr(req.prUrl);
    const dossierText = formatSinglePrDossierForAi(dossier, mergedOpts);
    const aiCfg = this.config.aiSummary;
    const { systemPrompt, prompt } = buildSinglePrStatusPrompt(aiCfg, mergedOpts, this.config.lang, dossierText);

    const res = await this.deps.runAi({
      provider: aiCfg.provider,
      model: aiCfg.model || undefined,
      lang: this.config.lang,
      prompt,
      systemPrompt,
      repoAccess: false,
      timeoutMs: 90_000,
    });

    const cleanSpoken = sanitizeSpokenText(res.spokenText, this.config.lang) || res.spokenText;
    const shouldSpeak = mergedOpts.speakResult && this.config.voiceMode !== 'silent';

    const ev = makeEvent({
      jobId: dossier.meta.viewerRole === 'author' ? 'my-prs-watch' : 'review-radar-watch',
      kind: 'ai_summary',
      severity: res.severity,
      repo: dossier.meta.repo,
      prNumber: dossier.meta.number,
      prTitle: dossier.meta.title,
      prUrl: dossier.meta.url,
      title: res.title,
      spokenText: cleanSpoken,
      detail: res.summary,
      aiProvider: aiCfg.provider,
      aiModel: aiCfg.model || undefined,
      autoSpeak: shouldSpeak,
    });

    this.pushEvents([ev], { forceSpeak: shouldSpeak, speakOverride: shouldSpeak ? cleanSpoken : '' });

    const actionRequired =
      res.severity === 'warn' ||
      res.severity === 'bad' ||
      dossier.meta.failedChecks.length > 0 ||
      dossier.meta.mergeable === 'CONFLICTING';

    return {
      event: ev,
      pr: dossier.meta,
      actionRequired,
      durationMs: Date.now() - t0,
      fetchedAt: new Date().toISOString(),
    };
  }

  /**
   * Odświeża świeże dane z GitHuba (Moje PR-y i/lub Review Radar), przepuszcza przez AI w globalnym stylu
   * i języku z Automations oraz ogłasza zbiorczy status głosem (proces AI zamyka się po wykonaniu).
   */
  async runPrStatusBriefing(req: AirflowBriefingRequest = {}): Promise<AirflowBriefingResponse> {
    const scope = req.scope === 'my_prs' || req.scope === 'to_review' ? req.scope : 'all';
    const t0 = Date.now();

    const [myRes, revRes] = await Promise.all([
      scope === 'to_review' ? Promise.resolve(null) : this.deps.fetchMyPrs('open', true),
      scope === 'my_prs' ? Promise.resolve(null) : this.deps.fetchReviewPrs('open', true, this.config.selectedTeams),
    ]);

    const allMyPrs = myRes?.prs ?? [];
    const myOpenNonDraft = allMyPrs.filter((p) => p.state === 'OPEN' && !p.isDraft && p.boardStatus !== 'draft');
    const myDrafts = allMyPrs.filter((p) => p.isDraft || p.boardStatus === 'draft').length;
    const reviewPrs = revRes?.prs ?? [];

    // Aktualizuj też trackedCount na watcherach, żeby panel był świeży
    if (myRes) {
      const st = this.jobs.get('my-prs-watch');
      if (st) st.trackedCount = myRes.prs.length;
    }
    if (revRes) {
      const st = this.jobs.get('review-radar-watch');
      if (st) st.trackedCount = revRes.prs.length;
    }

    const stats: AirflowBriefingStats = {
      myOpenPrs: myOpenNonDraft.length,
      myReadyToMerge: myOpenNonDraft.filter((p) => p.boardStatus === 'ready_to_merge').length,
      myBlockers: myOpenNonDraft.filter(
        (p) => p.boardStatus === 'conflicts' || p.boardStatus === 'ci_failing' || p.boardStatus === 'changes_requested',
      ).length,
      myDrafts,
      reviewTotal: reviewPrs.length,
      reviewUrgent: reviewPrs.filter((p) => p.needsMyAttention).length,
      reviewReReviews: reviewPrs.filter((p) => p.radarStatus === 're_review_needed').length,
      reviewReplies: reviewPrs.filter((p) => p.radarStatus === 'reply_needed').length,
    };

    const statsSummary = [
      scope !== 'to_review'
        ? `My Open PRs (excluding drafts): ${stats.myOpenPrs} (ready_to_merge=${stats.myReadyToMerge}, blockers=${stats.myBlockers}, drafts_excluded=${stats.myDrafts})`
        : null,
      scope !== 'my_prs'
        ? `Review Radar: ${stats.reviewTotal} open PRs, ${stats.reviewUrgent} need your attention (re_reviews=${stats.reviewReReviews}, replies=${stats.reviewReplies})`
        : null,
    ]
      .filter(Boolean)
      .join('\n');

    const prContext = formatPrContextForAi(
      scope === 'to_review' ? undefined : myOpenNonDraft,
      scope === 'my_prs' ? undefined : reviewPrs,
    );

    const cfg = this.config.aiSummary;
    const { systemPrompt, prompt } = buildPrBriefingPrompt(
      cfg,
      this.config.lang,
      prContext,
      statsSummary,
      scope,
      req.extraPrompt,
    );

    const res = await this.deps.runAi({
      provider: cfg.provider,
      model: cfg.model || undefined,
      lang: this.config.lang,
      prompt,
      systemPrompt,
      repoAccess: false,
      timeoutMs: 90_000,
    });

    const ev = makeEvent({
      jobId: scope === 'to_review' ? 'review-radar-watch' : 'my-prs-watch',
      kind: 'ai_summary',
      severity: res.severity,
      repo: 'github.briefing',
      title: res.title,
      spokenText: sanitizeSpokenText(res.spokenText, this.config.lang) || res.spokenText,
      detail: res.summary,
      aiProvider: cfg.provider,
      aiModel: cfg.model || undefined,
      autoSpeak: this.config.voiceMode !== 'silent',
    });

    this.pushEvents([ev], { forceSpeak: this.config.voiceMode !== 'silent' });
    return {
      event: ev,
      stats,
      durationMs: Date.now() - t0,
      fetchedAt: new Date().toISOString(),
    };
  }

  /** Testuje konfigurację AI Summary (wybrany provider, model, preset i własny prompt) na ostatnich lub przykładowych zdarzeniach. */
  async testAiSummary(): Promise<AirflowEvent> {
    const cfg = this.config.aiSummary;
    const recentPrEvents = this.eventLog.filter((e) => e.kind !== 'system_test' && e.kind !== 'ai_summary' && e.kind !== 'ai_task').slice(0, 4);
    const sampleEvents: AirflowEvent[] =
      recentPrEvents.length > 0
        ? recentPrEvents
        : [
            makeEvent({
              jobId: 'my-prs-watch',
              kind: 'pr_ready',
              severity: 'ok',
              repo: 'acme/checkout-api',
              prNumber: 412,
              prTitle: 'Add idempotency key for card retries',
              title: '✅ checkout-api#412 is ready to merge!',
              spokenText: 'Pull request 412 in checkout api is ready to merge.',
            }),
            makeEvent({
              jobId: 'review-radar-watch',
              kind: 'review_rereview',
              severity: 'warn',
              repo: 'acme/web-dashboard',
              prNumber: 189,
              prTitle: 'Migrate charts to streaming SSE',
              title: '🔥 Re-review needed on web-dashboard#189',
              spokenText: 'Re-review needed on pull request 189 in web dashboard.',
            }),
          ];

    const { systemPrompt, prompt } = buildAiSummaryPrompt(cfg, sampleEvents, this.config.lang);
    const res = await this.deps.runAi({
      provider: cfg.provider,
      model: cfg.model || undefined,
      lang: this.config.lang,
      prompt,
      systemPrompt,
      repoAccess: false,
      timeoutMs: 90_000,
    });
    const ev = makeEvent({
      jobId: 'my-prs-watch',
      kind: 'ai_summary',
      severity: res.severity,
      repo: sampleEvents[0]?.repo ?? 'dopamine.coding',
      title: res.title,
      spokenText: sanitizeSpokenText(res.spokenText, this.config.lang) || res.spokenText,
      detail: res.summary,
      aiProvider: cfg.provider,
      aiModel: cfg.model || undefined,
      autoSpeak: true,
    });
    const [emitted] = this.pushEvents([ev], { forceSpeak: true });
    return emitted ?? ev;
  }

  createCustomAiTask(input: AirflowCustomAiTaskInput): AirflowSnapshot {
    if (this.config.customAiTasks.length >= MAX_CUSTOM_AI_TASKS) {
      throw new Error(`Maximum ${MAX_CUSTOM_AI_TASKS} custom AI tasks allowed.`);
    }
    const name = input.name.trim().slice(0, 100);
    if (!name) throw new Error('Task name is required.');

    const task: AirflowCustomAiTaskConfig = {
      id: randomUUID(),
      name,
      enabled: input.enabled !== false,
      intervalSec: clampAiTaskInterval(input.intervalSec ?? DEFAULT_AI_TASK_INTERVAL_SEC),
      provider: isAiProvider(input.provider) ? input.provider : this.config.aiSummary.provider,
      model: typeof input.model === 'string' ? input.model.trim().slice(0, 120) : '',
      preset: isTaskPreset(input.preset) ? input.preset : 'custom',
      prompt: typeof input.prompt === 'string' ? input.prompt.slice(0, 6000) : '',
      cwd: typeof input.cwd === 'string' && input.cwd.trim() ? input.cwd.trim().slice(0, 500) : undefined,
      repoAccess: Boolean(input.repoAccess),
      speakResult: input.speakResult !== false,
      timeoutSec: clampAiTimeout(input.timeoutSec ?? DEFAULT_AI_TIMEOUT_SEC),
    };

    this.config.customAiTasks.push(task);
    this.customTasks.set(task.id, { ...task, status: 'idle', runsCount: 0 });
    this.saveConfig();

    if (this.config.enabled && task.enabled) {
      this.scheduleCustomAiTask(task.id, task.intervalSec * 1000);
    }

    this.emitState();
    return this.getSnapshot();
  }

  updateCustomAiTask(taskId: string, patch: Partial<AirflowCustomAiTaskInput>): AirflowSnapshot {
    const cfg = this.config.customAiTasks.find((t) => t.id === taskId);
    const st = this.customTasks.get(taskId);
    if (!cfg || !st) throw new Error(`Unknown custom AI task: ${taskId}`);

    if (typeof patch.name === 'string' && patch.name.trim()) cfg.name = patch.name.trim().slice(0, 100);
    if (typeof patch.enabled === 'boolean') cfg.enabled = patch.enabled;
    if (typeof patch.intervalSec === 'number') cfg.intervalSec = clampAiTaskInterval(patch.intervalSec);
    if (isAiProvider(patch.provider)) cfg.provider = patch.provider;
    if (typeof patch.model === 'string') cfg.model = patch.model.trim().slice(0, 120);
    if (isTaskPreset(patch.preset)) cfg.preset = patch.preset;
    if (typeof patch.prompt === 'string') cfg.prompt = patch.prompt.slice(0, 6000);
    if (typeof patch.cwd === 'string') cfg.cwd = patch.cwd.trim().slice(0, 500) || undefined;
    if (typeof patch.repoAccess === 'boolean') cfg.repoAccess = patch.repoAccess;
    if (typeof patch.speakResult === 'boolean') cfg.speakResult = patch.speakResult;
    if (typeof patch.timeoutSec === 'number') cfg.timeoutSec = clampAiTimeout(patch.timeoutSec);

    Object.assign(st, cfg);
    this.saveConfig();

    const prevTimer = this.customTimers.get(taskId);
    if (prevTimer) {
      clearTimeout(prevTimer);
      this.customTimers.delete(taskId);
    }
    if (this.config.enabled && cfg.enabled && !this.customInFlight.has(taskId)) {
      this.scheduleCustomAiTask(taskId, cfg.intervalSec * 1000);
    } else if (!cfg.enabled || !this.config.enabled) {
      st.nextRunAt = undefined;
    }

    this.emitState();
    return this.getSnapshot();
  }

  deleteCustomAiTask(taskId: string): AirflowSnapshot {
    const idx = this.config.customAiTasks.findIndex((t) => t.id === taskId);
    if (idx === -1) throw new Error(`Unknown custom AI task: ${taskId}`);
    this.config.customAiTasks.splice(idx, 1);
    this.customTasks.delete(taskId);
    const timer = this.customTimers.get(taskId);
    if (timer) {
      clearTimeout(timer);
      this.customTimers.delete(taskId);
    }
    this.saveConfig();
    this.emitState();
    return this.getSnapshot();
  }

  private async gatherPrContextForTask(preset: AirflowAiTaskPreset): Promise<string | undefined> {
    if (preset !== 'pr_digest' && preset !== 'review_queue' && preset !== 'standup_prep') {
      return undefined;
    }
    let myPrs = this.myPrsBaseline ?? undefined;
    let reviewPrs = this.reviewPrsBaseline ?? undefined;

    if (!myPrs && (preset === 'pr_digest' || preset === 'standup_prep')) {
      try {
        const res = await this.deps.fetchMyPrs('open', false);
        myPrs = res.prs;
      } catch {
        /* nie blokujemy zadania AI, gdy GitHub chwilowo niedostępny */
      }
    }
    if (!reviewPrs && (preset === 'pr_digest' || preset === 'review_queue' || preset === 'standup_prep')) {
      try {
        const res = await this.deps.fetchReviewPrs('open', false, this.config.selectedTeams);
        reviewPrs = res.prs;
      } catch {
        /* jak wyżej */
      }
    }
    const text = formatPrContextForAi(myPrs, reviewPrs);
    return text || undefined;
  }

  /** Uruchamia własne cykliczne zadanie AI w trybie one-shot (proces AI automatycznie zamyka się po wykonaniu). */
  async runCustomAiTaskNow(taskId: string): Promise<AirflowSnapshot> {
    const st = this.customTasks.get(taskId);
    if (!st) throw new Error(`Unknown custom AI task: ${taskId}`);
    if (this.customInFlight.has(taskId)) return this.getSnapshot();

    this.customInFlight.add(taskId);
    st.status = 'running';
    st.lastError = undefined;
    this.emitState();

    const t0 = Date.now();
    try {
      const prContext = await this.gatherPrContextForTask(st.preset);
      const { systemPrompt, prompt } = buildCustomAiTaskPrompt(
        st,
        this.config.lang,
        prContext,
        this.config.aiSummary.preset,
        this.config.aiSummary.customPrompt,
      );
      const res = await this.deps.runAi({
        provider: st.provider,
        model: st.model || undefined,
        lang: this.config.lang,
        prompt,
        systemPrompt,
        cwd: st.cwd,
        repoAccess: st.repoAccess,
        timeoutMs: st.timeoutSec * 1000,
      });

      const cleanSpoken = sanitizeSpokenText(res.spokenText, this.config.lang) || res.spokenText;
      st.status = 'ok';
      st.lastRunAt = new Date().toISOString();
      st.lastDurationMs = Date.now() - t0;
      st.runsCount += 1;
      st.lastOutput = res.summary;
      st.lastSpoken = cleanSpoken;
      st.lastCostUsd = res.costUsd;

      const ev = makeEvent({
        jobId: `ai-task:${st.id}`,
        kind: 'ai_task',
        severity: res.severity,
        repo: st.name,
        title: res.title,
        spokenText: cleanSpoken,
        detail: res.summary,
        aiProvider: st.provider,
        aiModel: st.model || undefined,
        autoSpeak: st.speakResult,
      });
      this.pushEvents([ev], { forceSpeak: st.speakResult, speakOverride: st.speakResult ? ev.spokenText : '' });
    } catch (err) {
      st.status = 'error';
      st.lastRunAt = new Date().toISOString();
      st.lastDurationMs = Date.now() - t0;
      st.lastError = err instanceof Error ? err.message : String(err);
    } finally {
      this.customInFlight.delete(taskId);
      if (this.config.enabled && st.enabled && !this.disposed && this.customTasks.has(taskId)) {
        this.scheduleCustomAiTask(taskId, st.intervalSec * 1000);
      } else {
        st.nextRunAt = undefined;
      }
      this.emitState();
    }

    return this.getSnapshot();
  }

  async triggerTestVoice(customText?: string): Promise<AirflowEvent> {
    // Świeże sprawdzenie stanu spotkania przed testem głosu, aby można było od razu przetestować działanie na żywo
    await this.pollMeetingStatus(true);
    const lang = this.config.lang;
    const defaultTitle =
      lang === 'pl'
        ? '🔊 Test komunikatu głosowego Automations'
        : lang === 'es'
          ? '🔊 Prueba de voz de Automations'
          : '🔊 Automations voice check';
    const defaultSpoken =
      lang === 'pl'
        ? 'Automations działają w tle. Powiadomię Cię głosem, gdy coś zmieni się w Twoich pull requestach.'
        : lang === 'es'
          ? 'Automations está activo en segundo plano. Te avisaré por voz cuando haya cambios en tus pull requests.'
          : 'Automations are active in the background. I will announce whenever your pull requests change.';

    const ev = makeEvent({
      jobId: 'my-prs-watch',
      kind: 'system_test',
      severity: 'info',
      repo: 'dopamine.coding',
      title: customText?.trim() || defaultTitle,
      spokenText: customText?.trim() || defaultSpoken,
      autoSpeak: true,
    });
    const [emitted] = this.pushEvents([ev], { forceSpeak: true });
    return emitted ?? ev;
  }

  uploadCustomIntroSound(input: { filename: string; mimeType?: string; dataBase64: string }): AirflowSnapshot {
    const saved = saveCustomIntroSoundFile(this.soundsDir(), input);
    this.config.customIntroSoundName = saved.displayName;
    this.config.customIntroSoundUpdatedAt = new Date().toISOString();
    this.config.introSound = 'custom';
    this.saveConfig();
    this.emitState();
    return this.getSnapshot();
  }

  deleteCustomIntroSound(): AirflowSnapshot {
    deleteCustomIntroSoundFiles(this.soundsDir());
    this.config.customIntroSoundName = undefined;
    this.config.customIntroSoundUpdatedAt = undefined;
    if (this.config.introSound === 'custom') {
      this.config.introSound = 'airport';
    }
    this.saveConfig();
    this.emitState();
    return this.getSnapshot();
  }

  readCustomIntroSound(): { buffer: Buffer; mimeType: string } | null {
    return readCustomIntroSoundBuffer(this.soundsDir());
  }

  clearEvents(): AirflowSnapshot {
    this.eventLog = [];
    this.emitState();
    return this.getSnapshot();
  }

  dispose(): void {
    this.disposed = true;
    if (this.meetingPollTimer) {
      clearInterval(this.meetingPollTimer);
      this.meetingPollTimer = null;
    }
    this.clearAllTimers();
    killAllAutomationAiProcesses();
    this.bus.removeAllListeners();
  }
}

function isAiProvider(v: unknown): v is AiProvider {
  return v === 'claude' || v === 'agy';
}

function isSummaryPreset(v: unknown): v is AirflowAiSummaryPreset {
  return typeof v === 'string' && (SUMMARY_PRESETS as readonly string[]).includes(v);
}

function isTaskPreset(v: unknown): v is AirflowAiTaskPreset {
  return typeof v === 'string' && (TASK_PRESETS as readonly string[]).includes(v);
}

function isPrStatusFocus(v: unknown): v is AirflowPrStatusFocus {
  return typeof v === 'string' && (PR_STATUS_FOCUSES as readonly string[]).includes(v);
}

function isIntroSound(v: unknown): v is AirflowIntroSound {
  return typeof v === 'string' && (INTRO_SOUNDS as readonly string[]).includes(v);
}

function isMeetingPolicy(v: unknown): v is AirflowMeetingPolicy {
  return typeof v === 'string' && (MEETING_POLICIES as readonly string[]).includes(v);
}

function clampInterval(sec: number): number {
  if (!Number.isFinite(sec)) return DEFAULT_INTERVAL_SEC;
  return Math.max(MIN_INTERVAL_SEC, Math.min(MAX_INTERVAL_SEC, Math.round(sec)));
}

function clampAiTaskInterval(sec: number): number {
  if (!Number.isFinite(sec)) return DEFAULT_AI_TASK_INTERVAL_SEC;
  return Math.max(MIN_AI_TASK_INTERVAL_SEC, Math.min(MAX_AI_TASK_INTERVAL_SEC, Math.round(sec)));
}

function clampAiTimeout(sec: number): number {
  if (!Number.isFinite(sec)) return DEFAULT_AI_TIMEOUT_SEC;
  return Math.max(MIN_AI_TIMEOUT_SEC, Math.min(MAX_AI_TIMEOUT_SEC, Math.round(sec)));
}
