import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import type {
  AiProvider,
  AirflowAiSummaryConfig,
  AirflowAiSummaryPreset,
  AirflowAiTaskPreset,
  AirflowCustomAiTaskConfig,
  AirflowEvent,
  AirflowEventSeverity,
  AirflowPrStatusFocus,
  AirflowPrStatusOptions,
  MyPrItem,
  ReviewPrItem,
  UiLang,
} from '@dr/shared';
import { z } from 'zod';
import { agyBin } from './engine/agyCli.js';
import { dcEnv } from './env.js';
import { claudeBin } from './engine/claudeCli.js';
import { zodToJsonSchema } from './engine/zodSchema.js';
import { expandHome } from './localAction.js';

export const AutomationAiOutputSchema = z.object({
  title: z.string().min(1).max(160).describe('Short scannable headline (with 1 emoji max) for UI/toast'),
  summary: z.string().min(1).max(4000).describe('Concise structured summary / answer to display in the panel'),
  spokenText: z
    .string()
    .min(1)
    .max(420)
    .describe('Natural 1-2 sentence voice announcement without markdown, backticks, or emojis'),
  severity: z.enum(['ok', 'info', 'warn', 'bad']).default('info'),
});

export type AutomationAiOutput = z.infer<typeof AutomationAiOutputSchema>;

export interface AutomationAiRequest {
  provider: AiProvider;
  model?: string;
  lang?: UiLang;
  prompt: string;
  systemPrompt: string;
  cwd?: string;
  repoAccess: boolean;
  timeoutMs: number;
}

export interface AutomationAiResult extends AutomationAiOutput {
  costUsd: number;
}

export type AutomationAiRunner = (req: AutomationAiRequest) => Promise<AutomationAiResult>;

const activeChildren = new Set<ChildProcess>();

/**
 * Gwarantuje, że uruchomiony proces AI zamknie się od razu po zakończeniu zadania
 * (najpierw SIGTERM, a jeśli nie zareaguje w 1.5s — twardy SIGKILL).
 */
export function terminateChildSafely(child: ChildProcess): void {
  if (child.exitCode !== null || child.signalCode !== null) return;
  try {
    child.kill('SIGTERM');
  } catch {
    return;
  }
  const forceTimer = setTimeout(() => {
    if (child.exitCode === null && child.signalCode === null) {
      try {
        child.kill('SIGKILL');
      } catch {
        /* proces już zakończony */
      }
    }
  }, 1500);
  forceTimer.unref?.();
}

export function killAllAutomationAiProcesses(): void {
  for (const child of activeChildren) {
    terminateChildSafely(child);
  }
  activeChildren.clear();
}

function resolveWorkdir(rawCwd?: string): string {
  const trimmed = rawCwd?.trim();
  if (trimmed) {
    const resolved = path.resolve(expandHome(trimmed));
    if (existsSync(resolved) && statSync(resolved).isDirectory()) return resolved;
  }
  const cwd = process.cwd();
  return existsSync(cwd) ? cwd : homedir();
}

function parseJsonEnvelope(raw: string): any {
  const trimmed = raw.trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    const lines = trimmed.split(/\r?\n/);
    for (let i = lines.length - 1; i >= 0; i--) {
      const line = lines[i].trim();
      if (line.startsWith('{') && line.endsWith('}')) {
        try {
          return JSON.parse(line);
        } catch {
          /* spróbuj wcześniejszą linię */
        }
      }
    }
    return undefined;
  }
}

function extractFallbackJson(text: string): unknown {
  const trimmed = text.trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    /* szukaj bloku ```json */
  }
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced) {
    try {
      return JSON.parse(fenced[1].trim());
    } catch {
      /* spróbuj niżej */
    }
  }
  const start = trimmed.indexOf('{');
  const end = trimmed.lastIndexOf('}');
  if (start !== -1 && end > start) {
    try {
      return JSON.parse(trimmed.slice(start, end + 1));
    } catch {
      /* brak poprawnego JSON */
    }
  }
  return undefined;
}

/**
 * Czyści tekst przeznaczony dla lektora (TTS): usuwa linki, markdown, znaki `#` (żeby lektor nie czytał
 * „kratka 1234”) oraz długie surowe numery PR / ukośniki w nazwach repo.
 */
export function sanitizeSpokenText(raw: string, lang: UiLang = 'pl'): string {
  let s = raw
    .replace(/https?:\/\/\S+/gi, '')
    .replace(/\bwww\.\S+/gi, '')
    .replace(/[`*_~[\]<>|]+/g, ' ');

  // Zamień np. "acme/payments-api#12345" -> "payments api" (lub z końcówką jeśli trzeba)
  s = s.replace(/\b[a-z0-9_.-]+\/([a-z0-9_.-]+)#(\d+)\b/gi, (_m, repo: string, num: string) => {
    const cleanRepo = repo.replace(/[-_]+/g, ' ').trim();
    if (num.length >= 4) {
      const tail = num.slice(-2);
      return lang === 'pl'
        ? `${cleanRepo} z końcówką ${tail}`
        : lang === 'es'
          ? `${cleanRepo} terminado en ${tail}`
          : `${cleanRepo} ending in ${tail}`;
    }
    return cleanRepo;
  });

  // Zamień samo "#12345" -> nigdy nie zostawiaj znaku `#` ani długich numerów PR
  s = s.replace(/(?:^|[\s(])#(\d+)\b/g, (m, num: string) => {
    const lead = m.startsWith('(') ? '(' : m.startsWith(' ') ? ' ' : '';
    if (num.length >= 4) {
      const tail = num.slice(-2);
      return lang === 'pl'
        ? `${lead}z końcówką ${tail}`
        : lang === 'es'
          ? `${lead}terminado en ${tail}`
          : `${lead}ending in ${tail}`;
    }
    return lang === 'pl' ? `${lead}numer ${num}` : lang === 'es' ? `${lead}número ${num}` : `${lead}number ${num}`;
  });

  // Zamień "owner/repo-name" na naturalne "repo name"
  s = s.replace(/\b[a-z0-9_.-]+\/([a-z0-9_.-]+)\b/gi, (_m, repo: string) => repo.replace(/[-_]+/g, ' ').trim());

  // Usuń pozostałe gołe znaki `#` i zbędne spacje
  s = s.replace(/#+/g, ' ').replace(/\s+([.,!?;:])/g, '$1').replace(/\s+/g, ' ').trim();
  return s.slice(0, 420);
}

function coerceOutput(payload: unknown, rawTextFallback?: string, lang: UiLang = 'pl'): AutomationAiOutput {
  const parsed = AutomationAiOutputSchema.safeParse(payload);
  if (parsed.success) {
    return {
      ...parsed.data,
      spokenText: sanitizeSpokenText(parsed.data.spokenText, lang) || parsed.data.spokenText,
    };
  }

  const text = (rawTextFallback ?? (typeof payload === 'string' ? payload : '')).trim();
  if (text) {
    const firstLine = text.split(/\r?\n/).find((l) => l.trim().length > 0)?.replace(/^#+\s*/, '').trim() ?? 'AI Automation';
    const cleanSpoken = sanitizeSpokenText(text, lang).slice(0, 320);
    return {
      title: `🤖 ${firstLine.slice(0, 120)}`,
      summary: text.slice(0, 4000),
      spokenText: cleanSpoken || firstLine.slice(0, 200),
      severity: 'info',
    };
  }
  throw new Error(
    `AI answer does not match schema: ${parsed.error.issues
      .slice(0, 3)
      .map((i) => `${i.path.join('.')}: ${i.message}`)
      .join('; ')}`,
  );
}

async function runClaudeOneShot(req: AutomationAiRequest): Promise<AutomationAiResult> {
  const args = [
    '-p',
    '--output-format',
    'json',
    '--json-schema',
    JSON.stringify(zodToJsonSchema(AutomationAiOutputSchema)),
    '--tools',
    req.repoAccess ? 'Read,Grep,Glob' : '',
    '--disallowedTools',
    'mcp__*',
    '--setting-sources',
    '',
    '--disable-slash-commands',
    '--no-session-persistence',
    '--system-prompt',
    req.systemPrompt,
  ];
  if (req.model?.trim()) args.push('--model', req.model.trim());

  const cwd = resolveWorkdir(req.cwd);
  const raw = await new Promise<string>((resolve, reject) => {
    const env = { ...process.env, ENABLE_CLAUDEAI_MCP_SERVERS: 'false', DISABLE_AUTOUPDATER: '1' };
    const child = spawn(claudeBin(), args, { cwd, stdio: ['pipe', 'pipe', 'pipe'], env });
    activeChildren.add(child);
    let out = '';
    let err = '';
    let settled = false;

    const finish = (cb: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      terminateChildSafely(child);
      cb();
    };

    const timer = setTimeout(() => {
      finish(() => reject(new Error(`claude timed out after ${Math.round(req.timeoutMs / 1000)}s`)));
    }, req.timeoutMs);

    child.stdout.on('data', (d) => {
      out += d;
      if (settled || !out.trimEnd().endsWith('}')) return;
      try {
        JSON.parse(out);
      } catch {
        return;
      }
      // Jak tylko Claude zwróci kompletny JSON — oddajemy wynik i natychmiast zamykamy proces.
      finish(() => resolve(out));
    });
    child.stderr.on('data', (d) => (err += d));
    child.on('error', (e) => {
      activeChildren.delete(child);
      finish(() => reject(new Error(`Cannot start claude (${claudeBin()}): ${e.message}`)));
    });
    child.on('close', (code) => {
      activeChildren.delete(child);
      clearTimeout(timer);
      if (settled) return;
      settled = true;
      if (code !== 0 && !out.trim()) reject(new Error(`claude exited with code ${code}: ${err.slice(0, 400)}`));
      else resolve(out);
    });
    child.stdin.end(req.prompt);
  });

  const envelope = parseJsonEnvelope(raw);
  if (!envelope) return { ...coerceOutput(undefined, raw, req.lang), costUsd: 0 };
  if (envelope.is_error) {
    throw new Error(`claude error: ${String(envelope.result ?? envelope.subtype).slice(0, 400)}`);
  }

  let payload = envelope.structured_output;
  if (payload === undefined && typeof envelope.result === 'string') {
    payload = extractFallbackJson(envelope.result);
  }
  const data = coerceOutput(payload, typeof envelope.result === 'string' ? envelope.result : undefined, req.lang);
  return { ...data, costUsd: Number(envelope.total_cost_usd ?? 0) };
}

async function runAgyOneShot(req: AutomationAiRequest): Promise<AutomationAiResult> {
  const fullPrompt = `${req.systemPrompt}\n\n${req.prompt}`;
  const args = [
    '--output-format',
    'json',
    '--json-schema',
    JSON.stringify(zodToJsonSchema(AutomationAiOutputSchema)),
    '--disable-slash-commands',
  ];
  if (req.model?.trim()) args.push('--model', req.model.trim());
  args.push(`--print=${fullPrompt}`);

  const cwd = resolveWorkdir(req.cwd);
  const raw = await new Promise<string>((resolve, reject) => {
    const child = spawn(agyBin(), args, { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
    activeChildren.add(child);
    let out = '';
    let err = '';
    let settled = false;

    const finish = (cb: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      terminateChildSafely(child);
      cb();
    };

    const timer = setTimeout(() => {
      finish(() => reject(new Error(`agy timed out after ${Math.round(req.timeoutMs / 1000)}s`)));
    }, req.timeoutMs);

    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (err += d));
    child.on('error', (e) => {
      activeChildren.delete(child);
      finish(() => reject(new Error(`Cannot start agy (${agyBin()}): ${e.message}`)));
    });
    child.on('close', (code) => {
      activeChildren.delete(child);
      clearTimeout(timer);
      if (settled) return;
      settled = true;
      if (code !== 0 && !out.trim()) reject(new Error(`agy exited with code ${code}: ${err.slice(0, 400)}`));
      else resolve(out);
    });
  });

  const envelope = parseJsonEnvelope(raw);
  if (!envelope) return { ...coerceOutput(undefined, raw, req.lang), costUsd: 0 };
  if (envelope.status === 'ERROR' || envelope.is_error || envelope.error) {
    throw new Error(`agy error: ${String(envelope.error ?? envelope.response ?? envelope.status).slice(0, 400)}`);
  }

  let payload = envelope.structured_output;
  if (payload === undefined && typeof envelope.response === 'string') {
    payload = extractFallbackJson(envelope.response);
  }
  const data = coerceOutput(payload, typeof envelope.response === 'string' ? envelope.response : undefined, req.lang);
  return { ...data, costUsd: Number(envelope.total_cost_usd ?? 0) };
}

function runFakeOneShot(req: AutomationAiRequest): Promise<AutomationAiResult> {
  const firstLine = req.prompt.split('\n').find((l) => l.trim().length > 0)?.trim() ?? 'Automation task';
  const modelLabel = req.model?.trim() || 'default';
  return Promise.resolve({
    title: `🤖 [${req.provider}/${modelLabel}] ${firstLine.slice(0, 72)}`,
    summary: `Fake AI output (${req.provider} · ${modelLabel}) — process executed one-shot and closed cleanly.`,
    spokenText: `AI automation finished via ${req.provider}. Everything looks good.`,
    severity: 'info',
    costUsd: 0,
  });
}

/**
 * Domyślny, efemeryczny runner AI dla Automations:
 * uruchamia wybranego providera i model w trybie one-shot, zwraca wynik JSON i zawsze zamyka proces AI.
 */
export async function runAutomationAi(req: AutomationAiRequest): Promise<AutomationAiResult> {
  if (dcEnv('ENGINE') === 'fake') {
    return runFakeOneShot(req);
  }
  if (req.provider === 'agy') {
    return runAgyOneShot(req);
  }
  return runClaudeOneShot(req);
}

function langInstruction(lang: UiLang): string {
  if (lang === 'pl') return 'Write all output fields (title, summary, spokenText) in natural Polish.';
  if (lang === 'es') return 'Write all output fields (title, summary, spokenText) in natural Spanish.';
  return 'Write all output fields (title, summary, spokenText) in natural English.';
}

const SPOKEN_TTS_RULES = [
  'CRITICAL RULES FOR spokenText (read aloud by TTS):',
  '- NEVER include URLs/links, markdown, backticks, emojis, raw org/repo slashes, or hash-prefixed PR numbers like "#1234" (TTS reads "#" as "hashtag/kratka").',
  '- Refer to PRs naturally by their short human title/topic and clean repo name (e.g. "poprawka retry w payments api" or "the retry fix in payments api").',
  '- Avoid reciting full long PR numbers; only mention the last 2 digits (e.g. "z końcówką 34" / "ending in 34") if two PRs have very similar names and need disambiguation.',
].join(' ');

function cleanRepoLabel(repo: string): string {
  const short = repo.includes('/') ? repo.split('/').pop() ?? repo : repo;
  return short.replace(/[-_]+/g, ' ').trim();
}

function prTailHint(num?: number): string {
  if (num === undefined) return '';
  const str = String(num);
  return str.length >= 4 ? `ending ${str.slice(-2)}` : `nr ${str}`;
}

const SUMMARY_PRESET_INSTRUCTIONS: Record<AirflowAiSummaryPreset, string> = {
  voice_brief:
    'Produce a crisp, calm 1-2 sentence voice-friendly briefing summarizing what changed and what matters most right now.',
  action_plan:
    'Turn the detected PR updates into a prioritized action checklist: what the developer should do first, second, and what can wait.',
  risk_triage:
    'Focus on risks, blockers, failing CI, merge conflicts, and urgent reviews. Highlight severity accurately (ok/info/warn/bad).',
  standup_note:
    'Format the summary as a concise standup/Slack status update with short bullet points ready to copy-paste.',
  sarcastic_radio:
    'Act like a witty, high-energy dopamine tech-radio DJ announcing these PR changes with light humor while staying genuinely informative.',
  custom: 'Follow the user custom instruction below faithfully.',
};

const TASK_PRESET_INSTRUCTIONS: Record<AirflowAiTaskPreset, string> = {
  custom: 'Execute the user instruction below directly and report the key result concisely.',
  pr_digest:
    'Analyze the provided open Pull Requests snapshot (both My PRs and Review Radar) and deliver an executive digest of status, blockers, and ready-to-merge items.',
  review_queue:
    'Prioritize the provided Review Radar queue: identify which PRs urgently need attention, re-reviews, or replies, and suggest the best review order.',
  repo_health:
    'Inspect the local workspace / repository using read-only tools (if enabled) and summarize notable code health signals, TODOs, recent changes, or potential issues requested by the user.',
  standup_prep:
    'Prepare a crisp daily standup note based on the current open PRs and review activity: Done/Ready, In Progress/Blocked, and Next.',
};

export function buildAiSummaryPrompt(
  cfg: AirflowAiSummaryConfig,
  events: AirflowEvent[],
  lang: UiLang,
  jobExtraPrompt?: string,
): { systemPrompt: string; prompt: string } {
  const systemPrompt = [
    'You are the background AI briefing assistant inside Dopamine Coding Automations.',
    'Do not call tools or read files; transform the provided PR update events into the requested JSON schema.',
    langInstruction(lang),
    'Keep spokenText natural and short (1-2 sentences, max 350 chars).',
    SPOKEN_TTS_RULES,
  ].join(' ');

  const lines = events.map((ev, i) => {
    const repoName = cleanRepoLabel(ev.repo);
    const tail = ev.prNumber !== undefined ? ` (${prTailHint(ev.prNumber)})` : '';
    const prName = ev.prTitle ? `"${ev.prTitle}"` : ev.title.replace(/#\d+/g, '').trim();
    return `${i + 1}. [${ev.severity.toUpperCase()} / ${ev.kind}] repo="${repoName}"${tail} | PR=${prName} | update=${ev.title.replace(/#\d+/g, '').trim()}`;
  });

  const presetText = SUMMARY_PRESET_INSTRUCTIONS[cfg.preset] ?? SUMMARY_PRESET_INSTRUCTIONS.voice_brief;
  const globalCustom = cfg.customPrompt.trim();
  const taskCustom = jobExtraPrompt?.trim() ?? '';

  const promptParts = [
    `Global speaking & summary style: ${cfg.preset}`,
    `Style instruction: ${presetText}`,
    ...(globalCustom ? [`Global AI style notes:\n${globalCustom}`] : []),
    ...(taskCustom ? [`Task-specific extra AI prompt:\n${taskCustom}`] : []),
    '',
    'Detected PR updates:',
    ...lines,
    '',
    'Respond strictly with JSON matching { title, summary, spokenText, severity }.',
  ];

  return { systemPrompt, prompt: promptParts.join('\n') };
}

export function formatPrContextForAi(myPrs?: MyPrItem[], reviewPrs?: ReviewPrItem[]): string {
  const sections: string[] = [];
  if (myPrs && myPrs.length > 0) {
    sections.push(
      'My Open PRs:\n' +
        myPrs
          .slice(0, 20)
          .map(
            (p) =>
              `- "${p.title}" (repo: ${cleanRepoLabel(p.repo)}, ${prTailHint(p.number)}) | status=${p.boardStatus} | ci=${p.checks.state} | merge=${p.mergeable} | unresolvedThreads=${p.unresolvedThreads} | comments=${p.totalComments}`,
          )
          .join('\n'),
    );
  }
  if (reviewPrs && reviewPrs.length > 0) {
    sections.push(
      'Review Radar PRs:\n' +
        reviewPrs
          .slice(0, 20)
          .map(
            (p) =>
              `- "${p.title}" (repo: ${cleanRepoLabel(p.repo)}, ${prTailHint(p.number)}, author: ${p.author.login}) | radar=${p.radarStatus} | needsAttention=${p.needsMyAttention} | commitsSinceReview=${p.commitsSinceMyReview} | awaitingReply=${p.threadsAwaitingMyReply}`,
          )
          .join('\n'),
    );
  }
  return sections.join('\n\n');
}

export function buildPrBriefingPrompt(
  cfg: AirflowAiSummaryConfig,
  lang: UiLang,
  prContext: string,
  statsSummary: string,
  scope: 'all' | 'my_prs' | 'to_review',
  extraPrompt?: string,
): { systemPrompt: string; prompt: string } {
  const systemPrompt = [
    'You are the live voice & status briefing assistant in Dopamine Coding.',
    'Do not call any tools or read files; analyze the freshly synced GitHub PR snapshot below and produce a concise executive status briefing.',
    langInstruction(lang),
    'Keep spokenText natural, clear, and pleasant to listen to (2-4 short sentences, max 400 chars).',
    SPOKEN_TTS_RULES,
    'In summary, give a crisp structured overview with short bullet points (ready to merge, blockers/CI/conflicts, urgent reviews) so the developer knows exactly what to act on next.',
  ].join(' ');

  const styleText = SUMMARY_PRESET_INSTRUCTIONS[cfg.preset] ?? SUMMARY_PRESET_INSTRUCTIONS.voice_brief;
  const globalNotes = cfg.customPrompt.trim();
  const userExtra = extraPrompt?.trim();

  const parts = [
    `Requested briefing scope: ${scope}`,
    `Global speaking & tone style (${cfg.preset}): ${styleText}`,
    ...(globalNotes ? [`Global AI style notes:\n${globalNotes}`] : []),
    ...(userExtra ? [`Additional focus for this briefing:\n${userExtra}`] : []),
    '',
    'Fresh GitHub snapshot counters:',
    statsSummary,
    '',
    'Fresh GitHub PR details:',
    prContext || '(No open PRs found in this scope — everything is clear.)',
    '',
    'Respond strictly with JSON matching { title, summary, spokenText, severity }.',
  ];

  return { systemPrompt, prompt: parts.join('\n') };
}

const PR_STATUS_FOCUS_INSTRUCTIONS: Record<AirflowPrStatusFocus, string> = {
  auto: 'Explain clearly where this PR currently stands, what happened most recently, and explicitly state whether the current user needs to take action right now (and what exact action) or can just wait.',
  action_needed:
    'Focus almost exclusively on what the current user must do right now (reply, fix CI, resolve conflicts, re-review, approve, or merge). If no action is needed from the user, say so directly.',
  discussion:
    'Summarize the ongoing review discussion, open unresolved threads, and who is waiting on whom, plus whether the current user should reply.',
  ci_and_risks:
    'Focus on CI check failures, pending checks, merge conflicts, draft/mergeability blockers, and technical readiness to merge.',
  quick_tldr: 'Deliver an ultra-short 1-sentence verdict on where this PR stands and whether the user needs to act.',
};

export function buildSinglePrStatusPrompt(
  aiCfg: AirflowAiSummaryConfig,
  prOpts: AirflowPrStatusOptions,
  lang: UiLang,
  dossierText: string,
): { systemPrompt: string; prompt: string } {
  const systemPrompt = [
    'You are the Pull Request status detective inside Dopamine Coding.',
    'Do not call tools or read files; analyze the freshly inspected GitHub PR details below and clearly answer: where does it stand right now, and does the current user need to do anything?',
    langInstruction(lang),
    'Keep spokenText natural, conversational, and direct (1-3 short sentences, max 380 chars).',
    SPOKEN_TTS_RULES,
    'Use severity: "ok" if merged/ready/no action needed from user, "info" if waiting on others/CI running, "warn" if user action is needed (review/reply/changes), "bad" if CI failed or merge conflicts exist.',
  ].join(' ');

  const styleText = SUMMARY_PRESET_INSTRUCTIONS[aiCfg.preset] ?? SUMMARY_PRESET_INSTRUCTIONS.voice_brief;
  const focusText = PR_STATUS_FOCUS_INSTRUCTIONS[prOpts.focus] ?? PR_STATUS_FOCUS_INSTRUCTIONS.auto;
  const globalNotes = aiCfg.customPrompt.trim();
  const customNotes = prOpts.customPrompt.trim();

  const parts = [
    `PR status focus (${prOpts.focus}): ${focusText}`,
    `Global speaking & tone style (${aiCfg.preset}): ${styleText}`,
    ...(globalNotes ? [`Global AI style notes:\n${globalNotes}`] : []),
    ...(customNotes ? [`User custom PR Status instructions:\n${customNotes}`] : []),
    '',
    'Live GitHub PR inspection data:',
    dossierText,
    '',
    'Respond strictly with JSON matching { title, summary, spokenText, severity }.',
  ];

  return { systemPrompt, prompt: parts.join('\n') };
}

export function buildCustomAiTaskPrompt(
  task: AirflowCustomAiTaskConfig,
  lang: UiLang,
  prContext?: string,
  globalStylePreset?: AirflowAiSummaryPreset,
  globalStyleNotes?: string,
): { systemPrompt: string; prompt: string } {
  const systemPrompt = [
    'You are an ephemeral scheduled AI worker inside Dopamine Coding Automations.',
    'Complete the requested task in a single run and exit immediately after returning the JSON answer.',
    task.repoAccess
      ? 'You may use read-only tools (Read, Grep, Glob) in the working directory if helpful, but stay concise and finish quickly.'
      : 'Do not call any tools or read files; answer directly from the prompt and provided context.',
    langInstruction(lang),
    'Keep spokenText concise (1-2 sentences, max 350 chars), natural to read aloud.',
    SPOKEN_TTS_RULES,
  ].join(' ');

  const presetText = TASK_PRESET_INSTRUCTIONS[task.preset] ?? TASK_PRESET_INSTRUCTIONS.custom;
  const styleText =
    globalStylePreset && globalStylePreset !== 'custom' ? SUMMARY_PRESET_INSTRUCTIONS[globalStylePreset] : undefined;
  const globalNotes = globalStyleNotes?.trim();
  const userPrompt = task.prompt.trim();

  const parts = [
    `Scheduled automation task: "${task.name}"`,
    `Operation preset: ${task.preset}`,
    `Preset instruction: ${presetText}`,
    ...(styleText ? [`Global speaking & tone style (${globalStylePreset}): ${styleText}`] : []),
    ...(globalNotes ? [`Global AI style notes:\n${globalNotes}`] : []),
    ...(userPrompt ? [`Task-specific instruction:\n${userPrompt}`] : []),
    ...(prContext ? ['', 'Live GitHub PR context:', prContext] : []),
    '',
    'Respond strictly with JSON matching { title, summary, spokenText, severity }.',
  ];

  return { systemPrompt, prompt: parts.join('\n') };
}
