import type {
  AiProvider,
  AppUpdateStatus,
  AppVersionInfo,
  CustomComment,
  GitHubTeamInfo,
  LaunchTerminalRequest,
  LaunchTerminalResponse,
  LocalEnvInfo,
  MyPrItem,
  MyPrStateFilter,
  MyPrsResponse,
  ProvidersResponse,
  PublishPreview,
  Reel,
  ReviewPrItem,
  ReviewPrsResponse,
  ReviewTone,
  Session,
  SessionSummary,
  UiLang,
} from '@dr/shared';
import { ALL_DEMO_LINE_IDS, DEMO_PR, DEMO_PR_URL, getDemoPack } from '../../demo/data';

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

function buildSession(
  id: string,
  opts: { skipTests: boolean; intro: boolean; provider?: AiProvider; model?: string; lang: UiLang; tone?: ReviewTone },
): Session {
  const tone: ReviewTone = opts.tone ?? 'corporate';
  const pack = getDemoPack(opts.lang, tone);
  const reels: Reel[] = [...(opts.intro ? clone(pack.intro) : []), ...clone(pack.round1)];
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

function findDemoSnippet(s: Session, file: string, line: number, side: 'LEFT' | 'RIGHT') {
  const targetSide = side === 'LEFT' ? 'L' : 'R';
  for (const r of s.reels) {
    for (const seg of r.segments) {
      if (seg.file !== file) continue;
      const idx = seg.lines.findIndex((l) => l.no === line && (l.kind === 'del' ? 'L' : 'R') === targetSide);
      if (idx === -1) continue;
      return seg.lines.slice(Math.max(0, idx - 1), Math.min(seg.lines.length, idx + 2));
    }
  }
  return undefined;
}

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

  for (const r of s.reels) {
    const d = s.decisions[r.id];
    if (!d) continue;
    if (d.verdict === 'bad') {
      for (const sid of d.chosenSuggestionIds) {
        const sug = r.suggestions.find((x) => x.id === sid);
        if (!sug) continue;
        const body = polished && DEMO_POLISHED[lang]?.[sid] ? DEMO_POLISHED[lang][sid] : `**${sug.title}** _(${sug.severity})_\n\n${sug.detail}`;
        if (sug.anchor) {
          const side = sug.anchor.side === 'L' ? 'LEFT' : 'RIGHT';
          inline.push({
            path: sug.anchor.file,
            line: sug.anchor.line,
            side,
            body,
            snippet: findDemoSnippet(s, sug.anchor.file, sug.anchor.line, side),
          });
        } else {
          folded.push({ file: r.title, line: 1, body });
        }
      }
    }
    for (const c of d.customComments) {
      const side = c.side === 'L' ? 'LEFT' : 'RIGHT';
      inline.push({
        path: c.file,
        line: c.line,
        side,
        body: c.body,
        snippet: findDemoSnippet(s, c.file, c.line, side),
      });
    }
  }

  const summaryIntro: Record<UiLang, string> = {
    en: polished
      ? `Thanks for the PR! Overall the retry helper and PR cache are clean and easy to follow. Left ${inline.length} concrete inline suggestion${inline.length === 1 ? '' : 's'} below covering edge cases around error matching, non-idempotent commands, and cache invalidation.`
      : `Review prepared with dopamine-coding: ${Object.keys(s.decisions).length} reels reviewed, ${inline.length} inline comment(s).`,
    pl: polished
      ? `Dzięki za PR! Helper retry i cache metadanych są bardzo czytelne. Zostawiłem ${inline.length} konkretnych komentarzy inline poniżej (dopasowanie błędów, komendy nieidempotentne i odświeżanie cache).`
      : `Review przygotowany w dopamine-coding: ${Object.keys(s.decisions).length} rolek ocenionych, ${inline.length} komentarzy inline.`,
    es: polished
      ? `¡Gracias por el PR! El helper de reintentos y la caché están muy claros. Dejé ${inline.length} sugerencias concretas en línea sobre detección de errores, comandos no idempotentes e invalidación de caché.`
      : `Revisión preparada con dopamine-coding: ${Object.keys(s.decisions).length} reels evaluados, ${inline.length} comentarios en línea.`,
  };

  const summaryLines = [summaryIntro[lang]];
  if (folded.length) {
    summaryLines.push('', '### Notes');
    for (const f of folded) summaryLines.push(`- **${f.file}**: ${f.body}`);
  }
  return { body: summaryLines.join('\n'), inline, folded };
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

export const demoApi = {
  health: async () => ({ ok: true, engine: 'claude-cli' as const }),
  providers: async () => clone(DEMO_PROVIDERS),
  version: async (_refresh = false): Promise<AppVersionInfo> => ({
    version: '0.1.0',
    branch: 'demo',
    currentSha: null,
    currentShortSha: 'demo',
    currentDate: null,
    currentSubject: 'Interactive static demo',
    upstream: null,
    remoteSha: null,
    remoteShortSha: null,
    remoteDate: null,
    remoteSubject: null,
    commitsBehind: 0,
    commitsAhead: 0,
    dirty: false,
    updateAvailable: false,
    canUpdate: false,
    blockedReason: 'demo',
    repoUrl: 'https://github.com/jkpawlowski96/DopamineCodeReview',
    managedService: null,
    checkedAt: new Date().toISOString(),
  }),
  updateStatus: async (): Promise<AppUpdateStatus> => ({ state: 'idle' }),
  startUpdate: async (): Promise<AppUpdateStatus> => ({ state: 'idle' }),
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
  undo: async (id: string, reelId: string): Promise<Session> => {
    const s = must(id);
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

export { DEMO_PR_URL };
