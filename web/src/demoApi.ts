import {
  compareSemver,
  entriesFromCurrentVersion,
  newerEntriesThan,
  parseChangelogFile,
  type AiProvider,
  type AiTerminalSession,
  type AiTerminalsSnapshot,
  type AirflowBriefingRequest,
  AirflowBriefingResponse,
  AirflowCustomAiTaskInput,
  AirflowEvent,
  AirflowJobId,
  AirflowPatchRequest,
  AirflowPrStatusRequest,
  AirflowPrStatusResponse,
  AirflowSnapshot,
  AppUpdateStatus,
  AppVersionInfo,
  CustomComment,
  CreateAiTerminalRequest,
  GitHubCliStatus,
  GitHubMentionUser,
  GitHubMentionsResponse,
  GitHubReviewEvent,
  GitHubTeamInfo,
  HistoricalAiSession,
  HistoricalAiSessionsResponse,
  JiraBoardItem,
  JiraBoardItemsResponse,
  JiraBoardsResponse,
  JiraCliStatus,
  JiraIssueDetail,
  JiraIssueItem,
  JiraIssueScope,
  JiraIssuesCounts,
  JiraIssuesResponse,
  JiraProjectItem,
  JiraProjectsResponse,
  JiraSprintItem,
  LaunchTerminalRequest,
  LaunchTerminalResponse,
  LocalEnvInfo,
  MyPrItem,
  MyPrStateFilter,
  MyPrsResponse,
  PrDetailPreview,
  ProvidersResponse,
  PublishPreview,
  Reel,
  ReviewPrItem,
  ReviewPrsResponse,
  ReviewRecommendation,
  ReviewTone,
  RewriteCommentRequest,
  Session,
  SessionSummary,
  Severity,
  TerminalApp,
  UiLang,
  WatchedPrItem,
  WatchedPrsResponse,
} from '@dr/shared';
import { ALL_DEMO_LINE_IDS, DEMO_PR, DEMO_PR_URL, getDemoPack } from '../../demo/data';
import rawChangelog from '../../changelog.json';

const DEMO_CHANGELOG = parseChangelogFile(rawChangelog);

const DEMO_PROVIDERS: ProvidersResponse = {
  fakeMode: false,
  defaultProvider: 'claude',
  providers: [
    {
      id: 'claude',
      label: 'Claude',
      emoji: '🟠',
      available: true,
      models: [
        { id: '', label: 'Default', emoji: '✨' },
        { id: 'claude-haiku-5-5', label: 'Haiku 5.5', emoji: '⚡' },
        { id: 'claude-sonnet-5-5', label: 'Sonnet 5.5', emoji: '🎯' },
        { id: 'claude-opus-5-5', label: 'Opus 5.5', emoji: '🧠' },
      ],
    },
    {
      id: 'agy',
      label: 'Antigravity',
      emoji: '🚀',
      available: true,
      models: [
        { id: '', label: 'Default', emoji: '✨' },
        { id: 'gemini-4-carbon-low', label: 'Gemini 4 Carbon (Low)', emoji: '⚡', group: 'Gemini 4 Carbon' },
        { id: 'gemini-4-carbon-medium', label: 'Gemini 4 Carbon (Medium)', emoji: '🎯', group: 'Gemini 4 Carbon' },
        { id: 'gemini-4-carbon-high', label: 'Gemini 4 Carbon (High)', emoji: '🧠', group: 'Gemini 4 Carbon' },
        { id: 'gemini-4-neon-medium', label: 'Gemini 4 Neon (Medium)', emoji: '🎯', group: 'Gemini 4 Neon' },
        { id: 'gemini-4-neon-high', label: 'Gemini 4 Neon (High)', emoji: '🧠', group: 'Gemini 4 Neon' },
        { id: 'gemini-4-neon-xhigh', label: 'Gemini 4 Neon (XHigh)', emoji: '🧠', group: 'Gemini 4 Neon' },
        { id: 'claude-sonnet-5-5-high', label: 'Claude Sonnet 5.5 (High)', emoji: '🧠', group: 'Claude (via Antigravity)' },
        { id: 'claude-opus-5-5-high', label: 'Claude Opus 5.5 (High)', emoji: '🧠', group: 'Claude (via Antigravity)' },
      ],
    },
  ],
};

const listeners = new Map<string, Set<() => void>>();
const store = new Map<string, Session>();

function clone<T>(v: T): T {
  return structuredClone(v);
}

function emit(id: string) {
  listeners.get(id)?.forEach((fn) => fn());
}

function recompute(s: Session): Session {
  const all = new Set(ALL_DEMO_LINE_IDS);
  const covered = new Set<string>();
  const reviewed = new Set<string>();
  for (const r of s.reels) {
    for (const l of r.coversLineIds) {
      if (!all.has(l)) continue;
      covered.add(l);
      if (s.decisions[r.id]) reviewed.add(l);
    }
  }
  const totalLines = all.size;
  s.coverage = {
    totalLines,
    coveredLines: covered.size,
    reviewedLines: reviewed.size,
    generated: totalLines ? covered.size / totalLines : 1,
    reviewed: totalLines ? reviewed.size / totalLines : 1,
  };
  const cur = s.reels.filter((r) => r.round === s.currentRound && r.kind !== 'intro');
  const intro = s.reels.filter((r) => r.kind === 'intro');
  s.introExpanding = intro.some((r) => r.pending);
  s.introMaxSlides = 18;
  s.introDone = intro.length > 0 && !s.introExpanding && intro.every((r) => !!s.decisions[r.id]);
  s.canUnlockNext =
    s.status === 'ready' &&
    s.generatingRound === null &&
    s.currentRound < 2 &&
    cur.length > 0 &&
    cur.every((r) => !!s.decisions[r.id]) &&
    s.coverage.generated >= 1;
  return s;
}

function buildDemoStageReels(): Reel[] {
  return [
    {
      id: 'demo-st-bp-1',
      round: 1,
      kind: 'stage',
      stage: 'blueprint',
      componentLabel: 'GitHub CLI & Cache Layer',
      title: '🏗️ Responsibilities: Where retry & PR cache plug in',
      intro: { what: 'Maps how the new retry wrapper and 60s metadata cache sit between GitHub CLI calls and session prep.' },
      segments: [],
      coversLineIds: [],
      story: {
        style: 'blueprint',
        emoji: '🏗️',
        headline: 'Responsibilities: Where retry & PR cache plug in',
        body: 'Click any module to trace data flow before inspecting raw diff lines.',
        blueprint: {
          nodes: [
            { id: 'sessions', label: 'SessionManager', layer: 'api', status: 'existing', role: 'Requests PR info & diff when starting a review' },
            { id: 'github', label: 'github.ts', layer: 'logic', status: 'modified', role: 'Adds 60s in-memory TTL cache for PR metadata' },
            { id: 'retry', label: 'retry.ts', layer: 'logic', status: 'new', role: 'Exponential backoff for transient gh CLI errors' },
            { id: 'gh', label: 'GitHub CLI (gh)', layer: 'storage', status: 'existing', role: 'Executes remote GitHub API queries' },
          ],
          edges: [
            { from: 'sessions', to: 'github', label: 'fetchPrInfo()' },
            { from: 'github', to: 'retry', label: 'withRetry()' },
            { from: 'retry', to: 'gh', label: 'execFile' },
            { from: 'sessions', to: 'gh', label: 'fallback diff' },
          ],
        },
      },
      sourceRefs: [
        {
          file: 'server/src/github.ts',
          line: 22,
          side: 'R',
          reason: 'Wraps gh CLI invocation with retry helper',
          snippet: [
            { no: 21, kind: 'ctx', text: 'async function sh(cmd: string, args: string[], cwd?: string): Promise<string> {' },
            { no: 22, kind: 'add', text: '  const { stdout } = await withRetry(() => run(cmd, args, { cwd, maxBuffer: 256 * 1024 * 1024 }), {' },
            { no: 23, kind: 'add', text: '    attempts: 3, baseMs: 400,' },
            { no: 24, kind: 'add', text: '  });' },
          ],
        },
      ],
      suggestions: [
        {
          id: 'demo-st-bp-1-s0',
          title: 'Bound PR cache size with LRU / max entries',
          detail: 'An unbounded Map can grow indefinitely on long-running local servers.',
          severity: 'minor',
          anchor: { file: 'server/src/github.ts', line: 13, side: 'R' },
        },
      ],
    },
    {
      id: 'demo-st-bp-2',
      round: 1,
      kind: 'stage',
      stage: 'blueprint',
      componentLabel: 'Runtime Request Dynamics',
      title: '🎬 How It Runs: Retry + Cache Lifecycle',
      intro: { what: 'Step-by-step runtime flow when a PR URL is opened and GitHub returns a transient 502.' },
      segments: [],
      coversLineIds: [],
      story: {
        style: 'filmstrip',
        emoji: '🎬',
        headline: 'How It Runs: Retry + Cache Lifecycle',
        body: 'Trace how cache hits bypass CLI execution while transient failures back off cleanly.',
        filmstrip: {
          frames: [
            { step: '1', actor: 'fetchPrInfo', action: 'Checks prCache Map (60s TTL)', status: 'ok', detail: 'Instant hit returns cached PrInfo' },
            { step: '2', actor: 'withRetry', action: 'Executes gh pr view (attempt 1)', status: 'warn', detail: 'Transient 502 / ECONNRESET caught' },
            { step: '3', actor: 'Backoff', action: 'Waits 400ms → 800ms (max 4s)', status: 'ok', detail: 'Exponential delay before retry' },
            { step: '4', actor: 'prCache', action: 'Stores fresh metadata for 60s', status: 'ok', detail: 'Subsequent calls avoid rate limits' },
          ],
        },
      },
      sourceRefs: [
        {
          file: 'server/src/retry.ts',
          line: 25,
          side: 'R',
          reason: 'Exponential backoff retry loop',
        },
      ],
      suggestions: [],
    },
    {
      id: 'demo-st-sab-1',
      round: 1,
      kind: 'stage',
      stage: 'sabotage',
      componentLabel: 'Retry Backoff & Jitter',
      title: '🧨 Thundering Herd: No Jitter on Concurrent Retries',
      intro: { what: 'Fixed 2^i backoff without random jitter causes simultaneous retries to collide under rate limits.' },
      segments: [],
      coversLineIds: [],
      story: {
        style: 'exploit',
        emoji: '🧨',
        headline: 'Thundering Herd: Fixed Backoff Without Jitter',
        body: 'When multiple background pollers hit a GitHub 503 simultaneously, deterministic delays retry at the exact same millisecond.',
        exploit: {
          attack: '5 concurrent gh calls hit HTTP 503 at t=0ms',
          target: 'server/src/retry.ts:28',
          impact: 'All 5 callers wake at 400ms and 800ms in lockstep, amplifying rate-limit errors.',
          severity: 'major',
          mitigation: 'Add full/equal jitter (e.g. delay * (0.5 + Math.random() * 0.5)) to spread retries.',
        },
      },
      sourceRefs: [
        {
          file: 'server/src/retry.ts',
          line: 28,
          side: 'R',
          reason: 'Deterministic exponential delay without jitter',
          snippet: [
            { no: 26, kind: 'add', text: '      lastErr = err;' },
            { no: 27, kind: 'add', text: '      if (i === attempts - 1 || !shouldRetry(err)) throw err;' },
            { no: 28, kind: 'add', text: '      const delay = Math.min(maxMs, baseMs * 2 ** i);' },
            { no: 29, kind: 'add', text: '      await new Promise((r) => setTimeout(r, delay));' },
          ],
        },
      ],
      suggestions: [
        {
          id: 'demo-st-sab-1-s0',
          title: 'Add jitter to exponential backoff delay',
          detail: 'Randomize the retry wait (e.g. 50–100% of delay) to prevent synchronized retry storms.',
          severity: 'major',
          anchor: { file: 'server/src/retry.ts', line: 28, side: 'R' },
        },
      ],
    },
  ];
}

function buildSession(
  id: string,
  opts: { skipTests: boolean; intro: boolean; provider?: AiProvider; model?: string; lang: UiLang; tone?: ReviewTone },
): Session {
  const tone: ReviewTone = opts.tone ?? 'corporate';
  const pack = getDemoPack(opts.lang, tone);
  const stageReels = opts.intro ? buildDemoStageReels() : [];
  const codeReels = clone(pack.round1).map((r) => ({
    ...r,
    stage: 'code' as const,
    approvedRef: {
      label: r.segments[0]?.file.includes('retry') ? 'Retry Backoff & Jitter' : 'GitHub CLI & Cache Layer',
      stage: (r.segments[0]?.file.includes('retry') ? 'sabotage' : 'blueprint') as 'blueprint' | 'sabotage',
      status: (r.segments[0]?.file.includes('retry') ? 'flagged' : 'approved') as 'approved' | 'flagged',
    },
  }));
  const reels: Reel[] = [...(opts.intro ? clone(pack.intro) : []), ...stageReels, ...codeReels];
  const session: Session = {
    id,
    pr: clone(DEMO_PR),
    options: {
      skipTests: opts.skipTests,
      intro: opts.intro,
      provider: opts.provider ?? 'claude',
      model: opts.model || undefined,
      lang: opts.lang,
      tone,
    },
    status: 'ready',
    prMap: clone(pack.prMap),
    currentRound: 1,
    canUnlockNext: false,
    generatingRound: null,
    reels,
    skipped: [],
    introFeedback: [],
    introPending: false,
    introExpanding: false,
    introMaxSlides: 18,
    introDone: false,
    aiUsage: {
      costUsd: 0.042,
      calls: 6,
      inputTokens: 18400,
      outputTokens: 3900,
      cacheReadTokens: 11200,
    },
    generation: 0,
    reelSeq: 100,
    decisions: {},
    coverage: { totalLines: 0, coveredLines: 0, reviewedLines: 0, generated: 1, reviewed: 0 },
    createdAt: new Date().toISOString(),
  };
  return recompute(session);
}

function ensureDefaultDemo(): void {
  if (!store.size) {
    const langRaw = typeof localStorage !== 'undefined' ? localStorage.getItem('dr-lang') : 'en';
    const lang: UiLang = langRaw === 'pl' || langRaw === 'es' ? langRaw : 'en';
    store.set('demo-pr-1', buildSession('demo-pr-1', { skipTests: true, intro: true, provider: 'agy', model: 'gemini-4-neon-high', lang }));
  }
}

function must(id: string): Session {
  ensureDefaultDemo();
  const s = store.get(id);
  if (!s) throw new Error('No such session');
  return s;
}

/** Przełącza język zahardcodowanych rolek AI w aktywnej sesji demo bez utraty decyzji reviewera. */
export function setDemoSessionLang(id: string, lang: UiLang): void {
  const s = store.get(id);
  if (!s || s.options.lang === lang) return;
  const pack = getDemoPack(lang, s.options.tone ?? 'corporate');
  const byId = new Map<string, Reel>();
  for (const r of [...pack.intro, ...pack.round1, ...pack.round2, ...Object.values(pack.skipTake), ...Object.values(pack.unsureTake)]) {
    byId.set(r.id, r);
  }
  s.options.lang = lang;
  s.prMap = clone(pack.prMap);
  s.reels = s.reels.map((r) => {
    const translated = byId.get(r.id);
    return translated ? clone(translated) : r;
  });
  recompute(s);
  emit(id);
}

function findDemoSnippet(
  s: Session,
  file: string,
  line: number,
  side: 'LEFT' | 'RIGHT',
  startLine?: number,
  startSide?: 'LEFT' | 'RIGHT',
) {
  const targetSide = side === 'LEFT' ? 'L' : 'R';
  for (const r of s.reels) {
    for (const seg of r.segments) {
      if (seg.file !== file) continue;
      const endIdx = seg.lines.findIndex((l) => l.no === line && (l.kind === 'del' ? 'L' : 'R') === targetSide);
      if (endIdx === -1) continue;
      let startIdx = endIdx;
      if (startLine !== undefined && startLine < line) {
        const sSide = (startSide ?? side) === 'LEFT' ? 'L' : 'R';
        const found = seg.lines.findIndex((l) => l.no === startLine && (l.kind === 'del' ? 'L' : 'R') === sSide);
        if (found !== -1 && found <= endIdx) startIdx = found;
      }
      return seg.lines.slice(Math.max(0, startIdx - 1), Math.min(seg.lines.length, endIdx + 2));
    }
  }
  return undefined;
}

const DEMO_MENTION_USERS: GitHubMentionUser[] = [
  { login: 'jkpawlowski96', name: 'Jakub Pawłowski', role: 'author' },
  { login: 'anna-k', name: 'Anna Kowalska', role: 'reviewer' },
  { login: 'marek-dev', name: 'Marek Nowak', role: 'reviewer' },
  { login: 'kasia-fe', name: 'Kasia Zielińska', role: 'participant' },
  { login: 'tomasz-sec', name: 'Tomasz Wiśniewski', role: 'collaborator' },
  { login: 'ola-ui', name: 'Ola Kamińska', role: 'collaborator' },
  { login: 'piotr-sre', name: 'Piotr Wójcik', role: 'collaborator' },
];

const DEMO_POLISHED: Record<UiLang, Record<string, string>> = {
  en: {
    's-r1-1a':
      'Matching bare `"502"` / `"503"` as substrings will false-positive whenever a PR number (e.g. `pull/503`) or path contains those digits. Consider matching HTTP status phrases instead:\n\n```suggestion\nconst TRANSIENT_PATTERNS = [/timeout/i, /ECONNRESET/, /\\bHTTP\\s+50[23]\\b/i, /rate limit/i];\n```',
    's-r1-1b':
      'Node `execFile` errors often place the actual `gh` CLI output inside `err.stderr` rather than `err.message`. Combining both avoids missing transient failures.',
    's-r1-2a':
      'Adding small random jitter prevents parallel callers from retrying in lockstep during a GitHub rate limit:\n\n```suggestion\n      const delay = Math.min(maxMs, Math.round(baseMs * 2 ** i * (0.75 + Math.random() * 0.5)));\n```',
    's-r1-2b':
      '`sh()` is also called for stateful local commands like `git worktree add`. If a command fails mid-way, retrying blindly can fail with "already exists". Let\'s make retry opt-in for read-only network commands.',
    's-r1-3a':
      '`SessionManager.reset()` calls `fetchPrInfo()` expecting fresh commits, so a 60s cache can return a stale `headSha`. Adding an optional `{ fresh?: boolean }` parameter lets `reset()` bypass the cache.',
    's-r1-3b': 'Could we add a quick vitest unit test covering `withRetry` backoff attempts, transient matching, and `prCache` TTL expiry?',
  },
  pl: {
    's-r1-1a':
      'Szukanie gołych podciągów `"502"` / `"503"` da fałszywe trafienie, gdy w błędzie pojawi się np. `pull/503`. Lepiej dopasować wzorzec statusu HTTP:\n\n```suggestion\nconst TRANSIENT_PATTERNS = [/timeout/i, /ECONNRESET/, /\\bHTTP\\s+50[23]\\b/i, /rate limit/i];\n```',
    's-r1-1b':
      'Błędy `execFile` w Node często trzymają właściwy komunikat `gh` w `err.stderr`, a nie w samym `err.message`. Warto sprawdzać oba pola.',
    's-r1-2a':
      'Dodanie losowego jittera zapobiegnie zsynchronizowanym ponowieniom przy równoległych wywołaniach:\n\n```suggestion\n      const delay = Math.min(maxMs, Math.round(baseMs * 2 ** i * (0.75 + Math.random() * 0.5)));\n```',
    's-r1-2b':
      '`sh()` uruchamia też stanowe komendy lokalne jak `git worktree add`. Ponawianie ich w ciemno może zakończyć się błędem „already exists” — włączmy retry jawnie tylko dla komend sieciowych.',
    's-r1-3a':
      '`SessionManager.reset()` woła `fetchPrInfo()` licząc na nowe commity, więc 60-sekundowy cache może zwrócić stary `headSha`. Dodajmy opcję `{ fresh?: boolean }` do ominięcia cache przy resecie.',
    's-r1-3b': 'Warto dorzucić krótki test w vitest dla liczby prób `withRetry`, wykrywania błędów przejściowych i wygasania TTL w `prCache`.',
  },
  es: {
    's-r1-1a':
      'Buscar `"502"` / `"503"` como subcadenas dará falsos positivos cuando un error mencione `pull/503`. Mejor usar patrones de estado HTTP:\n\n```suggestion\nconst TRANSIENT_PATTERNS = [/timeout/i, /ECONNRESET/, /\\bHTTP\\s+50[23]\\b/i, /rate limit/i];\n```',
    's-r1-1b':
      'Los errores de `execFile` en Node suelen guardar la salida de `gh` en `err.stderr` y no solo en `err.message`. Conviene inspeccionar ambos.',
    's-r1-2a':
      'Añadir un jitter aleatorio evita reintentos sincronizados cuando varias llamadas fallan a la vez:\n\n```suggestion\n      const delay = Math.min(maxMs, Math.round(baseMs * 2 ** i * (0.75 + Math.random() * 0.5)));\n```',
    's-r1-2b':
      '`sh()` también ejecuta comandos locales con estado como `git worktree add`. Reintentarlos automáticamente puede fallar con "already exists"; hagamos el retry opcional para lecturas de red.',
    's-r1-3a':
      '`SessionManager.reset()` llama a `fetchPrInfo()` esperando commits nuevos, por lo que la caché de 60s puede devolver un `headSha` antiguo. Añadir `{ fresh?: boolean }` permite omitir la caché.',
    's-r1-3b': '¿Podemos añadir un test rápido con vitest para los reintentos de `withRetry`, la detección de errores y la expiración TTL de `prCache`?',
  },
};

function buildDemoPreview(s: Session, polished = false, overrideLang?: UiLang): PublishPreview {
  const lang = overrideLang ?? s.options.lang ?? 'en';
  const inline: PublishPreview['inline'] = [];
  const folded: PublishPreview['folded'] = [];

  const seenCustom = new Set<string>();
  const severities: Record<Severity, number> = { blocker: 0, major: 0, minor: 0, info: 0 };
  const highlights: string[] = [];
  let badReels = 0;
  let okReels = 0;
  let customCount = 0;

  const addCustom = (c: CustomComment) => {
    if (seenCustom.has(c.id)) return;
    seenCustom.add(c.id);
    customCount += 1;
    if (c.line <= 0) {
      folded.push({ file: c.file, line: 0, body: c.body });
      highlights.push(`- \`${c.file}\` — ${c.body.trim().split('\n')[0].slice(0, 100)}`);
      return;
    }
    const side = c.side === 'L' ? 'LEFT' : 'RIGHT';
    const hasRange = c.startLine !== undefined && c.startLine < c.line;
    const startSide = hasRange ? ((c.startSide ?? c.side) === 'L' ? 'LEFT' : 'RIGHT') : undefined;
    inline.push({
      path: c.file,
      line: c.line,
      side,
      ...(hasRange ? { startLine: c.startLine, startSide } : {}),
      body: c.body,
      snippet: findDemoSnippet(s, c.file, c.line, side, hasRange ? c.startLine : undefined, startSide),
    });
    const loc = hasRange ? `${c.file}:${c.startLine}-${c.line}` : `${c.file}:${c.line}`;
    highlights.push(`- \`${loc}\` — ${c.body.trim().split('\n')[0].slice(0, 100)}`);
  };

  for (const r of s.reels) {
    const d = s.decisions[r.id];
    if (!d) continue;
    if (r.kind !== 'intro') {
      if (d.verdict === 'bad') badReels += 1;
      else okReels += 1;
    }
    if (d.verdict === 'bad') {
      for (const sid of d.chosenSuggestionIds) {
        const sug = r.suggestions.find((x) => x.id === sid);
        if (!sug) continue;
        severities[sug.severity] += 1;
        const body = polished && DEMO_POLISHED[lang]?.[sid] ? DEMO_POLISHED[lang][sid] : `**${sug.title}** _(${sug.severity})_\n\n${sug.detail}`;
        if (sug.anchor) {
          const side = sug.anchor.side === 'L' ? 'LEFT' : 'RIGHT';
          inline.push({
            path: sug.anchor.file,
            line: sug.anchor.line,
            side,
            severity: sug.severity,
            body,
            snippet: findDemoSnippet(s, sug.anchor.file, sug.anchor.line, side),
          });
          highlights.push(`- \`${sug.anchor.file}:${sug.anchor.line}\` _(${sug.severity})_ — **${sug.title}**`);
        } else {
          folded.push({ file: r.title, line: 1, body });
          highlights.push(`- \`${r.title}\` _(${sug.severity})_ — **${sug.title}**`);
        }
      }
    }
    for (const c of d.customComments) addCustom(c);
  }
  for (const list of Object.values(s.draftComments ?? {})) {
    for (const c of list) addCustom(c);
  }

  let recEvent: GitHubReviewEvent = 'APPROVE';
  if (severities.blocker > 0 || severities.major > 0 || badReels > 0) recEvent = 'REQUEST_CHANGES';
  else if (inline.length > 0 || customCount > 0 || severities.minor > 0 || severities.info > 0) recEvent = 'COMMENT';

  const recommendation: ReviewRecommendation = {
    event: recEvent,
    severities,
    badReels,
    okReels,
    inlineCount: inline.length,
    customCount,
    coveragePct: Math.round((s.coverage?.reviewed ?? 0) * 100),
  };

  const totalItems = inline.length + folded.length;
  const leadByLang: Record<UiLang, Record<GitHubReviewEvent, string>> = {
    en: {
      APPROVE: `Looks great! I reviewed **${s.pr.title}** end-to-end and everything looks clean and ready to merge. 🚀`,
      COMMENT: `Thanks for the PR! Overall the changes look solid — I left **${totalItems} small note${totalItems === 1 ? '' : 's'}** inline for consideration (no blockers).`,
      REQUEST_CHANGES: polished
        ? `Thanks for the PR! Overall the retry helper and PR cache are clean and easy to follow, though I flagged **${totalItems} item${totalItems === 1 ? '' : 's'}** to tighten up before merge:`
        : `Thanks for putting this PR together! I went through the changes and flagged **${totalItems} item${totalItems === 1 ? '' : 's'}** to address before merge:`,
    },
    pl: {
      APPROVE: `Wygląda super! Przejrzałem **${s.pr.title}** od początku do końca — kod jest czysty i gotowy do merge'a. 🚀`,
      COMMENT: `Dzięki za PR! Całość wygląda solidnie — zostawiłem **${totalItems} ${totalItems === 1 ? 'drobną uwagę' : 'drobne uwagi'}** inline (bez blokerów).`,
      REQUEST_CHANGES: polished
        ? `Dzięki za PR! Helper retry i cache metadanych są bardzo czytelne, ale zaznaczyłem **${totalItems} rzeczy** do dopracowania przed mergem:`
        : `Dzięki za PR! Przejrzałem zmiany i zaznaczyłem **${totalItems} rzeczy** do poprawy przed mergem:`,
    },
    es: {
      APPROVE: `¡Se ve genial! Revisé **${s.pr.title}** de principio a fin y todo está limpio y listo para merge. 🚀`,
      COMMENT: `¡Gracias por el PR! En general los cambios se ven sólidos — dejé **${totalItems} nota${totalItems === 1 ? '' : 's'}** en línea (sin bloqueadores).`,
      REQUEST_CHANGES: polished
        ? `¡Gracias por el PR! El helper de reintentos y la caché están claros, pero marqué **${totalItems} puntos** para ajustar antes del merge:`
        : `¡Gracias por el PR! Revisé los cambios y marqué **${totalItems} puntos** para resolver antes del merge:`,
    },
  };

  const summaryLines = [leadByLang[lang][recEvent]];
  if (recEvent !== 'APPROVE' && highlights.length) {
    summaryLines.push('', ...highlights.slice(0, 6));
  }
  if (folded.length) {
    summaryLines.push('', '### Additional notes');
    for (const f of folded) summaryLines.push(`- **${f.file}**: ${f.body}`);
  }
  const quality = {
    overallScore: severities.blocker > 0 ? 64 : severities.major > 0 ? 79 : 92,
    overallGrade: (severities.blocker > 0 ? 'C' : severities.major > 0 ? 'B' : 'A') as 'A' | 'B' | 'C' | 'D' | 'F',
    categories: [
      { id: 'architecture' as const, label: 'Architecture', score: 92, grade: 'A' as const, note: 'Clean retry & cache separation' },
      { id: 'security' as const, label: 'Security', score: 94, grade: 'A' as const, note: 'No unsafe shell interpolation' },
      { id: 'accuracy' as const, label: 'Accuracy & Logic', score: severities.major > 0 ? 78 : 90, grade: (severities.major > 0 ? 'B' : 'A') as 'A' | 'B', note: 'Solid error matching & TTL logic' },
      { id: 'reliability' as const, label: 'Reliability', score: 74, grade: 'C' as const, note: 'Add backoff jitter & cache cap' },
      { id: 'style' as const, label: 'Style & Clarity', score: 95, grade: 'A' as const, note: 'Concise, readable TypeScript' },
    ],
    risks: [
      { level: 'med' as const, title: 'Fixed retry backoff without jitter', detail: 'Concurrent 503 retries wake in lockstep under rate limits.' },
      { level: 'low' as const, title: 'Unbounded in-memory PR metadata cache', detail: 'Consider capping Map size on long-running processes.' },
    ],
    reviewerTakeaways: [
      '✅ Approved design: GitHub CLI & Cache Layer',
      '🔥 Sabotage flag (major): Thundering Herd without jitter',
      ...highlights.slice(0, 3),
    ],
  };

  return { body: summaryLines.join('\n'), inline, folded, recommendation, quality };
}

const now = Date.now();
const ago = (mins: number) => new Date(now - mins * 60_000).toISOString();

const DEMO_MY_PRS: MyPrItem[] = [
  {
    id: 'demo-my-1',
    number: 1,
    title: 'Add retry with exponential backoff and 60s PR metadata cache',
    url: DEMO_PR_URL,
    repo: 'acme/dopamine-review',
    owner: 'acme',
    repoName: 'dopamine-review',
    isPrivate: false,
    state: 'OPEN',
    isDraft: false,
    boardStatus: 'ready_to_merge',
    reviewDecision: 'APPROVED',
    mergeable: 'MERGEABLE',
    mergeStateStatus: 'CLEAN',
    checks: { state: 'SUCCESS', passed: 6, failed: 0, pending: 0, total: 6 },
    reviewers: [
      { login: 'anna-k', state: 'APPROVED' },
      { login: 'marek-dev', state: 'APPROVED' },
    ],
    labels: [
      { name: 'reliability', color: '1f6feb' },
      { name: 'ready', color: '238636' },
    ],
    unresolvedThreads: 0,
    totalComments: 4,
    additions: 142,
    deletions: 28,
    changedFiles: 5,
    headRefName: 'feat/gh-retry-cache',
    baseRefName: 'main',
    createdAt: ago(1800),
    updatedAt: ago(18),
  },
  {
    id: 'demo-my-2',
    number: 418,
    title: 'Switch Stripe webhook handler to idempotent outbox queue',
    url: 'https://github.com/acme/payments-api/pull/418',
    repo: 'acme/payments-api',
    owner: 'acme',
    repoName: 'payments-api',
    isPrivate: true,
    state: 'OPEN',
    isDraft: false,
    boardStatus: 'changes_requested',
    reviewDecision: 'CHANGES_REQUESTED',
    mergeable: 'MERGEABLE',
    mergeStateStatus: 'BLOCKED',
    checks: { state: 'SUCCESS', passed: 12, failed: 0, pending: 0, total: 12 },
    reviewers: [
      { login: 'tomasz-sec', state: 'CHANGES_REQUESTED' },
      { login: 'payments-core', state: 'PENDING', isTeam: true },
    ],
    labels: [{ name: 'backend', color: '8250df' }],
    unresolvedThreads: 3,
    totalComments: 9,
    additions: 318,
    deletions: 94,
    changedFiles: 11,
    headRefName: 'feat/stripe-outbox',
    baseRefName: 'main',
    createdAt: ago(4300),
    updatedAt: ago(65),
  },
  {
    id: 'demo-my-3',
    number: 89,
    title: 'Fix race condition in checkout coupon recalculation',
    url: 'https://github.com/acme/web-checkout/pull/89',
    repo: 'acme/web-checkout',
    owner: 'acme',
    repoName: 'web-checkout',
    isPrivate: true,
    state: 'OPEN',
    isDraft: false,
    boardStatus: 'ci_failing',
    reviewDecision: 'REVIEW_REQUIRED',
    mergeable: 'MERGEABLE',
    mergeStateStatus: 'UNSTABLE',
    checks: { state: 'FAILURE', passed: 7, failed: 1, pending: 0, total: 8 },
    reviewers: [{ login: 'kasia-fe', state: 'PENDING' }],
    labels: [{ name: 'bug', color: 'cf222e' }],
    unresolvedThreads: 1,
    totalComments: 2,
    additions: 54,
    deletions: 19,
    changedFiles: 3,
    headRefName: 'fix/coupon-race',
    baseRefName: 'main',
    createdAt: ago(900),
    updatedAt: ago(42),
  },
  {
    id: 'demo-my-4',
    number: 204,
    title: 'Upgrade Vite 6 and migrate CSS token variables',
    url: 'https://github.com/acme/design-system/pull/204',
    repo: 'acme/design-system',
    owner: 'acme',
    repoName: 'design-system',
    isPrivate: false,
    state: 'OPEN',
    isDraft: false,
    boardStatus: 'conflicts',
    reviewDecision: 'APPROVED',
    mergeable: 'CONFLICTING',
    mergeStateStatus: 'DIRTY',
    checks: { state: 'SUCCESS', passed: 4, failed: 0, pending: 0, total: 4 },
    reviewers: [{ login: 'ola-ui', state: 'APPROVED' }],
    labels: [{ name: 'chore', color: '6e7781' }],
    unresolvedThreads: 0,
    totalComments: 3,
    additions: 210,
    deletions: 175,
    changedFiles: 14,
    headRefName: 'chore/vite-6-tokens',
    baseRefName: 'main',
    createdAt: ago(7200),
    updatedAt: ago(320),
  },
  {
    id: 'demo-my-5',
    number: 422,
    title: 'Add OpenTelemetry spans around refund processor',
    url: 'https://github.com/acme/payments-api/pull/422',
    repo: 'acme/payments-api',
    owner: 'acme',
    repoName: 'payments-api',
    isPrivate: true,
    state: 'OPEN',
    isDraft: false,
    boardStatus: 'ci_running',
    reviewDecision: 'REVIEW_REQUIRED',
    mergeable: 'MERGEABLE',
    mergeStateStatus: 'BLOCKED',
    checks: { state: 'PENDING', passed: 5, failed: 0, pending: 3, total: 8 },
    reviewers: [{ login: 'piotr-sre', state: 'PENDING' }],
    labels: [{ name: 'observability', color: '0969da' }],
    unresolvedThreads: 0,
    totalComments: 1,
    additions: 88,
    deletions: 7,
    changedFiles: 4,
    headRefName: 'feat/otel-refunds',
    baseRefName: 'main',
    createdAt: ago(140),
    updatedAt: ago(4),
  },
  {
    id: 'demo-my-6',
    number: 91,
    title: 'WIP: Apple Pay express sheet on mobile cart',
    url: 'https://github.com/acme/web-checkout/pull/91',
    repo: 'acme/web-checkout',
    owner: 'acme',
    repoName: 'web-checkout',
    isPrivate: true,
    state: 'OPEN',
    isDraft: true,
    boardStatus: 'draft',
    reviewDecision: 'NONE',
    mergeable: 'MERGEABLE',
    mergeStateStatus: 'DRAFT',
    checks: { state: 'NONE', passed: 0, failed: 0, pending: 0, total: 0 },
    reviewers: [],
    labels: [{ name: 'wip', color: '9a6700' }],
    unresolvedThreads: 0,
    totalComments: 0,
    additions: 164,
    deletions: 12,
    changedFiles: 6,
    headRefName: 'feat/apple-pay-express',
    baseRefName: 'main',
    createdAt: ago(600),
    updatedAt: ago(190),
  },
  {
    id: 'demo-my-7',
    number: 409,
    title: 'Rotate webhook signing secrets with zero-downtime dual verify',
    url: 'https://github.com/acme/payments-api/pull/409',
    repo: 'acme/payments-api',
    owner: 'acme',
    repoName: 'payments-api',
    isPrivate: true,
    state: 'MERGED',
    isDraft: false,
    boardStatus: 'merged',
    reviewDecision: 'APPROVED',
    mergeable: 'UNKNOWN',
    mergeStateStatus: 'UNKNOWN',
    checks: { state: 'SUCCESS', passed: 12, failed: 0, pending: 0, total: 12 },
    reviewers: [{ login: 'tomasz-sec', state: 'APPROVED' }],
    labels: [{ name: 'security', color: 'bf3989' }],
    unresolvedThreads: 0,
    totalComments: 6,
    additions: 196,
    deletions: 41,
    changedFiles: 7,
    headRefName: 'feat/dual-webhook-secret',
    baseRefName: 'main',
    createdAt: ago(10080),
    updatedAt: ago(2880),
    mergedAt: ago(2880),
  },
  {
    id: 'demo-my-8',
    number: 77,
    title: 'Experiment: custom virtualized dropdown menu',
    url: 'https://github.com/acme/design-system/pull/77',
    repo: 'acme/design-system',
    owner: 'acme',
    repoName: 'design-system',
    isPrivate: false,
    state: 'CLOSED',
    isDraft: false,
    boardStatus: 'closed',
    reviewDecision: 'NONE',
    mergeable: 'UNKNOWN',
    mergeStateStatus: 'UNKNOWN',
    checks: { state: 'NONE', passed: 0, failed: 0, pending: 0, total: 0 },
    reviewers: [{ login: 'ola-ui', state: 'COMMENTED' }],
    labels: [{ name: 'spike', color: '6e7781' }],
    unresolvedThreads: 0,
    totalComments: 5,
    additions: 412,
    deletions: 0,
    changedFiles: 8,
    headRefName: 'spike/virtual-menu',
    baseRefName: 'main',
    createdAt: ago(21000),
    updatedAt: ago(14400),
  },
];

const DEMO_MY_TEAMS: GitHubTeamInfo[] = [
  { combinedSlug: 'acme/frontend-core', org: 'acme', slug: 'frontend-core', name: 'Frontend Core' },
  { combinedSlug: 'acme/payments-core', org: 'acme', slug: 'payments-core', name: 'Payments Core' },
  { combinedSlug: 'acme/engineering', org: 'acme', slug: 'engineering', name: 'All Engineering' },
];

const DEMO_REVIEW_PRS: ReviewPrItem[] = [
  {
    id: 'demo-rev-1',
    number: 1,
    title: 'Add retry with exponential backoff and 60s PR metadata cache',
    url: DEMO_PR_URL,
    repo: 'acme/dopamine-review',
    owner: 'acme',
    repoName: 'dopamine-review',
    isPrivate: false,
    author: { login: 'anna-k' },
    headSha: 'abc1234',
    state: 'OPEN',
    isDraft: false,
    boardStatus: 'awaiting_review',
    radarStatus: 're_review_needed',
    radarReason: { kind: 'new_commits', count: 3 },
    needsMyAttention: true,
    isDirectlyRequested: true,
    requestedTeams: [],
    matchedTeams: [],
    myLastReviewState: 'CHANGES_REQUESTED',
    myLastReviewAt: ago(260),
    commitsSinceMyReview: 3,
    myUnresolvedThreads: 1,
    threadsAwaitingMyReply: 1,
    reviewDecision: 'CHANGES_REQUESTED',
    mergeable: 'MERGEABLE',
    mergeStateStatus: 'BLOCKED',
    checks: { state: 'SUCCESS', passed: 6, failed: 0, pending: 0, total: 6 },
    reviewers: [{ login: 'demo-author', state: 'PENDING' }],
    labels: [
      { name: 'reliability', color: '1f6feb' },
      { name: 'backend', color: '8250df' },
    ],
    unresolvedThreads: 1,
    totalComments: 6,
    additions: 142,
    deletions: 28,
    changedFiles: 5,
    headRefName: 'feat/gh-retry-cache',
    baseRefName: 'main',
    createdAt: ago(1600),
    updatedAt: ago(12),
  },
  {
    id: 'demo-rev-2',
    number: 512,
    title: 'Migrate billing invoices to streaming PDF worker',
    url: 'https://github.com/acme/payments-api/pull/512',
    repo: 'acme/payments-api',
    owner: 'acme',
    repoName: 'payments-api',
    isPrivate: true,
    author: { login: 'marek-dev' },
    headSha: 'def5678',
    state: 'OPEN',
    isDraft: false,
    boardStatus: 'awaiting_review',
    radarStatus: 'review_requested',
    radarReason: { kind: 'direct_request' },
    needsMyAttention: true,
    isDirectlyRequested: true,
    requestedTeams: [],
    matchedTeams: [],
    myLastReviewState: 'NONE',
    commitsSinceMyReview: 0,
    myUnresolvedThreads: 0,
    threadsAwaitingMyReply: 0,
    reviewDecision: 'REVIEW_REQUIRED',
    mergeable: 'MERGEABLE',
    mergeStateStatus: 'BLOCKED',
    checks: { state: 'SUCCESS', passed: 10, failed: 0, pending: 0, total: 10 },
    reviewers: [{ login: 'demo-author', state: 'PENDING' }],
    labels: [{ name: 'perf', color: 'fbca04' }],
    unresolvedThreads: 0,
    totalComments: 2,
    additions: 284,
    deletions: 61,
    changedFiles: 9,
    headRefName: 'feat/streaming-pdf',
    baseRefName: 'main',
    createdAt: ago(380),
    updatedAt: ago(35),
  },
  {
    id: 'demo-rev-3',
    number: 134,
    title: 'Deduplicate keyboard shortcut handlers across modals',
    url: 'https://github.com/acme/web-checkout/pull/134',
    repo: 'acme/web-checkout',
    owner: 'acme',
    repoName: 'web-checkout',
    isPrivate: true,
    author: { login: 'kasia-fe' },
    headSha: '789abcd',
    state: 'OPEN',
    isDraft: false,
    boardStatus: 'awaiting_review',
    radarStatus: 'reply_needed',
    radarReason: { kind: 'author_replied', count: 2 },
    needsMyAttention: true,
    isDirectlyRequested: false,
    requestedTeams: [],
    matchedTeams: [],
    myLastReviewState: 'COMMENTED',
    myLastReviewAt: ago(420),
    commitsSinceMyReview: 0,
    myUnresolvedThreads: 2,
    threadsAwaitingMyReply: 2,
    reviewDecision: 'REVIEW_REQUIRED',
    mergeable: 'MERGEABLE',
    mergeStateStatus: 'BLOCKED',
    checks: { state: 'SUCCESS', passed: 5, failed: 0, pending: 0, total: 5 },
    reviewers: [{ login: 'demo-author', state: 'COMMENTED' }],
    labels: [{ name: 'ux', color: '0e8a16' }],
    unresolvedThreads: 2,
    totalComments: 7,
    additions: 96,
    deletions: 44,
    changedFiles: 4,
    headRefName: 'refactor/shortcuts',
    baseRefName: 'main',
    createdAt: ago(1200),
    updatedAt: ago(25),
  },
  {
    id: 'demo-rev-4',
    number: 221,
    title: 'Expose dark-mode surface tokens for mobile cards',
    url: 'https://github.com/acme/design-system/pull/221',
    repo: 'acme/design-system',
    owner: 'acme',
    repoName: 'design-system',
    isPrivate: false,
    author: { login: 'ola-ui' },
    headSha: '456ef01',
    state: 'OPEN',
    isDraft: false,
    boardStatus: 'ci_running',
    radarStatus: 'team_review',
    radarReason: { kind: 'team_request', teamName: 'acme/frontend-core' },
    needsMyAttention: false,
    isDirectlyRequested: false,
    requestedTeams: ['acme/frontend-core'],
    matchedTeams: ['acme/frontend-core'],
    myLastReviewState: 'NONE',
    commitsSinceMyReview: 0,
    myUnresolvedThreads: 0,
    threadsAwaitingMyReply: 0,
    reviewDecision: 'REVIEW_REQUIRED',
    mergeable: 'MERGEABLE',
    mergeStateStatus: 'BLOCKED',
    checks: { state: 'PENDING', passed: 3, failed: 0, pending: 1, total: 4 },
    reviewers: [{ login: 'frontend-core', state: 'PENDING', isTeam: true }],
    labels: [{ name: 'tokens', color: '5319e7' }],
    unresolvedThreads: 0,
    totalComments: 1,
    additions: 62,
    deletions: 18,
    changedFiles: 3,
    headRefName: 'feat/surface-tokens',
    baseRefName: 'main',
    createdAt: ago(210),
    updatedAt: ago(19),
  },
  {
    id: 'demo-rev-5',
    number: 499,
    title: 'Add rate-limit circuit breaker to external tax API',
    url: 'https://github.com/acme/payments-api/pull/499',
    repo: 'acme/payments-api',
    owner: 'acme',
    repoName: 'payments-api',
    isPrivate: true,
    author: { login: 'piotr-sre' },
    headSha: 'fed3210',
    state: 'OPEN',
    isDraft: false,
    boardStatus: 'changes_requested',
    radarStatus: 'waiting_author',
    radarReason: { kind: 'waiting_changes' },
    needsMyAttention: false,
    isDirectlyRequested: false,
    requestedTeams: [],
    matchedTeams: [],
    myLastReviewState: 'CHANGES_REQUESTED',
    myLastReviewAt: ago(960),
    commitsSinceMyReview: 0,
    myUnresolvedThreads: 2,
    threadsAwaitingMyReply: 0,
    reviewDecision: 'CHANGES_REQUESTED',
    mergeable: 'MERGEABLE',
    mergeStateStatus: 'BLOCKED',
    checks: { state: 'FAILURE', passed: 9, failed: 1, pending: 0, total: 10 },
    reviewers: [{ login: 'demo-author', state: 'CHANGES_REQUESTED' }],
    labels: [{ name: 'reliability', color: '1f6feb' }],
    unresolvedThreads: 2,
    totalComments: 5,
    additions: 175,
    deletions: 32,
    changedFiles: 6,
    headRefName: 'feat/tax-circuit-breaker',
    baseRefName: 'main',
    createdAt: ago(2400),
    updatedAt: ago(950),
  },
  {
    id: 'demo-rev-6',
    number: 118,
    title: 'Optimize cart bundle tree-shaking for Lucide icons',
    url: 'https://github.com/acme/web-checkout/pull/118',
    repo: 'acme/web-checkout',
    owner: 'acme',
    repoName: 'web-checkout',
    isPrivate: true,
    author: { login: 'kasia-fe' },
    headSha: '998877a',
    state: 'OPEN',
    isDraft: false,
    boardStatus: 'ready_to_merge',
    radarStatus: 'done',
    radarReason: { kind: 'approved_by_you' },
    needsMyAttention: false,
    isDirectlyRequested: false,
    requestedTeams: [],
    matchedTeams: [],
    myLastReviewState: 'APPROVED',
    myLastReviewAt: ago(180),
    commitsSinceMyReview: 0,
    myUnresolvedThreads: 0,
    threadsAwaitingMyReply: 0,
    reviewDecision: 'APPROVED',
    mergeable: 'MERGEABLE',
    mergeStateStatus: 'CLEAN',
    checks: { state: 'SUCCESS', passed: 5, failed: 0, pending: 0, total: 5 },
    reviewers: [{ login: 'demo-author', state: 'APPROVED' }],
    labels: [{ name: 'perf', color: 'fbca04' }],
    unresolvedThreads: 0,
    totalComments: 3,
    additions: 24,
    deletions: 81,
    changedFiles: 2,
    headRefName: 'perf/lucide-tree-shake',
    baseRefName: 'main',
    createdAt: ago(800),
    updatedAt: ago(170),
  },
];

const demoAirflowListeners = new Set<(msg: { type: 'state'; snapshot: AirflowSnapshot } | { type: 'events'; events: AirflowEvent[] }) => void>();
let demoWatchedPrs: WatchedPrItem[] = [];
let demoCustomIntroSoundDataUrl: string | undefined;

export function getDemoCustomIntroSoundUrl(): string | undefined {
  return demoCustomIntroSoundDataUrl;
}
let demoAirflowState: AirflowSnapshot = {
  config: {
    enabled: false,
    voiceMode: 'browser',
    lang: 'en',
    introSound: 'airport',
    meetingPolicy: 'chime_only',
    meetingManualActive: false,
    selectedTeams: [],
    jobs: {
      'my-prs-watch': { id: 'my-prs-watch', enabled: true, intervalSec: 120, useAi: false, voiceEnabled: true },
      'review-radar-watch': { id: 'review-radar-watch', enabled: true, intervalSec: 120, useAi: false, voiceEnabled: true },
    },
    aiSummary: {
      enabled: false,
      provider: 'claude',
      model: '',
      preset: 'voice_brief',
      customPrompt: '',
    },
    prStatusOptions: {
      focus: 'auto',
      includeComments: true,
      includeChecks: true,
      includeCommits: true,
      speakResult: true,
      customPrompt: '',
    },
    customAiTasks: [],
  },
  platform: 'web-demo',
  macosSpeechAvailable: false,
  systemVoices: [
    { name: 'Samantha', locale: 'en_US', sample: 'Hello! My name is Samantha.' },
    { name: 'Zosia', locale: 'pl_PL', sample: 'Witaj, nazywam się Zosia.' },
    { name: 'Monica', locale: 'es_ES', sample: 'Hola, me llamo Mónica.' },
  ],
  meetingStatus: {
    inMeeting: false,
    manual: false,
    detected: false,
    supported: false,
    signals: [],
    checkedAt: new Date().toISOString(),
  },
  jobs: [
    {
      id: 'my-prs-watch',
      enabled: true,
      intervalSec: 120,
      useAi: false,
      voiceEnabled: true,
      status: 'idle',
      hasBaseline: true,
      trackedCount: 6,
      runsCount: 0,
    },
    {
      id: 'review-radar-watch',
      enabled: true,
      intervalSec: 120,
      useAi: false,
      voiceEnabled: true,
      status: 'idle',
      hasBaseline: true,
      trackedCount: 4,
      runsCount: 0,
    },
  ],
  customAiTasks: [],
  events: [],
};

function emitDemoAirflow(msg: { type: 'state'; snapshot: AirflowSnapshot } | { type: 'events'; events: AirflowEvent[] }) {
  demoAirflowListeners.forEach((fn) => fn(clone(msg)));
}

export function subscribeDemoAirflow(
  onMsg: (msg: { type: 'state'; snapshot: AirflowSnapshot } | { type: 'events'; events: AirflowEvent[] }) => void,
): () => void {
  demoAirflowListeners.add(onMsg);
  onMsg({ type: 'state', snapshot: clone(demoAirflowState) });
  return () => {
    demoAirflowListeners.delete(onMsg);
  };
}

export const demoApi = {
  health: async () => ({ ok: true, engine: 'claude-cli' as const }),
  providers: async () => clone(DEMO_PROVIDERS),
  version: async (refresh = false): Promise<AppVersionInfo> => {
    const localVersion = DEMO_CHANGELOG?.latest ?? '0.4.0';
    const localEntries = DEMO_CHANGELOG ? entriesFromCurrentVersion(DEMO_CHANGELOG.entries, localVersion) : [];
    let remoteFile = DEMO_CHANGELOG;
    if (refresh || typeof fetch === 'function') {
      try {
        const res = await fetch('https://raw.githubusercontent.com/jkpawlowski96/dopamine-coding/main/changelog.json', {
          signal: AbortSignal.timeout(3_500),
        });
        if (res.ok) {
          const parsed = parseChangelogFile(await res.json());
          if (parsed) remoteFile = parsed;
        }
      } catch {
        /* offline / demo sandbox — używamy wbudowanego changelogu */
      }
    }
    const remoteVersion = remoteFile?.latest ?? localVersion;
    const remoteEntries = remoteFile?.entries ?? localEntries;
    const newer = newerEntriesThan(remoteEntries, localVersion);
    return {
      version: localVersion,
      remoteVersion,
      changelogBehindCount: newer.length,
      branch: 'demo',
      currentSha: null,
      currentShortSha: 'demo',
      currentDate: localEntries[0]?.date ?? null,
      currentSubject: 'Interactive static demo',
      upstream: null,
      remoteSha: null,
      remoteShortSha: null,
      remoteDate: remoteEntries[0]?.date ?? null,
      remoteSubject: remoteEntries[0]?.title.en ?? null,
      commitsBehind: 0,
      commitsAhead: 0,
      dirty: false,
      updateAvailable: compareSemver(remoteVersion, localVersion) > 0,
      canUpdate: false,
      blockedReason: 'demo',
      repoUrl: 'https://github.com/jkpawlowski96/dopamine-coding',
      managedService: null,
      localChangelog: localEntries,
      remoteChangelog: remoteEntries,
      checkedAt: new Date().toISOString(),
    };
  },
  updateStatus: async (): Promise<AppUpdateStatus> => ({ state: 'idle' }),
  startUpdate: async (): Promise<AppUpdateStatus> => ({ state: 'idle' }),
  airflow: async (): Promise<AirflowSnapshot> => clone(demoAirflowState),
  airflowPatch: async (patch: AirflowPatchRequest): Promise<AirflowSnapshot> => {
    if (typeof patch.enabled === 'boolean') demoAirflowState.config.enabled = patch.enabled;
    if (patch.voiceMode) demoAirflowState.config.voiceMode = patch.voiceMode === 'macos' ? 'browser' : patch.voiceMode;
    if (patch.lang) demoAirflowState.config.lang = patch.lang;
    if (typeof patch.voice === 'string') demoAirflowState.config.voice = patch.voice.trim() || undefined;
    if (patch.introSound) demoAirflowState.config.introSound = patch.introSound;
    if (patch.meetingPolicy) demoAirflowState.config.meetingPolicy = patch.meetingPolicy;
    if (typeof patch.meetingManualActive === 'boolean') {
      demoAirflowState.config.meetingManualActive = patch.meetingManualActive;
      demoAirflowState.meetingStatus = {
        inMeeting: patch.meetingManualActive,
        manual: patch.meetingManualActive,
        detected: false,
        supported: false,
        signals: patch.meetingManualActive ? [{ source: 'manual', label: 'Manual' }] : [],
        checkedAt: new Date().toISOString(),
      };
    }
    if (patch.selectedTeams) demoAirflowState.config.selectedTeams = [...patch.selectedTeams];
    if (patch.jobs) {
      for (const j of demoAirflowState.jobs) {
        const jp = patch.jobs[j.id];
        if (!jp) continue;
        if (typeof jp.enabled === 'boolean') {
          j.enabled = jp.enabled;
          demoAirflowState.config.jobs[j.id].enabled = jp.enabled;
        }
        if (typeof jp.intervalSec === 'number') {
          j.intervalSec = jp.intervalSec;
          demoAirflowState.config.jobs[j.id].intervalSec = jp.intervalSec;
        }
        if (typeof jp.useAi === 'boolean') {
          j.useAi = jp.useAi;
          demoAirflowState.config.jobs[j.id].useAi = jp.useAi;
        }
        if (typeof jp.voiceEnabled === 'boolean') {
          j.voiceEnabled = jp.voiceEnabled;
          demoAirflowState.config.jobs[j.id].voiceEnabled = jp.voiceEnabled;
        }
        if (typeof jp.aiPrompt === 'string') {
          j.aiPrompt = jp.aiPrompt;
          demoAirflowState.config.jobs[j.id].aiPrompt = jp.aiPrompt;
        }
      }
      demoAirflowState.config.aiSummary.enabled = demoAirflowState.jobs.some((j) => j.useAi);
    }
    if (patch.aiSummary) {
      demoAirflowState.config.aiSummary = {
        ...demoAirflowState.config.aiSummary,
        ...patch.aiSummary,
      };
    }
    if (patch.prStatusOptions) {
      demoAirflowState.config.prStatusOptions = {
        ...demoAirflowState.config.prStatusOptions,
        ...patch.prStatusOptions,
      };
    }
    emitDemoAirflow({ type: 'state', snapshot: demoAirflowState });
    return clone(demoAirflowState);
  },
  airflowRunJob: async (jobId: AirflowJobId): Promise<AirflowSnapshot> => {
    const job = demoAirflowState.jobs.find((j) => j.id === jobId);
    const lang = demoAirflowState.config.lang;
    if (job) {
      job.status = 'ok';
      job.runsCount += 1;
      job.lastRunAt = new Date().toISOString();
      job.lastDurationMs = 140;
    }
    const voiceOn = job?.voiceEnabled !== false;
    const aiOn = Boolean(job?.useAi);
    const ev: AirflowEvent =
      jobId === 'my-prs-watch'
        ? {
            id: `demo-af-${Date.now()}`,
            jobId,
            kind: aiOn ? 'ai_summary' : 'pr_comment',
            severity: 'info',
            repo: 'acme/payments-api',
            prNumber: 418,
            prTitle: 'Switch Stripe webhook handler to idempotent outbox queue',
            prUrl: 'https://github.com/acme/payments-api/pull/418',
            title: aiOn
              ? lang === 'pl'
                ? '🤖 AI: Nowy komentarz w payments-api#418 — sprawdź obsługę retry'
                : '🤖 AI: New comment on payments-api#418 — check retry handling'
              : lang === 'pl'
                ? '💬 Nowy komentarz w payments-api#418'
                : '💬 New comment on payments-api#418',
            spokenText:
              lang === 'pl'
                ? aiOn
                  ? 'Podsumowanie AI: nowy komentarz w payments api numer 418 wymaga Twojej odpowiedzi.'
                  : 'Ktoś dodał nowy komentarz w Twoim pull request numer 418 w payments api.'
                : aiOn
                  ? 'AI briefing: a new comment on payments api 418 needs your reply.'
                  : 'Someone left a new comment on your pull request 418 in payments api.',
            detail: aiOn
              ? `Style: ${demoAirflowState.config.aiSummary.preset}${job?.aiPrompt ? `\nTask prompt: ${job.aiPrompt}` : ''}`
              : undefined,
            aiProvider: aiOn ? demoAirflowState.config.aiSummary.provider : undefined,
            aiModel: aiOn ? demoAirflowState.config.aiSummary.model || undefined : undefined,
            autoSpeak: voiceOn,
            createdAt: new Date().toISOString(),
          }
        : {
            id: `demo-af-${Date.now()}`,
            jobId,
            kind: aiOn ? 'ai_summary' : 'review_rereview',
            severity: 'warn',
            repo: 'acme/dopamine-review',
            prNumber: 1,
            prTitle: 'Add retry with exponential backoff and 60s PR metadata cache',
            prUrl: DEMO_PR_URL,
            title: aiOn
              ? lang === 'pl'
                ? '🤖 AI: Pilny re-review w dopamine-review#1'
                : '🤖 AI: Urgent re-review on dopamine-review#1'
              : lang === 'pl'
                ? '🔥 Potrzebny re-review w dopamine-review#1'
                : '🔥 Re-review needed on dopamine-review#1',
            spokenText:
              lang === 'pl'
                ? aiOn
                  ? 'Podsumowanie AI: autor dorzucił poprawki w dopamine review numer 1, warto zrobić szybki re-review.'
                  : 'Potrzebny Twój re-review w pull request numer 1 w dopamine review.'
                : aiOn
                  ? 'AI briefing: the author pushed fixes to dopamine review 1, ready for quick re-review.'
                  : 'Re-review needed on pull request 1 in dopamine review.',
            detail: aiOn
              ? `Style: ${demoAirflowState.config.aiSummary.preset}${job?.aiPrompt ? `\nTask prompt: ${job.aiPrompt}` : ''}`
              : undefined,
            aiProvider: aiOn ? demoAirflowState.config.aiSummary.provider : undefined,
            aiModel: aiOn ? demoAirflowState.config.aiSummary.model || undefined : undefined,
            autoSpeak: voiceOn,
            createdAt: new Date().toISOString(),
          };
    demoAirflowState.events = [ev, ...demoAirflowState.events].slice(0, 30);
    emitDemoAirflow({ type: 'events', events: [ev] });
    emitDemoAirflow({ type: 'state', snapshot: demoAirflowState });
    return clone(demoAirflowState);
  },
  airflowPrStatus: async (payload: AirflowPrStatusRequest): Promise<AirflowPrStatusResponse> => {
    const lang = demoAirflowState.config.lang;
    const cfg = demoAirflowState.config.aiSummary;
    const opts = { ...demoAirflowState.config.prStatusOptions, ...(payload.options ?? {}) };
    const m = payload.prUrl.trim().match(/github\.com\/([^/\s]+)\/([^/\s]+)\/pull\/(\d+)/i);
    if (!m) throw new Error('Invalid GitHub PR URL');
    const repo = `${m[1]}/${m[2]}`;
    const num = Number(m[3]);
    const foundMy = DEMO_MY_PRS.find((p) => p.url.toLowerCase() === payload.prUrl.trim().toLowerCase());
    const foundRev = DEMO_REVIEW_PRS.find((p) => p.url.toLowerCase() === payload.prUrl.trim().toLowerCase());
    const title = foundMy?.title ?? foundRev?.title ?? `Pull request in ${m[2]}`;
    const viewerRole = foundMy ? ('author' as const) : foundRev ? ('reviewer' as const) : ('observer' as const);
    const unresolvedThreads = foundMy?.unresolvedThreads ?? foundRev?.myUnresolvedThreads ?? 1;
    const failedChecks = foundMy?.checks.state === 'FAILURE' ? ['unit-tests'] : [];
    const actionRequired = Boolean(foundRev?.needsMyAttention || failedChecks.length > 0 || unresolvedThreads > 0);
    const shouldSpeak = opts.speakResult && demoAirflowState.config.voiceMode !== 'silent';

    const ev: AirflowEvent = {
      id: `demo-pr-st-${Date.now()}`,
      jobId: viewerRole === 'author' ? 'my-prs-watch' : 'review-radar-watch',
      kind: 'ai_summary',
      severity: failedChecks.length > 0 ? 'bad' : actionRequired ? 'warn' : 'ok',
      repo,
      prNumber: num,
      prTitle: title,
      prUrl: payload.prUrl.trim(),
      title:
        lang === 'pl'
          ? `🤖 Status PR: ${title}`
          : lang === 'es'
            ? `🤖 Estado PR: ${title}`
            : `🤖 PR Status: ${title}`,
      spokenText:
        lang === 'pl'
          ? actionRequired
            ? `W pull requeście ${title} w ${m[2].replace(/[-_]+/g, ' ')} potrzebna jest Twoja akcja. Sprawdź otwarte komentarze lub testy.`
            : `Pull request ${title} w ${m[2].replace(/[-_]+/g, ' ')} wygląda dobrze, nie musisz teraz nic robić.`
          : actionRequired
            ? `Action needed on ${title} in ${m[2].replace(/[-_]+/g, ' ')}. Check the open feedback or failing checks.`
            : `${title} in ${m[2].replace(/[-_]+/g, ' ')} looks good, no action needed from you right now.`,
      detail:
        lang === 'pl'
          ? `• Rola: ${viewerRole}\n• Tryb: ${opts.focus}\n• Otwarte wątki: ${unresolvedThreads}\n• Akcja wymagana: ${actionRequired ? 'Tak' : 'Nie'}${opts.customPrompt ? `\n• Własny prompt: ${opts.customPrompt}` : ''}`
          : `• Role: ${viewerRole}\n• Focus: ${opts.focus}\n• Unresolved threads: ${unresolvedThreads}\n• Action required: ${actionRequired ? 'Yes' : 'No'}${opts.customPrompt ? `\n• Custom prompt: ${opts.customPrompt}` : ''}`,
      aiProvider: cfg.provider,
      aiModel: cfg.model || undefined,
      autoSpeak: shouldSpeak,
      createdAt: new Date().toISOString(),
    };
    demoAirflowState.events = [ev, ...demoAirflowState.events].slice(0, 30);
    emitDemoAirflow({ type: 'events', events: [ev] });
    emitDemoAirflow({ type: 'state', snapshot: demoAirflowState });
    return {
      event: clone(ev),
      pr: {
        repo,
        number: num,
        title,
        url: payload.prUrl.trim(),
        author: foundRev?.author.login ?? 'demo-author',
        viewerRole,
        state: 'OPEN',
        isDraft: false,
        mergeable: foundMy?.mergeable ?? 'MERGEABLE',
        reviewDecision: foundMy?.reviewDecision ?? 'REVIEW_REQUIRED',
        unresolvedThreads,
        failedChecks,
        pendingChecks: 0,
      },
      actionRequired,
      durationMs: 520,
      fetchedAt: new Date().toISOString(),
    };
  },
  airflowRunBriefing: async (payload: AirflowBriefingRequest = {}): Promise<AirflowBriefingResponse> => {
    const cfg = demoAirflowState.config.aiSummary;
    const lang = demoAirflowState.config.lang;
    const scope = payload.scope ?? 'all';
    const myOpen = DEMO_MY_PRS.filter((p) => p.state === 'OPEN' && !p.isDraft && p.boardStatus !== 'draft');
    const myDrafts = DEMO_MY_PRS.filter((p) => p.state === 'OPEN' && (p.isDraft || p.boardStatus === 'draft')).length;
    const revOpen = DEMO_REVIEW_PRS.filter((p) => p.state === 'OPEN');
    const stats = {
      myOpenPrs: scope === 'to_review' ? 0 : myOpen.length,
      myReadyToMerge: scope === 'to_review' ? 0 : myOpen.filter((p) => p.boardStatus === 'ready_to_merge').length,
      myBlockers:
        scope === 'to_review'
          ? 0
          : myOpen.filter(
              (p) => p.boardStatus === 'conflicts' || p.boardStatus === 'ci_failing' || p.boardStatus === 'changes_requested',
            ).length,
      myDrafts: scope === 'to_review' ? 0 : myDrafts,
      reviewTotal: scope === 'my_prs' ? 0 : revOpen.length,
      reviewUrgent: scope === 'my_prs' ? 0 : revOpen.filter((p) => p.needsMyAttention).length,
      reviewReReviews: scope === 'my_prs' ? 0 : revOpen.filter((p) => p.radarStatus === 're_review_needed').length,
      reviewReplies: scope === 'my_prs' ? 0 : revOpen.filter((p) => p.radarStatus === 'reply_needed').length,
    };
    const ev: AirflowEvent = {
      id: `demo-brief-${Date.now()}`,
      jobId: scope === 'to_review' ? 'review-radar-watch' : 'my-prs-watch',
      kind: 'ai_summary',
      severity: stats.myBlockers > 0 || stats.reviewUrgent > 0 ? 'warn' : 'ok',
      repo: 'github.briefing',
      title:
        lang === 'pl'
          ? `🎙️ Zbiorczy status PR: ${stats.myReadyToMerge} gotowe, ${stats.myBlockers} blokery, ${stats.reviewUrgent} do review`
          : lang === 'es'
            ? `🎙️ Resumen de PRs: ${stats.myReadyToMerge} listos, ${stats.myBlockers} bloqueos, ${stats.reviewUrgent} para revisar`
            : `🎙️ PR Status Briefing: ${stats.myReadyToMerge} ready, ${stats.myBlockers} blockers, ${stats.reviewUrgent} to review`,
      spokenText:
        lang === 'pl'
          ? `Zbiorczy status z GitHuba. Masz ${stats.myOpenPrs} otwartych pull requestów, w tym ${stats.myReadyToMerge} gotowe do merge i ${stats.myBlockers} z blokerami. Na Twoje review czekają ${stats.reviewUrgent} pilne pull requesty.`
          : lang === 'es'
            ? `Resumen de GitHub. Tienes ${stats.myOpenPrs} pull requests abiertos, ${stats.myReadyToMerge} listos para merge y ${stats.myBlockers} con bloqueos. Hay ${stats.reviewUrgent} revisiones urgentes esperando.`
            : `GitHub status briefing. You have ${stats.myOpenPrs} open pull requests, with ${stats.myReadyToMerge} ready to merge and ${stats.myBlockers} blockers. There are ${stats.reviewUrgent} urgent pull requests waiting for your review.`,
      detail:
        lang === 'pl'
          ? `• Moje otwarte PR (bez draftów): ${stats.myOpenPrs} (${stats.myReadyToMerge} gotowe, ${stats.myBlockers} blokery)\n• Review Radar: ${stats.reviewUrgent} pilnych (${stats.reviewReReviews} re-review, ${stats.reviewReplies} odpowiedzi)\n• Styl: ${cfg.preset}${payload.extraPrompt ? `\n• Dodatkowe polecenie: ${payload.extraPrompt}` : ''}`
          : `• My Open PRs (no drafts): ${stats.myOpenPrs} (${stats.myReadyToMerge} ready, ${stats.myBlockers} blockers)\n• Review Radar: ${stats.reviewUrgent} urgent (${stats.reviewReReviews} re-reviews, ${stats.reviewReplies} replies)\n• Style: ${cfg.preset}${payload.extraPrompt ? `\n• Focus: ${payload.extraPrompt}` : ''}`,
      aiProvider: cfg.provider,
      aiModel: cfg.model || undefined,
      autoSpeak: demoAirflowState.config.voiceMode !== 'silent',
      createdAt: new Date().toISOString(),
    };
    demoAirflowState.events = [ev, ...demoAirflowState.events].slice(0, 30);
    emitDemoAirflow({ type: 'events', events: [ev] });
    emitDemoAirflow({ type: 'state', snapshot: demoAirflowState });
    return { event: clone(ev), stats, durationMs: 640, fetchedAt: new Date().toISOString() };
  },
  airflowTestAiSummary: async (): Promise<AirflowEvent> => {
    const cfg = demoAirflowState.config.aiSummary;
    const lang = demoAirflowState.config.lang;
    const ev: AirflowEvent = {
      id: `demo-ai-sum-${Date.now()}`,
      jobId: 'my-prs-watch',
      kind: 'ai_summary',
      severity: 'ok',
      repo: 'acme/payments-api',
      title:
        lang === 'pl'
          ? `🤖 AI Summary (${cfg.provider}${cfg.model ? ` · ${cfg.model}` : ''}): 1 PR gotowy, 1 re-review`
          : `🤖 AI Summary (${cfg.provider}${cfg.model ? ` · ${cfg.model}` : ''}): 1 ready, 1 re-review`,
      spokenText:
        lang === 'pl'
          ? 'Podsumowanie AI: pull request 418 jest gotowy do merge, a w dopamine review czeka Twój re-review.'
          : 'AI summary: pull request 418 is ready to merge, and dopamine review is waiting for your re-review.',
      detail:
        lang === 'pl'
          ? `Preset: ${cfg.preset}${cfg.customPrompt ? `\nWłasny prompt: ${cfg.customPrompt}` : ''}\n• payments-api#418 — zielone CI, gotowy do merge.\n• dopamine-review#1 — nowe commity, potrzebny re-review.`
          : `Preset: ${cfg.preset}${cfg.customPrompt ? `\nCustom prompt: ${cfg.customPrompt}` : ''}\n• payments-api#418 — CI green, ready to merge.\n• dopamine-review#1 — new commits pushed, re-review needed.`,
      aiProvider: cfg.provider,
      aiModel: cfg.model || undefined,
      autoSpeak: true,
      createdAt: new Date().toISOString(),
    };
    demoAirflowState.events = [ev, ...demoAirflowState.events].slice(0, 30);
    emitDemoAirflow({ type: 'events', events: [ev] });
    emitDemoAirflow({ type: 'state', snapshot: demoAirflowState });
    return clone(ev);
  },
  airflowCreateAiTask: async (input: AirflowCustomAiTaskInput): Promise<AirflowSnapshot> => {
    const task = {
      id: `demo-task-${Date.now()}`,
      name: input.name.trim(),
      enabled: input.enabled !== false,
      intervalSec: input.intervalSec ?? 1800,
      provider: input.provider ?? demoAirflowState.config.aiSummary.provider,
      model: input.model ?? '',
      preset: input.preset ?? 'custom',
      prompt: input.prompt ?? '',
      cwd: input.cwd?.trim() || undefined,
      repoAccess: Boolean(input.repoAccess),
      speakResult: input.speakResult !== false,
      timeoutSec: input.timeoutSec ?? 120,
    };
    demoAirflowState.config.customAiTasks.push(task);
    demoAirflowState.customAiTasks.push({ ...task, status: 'idle', runsCount: 0 });
    emitDemoAirflow({ type: 'state', snapshot: demoAirflowState });
    return clone(demoAirflowState);
  },
  airflowUpdateAiTask: async (taskId: string, patch: Partial<AirflowCustomAiTaskInput>): Promise<AirflowSnapshot> => {
    const cfg = demoAirflowState.config.customAiTasks.find((t) => t.id === taskId);
    const st = demoAirflowState.customAiTasks.find((t) => t.id === taskId);
    if (cfg && st) {
      Object.assign(cfg, patch);
      Object.assign(st, cfg);
    }
    emitDemoAirflow({ type: 'state', snapshot: demoAirflowState });
    return clone(demoAirflowState);
  },
  airflowDeleteAiTask: async (taskId: string): Promise<AirflowSnapshot> => {
    demoAirflowState.config.customAiTasks = demoAirflowState.config.customAiTasks.filter((t) => t.id !== taskId);
    demoAirflowState.customAiTasks = demoAirflowState.customAiTasks.filter((t) => t.id !== taskId);
    emitDemoAirflow({ type: 'state', snapshot: demoAirflowState });
    return clone(demoAirflowState);
  },
  airflowRunAiTask: async (taskId: string): Promise<AirflowSnapshot> => {
    const st = demoAirflowState.customAiTasks.find((t) => t.id === taskId);
    const lang = demoAirflowState.config.lang;
    if (st) {
      st.status = 'ok';
      st.runsCount += 1;
      st.lastRunAt = new Date().toISOString();
      st.lastDurationMs = 820;
      st.lastOutput =
        lang === 'pl'
          ? `Wykonano one-shot (${st.provider}${st.model ? ` / ${st.model}` : ''}) i zamknięto proces AI.\nPolecenie: ${st.prompt || st.preset}`
          : `Executed one-shot (${st.provider}${st.model ? ` / ${st.model}` : ''}) and closed AI process.\nPrompt: ${st.prompt || st.preset}`;
      st.lastSpoken =
        lang === 'pl'
          ? `Zadanie AI ${st.name} zakończone. Proces AI został zamknięty.`
          : `AI task ${st.name} completed. The AI process has closed.`;
      const ev: AirflowEvent = {
        id: `demo-ai-task-${Date.now()}`,
        jobId: `ai-task:${st.id}`,
        kind: 'ai_task',
        severity: 'info',
        repo: st.name,
        title: `🤖 ${st.name}`,
        spokenText: st.lastSpoken,
        detail: st.lastOutput,
        aiProvider: st.provider,
        aiModel: st.model || undefined,
        autoSpeak: st.speakResult,
        createdAt: new Date().toISOString(),
      };
      demoAirflowState.events = [ev, ...demoAirflowState.events].slice(0, 30);
      emitDemoAirflow({ type: 'events', events: [ev] });
    }
    emitDemoAirflow({ type: 'state', snapshot: demoAirflowState });
    return clone(demoAirflowState);
  },
  airflowTestVoice: async (text?: string): Promise<AirflowEvent> => {
    const lang = demoAirflowState.config.lang;
    const inMeeting = demoAirflowState.meetingStatus.inMeeting;
    const policy = demoAirflowState.config.meetingPolicy;
    const audioMode =
      demoAirflowState.config.voiceMode === 'silent'
        ? 'mute'
        : inMeeting && policy === 'mute'
          ? 'mute'
          : inMeeting && policy === 'chime_only'
            ? 'chime'
            : 'speak';
    const ev: AirflowEvent = {
      id: `demo-af-test-${Date.now()}`,
      jobId: 'my-prs-watch',
      kind: 'system_test',
      severity: 'info',
      repo: 'dopamine.coding',
      title: text || (lang === 'pl' ? '🔊 Test komunikatu głosowego Automations' : '🔊 Automations voice check'),
      spokenText:
        text ||
        (lang === 'pl'
          ? 'Automations działają w tle. Powiadomię Cię o zmianach w pull requestach.'
          : 'Automations are active. I will announce whenever your pull requests change.'),
      audioMode,
      createdAt: new Date().toISOString(),
    };
    demoAirflowState.events = [ev, ...demoAirflowState.events].slice(0, 30);
    emitDemoAirflow({ type: 'events', events: [ev] });
    emitDemoAirflow({ type: 'state', snapshot: demoAirflowState });
    return clone(ev);
  },
  airflowCheckMeeting: async (): Promise<AirflowSnapshot> => {
    demoAirflowState.meetingStatus = {
      ...demoAirflowState.meetingStatus,
      checkedAt: new Date().toISOString(),
    };
    emitDemoAirflow({ type: 'state', snapshot: demoAirflowState });
    return clone(demoAirflowState);
  },
  airflowUploadIntroSound: async (filename: string, _mimeType: string, dataBase64: string): Promise<AirflowSnapshot> => {
    demoCustomIntroSoundDataUrl = dataBase64;
    demoAirflowState.config.introSound = 'custom';
    demoAirflowState.config.customIntroSoundName = filename;
    demoAirflowState.config.customIntroSoundUpdatedAt = new Date().toISOString();
    emitDemoAirflow({ type: 'state', snapshot: demoAirflowState });
    return clone(demoAirflowState);
  },
  airflowDeleteIntroSound: async (): Promise<AirflowSnapshot> => {
    demoCustomIntroSoundDataUrl = undefined;
    demoAirflowState.config.customIntroSoundName = undefined;
    demoAirflowState.config.customIntroSoundUpdatedAt = undefined;
    if (demoAirflowState.config.introSound === 'custom') demoAirflowState.config.introSound = 'airport';
    emitDemoAirflow({ type: 'state', snapshot: demoAirflowState });
    return clone(demoAirflowState);
  },
  airflowClearEvents: async (): Promise<AirflowSnapshot> => {
    demoAirflowState.events = [];
    emitDemoAirflow({ type: 'state', snapshot: demoAirflowState });
    return clone(demoAirflowState);
  },
  myPrs: async (state: MyPrStateFilter = 'open', _refresh = false): Promise<MyPrsResponse> => {
    const filtered = DEMO_MY_PRS.filter((p) => {
      if (state === 'open') return p.state === 'OPEN';
      if (state === 'merged') return p.state === 'MERGED';
      if (state === 'closed') return p.state === 'CLOSED';
      return true;
    });
    return {
      viewer: { login: 'demo-author', name: 'Demo Author' },
      state,
      totalCount: filtered.length,
      fetchedAt: new Date().toISOString(),
      prs: clone(filtered),
    };
  },
  reviewPrs: async (state: MyPrStateFilter = 'open', _refresh = false, teams: string[] = []): Promise<ReviewPrsResponse> => {
    const teamSet = new Set(teams.map((t) => t.toLowerCase()));
    const filtered = DEMO_REVIEW_PRS.filter((p) => {
      if (state === 'open' && p.state !== 'OPEN') return false;
      if (state === 'merged' && p.state !== 'MERGED') return false;
      if (state === 'closed' && p.state !== 'CLOSED') return false;
      // Domyślnie bez wybranych teamów pokazujemy tylko PR-y bezpośrednio dla usera / już recenzowane
      if (p.radarStatus === 'team_review') {
        return p.requestedTeams.some((rt) => teamSet.has(rt.toLowerCase()));
      }
      return true;
    });
    return {
      viewer: { login: 'demo-author', name: 'Demo Author' },
      state,
      selectedTeams: teams,
      myTeams: clone(DEMO_MY_TEAMS),
      totalCount: filtered.length,
      attentionCount: filtered.filter((p) => p.needsMyAttention).length,
      fetchedAt: new Date().toISOString(),
      prs: clone(filtered),
    };
  },
  watchedPrs: async (_refresh = false): Promise<WatchedPrsResponse> => ({
    totalCount: demoWatchedPrs.length,
    fetchedAt: new Date().toISOString(),
    prs: clone(demoWatchedPrs),
  }),
  githubStatus: async (_refresh = false): Promise<GitHubCliStatus> => ({
    installed: true,
    version: '2.65.0',
    authenticated: true,
    login: 'alex-dev',
    host: 'github.com',
    scopes: ['repo', 'read:org', 'gist'],
    platform: 'darwin',
    rawStatus: 'github.com\n  ✓ Logged in to github.com account alex-dev (keyring)\n  - Token scopes: \'gist\', \'read:org\', \'repo\'',
    checkedAt: new Date().toISOString(),
  }),
  jiraStatus: async (_refresh = false): Promise<JiraCliStatus> => ({
    installed: true,
    version: '1.3.42-stable',
    authenticated: true,
    site: 'acme-engineering.atlassian.net',
    siteUrl: 'https://acme-engineering.atlassian.net',
    email: 'alex.dev@acme.io',
    authType: 'oauth',
    platform: 'darwin',
    rawStatus: 'Site: acme-engineering.atlassian.net\nEmail: alex.dev@acme.io\nAuth Type: oauth',
    checkedAt: new Date().toISOString(),
  }),
  jiraProjects: async (_refresh = false): Promise<JiraProjectsResponse> => ({
    site: 'acme-engineering.atlassian.net',
    siteUrl: 'https://acme-engineering.atlassian.net',
    projects: clone(DEMO_JIRA_PROJECTS),
    fetchedAt: new Date().toISOString(),
  }),
  jiraIssues: async (
    opts: { scope?: JiraIssueScope; jql?: string; project?: string; limit?: number; refresh?: boolean } = {},
  ): Promise<JiraIssuesResponse> => {
    const scope: JiraIssueScope = opts.scope ?? 'open';
    let filtered = DEMO_JIRA_ISSUES.slice();
    if (scope === 'open') {
      filtered = filtered.filter((i) => i.assignee?.email === 'alex.dev@acme.io' && i.statusCategory !== 'done' && i.issueType !== 'Epic');
    } else if (scope === 'space_all') {
      filtered = filtered.filter((i) => i.statusCategory !== 'done' && i.issueType !== 'Epic');
    } else if (scope === 'assigned') {
      filtered = filtered.filter((i) => i.assignee?.email === 'alex.dev@acme.io' && i.issueType !== 'Epic');
    } else if (scope === 'reported') {
      filtered = filtered.filter((i) => i.reporter?.email === 'alex.dev@acme.io');
    } else if (scope === 'epics') {
      filtered = filtered.filter((i) => i.issueType === 'Epic');
    } else if (scope === 'backlog') {
      filtered = filtered.filter((i) => i.statusCategory === 'todo' && i.issueType !== 'Epic');
    }
    if (opts.project?.trim()) {
      const p = opts.project.trim().toUpperCase();
      filtered = filtered.filter((i) => i.projectKey.toUpperCase() === p);
    }
    if (scope === 'custom' && opts.jql?.trim()) {
      const q = opts.jql.trim().toLowerCase();
      filtered = filtered.filter(
        (i) =>
          i.key.toLowerCase().includes(q) ||
          i.summary.toLowerCase().includes(q) ||
          i.projectKey.toLowerCase().includes(q) ||
          i.status.toLowerCase().includes(q),
      );
    }
    const counts = computeDemoJiraCounts(filtered);
    return {
      scope,
      jql:
        scope === 'custom' && opts.jql?.trim()
          ? opts.jql.trim()
          : scope === 'assigned'
            ? 'assignee = currentUser() ORDER BY updated DESC'
            : scope === 'reported'
              ? 'reporter = currentUser() ORDER BY updated DESC'
              : scope === 'recent'
                ? 'updated >= -14d ORDER BY updated DESC'
                : scope === 'epics'
                  ? 'issuetype = Epic ORDER BY updated DESC'
                  : scope === 'backlog'
                    ? 'statusCategory != Done AND sprint is EMPTY AND issuetype != Epic ORDER BY priority DESC, updated DESC'
                    : 'assignee = currentUser() AND statusCategory != Done ORDER BY updated DESC',
      site: 'acme-engineering.atlassian.net',
      siteUrl: 'https://acme-engineering.atlassian.net',
      items: clone(filtered),
      counts,
      projects: [...new Set(filtered.map((i) => i.projectKey))].sort(),
      statuses: [...new Set(filtered.map((i) => i.status))],
      fetchedAt: new Date().toISOString(),
    };
  },
  jiraIssueDetail: async (key: string, _refresh = false): Promise<JiraIssueDetail> => {
    const found = DEMO_JIRA_ISSUES.find((i) => i.key.toUpperCase() === key.toUpperCase()) ?? DEMO_JIRA_ISSUES[0];
    return {
      ...clone(found),
      description:
        DEMO_JIRA_DESCRIPTIONS[found.key] ??
        '### Context\nPart of Q4 platform reliability milestone.\n\n### Acceptance Criteria\n- Idempotency key validated on every retry\n- Metrics emitted to Datadog\n- Zero regressions in checkout e2e suite',
      comments: [
        {
          id: 'c-1',
          author: 'Marek Kowalski',
          body: 'Linked PR #418 covers the outbox worker changes. Ready for final QA check.',
          createdAt: new Date(Date.now() - 3 * 3_600_000).toISOString(),
        },
        {
          id: 'c-2',
          author: 'Elena Gomez',
          body: 'Staging load test passed at 2.4k req/s with 0 duplicate deliveries.',
          createdAt: new Date(Date.now() - 45 * 60_000).toISOString(),
        },
      ],
      fetchedAt: new Date().toISOString(),
    };
  },
  jiraBoards: async (_opts = {}): Promise<JiraBoardsResponse> => ({
    site: 'acme-engineering.atlassian.net',
    siteUrl: 'https://acme-engineering.atlassian.net',
    boards: clone(DEMO_JIRA_BOARDS),
    fetchedAt: new Date().toISOString(),
  }),
  jiraBoardItems: async (
    boardId: number,
    opts: { sprintId?: number; projectKey?: string; boardName?: string; boardType?: string; refresh?: boolean } = {},
  ): Promise<JiraBoardItemsResponse> => {
    const board = DEMO_JIRA_BOARDS.find((b) => b.id === boardId) ?? DEMO_JIRA_BOARDS[0];
    const sprints = board.type === 'scrum' ? DEMO_JIRA_SPRINTS[board.id] ?? [] : [];
    const selectedSprint =
      (opts.sprintId ? sprints.find((s) => s.id === opts.sprintId) : undefined) ??
      sprints.find((s) => s.state === 'active') ??
      sprints[0];
    const items = DEMO_JIRA_ISSUES.filter((i) => !board.projectKey || i.projectKey === board.projectKey);
    return {
      board: clone(board),
      sprints: clone(sprints),
      selectedSprintId: selectedSprint?.id,
      source: selectedSprint ? 'sprint' : 'project_jql',
      jql: selectedSprint ? undefined : `project = "${board.projectKey}" ORDER BY updated DESC`,
      items: clone(items),
      counts: computeDemoJiraCounts(items),
      statuses: [...new Set(items.map((i) => i.status))],
      fetchedAt: new Date().toISOString(),
    };
  },
  prDetails: async (url: string, _refresh = false): Promise<PrDetailPreview> => {
    await new Promise((r) => setTimeout(r, 180));
    const matched =
      DEMO_MY_PRS.find((p) => p.url === url) ??
      DEMO_REVIEW_PRS.find((p) => p.url === url) ??
      demoWatchedPrs.find((p) => p.url === url);
    const m = url.match(/github\.com\/([^/\s]+)\/([^/\s]+)\/pull\/(\d+)/);
    const owner = m?.[1] ?? 'acme';
    const repoName = m?.[2] ?? matched?.repoName ?? 'payments-api';
    const number = m ? Number(m[3]) : (matched?.number ?? 418);
    const repo = matched?.repo ?? `${owner}/${repoName}`;
    return {
      url,
      owner,
      repo,
      repoName,
      number,
      title: matched?.title ?? `Pull Request #${number}`,
      body: [
        '## Summary',
        '- Adds exponential backoff with jitter (`±25%`) for transient upstream `429` / `503` responses.',
        '- Guards webhook retry workers against duplicate idempotency keys under concurrent replays.',
        '',
        '## Test Plan',
        '- [x] Unit tests for jitter bounds & max retry cap (`npm test`)',
        '- [x] Staging canary verified with zero duplicate ledger entries',
        '- [ ] Final sign-off from `@payments-core`',
        '',
        '> Note: safe to rollback via `RETRY_JITTER_ENABLED=0`.',
      ].join('\n'),
      state: matched?.state ?? 'OPEN',
      isDraft: Boolean(matched?.isDraft),
      author:
        matched && 'author' in matched && matched.author
          ? typeof matched.author === 'string'
            ? matched.author
            : ((matched.author as { login?: string }).login ?? 'jakub-dev')
          : 'jakub-dev',
      createdAt: matched?.createdAt ?? new Date(Date.now() - 86_400_000).toISOString(),
      updatedAt: matched?.updatedAt ?? new Date(Date.now() - 1_800_000).toISOString(),
      headRef: (matched && 'headRefName' in matched ? matched.headRefName : undefined) ?? 'feat/retry-backoff-jitter',
      baseRef: (matched && 'baseRefName' in matched ? matched.baseRefName : undefined) ?? 'main',
      mergeable: matched?.mergeable ?? 'MERGEABLE',
      reviewDecision: matched?.reviewDecision,
      additions: matched?.additions ?? 142,
      deletions: matched?.deletions ?? 31,
      changedFiles: matched?.changedFiles ?? 3,
      labels: matched?.labels ?? [{ name: 'reliability', color: '2ea44f' }],
      reviewers: matched?.reviewers ?? [
        { login: 'anna-k', state: 'APPROVED' },
        { login: 'marcin-dev', state: 'CHANGES_REQUESTED' },
      ],
      checksState: matched?.checks.state ?? 'SUCCESS',
      checks: [
        { name: 'build & typecheck', status: 'passed', conclusion: 'SUCCESS', url: `${url}/checks` },
        { name: 'unit tests (vitest)', status: 'passed', conclusion: 'SUCCESS', url: `${url}/checks` },
        {
          name: 'integration / webhook-replay',
          status: matched?.checks.state === 'FAILURE' ? 'failed' : 'passed',
          conclusion: matched?.checks.state === 'FAILURE' ? 'FAILURE' : 'SUCCESS',
          url: `${url}/checks`,
        },
      ],
      comments: [
        {
          id: 'demo-c-1',
          author: 'anna-k',
          body: 'Looks super clean! The jitter formula prevents thundering herds cleanly. 🚀',
          createdAt: new Date(Date.now() - 5_400_000).toISOString(),
          url,
        },
      ],
      reviewThreads: [
        {
          id: 'demo-th-1',
          path: 'server/src/retry.ts',
          line: 42,
          startLine: 40,
          diffSide: 'RIGHT',
          isResolved: false,
          isOutdated: false,
          diffHunk: [
            '@@ -38,6 +38,9 @@ export function computeDelayMs(attempt: number, baseMs: number) {',
            '-  return baseMs * 2 ** attempt;',
            '+  const raw = Math.min(MAX_DELAY_MS, baseMs * 2 ** attempt);',
            '+  const jitter = raw * (0.75 + Math.random() * 0.5);',
            '+  return Math.round(jitter);',
            ' }',
          ].join('\n'),
          comments: [
            {
              id: 'demo-tc-1',
              author: 'marcin-dev',
              body: 'Should we clamp `attempt` before `2 ** attempt` so large retry counts never hit `Infinity`?',
              createdAt: new Date(Date.now() - 3_600_000).toISOString(),
              url,
            },
            {
              id: 'demo-tc-2',
              author: 'jakub-dev',
              body: 'Good catch — clamping `Math.min(attempt, 16)` in the next push!',
              createdAt: new Date(Date.now() - 1_200_000).toISOString(),
              url,
            },
          ],
        },
        {
          id: 'demo-th-2',
          path: 'server/src/webhookWorker.ts',
          line: 18,
          diffSide: 'RIGHT',
          isResolved: true,
          isOutdated: false,
          comments: [
            {
              id: 'demo-tc-3',
              author: 'anna-k',
              body: 'Nice idempotency lock here — eliminates the double-charge race cleanly.',
              createdAt: new Date(Date.now() - 4_800_000).toISOString(),
              url,
            },
          ],
        },
      ],
      files: [
        {
          path: 'server/src/retry.ts',
          additions: 4,
          deletions: 1,
          changeType: 'MODIFIED',
          hunks: [
            {
              header: '@@ -38,5 +38,8 @@ export function computeDelayMs(attempt: number, baseMs: number) {',
              lines: [
                { kind: 'ctx', oldLine: 38, newLine: 38, text: 'export function computeDelayMs(attempt: number, baseMs: number) {' },
                { kind: 'ctx', oldLine: 39, newLine: 39, text: '  const MAX_DELAY_MS = 12_000;' },
                { kind: 'del', oldLine: 40, newLine: null, text: '  return baseMs * 2 ** attempt;' },
                { kind: 'add', oldLine: null, newLine: 40, text: '  const exp = Math.min(attempt, 16);' },
                { kind: 'add', oldLine: null, newLine: 41, text: '  const raw = Math.min(MAX_DELAY_MS, baseMs * 2 ** exp);' },
                { kind: 'add', oldLine: null, newLine: 42, text: '  const jitter = raw * (0.75 + Math.random() * 0.5);' },
                { kind: 'add', oldLine: null, newLine: 43, text: '  return Math.round(jitter);' },
                { kind: 'ctx', oldLine: 41, newLine: 44, text: '}' },
              ],
            },
          ],
        },
        {
          path: 'server/src/webhookWorker.ts',
          additions: 3,
          deletions: 1,
          changeType: 'MODIFIED',
          hunks: [
            {
              header: '@@ -15,5 +15,7 @@ export async function handleWebhook(evt: WebhookEvent) {',
              lines: [
                { kind: 'ctx', oldLine: 15, newLine: 15, text: 'export async function handleWebhook(evt: WebhookEvent) {' },
                { kind: 'ctx', oldLine: 16, newLine: 16, text: '  const key = `wh:${evt.id}`;' },
                { kind: 'del', oldLine: 17, newLine: null, text: '  await processLedger(evt);' },
                { kind: 'add', oldLine: null, newLine: 17, text: '  if (!(await acquireIdempotencyLock(key, 60_000))) return;' },
                { kind: 'add', oldLine: null, newLine: 18, text: '  await withRetry(() => processLedger(evt), { attempts: 3 });' },
                { kind: 'ctx', oldLine: 18, newLine: 19, text: '}' },
              ],
            },
          ],
        },
        {
          path: 'server/test/retry.test.ts',
          additions: 6,
          deletions: 0,
          changeType: 'ADDED',
          hunks: [
            {
              header: '@@ -0,0 +1,6 @@',
              lines: [
                { kind: 'add', oldLine: null, newLine: 1, text: "import { describe, expect, it } from 'vitest';" },
                { kind: 'add', oldLine: null, newLine: 2, text: "import { computeDelayMs } from '../src/retry';" },
                { kind: 'add', oldLine: null, newLine: 3, text: "describe('computeDelayMs', () => {" },
                { kind: 'add', oldLine: null, newLine: 4, text: "  it('caps large attempts and stays within ±25% jitter', () => {" },
                { kind: 'add', oldLine: null, newLine: 5, text: '    expect(computeDelayMs(50, 400)).toBeLessThanOrEqual(15_000);' },
                { kind: 'add', oldLine: null, newLine: 6, text: '  }); });' },
              ],
            },
          ],
        },
      ],
      commits: [
        {
          oid: 'a1b2c3d4e5f6a7b8c9d0',
          shortOid: 'a1b2c3d',
          messageHeadline: 'feat(retry): add bounded exponential backoff with jitter',
          author: 'jakub-dev',
          committedDate: new Date(Date.now() - 7_200_000).toISOString(),
          url: `${url}/commits/a1b2c3d4e5f6a7b8c9d0`,
        },
        {
          oid: 'f0e1d2c3b4a596877869',
          shortOid: 'f0e1d2c',
          messageHeadline: 'test(retry): cover concurrent webhook replay idempotency',
          author: 'jakub-dev',
          committedDate: new Date(Date.now() - 2_400_000).toISOString(),
          url: `${url}/commits/f0e1d2c3b4a596877869`,
        },
      ],
      fetchedAt: new Date().toISOString(),
    };
  },
  watchPr: async (url: string, note?: string): Promise<WatchedPrsResponse> => {
    const m = url.trim().match(/github\.com\/([^/\s]+)\/([^/\s]+)\/pull\/(\d+)/i);
    if (!m) throw new Error('Invalid GitHub PR URL');
    const canonical = `https://github.com/${m[1]}/${m[2]}/pull/${m[3]}`;
    const existing = demoWatchedPrs.find((p) => p.url.toLowerCase() === canonical.toLowerCase());
    if (existing) {
      if (note?.trim()) existing.note = note.trim();
    } else {
      const now = new Date().toISOString();
      demoWatchedPrs.unshift({
        id: `watch-${Date.now()}`,
        number: Number(m[3]),
        title: `Watched PR #${m[3]} in ${m[2]}`,
        url: canonical,
        repo: `${m[1]}/${m[2]}`,
        owner: m[1],
        repoName: m[2],
        isPrivate: false,
        state: 'OPEN',
        isDraft: false,
        boardStatus: 'awaiting_review',
        reviewDecision: 'REVIEW_REQUIRED',
        mergeable: 'MERGEABLE',
        mergeStateStatus: 'CLEAN',
        checks: { state: 'SUCCESS', passed: 4, failed: 0, pending: 0, total: 4 },
        reviewers: [],
        labels: [],
        unresolvedThreads: 0,
        totalComments: 2,
        additions: 48,
        deletions: 12,
        changedFiles: 3,
        headRefName: 'feature/watched',
        baseRefName: 'main',
        createdAt: now,
        updatedAt: now,
        author: { login: m[1] },
        addedAt: now,
        note: note?.trim() || undefined,
      });
    }
    return {
      totalCount: demoWatchedPrs.length,
      fetchedAt: new Date().toISOString(),
      prs: clone(demoWatchedPrs),
    };
  },
  unwatchPr: async (url: string): Promise<WatchedPrsResponse> => {
    const norm = url.trim().replace(/\/+$/, '').toLowerCase();
    demoWatchedPrs = demoWatchedPrs.filter((p) => p.url.replace(/\/+$/, '').toLowerCase() !== norm);
    return {
      totalCount: demoWatchedPrs.length,
      fetchedAt: new Date().toISOString(),
      prs: clone(demoWatchedPrs),
    };
  },
  resolveLocalEnv: async (repos: string[]): Promise<LocalEnvInfo> => ({
    platform: 'darwin',
    terminals: [{ id: 'terminal', label: 'Terminal.app' }],
    defaultTerminal: 'terminal',
    repos: Object.fromEntries(repos.map((r) => [r, `~/workspace/${r.split('/')[1] ?? r}`])),
  }),
  launchTerminal: async (payload: LaunchTerminalRequest): Promise<LaunchTerminalResponse> => ({
    ok: true,
    terminal: payload.terminal ?? 'terminal',
    cwd: payload.cwd || '~',
  }),
  pickDirectory: async (defaultPath?: string): Promise<{ cancelled: boolean; path?: string }> => ({
    cancelled: false,
    path: defaultPath?.trim() || '~/workspace/dopamine-coding',
  }),
  terminals: async (): Promise<AiTerminalsSnapshot> => ({
    sessions: clone(demoTerminals),
    tmuxAvailable: true,
    ptyAvailable: true,
    discoveredRepos: [
      { name: 'storefront-web', path: '~/workspace/storefront-web', slug: 'shopstack/storefront-web' },
      { name: 'catalog-search', path: '~/workspace/catalog-search', slug: 'shopstack/catalog-search' },
      { name: 'cart-service', path: '~/workspace/cart-service', slug: 'shopstack/cart-service' },
      { name: 'recs-engine', path: '~/workspace/recs-engine', slug: 'shopstack/recs-engine' },
      { name: 'warehouse-sync', path: '~/workspace/warehouse-sync', slug: 'shopstack/warehouse-sync' },
      { name: 'mobile-shop', path: '~/workspace/mobile-shop', slug: 'shopstack/mobile-shop' },
    ],
    defaultCwd: '~/workspace/storefront-web',
  }),
  terminalHistory: async (days = 7, limit = 80): Promise<HistoricalAiSessionsResponse> => {
    const cutoffMs = days > 0 ? Date.now() - days * 86_400_000 : 0;
    const items = DEMO_HISTORICAL_SESSIONS.filter((h) => !cutoffMs || new Date(h.updatedAt).getTime() >= cutoffMs);
    return {
      sessions: clone(items.slice(0, limit)),
      fetchedAt: new Date().toISOString(),
    };
  },
  createTerminal: async (payload: CreateAiTerminalRequest): Promise<AiTerminalSession> => {
    const now = new Date().toISOString();
    const id = `demo-term-${++demoTermSeq}`;
    const cwd = payload.cwd?.trim() || '~/workspace/dopamine-coding';
    const folder = cwd.split('/').pop() || 'workspace';
    const label = payload.provider === 'agy' ? 'Antigravity' : payload.provider === 'claude' ? 'Claude' : 'Shell';
    const isAi = payload.provider !== 'shell';
    const ctxLimit = payload.provider === 'agy' ? 1_000_000 : /1m/i.test(payload.model ?? '') ? 1_000_000 : 200_000;
    const resumed = payload.resumeSessionId
      ? DEMO_HISTORICAL_SESSIONS.find((h) => h.id === payload.resumeSessionId)
      : undefined;
    const ctxUsed = resumed?.contextUsed ?? (isAi ? 18_400 : undefined);
    const ctxPct = isAi && ctxUsed !== undefined ? Math.min(100, Math.round((ctxUsed / ctxLimit) * 100)) : undefined;
    const sess: AiTerminalSession = {
      id,
      title: payload.title?.trim() || resumed?.title || (payload.prRef ? `${label} · ${payload.prRef}` : `${label} · ${folder}`),
      sessionName: resumed?.title,
      provider: payload.provider,
      cwd,
      command:
        payload.command?.trim() ||
        (payload.provider === 'shell'
          ? '/bin/zsh'
          : `${payload.provider}${payload.resumeSessionId ? ` --resume ${payload.resumeSessionId}` : ''}${payload.prompt ? ` -i '${payload.prompt.slice(0, 60)}'` : ''}`),
      model: payload.model || resumed?.model,
      prRef: payload.prRef,
      prUrl: payload.prUrl,
      tmuxSession: payload.useTmux ? `dc-${id.slice(-6)}` : undefined,
      status: 'running',
      exitCode: null,
      cols: payload.cols ?? 116,
      rows: payload.rows ?? 34,
      createdAt: now,
      lastActivityAt: now,
      resumedFromId: payload.resumeSessionId,
      ...(isAi
        ? {
            costUsd: resumed ? 0.08 : 0.004,
            costSource: 'estimated' as const,
            tokensTotal: resumed?.contextUsed ?? 1450,
            contextUsed: ctxUsed,
            contextLimit: ctxLimit,
            contextPercent: ctxPct,
            contextSource: resumed ? ('exact' as const) : ('estimated' as const),
            compactedCount: 0,
          }
        : {}),
    };
    demoTerminals = [sess, ...demoTerminals];
    emitDemoTerminals();
    return clone(sess);
  },
  compactTerminal: async (id: string): Promise<{ ok: boolean }> => {
    const found = demoTerminals.find((s) => s.id === id);
    if (!found || found.provider === 'shell') return { ok: false };
    const lim = found.contextLimit ?? (found.provider === 'agy' ? 1_000_000 : 200_000);
    found.contextUsed = Math.max(8_000, Math.round((found.contextUsed ?? 40_000) * 0.28));
    found.contextPercent = Math.min(100, Math.round((found.contextUsed / lim) * 100));
    found.contextSource = 'exact';
    found.compactedCount = (found.compactedCount ?? 0) + 1;
    found.lastActivityAt = new Date().toISOString();
    emitDemoTerminals();
    return { ok: true };
  },
  killTerminal: async (id: string): Promise<AiTerminalSession> => {
    const found = demoTerminals.find((s) => s.id === id);
    if (!found) throw new Error('No such terminal session');
    found.status = 'exited';
    found.exitCode = 130;
    found.endedAt = new Date().toISOString();
    emitDemoTerminals();
    return clone(found);
  },
  restartTerminal: async (id: string): Promise<AiTerminalSession> => {
    const found = demoTerminals.find((s) => s.id === id);
    if (!found) throw new Error('No such terminal session');
    found.status = 'running';
    found.exitCode = null;
    found.endedAt = undefined;
    found.lastActivityAt = new Date().toISOString();
    emitDemoTerminals();
    return clone(found);
  },
  popOutTerminal: async (id: string, terminal?: TerminalApp): Promise<LaunchTerminalResponse> => {
    const found = demoTerminals.find((s) => s.id === id);
    return { ok: true, terminal: terminal ?? 'iterm', cwd: found?.cwd ?? '~/workspace/dopamine-coding' };
  },
  removeTerminal: async (id: string) => {
    demoTerminals = demoTerminals.filter((s) => s.id !== id);
    emitDemoTerminals();
    return { ok: true as const };
  },
  resetAll: async () => {
    const n = store.size;
    store.clear();
    return { sessions: n };
  },
  list: async (): Promise<SessionSummary[]> => {
    ensureDefaultDemo();
    return [...store.values()]
      .map((s) => ({
        id: s.id,
        title: `${s.pr.owner}/${s.pr.repo}#${s.pr.number} ${s.pr.title}`,
        url: s.pr.url,
        currentRound: s.currentRound,
        reviewed: s.coverage.reviewed,
        createdAt: s.createdAt,
      }))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },
  create: async (
    _url: string,
    skipTests: boolean,
    provider: AiProvider | undefined,
    model: string | undefined,
    intro: boolean,
    lang: UiLang = 'en',
    tone: ReviewTone = 'corporate',
  ): Promise<Session> => {
    const id = 'demo-pr-1';
    const session = buildSession(id, { skipTests, intro, provider, model, lang, tone });
    store.set(id, session);
    emit(id);
    return clone(session);
  },
  faster: async (id: string) => clone(must(id)),
  stopGenerating: async (id: string) => {
    const s = must(id);
    s.generatingRound = null;
    s.introPending = false;
    s.stagesPending = false;
    s.statusDetail = undefined;
    recompute(s);
    emit(id);
    return clone(s);
  },
  earlyExit: async (
    id: string,
    reelId: string,
    opts?: {
      reason?: string;
      mode?: 'veto' | 'leave_notes';
      chosenSuggestionIds?: string[];
      customComments?: CustomComment[];
    },
  ) => {
    const s = must(id);
    const reel = s.reels.find((r) => r.id === reelId);
    const mode = opts?.mode ?? 'veto';
    if (reel) {
      if (mode === 'veto') {
        s.decisions[reelId] = {
          reelId,
          verdict: 'bad',
          chosenSuggestionIds: opts?.chosenSuggestionIds?.length
            ? opts.chosenSuggestionIds
            : reel.suggestions.map((x) => x.id),
          customComments: opts?.customComments ?? s.draftComments?.[reelId] ?? [],
          decidedAt: new Date().toISOString(),
        };
      } else {
        const ticked = opts?.chosenSuggestionIds ?? s.decisions[reelId]?.chosenSuggestionIds ?? [];
        const comments = opts?.customComments ?? s.decisions[reelId]?.customComments ?? s.draftComments?.[reelId] ?? [];
        if (s.decisions[reelId] || ticked.length > 0 || comments.length > 0) {
          s.decisions[reelId] = {
            reelId,
            verdict: s.decisions[reelId]?.verdict ?? 'ok',
            chosenSuggestionIds: ticked,
            customComments: comments,
            decidedAt: new Date().toISOString(),
          };
        }
      }
      s.earlyExit = {
        stage: reel.stage ?? (reel.kind === 'intro' ? 'pitch' : 'code'),
        reelId,
        headline: reel.story?.headline ?? reel.title,
        ...(opts?.reason?.trim() ? { reason: opts.reason.trim() } : {}),
        mode,
        preventApprove: true,
        exitedAt: new Date().toISOString(),
      };
    }
    s.generatingRound = null;
    s.introPending = false;
    s.stagesPending = false;
    recompute(s);
    emit(id);
    return clone(s);
  },
  get: async (id: string) => clone(must(id)),
  remove: async (id: string) => {
    store.delete(id);
    return { ok: true as const };
  },
  decide: async (
    id: string,
    reelId: string,
    verdict: 'ok' | 'bad',
    chosenSuggestionIds: string[],
    customComments: CustomComment[],
  ): Promise<Session> => {
    const s = must(id);
    s.decisions[reelId] = { reelId, verdict, chosenSuggestionIds, customComments, decidedAt: new Date().toISOString() };
    if (s.draftComments?.[reelId]) delete s.draftComments[reelId];
    const reel = s.reels.find((r) => r.id === reelId);
    if (reel?.kind === 'intro' && verdict === 'ok') {
      s.introFeedback ??= [];
      const existing = s.introFeedback.find((f) => f.reelId === reelId);
      if (!existing) {
        s.introFeedback.push({
          reelId,
          headline: reel.story?.headline ?? reel.title,
          status: 'clear',
          decidedAt: new Date().toISOString(),
        });
      }
    }
    recompute(s);
    emit(id);
    return clone(s);
  },
  setComments: async (id: string, reelId: string, customComments: CustomComment[]): Promise<Session> => {
    const s = must(id);
    const existing = s.decisions[reelId];
    if (existing) {
      s.decisions[reelId] = { ...existing, customComments };
      if (s.draftComments?.[reelId]) delete s.draftComments[reelId];
    } else {
      s.draftComments ??= {};
      if (customComments.length > 0) s.draftComments[reelId] = customComments;
      else delete s.draftComments[reelId];
    }
    emit(id);
    return clone(s);
  },
  mentionUsers: async (owner: string, repo: string, prNumber?: number, q?: string): Promise<GitHubMentionsResponse> => {
    const needle = q?.trim().toLowerCase() ?? '';
    const users = needle
      ? DEMO_MENTION_USERS.filter((u) => u.login.toLowerCase().includes(needle) || (u.name?.toLowerCase().includes(needle) ?? false))
      : DEMO_MENTION_USERS;
    return { repo: `${owner}/${repo}`, prNumber, users, fetchedAt: new Date().toISOString() };
  },
  undo: async (id: string, reelId: string): Promise<Session> => {
    const s = must(id);
    const prev = s.decisions[reelId];
    if (prev?.customComments?.length) {
      s.draftComments ??= {};
      s.draftComments[reelId] = prev.customComments;
    }
    delete s.decisions[reelId];
    recompute(s);
    emit(id);
    return clone(s);
  },
  reset: async (id: string, overrides?: { provider?: AiProvider; model?: string; skipTests?: boolean; lang?: UiLang; tone?: ReviewTone }): Promise<Session> => {
    const old = must(id);
    const fresh = buildSession(id, {
      skipTests: overrides?.skipTests ?? old.options.skipTests,
      intro: old.options.intro ?? true,
      provider: overrides?.provider ?? old.options.provider,
      model: overrides?.model ?? old.options.model,
      lang: overrides?.lang ?? old.options.lang ?? 'en',
      tone: overrides?.tone ?? old.options.tone ?? 'corporate',
    });
    fresh.generation = old.generation + 1;
    store.set(id, fresh);
    emit(id);
    return clone(fresh);
  },
  skip: async (id: string, reelId: string): Promise<Session> => {
    const s = must(id);
    const idx = s.reels.findIndex((r) => r.id === reelId);
    if (idx < 0) throw new Error('No such reel');
    const old = s.reels[idx];
    const baseKey = old.id.replace(/-(skip|unsure)$/, '');
    const pack = getDemoPack(s.options.lang ?? 'en');
    const replacement = clone(pack.skipTake[baseKey] ?? old);
    replacement.id = `${baseKey}-skip`;
    s.skipped.push({ title: old.title });
    const placeholder: Reel = {
      id: `pending-${s.reelSeq++}`,
      round: old.round,
      kind: old.kind,
      title: 'Preparing a fresh take…',
      intro: { what: 'Preparing another view…' },
      segments: [],
      suggestions: [],
      coversLineIds: old.coversLineIds,
      pending: true,
    };
    s.reels[idx] = placeholder;
    recompute(s);
    emit(id);
    setTimeout(() => {
      const cur = store.get(id);
      if (!cur) return;
      const pIdx = cur.reels.findIndex((r) => r.id === placeholder.id);
      if (pIdx >= 0) cur.reels.splice(pIdx, 1, replacement);
      recompute(cur);
      emit(id);
    }, 450);
    return clone(s);
  },
  unsure: async (id: string, reelId: string): Promise<Session> => {
    const s = must(id);
    const idx = s.reels.findIndex((r) => r.id === reelId);
    if (idx < 0) throw new Error('No such reel');
    const old = s.reels[idx];
    const baseKey = old.id.replace(/-(skip|unsure)$/, '');
    const pack = getDemoPack(s.options.lang ?? 'en');
    const replacement = clone(pack.unsureTake[baseKey] ?? old);
    replacement.id = `${baseKey}-unsure`;
    s.skipped.push({ title: old.title, unsure: true });
    const placeholder: Reel = {
      id: `pending-${s.reelSeq++}`,
      round: old.round,
      kind: old.kind,
      title: 'Explaining it simpler…',
      intro: { what: 'Explaining simpler…' },
      segments: [],
      suggestions: [],
      coversLineIds: old.coversLineIds,
      pending: true,
    };
    s.reels.splice(idx, 1);
    s.reels.splice(Math.min(idx + 3, s.reels.length), 0, placeholder);
    recompute(s);
    emit(id);
    setTimeout(() => {
      const cur = store.get(id);
      if (!cur) return;
      const pIdx = cur.reels.findIndex((r) => r.id === placeholder.id);
      if (pIdx >= 0) cur.reels.splice(pIdx, 1, replacement);
      recompute(cur);
      emit(id);
    }, 450);
    return clone(s);
  },
  explainIntroBetter: async (id: string, reelId: string): Promise<Session> => {
    const s = must(id);
    const idx = s.reels.findIndex((r) => r.id === reelId);
    if (idx < 0) throw new Error('No such reel');
    const target = s.reels[idx];
    if (target.expanded) return clone(s);
    target.expanded = true;
    s.introFeedback ??= [];
    const existing = s.introFeedback.find((f) => f.reelId === reelId);
    const headline = target.story?.headline ?? target.title;
    if (existing) existing.status = 'complicated';
    else s.introFeedback.push({ reelId, headline, status: 'complicated', decidedAt: new Date().toISOString() });
    if (!s.decisions[reelId]) {
      s.decisions[reelId] = { reelId, verdict: 'ok', chosenSuggestionIds: [], customComments: [], decidedAt: new Date().toISOString() };
    }
    const placeholder: Reel = {
      id: `demo-ie-p-${s.reelSeq++}`,
      round: 1,
      kind: 'intro',
      title: 'Explaining this topic deeper…',
      intro: { what: headline },
      segments: [],
      suggestions: [],
      coversLineIds: [],
      pending: true,
      parentIntroId: reelId,
    };
    s.reels.splice(idx + 1, 0, placeholder);
    recompute(s);
    emit(id);
    setTimeout(() => {
      const cur = store.get(id);
      if (!cur) return;
      const pIdx = cur.reels.findIndex((r) => r.id === placeholder.id);
      if (pIdx < 0) return;
      const lang = cur.options.lang ?? 'en';
      const deepSlides: Reel[] = [
        {
          id: `demo-ie-${cur.reelSeq++}`,
          round: 1,
          kind: 'intro',
          parentIntroId: reelId,
          title: lang === 'pl' ? `🔍 Głębiej: ${headline}` : `🔍 Closer look: ${headline}`,
          intro: { what: headline },
          segments: [],
          suggestions: [],
          coversLineIds: [],
          story: {
            style: 'list',
            emoji: '🔍',
            headline: lang === 'pl' ? `Rozbicie na kroki: ${headline}` : `Step-by-step: ${headline}`,
            body:
              lang === 'pl'
                ? 'Konkretny mechanizm na bazie diffu, bez skrótów myślowych.'
                : 'Concrete breakdown grounded in the diff.',
            points:
              lang === 'pl'
                ? ['Błędy 502/503 i timeout ponawiane są z wykładniczym backoffem (400ms → 800ms → 1.6s)', 'Cache metadanych PR żyje 60s w pamięci procesu', 'Błędy auth/404 nie są ponawiane']
                : ['502/503/timeout errors retry with exponential backoff (400ms → 800ms → 1.6s)', 'PR metadata cache lives 60s in-memory', 'Permanent auth/404 errors fail fast'],
          },
        },
        {
          id: `demo-ie-${cur.reelSeq++}`,
          round: 1,
          kind: 'intro',
          parentIntroId: reelId,
          title: lang === 'pl' ? '🚨 Na co uważać w tym obszarze' : '🚨 Watch-outs in this area',
          intro: { what: headline },
          segments: [],
          suggestions: [],
          coversLineIds: [],
          story: {
            style: 'risks',
            emoji: '🚨',
            headline: lang === 'pl' ? 'Dwa punkty ryzyka do sprawdzenia w kodzie' : 'Two risks to watch in the code',
            body: lang === 'pl' ? 'Warto zwrócić uwagę na te miejsca podczas review.' : 'Keep these in mind when swiping the code.',
            risks: [
              {
                level: 'high',
                label: lang === 'pl' ? 'Nieidempotentne komendy git' : 'Non-idempotent git commands',
                detail: lang === 'pl' ? 'sh() otacza też git worktree add.' : 'sh() also wraps git worktree add.',
              },
              {
                level: 'med',
                label: lang === 'pl' ? 'Nieświeży cache po resecie' : 'Stale cache after reset',
                detail: lang === 'pl' ? 'fetchPrInfo() nie ma opcji bypassu TTL.' : 'fetchPrInfo() has no cache bypass flag.',
              },
            ],
          },
        },
      ];
      cur.reels.splice(pIdx, 1, ...deepSlides);
      recompute(cur);
      emit(id);
    }, 450);
    return clone(s);
  },
  explainIntroMore: async (id: string): Promise<Session> => {
    const s = must(id);
    const placeholder: Reel = {
      id: `demo-im-p-${s.reelSeq++}`,
      round: 1,
      kind: 'intro',
      title: 'Preparing more context slides…',
      intro: { what: 'More PR context' },
      segments: [],
      suggestions: [],
      coversLineIds: [],
      pending: true,
    };
    let lastIntro = -1;
    s.reels.forEach((r, i) => r.kind === 'intro' && (lastIntro = i));
    s.reels.splice(lastIntro === -1 ? 0 : lastIntro + 1, 0, placeholder);
    recompute(s);
    emit(id);
    setTimeout(() => {
      const cur = store.get(id);
      if (!cur) return;
      const pIdx = cur.reels.findIndex((r) => r.id === placeholder.id);
      if (pIdx < 0) return;
      const lang = cur.options.lang ?? 'en';
      const extra: Reel[] = [
        {
          id: `demo-im-${cur.reelSeq++}`,
          round: 1,
          kind: 'intro',
          title: lang === 'pl' ? '🧭 Granice zmian w tym PR' : '🧭 PR scope boundaries',
          intro: { what: 'Scope' },
          segments: [],
          suggestions: [],
          coversLineIds: [],
          story: {
            style: 'scope',
            emoji: '🧭',
            headline: lang === 'pl' ? 'Co wchodzi w PR, a co nie' : 'What is in vs out of scope',
            body: lang === 'pl' ? 'Zmiana celowo ogranicza się do warstwy klienta GitHuba.' : 'Change stays strictly inside the GitHub CLI layer.',
            inScope: lang === 'pl' ? ['Helper withRetry + backoff', 'In-memory cache 60s dla fetchPrInfo'] : ['withRetry + backoff helper', '60s in-memory cache for fetchPrInfo'],
            outOfScope: lang === 'pl' ? ['Zapis cache na dysk', 'Zmiany w frontendzie'] : ['Disk-backed cache', 'Frontend changes'],
          },
        },
        {
          id: `demo-im-${cur.reelSeq++}`,
          round: 1,
          kind: 'intro',
          title: lang === 'pl' ? '🗺️ Jak to sprawdzić po review' : '🗺️ Verification plan',
          intro: { what: 'Timeline' },
          segments: [],
          suggestions: [],
          coversLineIds: [],
          story: {
            style: 'timeline',
            emoji: '🗺️',
            headline: lang === 'pl' ? 'Szybki plan weryfikacji' : 'Quick verification path',
            body: lang === 'pl' ? 'Brak nowych plików testowych — warto dopisać unit testy.' : 'No test files added yet — worth adding unit tests.',
            milestones: [
              { tag: 'Step 1', label: lang === 'pl' ? 'Sprawdź dopasowanie błędów w retry.ts' : 'Check error matcher in retry.ts' },
              { tag: 'Step 2', label: lang === 'pl' ? 'Zweryfikuj reset sesji vs TTL cache' : 'Verify session reset vs cache TTL' },
            ],
          },
        },
      ];
      cur.reels.splice(pIdx, 1, ...extra);
      recompute(cur);
      emit(id);
    }, 450);
    return clone(s);
  },
  nextRound: async (id: string): Promise<Session> => {
    const s = must(id);
    if (!s.canUnlockNext) throw new Error('Review every reel of this round first');
    const nextR = s.currentRound + 1;
    s.generatingRound = nextR;
    recompute(s);
    emit(id);
    setTimeout(() => {
      const cur = store.get(id);
      if (!cur) return;
      const pack = getDemoPack(cur.options.lang ?? 'en', cur.options.tone ?? 'corporate');
      cur.reels.push(...clone(pack.round2));
      cur.currentRound = nextR;
      cur.generatingRound = null;
      recompute(cur);
      emit(id);
    }, 550);
    return clone(s);
  },
  preview: async (id: string) => buildDemoPreview(must(id)),
  generateComments: async (id: string, lang?: UiLang) => {
    await new Promise((r) => setTimeout(r, 350));
    return buildDemoPreview(must(id), true, lang);
  },
  rewriteComment: async (_id: string, payload: RewriteCommentRequest): Promise<{ body: string }> => {
    await new Promise((r) => setTimeout(r, 320));
    const lang = payload.lang ?? 'en';
    const prompt = payload.userPrompt?.trim();
    if (payload.kind === 'overall') {
      const verdict = payload.recommendedEvent ?? 'COMMENT';
      const count = payload.inlineItems?.length ?? 0;
      if (prompt) {
        if (lang === 'pl') {
          return {
            body: `Dzięki za PR! (${prompt})\n\n${verdict === 'APPROVE' ? 'Wszystko wygląda czysto — gotowe do merge\'a. 🚀' : `Zostawiłem ${count} konkretnych uwag inline poniżej — po ich dopięciu możemy mergować.`}`,
          };
        }
        return {
          body: `Thanks for the PR! (${prompt})\n\n${verdict === 'APPROVE' ? 'Everything looks clean and ready to merge. 🚀' : `Left ${count} focused inline comment${count === 1 ? '' : 's'} below — happy to approve right after these are addressed.`}`,
        };
      }
      if (lang === 'pl') {
        return {
          body:
            verdict === 'APPROVE'
              ? 'Świetna robota! Przejrzałem cały diff i nie widzę blokerów — gotowe do merge\'a. 🚀'
              : `Dobra robota z tym PR-em! Zostawiłem ${count} konkretnych uwag inline skupionych na edge case'ach i stabilności — po ich poprawieniu możemy śmiało mergować.`,
        };
      }
      return {
        body:
          verdict === 'APPROVE'
            ? 'Nice work! Reviewed the full diff end-to-end with no blockers — ready to merge. 🚀'
            : `Great work on this PR! Left ${count} targeted inline note${count === 1 ? '' : 's'} below focusing on edge cases and reliability — once addressed, this is ready to ship.`,
      };
    }
    const cleanBase = payload.currentBody.replace(/^\*\*|\*\*$/g, '').trim();
    if (prompt) {
      return {
        body: `${cleanBase}\n\n_(Refined per your instruction: "${prompt}" — clear, actionable & ready for GitHub.)_`,
      };
    }
    const loc = payload.startLine && payload.line && payload.startLine < payload.line ? `L${payload.startLine}–L${payload.line}` : `L${payload.line ?? ''}`;
    return {
      body:
        lang === 'pl'
          ? `Warto doprecyzować ten fragment (${loc}): ${cleanBase}\n\nProponuję dodać krótki guard lub test jednostkowy, żeby zabezpieczyć ten przypadek brzegowy.`
          : `Could we tighten this up around ${loc}? ${cleanBase}\n\nAdding a focused guard and a quick unit test here will prevent regressions.`,
    };
  },
  publish: async () => ({ url: `${DEMO_PR_URL}#pullrequestreview-demo` }),
  exportUrl: (id: string) => {
    const preview = buildDemoPreview(must(id));
    return `data:text/markdown;charset=utf-8,${encodeURIComponent(preview.body)}`;
  },
};

export function subscribeDemo(id: string, onChange: () => void): () => void {
  const set = listeners.get(id) ?? new Set<() => void>();
  set.add(onChange);
  listeners.set(id, set);
  return () => {
    set.delete(onChange);
  };
}

let demoTermSeq = 1;
let demoTerminals: AiTerminalSession[] = [
  {
    id: 'demo-term-1',
    title: 'Antigravity · catalog-search#418',
    sessionName: 'Tune semantic vector search for sneakers',
    provider: 'agy',
    cwd: '~/workspace/catalog-search',
    command: "agy -i 'Tune semantic vector search ranking and fix facet filters'",
    model: 'gemini-4-neon-high',
    prRef: 'shopstack/catalog-search#418',
    prUrl: 'https://github.com/shopstack/catalog-search/pull/418',
    tmuxSession: 'dc-demo01',
    status: 'running',
    exitCode: null,
    cols: 116,
    rows: 34,
    createdAt: new Date(Date.now() - 210_000).toISOString(),
    lastActivityAt: new Date().toISOString(),
    costUsd: 0.048,
    costSource: 'exact',
    tokensTotal: 312_000,
    contextUsed: 312_000,
    contextLimit: 1_000_000,
    contextPercent: 31,
    contextSource: 'exact',
    compactedCount: 0,
  },
  {
    id: 'demo-term-2',
    title: 'Claude · cart-service',
    sessionName: 'Fix flash-sale inventory lock & cart hold',
    provider: 'claude',
    cwd: '~/workspace/cart-service',
    command: 'claude --model claude-sonnet-5-5',
    model: 'claude-sonnet-5-5',
    status: 'idle',
    exitCode: null,
    cols: 116,
    rows: 34,
    createdAt: new Date(Date.now() - 1_420_000).toISOString(),
    lastActivityAt: new Date(Date.now() - 35_000).toISOString(),
    costUsd: 0.36,
    costSource: 'exact',
    tokensTotal: 174_000,
    contextUsed: 174_000,
    contextLimit: 200_000,
    contextPercent: 87,
    contextSource: 'exact',
    compactedCount: 1,
    awaitingInput: true,
    awaitingKind: 'permission',
  },
  {
    id: 'demo-term-3',
    title: 'Antigravity · storefront-web',
    sessionName: 'Add instant size-guide drawer & zoom',
    provider: 'agy',
    cwd: '~/workspace/storefront-web',
    command: 'agy --model gemini-4-carbon-medium',
    model: 'gemini-4-carbon-medium',
    status: 'idle',
    exitCode: null,
    cols: 116,
    rows: 34,
    createdAt: new Date(Date.now() - 640_000).toISOString(),
    lastActivityAt: new Date(Date.now() - 90_000).toISOString(),
    costUsd: 0.09,
    costSource: 'exact',
    tokensTotal: 185_000,
    contextUsed: 185_000,
    contextLimit: 1_000_000,
    contextPercent: 19,
    contextSource: 'exact',
    compactedCount: 0,
  },
  {
    id: 'demo-term-4',
    title: 'Claude · recs-engine',
    sessionName: 'A/B test Complete-the-Look bundles',
    provider: 'claude',
    cwd: '~/workspace/recs-engine',
    command: 'claude --model claude-opus-5-5[1m]',
    model: 'claude-opus-5-5[1m]',
    status: 'running',
    exitCode: null,
    cols: 116,
    rows: 34,
    createdAt: new Date(Date.now() - 880_000).toISOString(),
    lastActivityAt: new Date().toISOString(),
    costUsd: 0.62,
    costSource: 'exact',
    tokensTotal: 690_000,
    contextUsed: 690_000,
    contextLimit: 1_000_000,
    contextPercent: 69,
    contextSource: 'exact',
    compactedCount: 0,
  },
  {
    id: 'demo-term-5',
    title: 'Shell · storefront-web',
    sessionName: 'vite dev & playwright watch',
    provider: 'shell',
    cwd: '~/workspace/storefront-web',
    command: '/bin/zsh',
    status: 'running',
    exitCode: null,
    cols: 116,
    rows: 34,
    createdAt: new Date(Date.now() - 1_900_000).toISOString(),
    lastActivityAt: new Date().toISOString(),
  },
];

const DEMO_HISTORICAL_SESSIONS: HistoricalAiSession[] = [
  {
    id: 'hist-claude-cart-01',
    provider: 'claude',
    title: 'Prevent duplicate promo-code stacking in cart API',
    cwd: '~/workspace/cart-service',
    repoName: 'cart-service',
    updatedAt: new Date(Date.now() - 24 * 60_000).toISOString(),
    model: 'claude-sonnet-5-5',
    contextUsed: 118_000,
    contextLimit: 200_000,
    messageCount: 19,
  },
  {
    id: 'hist-agy-search-02',
    provider: 'agy',
    title: 'Boost in-stock items & typo tolerance in catalog search',
    cwd: '~/workspace/catalog-search',
    repoName: 'catalog-search',
    updatedAt: new Date(Date.now() - 85 * 60_000).toISOString(),
    model: 'gemini-4-neon-medium',
    contextUsed: 245_000,
    contextLimit: 1_000_000,
    messageCount: 24,
  },
  {
    id: 'hist-claude-store-03',
    provider: 'claude',
    title: 'Lazy-load product gallery WebP & fix CLS jump',
    cwd: '~/workspace/storefront-web',
    repoName: 'storefront-web',
    updatedAt: new Date(Date.now() - 4 * 3600_000).toISOString(),
    model: 'claude-opus-5-5[1m]',
    contextUsed: 410_000,
    contextLimit: 1_000_000,
    messageCount: 31,
  },
  {
    id: 'hist-agy-warehouse-04',
    provider: 'agy',
    title: 'Batch DHL & UPS parcel tracking webhook sync',
    cwd: '~/workspace/warehouse-sync',
    repoName: 'warehouse-sync',
    updatedAt: new Date(Date.now() - 19 * 3600_000).toISOString(),
    model: 'gemini-4-carbon-high',
    contextUsed: 142_000,
    contextLimit: 1_000_000,
    messageCount: 14,
  },
  {
    id: 'hist-agy-mobile-05',
    provider: 'agy',
    title: 'Optimize drop-alert push deep links on iOS & Android',
    cwd: '~/workspace/mobile-shop',
    repoName: 'mobile-shop',
    updatedAt: new Date(Date.now() - 3 * 86_400_000).toISOString(),
    model: 'gemini-4-neon-high',
    contextUsed: 290_000,
    contextLimit: 1_000_000,
    messageCount: 21,
  },
  {
    id: 'hist-claude-recs-06',
    provider: 'claude',
    title: 'Cache trending streetwear recommendations in Redis',
    cwd: '~/workspace/recs-engine',
    repoName: 'recs-engine',
    updatedAt: new Date(Date.now() - 12 * 86_400_000).toISOString(),
    model: 'claude-sonnet-5-5',
    contextUsed: 162_000,
    contextLimit: 200_000,
    messageCount: 27,
  },
];
const demoTermListeners = new Set<() => void>();
function emitDemoTerminals() {
  for (const fn of demoTermListeners) fn();
}
export function subscribeDemoTerminals(onChange: () => void): () => void {
  demoTermListeners.add(onChange);
  return () => {
    demoTermListeners.delete(onChange);
  };
}

export { DEMO_PR_URL };

const DEMO_JIRA_SITE = 'https://acme-engineering.atlassian.net';

const DEMO_JIRA_PROJECTS: JiraProjectItem[] = [
  {
    id: '10001',
    key: 'PAY',
    name: 'Payments API',
    projectTypeKey: 'software',
    url: `${DEMO_JIRA_SITE}/jira/software/c/projects/PAY/boards`,
  },
  {
    id: '10002',
    key: 'WEB',
    name: 'Web Checkout',
    projectTypeKey: 'software',
    url: `${DEMO_JIRA_SITE}/jira/software/c/projects/WEB/boards`,
  },
  {
    id: '10003',
    key: 'PLAT',
    name: 'Platform & DX',
    projectTypeKey: 'software',
    url: `${DEMO_JIRA_SITE}/jira/software/c/projects/PLAT/boards`,
  },
];

const DEMO_JIRA_BOARDS: JiraBoardItem[] = [
  {
    id: 42,
    name: 'PAY · Payments Core Scrum',
    type: 'scrum',
    projectKey: 'PAY',
    projectName: 'Payments API',
    url: `${DEMO_JIRA_SITE}/jira/software/c/projects/PAY/boards/42`,
  },
  {
    id: 58,
    name: 'WEB · Checkout Kanban',
    type: 'kanban',
    projectKey: 'WEB',
    projectName: 'Web Checkout',
    url: `${DEMO_JIRA_SITE}/jira/software/c/projects/WEB/boards/58`,
  },
  {
    id: 71,
    name: 'PLAT · Developer Experience',
    type: 'scrum',
    projectKey: 'PLAT',
    projectName: 'Platform & DX',
    url: `${DEMO_JIRA_SITE}/jira/software/c/projects/PLAT/boards/71`,
  },
];

const DEMO_JIRA_SPRINTS: Record<number, JiraSprintItem[]> = {
  42: [
    {
      id: 301,
      name: 'PAY Sprint 24 · Outbox & Reliability',
      state: 'active',
      startDate: new Date(Date.now() - 6 * 86_400_000).toISOString(),
      endDate: new Date(Date.now() + 8 * 86_400_000).toISOString(),
      goal: 'Ship idempotent Stripe webhook outbox and eliminate 429 retry storms.',
    },
    {
      id: 300,
      name: 'PAY Sprint 23 · Webhook Signing Rotation',
      state: 'closed',
      startDate: new Date(Date.now() - 20 * 86_400_000).toISOString(),
      endDate: new Date(Date.now() - 6 * 86_400_000).toISOString(),
      goal: 'Zero-downtime signing secret rotation and retry metrics.',
    },
    {
      id: 299,
      name: 'PAY Sprint 22 · Ledger Idempotency',
      state: 'closed',
      startDate: new Date(Date.now() - 34 * 86_400_000).toISOString(),
      endDate: new Date(Date.now() - 20 * 86_400_000).toISOString(),
      goal: 'Eliminate duplicate payout ledger entries on gateway timeouts.',
    },
    {
      id: 302,
      name: 'PAY Sprint 25 · Multi-Currency Ledger',
      state: 'future',
      goal: 'Support EUR/PLN/USD settlement reconciliation.',
    },
  ],
  71: [
    {
      id: 410,
      name: 'PLAT Sprint 19 · CLI & Local Ops',
      state: 'active',
      startDate: new Date(Date.now() - 4 * 86_400_000).toISOString(),
      endDate: new Date(Date.now() + 10 * 86_400_000).toISOString(),
      goal: 'Integrate Jira CLI read-only cockpit into Dopamine Coding.',
    },
    {
      id: 409,
      name: 'PLAT Sprint 18 · AI Terminals Split View',
      state: 'closed',
      startDate: new Date(Date.now() - 18 * 86_400_000).toISOString(),
      endDate: new Date(Date.now() - 4 * 86_400_000).toISOString(),
      goal: 'Ship POSIX PTY multi-terminal grid with session cost tracking.',
    },
  ],
};

const DEMO_JIRA_ISSUES: JiraIssueItem[] = [
  {
    key: 'PAY-418',
    summary: 'Idempotent Stripe webhook outbox queue with dead-letter replay',
    status: 'In Review',
    statusCategory: 'in_progress',
    priority: 'High',
    issueType: 'Story',
    projectKey: 'PAY',
    projectName: 'Payments API',
    assignee: { displayName: 'Alex Dev', email: 'alex.dev@acme.io' },
    reporter: { displayName: 'Elena Gomez', email: 'elena@acme.io' },
    labels: ['payments', 'reliability', 'stripe'],
    parentKey: 'PAY-390',
    parentSummary: 'Q4 Webhook Reliability',
    createdAt: new Date(Date.now() - 5 * 86_400_000).toISOString(),
    updatedAt: new Date(Date.now() - 35 * 60_000).toISOString(),
    url: `${DEMO_JIRA_SITE}/browse/PAY-418`,
  },
  {
    key: 'PAY-422',
    summary: 'Fix exponential backoff jitter on 429 burst from PSP gateway',
    status: 'In Progress',
    statusCategory: 'in_progress',
    priority: 'Highest',
    issueType: 'Bug',
    projectKey: 'PAY',
    projectName: 'Payments API',
    assignee: { displayName: 'Alex Dev', email: 'alex.dev@acme.io' },
    reporter: { displayName: 'Alex Dev', email: 'alex.dev@acme.io' },
    labels: ['incident-followup', 'sdk'],
    createdAt: new Date(Date.now() - 2 * 86_400_000).toISOString(),
    updatedAt: new Date(Date.now() - 2 * 3_600_000).toISOString(),
    url: `${DEMO_JIRA_SITE}/browse/PAY-422`,
  },
  {
    key: 'PAY-425',
    summary: 'Add Prometheus histogram for outbox dispatch latency',
    status: 'To Do',
    statusCategory: 'todo',
    priority: 'Medium',
    issueType: 'Task',
    projectKey: 'PAY',
    projectName: 'Payments API',
    assignee: { displayName: 'Alex Dev', email: 'alex.dev@acme.io' },
    reporter: { displayName: 'Marek Kowalski', email: 'marek@acme.io' },
    labels: ['observability'],
    createdAt: new Date(Date.now() - 3 * 86_400_000).toISOString(),
    updatedAt: new Date(Date.now() - 18 * 3_600_000).toISOString(),
    url: `${DEMO_JIRA_SITE}/browse/PAY-425`,
  },
  {
    key: 'PAY-409',
    summary: 'Rotate webhook signing secret without zero-downtime drop',
    status: 'Done',
    statusCategory: 'done',
    priority: 'High',
    issueType: 'Task',
    projectKey: 'PAY',
    projectName: 'Payments API',
    assignee: { displayName: 'Alex Dev', email: 'alex.dev@acme.io' },
    reporter: { displayName: 'Elena Gomez', email: 'elena@acme.io' },
    labels: ['security'],
    createdAt: new Date(Date.now() - 11 * 86_400_000).toISOString(),
    updatedAt: new Date(Date.now() - 2 * 86_400_000).toISOString(),
    url: `${DEMO_JIRA_SITE}/browse/PAY-409`,
  },
  {
    key: 'WEB-204',
    summary: 'Upgrade Vite 6 & unify dark/light CSS design tokens across checkout',
    status: 'In Progress',
    statusCategory: 'in_progress',
    priority: 'High',
    issueType: 'Story',
    projectKey: 'WEB',
    projectName: 'Web Checkout',
    assignee: { displayName: 'Alex Dev', email: 'alex.dev@acme.io' },
    reporter: { displayName: 'Alex Dev', email: 'alex.dev@acme.io' },
    labels: ['frontend', 'design-system'],
    createdAt: new Date(Date.now() - 4 * 86_400_000).toISOString(),
    updatedAt: new Date(Date.now() - 4 * 3_600_000).toISOString(),
    url: `${DEMO_JIRA_SITE}/browse/WEB-204`,
  },
  {
    key: 'WEB-211',
    summary: 'Prevent double-submit on Apple Pay modal when network stalls',
    status: 'To Do',
    statusCategory: 'todo',
    priority: 'High',
    issueType: 'Bug',
    projectKey: 'WEB',
    projectName: 'Web Checkout',
    assignee: { displayName: 'Marek Kowalski', email: 'marek@acme.io' },
    reporter: { displayName: 'Alex Dev', email: 'alex.dev@acme.io' },
    labels: ['checkout', 'apple-pay'],
    createdAt: new Date(Date.now() - 1 * 86_400_000).toISOString(),
    updatedAt: new Date(Date.now() - 7 * 3_600_000).toISOString(),
    url: `${DEMO_JIRA_SITE}/browse/WEB-211`,
  },
  {
    key: 'PLAT-112',
    summary: 'Add read-only Jira CLI (acli) tab with boards, statuses & setup guide',
    status: 'In Review',
    statusCategory: 'in_progress',
    priority: 'Medium',
    issueType: 'Story',
    projectKey: 'PLAT',
    projectName: 'Platform & DX',
    assignee: { displayName: 'Alex Dev', email: 'alex.dev@acme.io' },
    reporter: { displayName: 'Alex Dev', email: 'alex.dev@acme.io' },
    labels: ['dx', 'jira-cli'],
    createdAt: new Date(Date.now() - 2 * 86_400_000).toISOString(),
    updatedAt: new Date(Date.now() - 15 * 60_000).toISOString(),
    url: `${DEMO_JIRA_SITE}/browse/PLAT-112`,
  },
  {
    key: 'PLAT-108',
    summary: 'Document Atlassian CLI installation for macOS, Linux & Windows',
    status: 'To Do',
    statusCategory: 'todo',
    priority: 'Low',
    issueType: 'Task',
    projectKey: 'PLAT',
    projectName: 'Platform & DX',
    assignee: { displayName: 'Alex Dev', email: 'alex.dev@acme.io' },
    reporter: { displayName: 'Elena Gomez', email: 'elena@acme.io' },
    labels: ['docs'],
    createdAt: new Date(Date.now() - 6 * 86_400_000).toISOString(),
    updatedAt: new Date(Date.now() - 1 * 86_400_000).toISOString(),
    url: `${DEMO_JIRA_SITE}/browse/PLAT-108`,
  },
  {
    key: 'PAY-390',
    summary: 'Q4 Webhook Reliability & Idempotent Outbox Architecture',
    status: 'In Progress',
    statusCategory: 'in_progress',
    priority: 'High',
    issueType: 'Epic',
    projectKey: 'PAY',
    projectName: 'Payments API',
    assignee: { displayName: 'Elena Gomez', email: 'elena@acme.io' },
    reporter: { displayName: 'Elena Gomez', email: 'elena@acme.io' },
    labels: ['q4-okr', 'reliability'],
    createdAt: new Date(Date.now() - 30 * 86_400_000).toISOString(),
    updatedAt: new Date(Date.now() - 2 * 3_600_000).toISOString(),
    url: `${DEMO_JIRA_SITE}/browse/PAY-390`,
  },
  {
    key: 'WEB-200',
    summary: 'Checkout v3 Design System & Vite 6 Migration',
    status: 'In Progress',
    statusCategory: 'in_progress',
    priority: 'Medium',
    issueType: 'Epic',
    projectKey: 'WEB',
    projectName: 'Web Checkout',
    assignee: { displayName: 'Alex Dev', email: 'alex.dev@acme.io' },
    reporter: { displayName: 'Marek Kowalski', email: 'marek@acme.io' },
    labels: ['frontend', 'migration'],
    createdAt: new Date(Date.now() - 21 * 86_400_000).toISOString(),
    updatedAt: new Date(Date.now() - 6 * 3_600_000).toISOString(),
    url: `${DEMO_JIRA_SITE}/browse/WEB-200`,
  },
  {
    key: 'PLAT-100',
    summary: 'Local-First Developer Cockpit (GitHub + Jira CLI)',
    status: 'To Do',
    statusCategory: 'todo',
    priority: 'High',
    issueType: 'Epic',
    projectKey: 'PLAT',
    projectName: 'Platform & DX',
    assignee: { displayName: 'Alex Dev', email: 'alex.dev@acme.io' },
    reporter: { displayName: 'Alex Dev', email: 'alex.dev@acme.io' },
    labels: ['dx', 'cli'],
    createdAt: new Date(Date.now() - 14 * 86_400_000).toISOString(),
    updatedAt: new Date(Date.now() - 1 * 86_400_000).toISOString(),
    url: `${DEMO_JIRA_SITE}/browse/PLAT-100`,
  },
];

const DEMO_JIRA_DESCRIPTIONS: Record<string, string> = {
  'PAY-418':
    '### Problem\nStripe webhooks occasionally arrive out-of-order or get retried during DB failovers.\n\n### Solution\n- Persist incoming events in `webhook_outbox` with unique `stripe_event_id`\n- Process asynchronously with bounded concurrency\n- Provide dead-letter replay endpoint for ops',
  'PLAT-112':
    '### Goal\nExpose a fast, local-first read-only Jira tab powered by Atlassian CLI (`acli`).\n\n### Scope\n- Guided `acli` install & auth walkthrough\n- My Tasks view (status filters, priorities, JQL)\n- Boards & Sprints view (Kanban columns by status + table)\n- 1-click redirect to Jira Cloud',
};

function computeDemoJiraCounts(items: JiraIssueItem[]): JiraIssuesCounts {
  let todo = 0;
  let inProgress = 0;
  let done = 0;
  let highPriority = 0;
  for (const item of items) {
    if (item.statusCategory === 'todo') todo++;
    else if (item.statusCategory === 'in_progress') inProgress++;
    else if (item.statusCategory === 'done') done++;
    if (/^(highest|high|critical|blocker)$/i.test(item.priority)) highPriority++;
  }
  return { total: items.length, todo, inProgress, done, highPriority };
}
