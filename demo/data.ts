import type { PrInfo, PrMap, Reel, ReviewTone, Segment, StorySlide, UiLang } from '@dr/shared';

export const DEMO_PR_URL = 'https://github.com/jkpawlowski96/DopamineCodeReview/pull/1';

export const DEMO_PR: PrInfo = {
  owner: 'jkpawlowski96',
  repo: 'DopamineCodeReview',
  number: 1,
  title: 'Add retry with backoff and PR metadata cache for GitHub CLI',
  body: `Adds automatic retries with exponential backoff for transient gh / git CLI failures and an in-memory 60-second TTL cache for PR metadata lookups.

Why:
- Reviewers running parallel batches occasionally hit transient GitHub 502/503 responses or ECONNRESET during gh pr view / gh pr diff.
- Re-opening or refreshing the same PR repeatedly re-fetches identical PR metadata from GitHub within seconds.

Changes:
1. server/src/retry.ts: New withRetry helper with exponential backoff (3 attempts, 400ms base, 4s cap) and isTransientError matcher.
2. server/src/github.ts: Wrap sh() calls in withRetry and cache fetchPrInfo() responses for 60 seconds.`,
  baseRef: 'main',
  headSha: 'f2dedf9af4466138db9eb366c90a486eb9b9aea5',
  url: DEMO_PR_URL,
};

// Dokładne segmenty z prawdziwego PR #1 (commit f2dedf9)
const SEG_RETRY_MATCHER: Segment = {
  file: 'server/src/retry.ts',
  side: 'R',
  startLine: 1,
  endLine: 13,
  changed: true,
  label: 'transient matcher',
  lines: [
    { no: 1, kind: 'add', text: 'export interface RetryOptions {' },
    { no: 2, kind: 'add', text: '  attempts?: number;' },
    { no: 3, kind: 'add', text: '  baseMs?: number;' },
    { no: 4, kind: 'add', text: '  maxMs?: number;' },
    { no: 5, kind: 'add', text: '  shouldRetry?: (err: unknown) => boolean;' },
    { no: 6, kind: 'add', text: '}' },
    { no: 7, kind: 'add', text: '' },
    { no: 8, kind: 'add', text: "const TRANSIENT_PATTERNS = ['timeout', 'ECONNRESET', '502', '503', 'rate limit'];" },
    { no: 9, kind: 'add', text: '' },
    { no: 10, kind: 'add', text: 'export function isTransientError(err: unknown): boolean {' },
    { no: 11, kind: 'add', text: '  const msg = err instanceof Error ? err.message : String(err);' },
    { no: 12, kind: 'add', text: '  return TRANSIENT_PATTERNS.some((p) => msg.toLowerCase().includes(p.toLowerCase()));' },
    { no: 13, kind: 'add', text: '}' },
  ],
};

const SEG_RETRY_LOOP: Segment = {
  file: 'server/src/retry.ts',
  side: 'R',
  startLine: 15,
  endLine: 33,
  changed: true,
  label: 'backoff loop',
  lines: [
    { no: 15, kind: 'add', text: 'export async function withRetry<T>(fn: () => Promise<T>, opts: RetryOptions = {}): Promise<T> {' },
    { no: 16, kind: 'add', text: '  const attempts = opts.attempts ?? 3;' },
    { no: 17, kind: 'add', text: '  const baseMs = opts.baseMs ?? 400;' },
    { no: 18, kind: 'add', text: '  const maxMs = opts.maxMs ?? 4_000;' },
    { no: 19, kind: 'add', text: '  const shouldRetry = opts.shouldRetry ?? isTransientError;' },
    { no: 20, kind: 'add', text: '' },
    { no: 21, kind: 'add', text: '  let lastErr: unknown;' },
    { no: 22, kind: 'add', text: '  for (let i = 0; i < attempts; i++) {' },
    { no: 23, kind: 'add', text: '    try {' },
    { no: 24, kind: 'add', text: '      return await fn();' },
    { no: 25, kind: 'add', text: '    } catch (err) {' },
    { no: 26, kind: 'add', text: '      lastErr = err;' },
    { no: 27, kind: 'add', text: '      if (i === attempts - 1 || !shouldRetry(err)) throw err;' },
    { no: 28, kind: 'add', text: '      const delay = Math.min(maxMs, baseMs * 2 ** i);' },
    { no: 29, kind: 'add', text: '      await new Promise((r) => setTimeout(r, delay));' },
    { no: 30, kind: 'add', text: '    }' },
    { no: 31, kind: 'add', text: '  }' },
    { no: 32, kind: 'add', text: '  throw lastErr;' },
    { no: 33, kind: 'add', text: '}' },
  ],
};

const SEG_GH_SH: Segment = {
  file: 'server/src/github.ts',
  side: 'R',
  startLine: 20,
  endLine: 27,
  changed: true,
  label: 'caller: sh()',
  lines: [
    { no: 21, kind: 'ctx', text: 'async function sh(cmd: string, args: string[], cwd?: string): Promise<string> {' },
    { no: 19, kind: 'del', text: '  const { stdout } = await run(cmd, args, { cwd, maxBuffer: 256 * 1024 * 1024 });' },
    { no: 22, kind: 'add', text: '  const { stdout } = await withRetry(() => run(cmd, args, { cwd, maxBuffer: 256 * 1024 * 1024 }), {' },
    { no: 23, kind: 'add', text: '    attempts: 3,' },
    { no: 24, kind: 'add', text: '    baseMs: 400,' },
    { no: 25, kind: 'add', text: '  });' },
    { no: 26, kind: 'ctx', text: '  return stdout;' },
    { no: 27, kind: 'ctx', text: '}' },
  ],
};

const SEG_GH_CACHE_DECL: Segment = {
  file: 'server/src/github.ts',
  side: 'R',
  startLine: 6,
  endLine: 14,
  changed: true,
  label: 'cache map',
  lines: [
    { no: 6, kind: 'ctx', text: "import type { FileDiff, PrInfo } from '@dr/shared';" },
    { no: 7, kind: 'add', text: "import { withRetry } from './retry.js';" },
    { no: 9, kind: 'ctx', text: 'const run = promisify(execFile);' },
    { no: 11, kind: 'ctx', text: "export const DATA_DIR = process.env.DR_DATA_DIR ?? path.join(homedir(), '.dopamine-review');" },
    { no: 12, kind: 'add', text: 'const PR_CACHE_TTL_MS = 60_000;' },
    { no: 13, kind: 'add', text: 'const prCache = new Map<string, { value: PrInfo; expiresAt: number }>();' },
  ],
};

const SEG_GH_FETCH_PR: Segment = {
  file: 'server/src/github.ts',
  side: 'R',
  startLine: 29,
  endLine: 42,
  changed: true,
  label: 'fetchPrInfo()',
  lines: [
    { no: 29, kind: 'ctx', text: 'export async function fetchPrInfo(url: string): Promise<PrInfo> {' },
    { no: 30, kind: 'ctx', text: '  const { owner, repo, number } = parsePrUrl(url);' },
    { no: 31, kind: 'add', text: '  const key = `${owner}/${repo}#${number}`;' },
    { no: 32, kind: 'add', text: '  const hit = prCache.get(key);' },
    { no: 33, kind: 'add', text: '  if (hit && hit.expiresAt > Date.now()) return hit.value;' },
    { no: 34, kind: 'ctx', text: "  const out = await sh('gh', [" },
    { no: 35, kind: 'ctx', text: "    'pr', 'view', String(number), '--repo', `${owner}/${repo}`," },
    { no: 36, kind: 'ctx', text: "    '--json', 'title,body,baseRefName,headRefOid,url'," },
    { no: 37, kind: 'ctx', text: '  ]);' },
    { no: 38, kind: 'ctx', text: '  const j = JSON.parse(out);' },
    { no: 30, kind: 'del', text: "  return { owner, repo, number, title: j.title, body: j.body ?? '', baseRef: j.baseRefName, headSha: j.headRefOid, url: j.url };" },
    { no: 39, kind: 'add', text: "  const info: PrInfo = { owner, repo, number, title: j.title, body: j.body ?? '', baseRef: j.baseRefName, headSha: j.headRefOid, url: j.url };" },
    { no: 40, kind: 'add', text: '  prCache.set(key, { value: info, expiresAt: Date.now() + PR_CACHE_TTL_MS });' },
    { no: 41, kind: 'add', text: '  return info;' },
    { no: 42, kind: 'ctx', text: '}' },
  ],
};

const SEG_UNCHANGED_WORKTREE: Segment = {
  file: 'server/src/github.ts',
  side: 'R',
  startLine: 68,
  endLine: 77,
  changed: false,
  label: 'unchanged caller: ensureWorktree()',
  lines: [
    { no: 68, kind: 'ctx', text: '  if (!existsSync(repoDir)) {' },
    { no: 69, kind: 'ctx', text: "    await sh('gh', ['repo', 'clone', `${pr.owner}/${pr.repo}`, repoDir, '--', '--depth=1', '--filter=blob:none', '--no-checkout']);" },
    { no: 70, kind: 'ctx', text: '  }' },
    { no: 71, kind: 'ctx', text: "  await sh('git', ['fetch', '--depth=1', 'origin', `pull/${pr.number}/head`], repoDir);" },
    { no: 72, kind: 'ctx', text: "  await sh('git', ['worktree', 'add', '--detach', '--no-checkout', wtDir, 'FETCH_HEAD'], repoDir);" },
    { no: 73, kind: 'ctx', text: '  const dirs = process.env.DR_FULL_CHECKOUT ? [] : sparseDirs(files);' },
    { no: 74, kind: 'ctx', text: "  if (dirs.length) await sh('git', ['sparse-checkout', 'set', '--cone', ...dirs], wtDir);" },
    { no: 75, kind: 'ctx', text: "  await sh('git', ['checkout'], wtDir);" },
  ],
};

const SEG_UNCHANGED_RESET: Segment = {
  file: 'server/src/sessions.ts',
  side: 'R',
  startLine: 410,
  endLine: 419,
  changed: false,
  label: 'unchanged caller: SessionManager.reset()',
  lines: [
    { no: 413, kind: 'ctx', text: '    void (async () => {' },
    { no: 414, kind: 'ctx', text: '      const pr = await this.deps.fetchPrInfo(s.pr.url);' },
    { no: 415, kind: 'ctx', text: '      if (!this.alive(st, gen)) return;' },
    { no: 416, kind: 'ctx', text: '      s.pr = pr;' },
    { no: 417, kind: 'ctx', text: '      await this.prepare(st);' },
    { no: 418, kind: 'ctx', text: '    })().catch((e) => this.fail(st, e, gen));' },
  ],
};

function linesOf(segs: Segment[]): string[] {
  const out: string[] = [];
  for (const s of segs) {
    if (!s.changed) continue;
    for (const l of s.lines) {
      if (l.kind === 'add') out.push(`${s.file}:R:${l.no}`);
      else if (l.kind === 'del') out.push(`${s.file}:L:${l.no}`);
    }
  }
  return out;
}

export const ALL_DEMO_LINE_IDS = Array.from(
  new Set(linesOf([SEG_RETRY_MATCHER, SEG_RETRY_LOOP, SEG_GH_SH, SEG_GH_CACHE_DECL, SEG_GH_FETCH_PR])),
);

export interface DemoPack {
  prMap: PrMap;
  intro: Reel[];
  round1: Reel[];
  round2: Reel[];
  skipTake: Record<string, Reel>;
  unsureTake: Record<string, Reel>;
}

const PACKS: Record<UiLang, DemoPack> = {
  en: {
    prMap: {
      summary: 'Adds exponential-backoff retries to all GitHub CLI calls and introduces a 60-second in-memory cache for PR metadata.',
      modules: [
        { name: 'Retry helper', files: ['server/src/retry.ts'], role: 'Transient error matcher and exponential backoff loop' },
        { name: 'GitHub client', files: ['server/src/github.ts'], role: 'Wraps CLI execution with retries and caches PR metadata' },
      ],
      designDecisions: [
        'Retries are applied globally inside sh() rather than per-command.',
        'PR metadata is cached in a process-local Map with a fixed 60s TTL and no bypass option.',
      ],
      dependencies: [
        { from: 'server/src/github.ts', to: 'server/src/retry.ts', note: 'sh() delegates every gh/git call to withRetry()' },
        { from: 'server/src/sessions.ts', to: 'server/src/github.ts', note: 'reset() relies on fetchPrInfo() returning fresh headSha' },
      ],
    },
    intro: [
      {
        id: 'demo-i0',
        round: 1,
        kind: 'intro',
        title: '📦 PR at a glance',
        intro: { what: 'Add retry with backoff and PR metadata cache for GitHub CLI' },
        segments: [],
        suggestions: [],
        coversLineIds: [],
        story: {
          style: 'glance',
          emoji: '📦',
          headline: 'Add retry with backoff and PR metadata cache for GitHub CLI',
          body: 'Adds automatic retries with exponential backoff for transient gh / git CLI failures and an in-memory 60-second TTL cache for PR metadata lookups.',
          facts: ['📄 2 files', '➕ 46  ➖ 2', '⚠️ no test files changed', '✏️ retry.ts +33/−0', '✏️ github.ts +13/−2'],
        },
      },
      {
        id: 'demo-i1',
        round: 1,
        kind: 'intro',
        title: 'How requests flow now',
        intro: { what: 'Flow of GitHub CLI calls with cache and retry' },
        segments: [],
        suggestions: [],
        coversLineIds: [],
        story: {
          style: 'flow',
          emoji: '🔀',
          headline: 'Cache first, then retry on blips',
          body: 'Metadata lookups hit the 60s cache before invoking gh; every shell command retries transient errors.',
          steps: [
            { emoji: '🔍', label: 'PR URL' },
            { emoji: '⚡', label: '60s Map cache' },
            { emoji: '🔁', label: 'withRetry (3x)' },
            { emoji: '🐙', label: 'gh / git CLI' },
          ],
        },
      },
      {
        id: 'demo-i2',
        round: 1,
        kind: 'intro',
        title: 'Before vs after',
        intro: { what: 'How transient errors and repeated lookups behave' },
        segments: [],
        suggestions: [],
        coversLineIds: [],
        story: {
          style: 'compare',
          emoji: '⚖️',
          headline: 'Resilient to 502/503, fewer gh calls',
          body: 'One network hiccup no longer aborts the whole PR session.',
          before: 'A single GitHub 503 or ECONNRESET failed the session, and repeated opens called gh pr view every time.',
          after: 'Transient failures back off exponentially up to 3 attempts, and PR metadata is reused for 60 seconds.',
        },
      },
      {
        id: 'demo-i3',
        round: 1,
        kind: 'intro',
        title: 'By the numbers',
        intro: { what: 'Key parameters introduced in this PR' },
        segments: [],
        suggestions: [],
        coversLineIds: [],
        story: {
          style: 'stat',
          emoji: '📊',
          headline: 'Small surface, clear thresholds',
          body: 'All retry and caching parameters are hardcoded constants for now.',
          stats: [
            { value: '3', label: 'max retry attempts' },
            { value: '400ms', label: 'initial backoff' },
            { value: '60s', label: 'PR metadata TTL' },
          ],
        },
      },
    ],
    round1: [
      {
        id: 'demo-r1-1',
        round: 1,
        kind: 'hunk',
        style: 'edge_cases',
        widget: {
          cases: [
            { scenario: 'HTTP 502 / 503 / ECONNRESET', status: 'ok', note: 'Matched case-insensitively' },
            { scenario: 'PR URL containing "503" on 404', status: 'warn', note: 'Bare substring false-positive' },
            { scenario: 'Code only in err.stderr', status: 'missing', note: 'Only checks err.message' },
          ],
        },
        title: 'Transient error pattern matcher',
        intro: {
          what: 'Defines RetryOptions and matches transient CLI errors by case-insensitive substrings.',
          why: 'Prevents retrying permanent failures like auth errors or invalid PR URLs.',
          watch: 'Substring matching on bare "502"/"503" can false-positive on PR numbers or file paths.',
        },
        segments: [SEG_RETRY_MATCHER],
        suggestions: [
          {
            id: 's-r1-1a',
            title: 'Bare "502"/"503" matches PR numbers and paths',
            detail: 'Checking includes("503") matches errors mentioning PR #503 or line 503; match HTTP status patterns instead.',
            severity: 'major',
            anchor: { file: 'server/src/retry.ts', line: 8, side: 'R' },
          },
          {
            id: 's-r1-1b',
            title: 'execFile errors put CLI output in err.stderr',
            detail: 'Node execFile often leaves GitHub HTTP codes in err.stderr rather than err.message alone.',
            severity: 'minor',
            anchor: { file: 'server/src/retry.ts', line: 11, side: 'R' },
          },
        ],
        coversLineIds: linesOf([SEG_RETRY_MATCHER]),
        layout: {
          blocks: [
            { id: 'code0', type: 'code', seg: 0, col: 1, row: 1, w: 7, h: 8 },
            { id: 'intro', type: 'intro', col: 8, row: 1, w: 5, h: 3 },
            { id: 'note0', type: 'note', title: 'False-positive risk', body: 'Any stderr containing `pull/503` triggers 3 retries even on a permanent 404.', tone: 'warn', col: 8, row: 4, w: 5, h: 2 },
            { id: 'sugg', type: 'suggestions', col: 8, row: 6, w: 5, h: 3 },
          ],
          links: [{ from: { block: 'code0', line: 8, side: 'R' }, to: { block: 'note0' }, kind: 'depends', label: 'matches' }],
        },
      },
      {
        id: 'demo-r1-2',
        round: 1,
        kind: 'hunk',
        style: 'bug_hunt',
        widget: {
          risk: 'high',
          trigger: 'When `git worktree add` fails partway, global retry in `sh()` replays a non-idempotent command.',
        },
        title: 'Exponential backoff wired into sh()',
        intro: {
          what: 'Adds withRetry() exponential backoff and wraps every gh/git invocation in sh().',
          why: 'Automatically recovers from brief network drops or rate limits.',
          watch: 'Backoff has no jitter, and sh() also runs non-idempotent commands like git worktree add.',
        },
        segments: [SEG_GH_SH, SEG_RETRY_LOOP],
        suggestions: [
          {
            id: 's-r1-2a',
            title: 'Add jitter to exponential backoff delay',
            detail: 'Parallel callers failing together will retry in lockstep at 400ms and 800ms without random jitter.',
            severity: 'minor',
            anchor: { file: 'server/src/retry.ts', line: 28, side: 'R' },
          },
          {
            id: 's-r1-2b',
            title: 'sh() retries non-idempotent git commands too',
            detail: 'If git worktree add fails partway through, retrying inside sh() may fail with "already exists".',
            severity: 'major',
            anchor: { file: 'server/src/github.ts', line: 22, side: 'R' },
          },
          {
            id: 's-r1-2c',
            title: 'Zero attempts silently throws undefined',
            detail: 'Guard against attempts < 1 so lastErr is never thrown as undefined.',
            severity: 'info',
            anchor: { file: 'server/src/retry.ts', line: 16, side: 'R' },
          },
        ],
        coversLineIds: linesOf([SEG_GH_SH, SEG_RETRY_LOOP]),
        layout: {
          blocks: [
            { id: 'code0', type: 'code', seg: 0, col: 1, row: 1, w: 6, h: 4 },
            { id: 'intro', type: 'intro', col: 1, row: 5, w: 6, h: 4 },
            { id: 'code1', type: 'code', seg: 1, col: 7, row: 1, w: 6, h: 5 },
            { id: 'sugg', type: 'suggestions', col: 7, row: 6, w: 6, h: 3 },
          ],
          links: [{ from: { block: 'code0', line: 22, side: 'R' }, to: { block: 'code1', line: 15, side: 'R' }, kind: 'calls', label: 'retries' }],
        },
      },
      {
        id: 'demo-r1-3',
        round: 1,
        kind: 'hunk',
        title: '60-second in-memory PR metadata cache',
        intro: {
          what: 'Caches parsed PrInfo objects in a module-level Map keyed by owner/repo#number for 60s.',
          why: 'Avoids redundant gh pr view calls when opening or refreshing the same PR.',
          watch: 'Session reset() expects fresh commits, but will get a stale headSha for up to 60 seconds.',
        },
        segments: [SEG_GH_CACHE_DECL, SEG_GH_FETCH_PR],
        suggestions: [
          {
            id: 's-r1-3a',
            title: 'Session reset() gets stale headSha for 60s',
            detail: 'Pass a bypassCache flag from reset() so pushing new commits to a PR is immediately visible.',
            severity: 'major',
            anchor: { file: 'server/src/github.ts', line: 33, side: 'R' },
          },
          {
            id: 's-r1-3b',
            title: 'No unit tests added for retry or cache',
            detail: 'Add vitest coverage for backoff timing, error matching, and TTL expiration.',
            severity: 'minor',
            anchor: { file: 'server/src/github.ts', line: 40, side: 'R' },
          },
        ],
        coversLineIds: linesOf([SEG_GH_CACHE_DECL, SEG_GH_FETCH_PR]),
        layout: {
          blocks: [
            { id: 'code0', type: 'code', seg: 0, col: 1, row: 1, w: 6, h: 3 },
            { id: 'code1', type: 'code', seg: 1, col: 1, row: 4, w: 6, h: 5 },
            { id: 'intro', type: 'intro', col: 7, row: 1, w: 6, h: 3 },
            { id: 'note0', type: 'note', title: 'Impact on Reset', body: '`SessionManager.reset()` promises to pick up new commits, which collides with a 60s cache.', tone: 'warn', col: 7, row: 4, w: 6, h: 2 },
            { id: 'sugg', type: 'suggestions', col: 7, row: 6, w: 6, h: 3 },
          ],
          links: [
            { from: { block: 'code0', line: 13, side: 'R' }, to: { block: 'code1', line: 32, side: 'R' }, kind: 'data', label: 'reads/writes' },
            { from: { block: 'code1', line: 33, side: 'R' }, to: { block: 'note0' }, kind: 'conflict', label: 'stale SHA' },
          ],
        },
      },
    ],
    round2: [
      {
        id: 'demo-r2-1',
        round: 2,
        kind: 'context',
        title: 'Reset flow hits the new 60s cache',
        intro: {
          what: 'Shows unchanged SessionManager.reset() calling the newly cached fetchPrInfo().',
          why: 'Users click Reset right after pushing fixes, expecting the latest commit SHA.',
          watch: 'Without cache invalidation, Reset silently re-reviews the old commit for a full minute.',
        },
        segments: [SEG_UNCHANGED_RESET, SEG_GH_FETCH_PR],
        suggestions: [
          {
            id: 's-r2-1a',
            title: 'Expose bypassCache option on fetchPrInfo',
            detail: 'Let reset() call fetchPrInfo(url, { fresh: true }) while normal opens still benefit from caching.',
            severity: 'major',
            anchor: { file: 'server/src/github.ts', line: 29, side: 'R' },
          },
        ],
        coversLineIds: [],
        layout: {
          blocks: [
            { id: 'code0', type: 'code', seg: 0, col: 1, row: 1, w: 6, h: 4 },
            { id: 'intro', type: 'intro', col: 1, row: 5, w: 6, h: 4 },
            { id: 'code1', type: 'code', seg: 1, col: 7, row: 1, w: 6, h: 5 },
            { id: 'sugg', type: 'suggestions', col: 7, row: 6, w: 6, h: 3 },
          ],
          links: [{ from: { block: 'code0', line: 414, side: 'R' }, to: { block: 'code1', line: 33, side: 'R' }, kind: 'conflict', label: 'stale hit' }],
        },
      },
      {
        id: 'demo-r2-2',
        round: 2,
        kind: 'decision',
        title: 'Should retries live inside sh() or per caller?',
        intro: {
          what: 'Evaluates retrying every command inside sh() versus only read-only GitHub queries.',
          why: 'ensureWorktree() runs stateful git clone and worktree add through the same sh() helper.',
          watch: 'Decide whether sh() should accept a { retry: boolean } flag opted into by read-only calls.',
        },
        segments: [SEG_UNCHANGED_WORKTREE],
        suggestions: [
          {
            id: 's-r2-2a',
            title: 'Make retries opt-in for read-only commands',
            detail: 'Enable retry in fetchPrInfo, fetchDiff, and git fetch, but keep local worktree creation single-shot.',
            severity: 'minor',
            anchor: { file: 'server/src/github.ts', line: 72, side: 'R' },
          },
        ],
        coversLineIds: [],
        layout: {
          blocks: [
            { id: 'code0', type: 'code', seg: 0, col: 1, row: 1, w: 7, h: 5 },
            { id: 'intro', type: 'intro', col: 8, row: 1, w: 5, h: 4 },
            { id: 'note0', type: 'note', title: 'Design question', body: 'Is automatic retry safe for local filesystem mutations like `git worktree add`?', tone: 'question', col: 1, row: 6, w: 7, h: 3 },
            { id: 'sugg', type: 'suggestions', col: 8, row: 5, w: 5, h: 4 },
          ],
          links: [{ from: { block: 'code0', line: 72, side: 'R' }, to: { block: 'note0' }, kind: 'relates', label: 'stateful' }],
        },
      },
    ],
    skipTake: {
      'demo-r1-1': {
        id: 'demo-r1-1-skip',
        round: 1,
        kind: 'hunk',
        title: 'Fresh take: error classification edge cases',
        intro: {
          what: 'Re-examines isTransientError() strictly from an error-handling and stderr perspective.',
          why: 'In Node child_process, gh CLI errors store details on err.stderr, not just err.message.',
          watch: 'Verify both false negatives (missing stderr) and false positives (bare status digits).',
        },
        segments: [SEG_RETRY_MATCHER],
        suggestions: [
          {
            id: 's-r1-1-sk',
            title: 'Inspect err.stderr alongside err.message',
            detail: 'Combine err.message and (err as { stderr?: string }).stderr before checking transient patterns.',
            severity: 'major',
            anchor: { file: 'server/src/retry.ts', line: 11, side: 'R' },
          },
        ],
        coversLineIds: linesOf([SEG_RETRY_MATCHER]),
      },
      'demo-r1-2': {
        id: 'demo-r1-2-skip',
        round: 1,
        kind: 'hunk',
        title: 'Fresh take: backoff timing & cancellation',
        intro: {
          what: 'Looks at the worst-case latency (400ms + 800ms) and lack of AbortSignal support.',
          why: 'A reset or server shutdown cannot interrupt an active retry sleep.',
          watch: 'Check if 3 attempts with 400ms base is fast enough for interactive PR loading.',
        },
        segments: [SEG_GH_SH, SEG_RETRY_LOOP],
        suggestions: [
          {
            id: 's-r1-2-sk',
            title: 'Keep backoff bounded with random jitter',
            detail: 'Multiply delay by 0.75–1.25 to avoid synchronized retry spikes during rate limits.',
            severity: 'minor',
            anchor: { file: 'server/src/retry.ts', line: 28, side: 'R' },
          },
        ],
        coversLineIds: linesOf([SEG_GH_SH, SEG_RETRY_LOOP]),
      },
      'demo-r1-3': {
        id: 'demo-r1-3-skip',
        round: 1,
        kind: 'hunk',
        title: 'Fresh take: cache lifecycle & memory bounds',
        intro: {
          what: 'Focuses on prCache storage growth and stale entries over long server lifetimes.',
          why: 'Expired entries stay in the Map until the same PR URL is requested again.',
          watch: 'Consider a small max-entries cap or deleting expired entries on read.',
        },
        segments: [SEG_GH_CACHE_DECL, SEG_GH_FETCH_PR],
        suggestions: [
          {
            id: 's-r1-3-sk',
            title: 'Delete expired entry on cache miss',
            detail: 'Call prCache.delete(key) when hit.expiresAt <= Date.now() and cap map size.',
            severity: 'info',
            anchor: { file: 'server/src/github.ts', line: 33, side: 'R' },
          },
        ],
        coversLineIds: linesOf([SEG_GH_CACHE_DECL, SEG_GH_FETCH_PR]),
      },
    },
    unsureTake: {
      'demo-r1-1': {
        id: 'demo-r1-1-unsure',
        round: 1,
        kind: 'context',
        title: 'Explained simpler: how transient errors are detected',
        intro: {
          what: 'When gh fails, this function checks if the error text looks temporary (like 503 or timeout).',
          why: 'Temporary errors are worth retrying; typos or missing permissions are not.',
          watch: 'Because it only checks substrings, even a PR numbered #503 could accidentally match "503".',
        },
        segments: [SEG_RETRY_MATCHER],
        suggestions: [
          {
            id: 's-r1-1-un',
            title: 'Use stricter regex like /\\bHTTP 50[23]\\b/',
            detail: 'Prevents accidental retries when a PR number or path contains 502 or 503.',
            severity: 'major',
            anchor: { file: 'server/src/retry.ts', line: 8, side: 'R' },
          },
        ],
        coversLineIds: linesOf([SEG_RETRY_MATCHER]),
      },
      'demo-r1-2': {
        id: 'demo-r1-2-unsure',
        round: 1,
        kind: 'context',
        title: 'Explained simpler: what sh() actually runs',
        intro: {
          what: 'Before this PR, sh() ran gh/git once; now it retries up to 3 times with 0.4s then 0.8s waits.',
          why: 'Also shown below: ensureWorktree() uses sh() to create local git worktrees.',
          watch: 'Retrying network fetches is great, but retrying git worktree add can collide with partial folders.',
        },
        segments: [SEG_GH_SH, SEG_RETRY_LOOP, SEG_UNCHANGED_WORKTREE],
        suggestions: [
          {
            id: 's-r1-2-un',
            title: 'Only retry network commands, not worktree add',
            detail: 'Pass a retry flag to sh() so local git mutations do not retry blindly.',
            severity: 'major',
            anchor: { file: 'server/src/github.ts', line: 22, side: 'R' },
          },
        ],
        coversLineIds: linesOf([SEG_GH_SH, SEG_RETRY_LOOP]),
      },
      'demo-r1-3': {
        id: 'demo-r1-3-unsure',
        round: 1,
        kind: 'context',
        title: 'Explained simpler: why the 60s cache affects Reset',
        intro: {
          what: 'fetchPrInfo() now remembers the PR details for 60 seconds instead of asking GitHub again.',
          why: 'Shown alongside: SessionManager.reset() calls fetchPrInfo() to load newly pushed commits.',
          watch: 'If you push a commit and hit Reset within 60 seconds, the cache returns the old commit SHA.',
        },
        segments: [SEG_GH_CACHE_DECL, SEG_GH_FETCH_PR, SEG_UNCHANGED_RESET],
        suggestions: [
          {
            id: 's-r1-3-un',
            title: 'Let reset() bypass the 60s PR cache',
            detail: 'Add an optional fresh=true argument so Reset always reads the latest commit from GitHub.',
            severity: 'major',
            anchor: { file: 'server/src/github.ts', line: 33, side: 'R' },
          },
        ],
        coversLineIds: linesOf([SEG_GH_CACHE_DECL, SEG_GH_FETCH_PR]),
      },
    },
  },

  pl: {
    prMap: {
      summary: 'Dodaje automatyczne ponawianie wywołań GitHub CLI z backoffem wykładniczym oraz 60-sekundowy cache metadanych PR w pamięci.',
      modules: [
        { name: 'Helper retry', files: ['server/src/retry.ts'], role: 'Wykrywanie błędów przejściowych i pętla backoff' },
        { name: 'Klient GitHub', files: ['server/src/github.ts'], role: 'Opakowanie wywołań CLI w retry oraz cache metadanych PR' },
      ],
      designDecisions: [
        'Ponawianie działa globalnie wewnątrz sh() zamiast selektywnie per komenda.',
        'Metadane PR są cache’owane w lokalnej mapie ze stałym TTL 60s bez opcji pominięcia.',
      ],
      dependencies: [
        { from: 'server/src/github.ts', to: 'server/src/retry.ts', note: 'sh() deleguje każde wywołanie gh/git do withRetry()' },
        { from: 'server/src/sessions.ts', to: 'server/src/github.ts', note: 'reset() oczekuje świeżego headSha z fetchPrInfo()' },
      ],
    },
    intro: [
      {
        id: 'demo-i0',
        round: 1,
        kind: 'intro',
        title: '📦 PR w skrócie',
        intro: { what: 'Retry z backoffem i cache metadanych PR dla GitHub CLI' },
        segments: [],
        suggestions: [],
        coversLineIds: [],
        story: {
          style: 'glance',
          emoji: '📦',
          headline: 'Retry z backoffem i cache metadanych PR dla GitHub CLI',
          body: 'Dodaje automatyczne ponawianie przy przejściowych błędach gh / git oraz 60-sekundowy cache w pamięci dla pobierania informacji o PR.',
          facts: ['📄 2 pliki', '➕ 46  ➖ 2', '⚠️ brak zmian w testach', '✏️ retry.ts +33/−0', '✏️ github.ts +13/−2'],
        },
      },
      {
        id: 'demo-i1',
        round: 1,
        kind: 'intro',
        title: 'Jak teraz płyną zapytania',
        intro: { what: 'Przepływ wywołań GitHub CLI z cache i ponawianiem' },
        segments: [],
        suggestions: [],
        coversLineIds: [],
        story: {
          style: 'flow',
          emoji: '🔀',
          headline: 'Najpierw cache, potem retry na błędy sieciowe',
          body: 'Pobieranie metadanych sprawdza 60-sekundowy cache przed wywołaniem gh; każda komenda powtarza błędy przejściowe.',
          steps: [
            { emoji: '🔍', label: 'Link do PR' },
            { emoji: '⚡', label: 'Cache Map 60s' },
            { emoji: '🔁', label: 'withRetry (3x)' },
            { emoji: '🐙', label: 'gh / git CLI' },
          ],
        },
      },
      {
        id: 'demo-i2',
        round: 1,
        kind: 'intro',
        title: 'Przed i po zmianie',
        intro: { what: 'Jak zachowują się błędy przejściowe i ponowne otwarcia' },
        segments: [],
        suggestions: [],
        coversLineIds: [],
        story: {
          style: 'compare',
          emoji: '⚖️',
          headline: 'Odporność na 502/503 i mniej wywołań gh',
          body: 'Pojedyncza czkawka sieciowa nie przerywa już całej sesji review.',
          before: 'Pojedyncze 503 z GitHuba lub ECONNRESET kończyło sesję błędem, a każde otwarcie znowu wołało gh pr view.',
          after: 'Błędy przejściowe są ponawiane do 3 razy z backoffem, a metadane PR są pamiętane przez 60 sekund.',
        },
      },
      {
        id: 'demo-i3',
        round: 1,
        kind: 'intro',
        title: 'W liczbach',
        intro: { what: 'Główne parametry wprowadzone w tym PR' },
        segments: [],
        suggestions: [],
        coversLineIds: [],
        story: {
          style: 'stat',
          emoji: '📊',
          headline: 'Mały zakres, jasne progi',
          body: 'Wszystkie progi ponawiania i TTL cache są na razie stałymi w kodzie.',
          stats: [
            { value: '3', label: 'maks. próby retry' },
            { value: '400ms', label: 'bazowy backoff' },
            { value: '60s', label: 'TTL cache PR' },
          ],
        },
      },
    ],
    round1: [
      {
        id: 'demo-r1-1',
        round: 1,
        kind: 'hunk',
        title: 'Rozpoznawanie błędów przejściowych',
        intro: {
          what: 'Definiuje RetryOptions i sprawdza błędy przejściowe przez szukanie podciągów w treści błędu.',
          why: 'Unika ponawiania błędów stałych, takich jak brak uprawnień czy zły adres PR.',
          watch: 'Gołe "502"/"503" mogą dać fałszywy alarm na numerze PR #503 lub ścieżce pliku.',
        },
        segments: [SEG_RETRY_MATCHER],
        suggestions: [
          {
            id: 's-r1-1a',
            title: 'Gołe "502"/"503" łapią numery PR i ścieżki',
            detail: 'includes("503") dopasuje nawet błąd 404 z linkiem pull/503 — lepiej dopasować wzorzec kodu HTTP.',
            severity: 'major',
            anchor: { file: 'server/src/retry.ts', line: 8, side: 'R' },
          },
          {
            id: 's-r1-1b',
            title: 'execFile często wpisuje odpowiedź CLI do err.stderr',
            detail: 'Node execFile może trzymać kod błędu GitHuba w err.stderr, a nie w samym err.message.',
            severity: 'minor',
            anchor: { file: 'server/src/retry.ts', line: 11, side: 'R' },
          },
        ],
        coversLineIds: linesOf([SEG_RETRY_MATCHER]),
        layout: {
          blocks: [
            { id: 'code0', type: 'code', seg: 0, col: 1, row: 1, w: 7, h: 8 },
            { id: 'intro', type: 'intro', col: 8, row: 1, w: 5, h: 3 },
            { id: 'note0', type: 'note', title: 'Ryzyko fałszywego trafienia', body: 'Każdy stderr zawierający `pull/503` wymusi 3 próby nawet przy trwałym błędzie 404.', tone: 'warn', col: 8, row: 4, w: 5, h: 2 },
            { id: 'sugg', type: 'suggestions', col: 8, row: 6, w: 5, h: 3 },
          ],
          links: [{ from: { block: 'code0', line: 8, side: 'R' }, to: { block: 'note0' }, kind: 'depends', label: 'dopasowuje' }],
        },
      },
      {
        id: 'demo-r1-2',
        round: 1,
        kind: 'hunk',
        title: 'Backoff wykładniczy podpięty pod sh()',
        intro: {
          what: 'Dodaje pętlę withRetry() i owija nią wszystkie wywołania gh/git w sh().',
          why: 'Automatycznie podnosi się po chwilowych problemach sieciowych i limitach API.',
          watch: 'Brak jittera w opóźnieniu, a sh() wykonuje też nieidempotentne git worktree add.',
        },
        segments: [SEG_GH_SH, SEG_RETRY_LOOP],
        suggestions: [
          {
            id: 's-r1-2a',
            title: 'Dodaj losowy jitter do backoffu',
            detail: 'Równoległe wywołania uderzą ponownie w tym samym momencie (400ms, 800ms) bez losowego rozrzutu.',
            severity: 'minor',
            anchor: { file: 'server/src/retry.ts', line: 28, side: 'R' },
          },
          {
            id: 's-r1-2b',
            title: 'sh() ponawia też nieidempotentne komendy git',
            detail: 'Jeśli git worktree add przerwie w połowie, kolejna próba może wybuchnąć błędem "already exists".',
            severity: 'major',
            anchor: { file: 'server/src/github.ts', line: 22, side: 'R' },
          },
          {
            id: 's-r1-2c',
            title: 'attempts = 0 rzuci undefined',
            detail: 'Warto zabezpieczyć attempts >= 1, żeby pętla nigdy nie rzuciła pustego lastErr.',
            severity: 'info',
            anchor: { file: 'server/src/retry.ts', line: 16, side: 'R' },
          },
        ],
        coversLineIds: linesOf([SEG_GH_SH, SEG_RETRY_LOOP]),
        layout: {
          blocks: [
            { id: 'code0', type: 'code', seg: 0, col: 1, row: 1, w: 6, h: 4 },
            { id: 'intro', type: 'intro', col: 1, row: 5, w: 6, h: 4 },
            { id: 'code1', type: 'code', seg: 1, col: 7, row: 1, w: 6, h: 5 },
            { id: 'sugg', type: 'suggestions', col: 7, row: 6, w: 6, h: 3 },
          ],
          links: [{ from: { block: 'code0', line: 22, side: 'R' }, to: { block: 'code1', line: 15, side: 'R' }, kind: 'calls', label: 'ponawia' }],
        },
      },
      {
        id: 'demo-r1-3',
        round: 1,
        kind: 'hunk',
        title: '60-sekundowy cache metadanych PR',
        intro: {
          what: 'Zapisuje sparsowane PrInfo w mapie w pamięci na 60 sekund pod kluczem owner/repo#numer.',
          why: 'Ogranicza zbędne wywołania gh pr view przy odświeżaniu tego samego PR.',
          watch: 'Reset sesji oczekuje nowych commitów, ale przez 60s dostanie stary headSha z cache.',
        },
        segments: [SEG_GH_CACHE_DECL, SEG_GH_FETCH_PR],
        suggestions: [
          {
            id: 's-r1-3a',
            title: 'Reset sesji dostanie nieaktualny headSha przez 60s',
            detail: 'Dodaj flagę bypassCache dla reset(), żeby nowe commity na PR były widoczne od razu.',
            severity: 'major',
            anchor: { file: 'server/src/github.ts', line: 33, side: 'R' },
          },
          {
            id: 's-r1-3b',
            title: 'Brak testów jednostkowych dla retry i cache',
            detail: 'Dodaj testy vitest dla czasów backoffu, dopasowania błędów i wygasania TTL.',
            severity: 'minor',
            anchor: { file: 'server/src/github.ts', line: 40, side: 'R' },
          },
        ],
        coversLineIds: linesOf([SEG_GH_CACHE_DECL, SEG_GH_FETCH_PR]),
        layout: {
          blocks: [
            { id: 'code0', type: 'code', seg: 0, col: 1, row: 1, w: 6, h: 3 },
            { id: 'code1', type: 'code', seg: 1, col: 1, row: 4, w: 6, h: 5 },
            { id: 'intro', type: 'intro', col: 7, row: 1, w: 6, h: 3 },
            { id: 'note0', type: 'note', title: 'Wpływ na Reset', body: '`SessionManager.reset()` obiecuje pobrać nowe commity, co gryzie się z cache 60s.', tone: 'warn', col: 7, row: 4, w: 6, h: 2 },
            { id: 'sugg', type: 'suggestions', col: 7, row: 6, w: 6, h: 3 },
          ],
          links: [
            { from: { block: 'code0', line: 13, side: 'R' }, to: { block: 'code1', line: 32, side: 'R' }, kind: 'data', label: 'czyta/pisze' },
            { from: { block: 'code1', line: 33, side: 'R' }, to: { block: 'note0' }, kind: 'conflict', label: 'stary SHA' },
          ],
        },
      },
    ],
    round2: [
      {
        id: 'demo-r2-1',
        round: 2,
        kind: 'context',
        title: 'Reset trafia w nowy 60-sekundowy cache',
        intro: {
          what: 'Pokazuje niezmienione SessionManager.reset() wywołujące teraz cache’owane fetchPrInfo().',
          why: 'Użytkownik klika Reset zaraz po pushu poprawek i liczy na najnowszy commit.',
          watch: 'Bez ominięcia cache Reset po cichu przeanalizuje stary commit przez całą minutę.',
        },
        segments: [SEG_UNCHANGED_RESET, SEG_GH_FETCH_PR],
        suggestions: [
          {
            id: 's-r2-1a',
            title: 'Dodaj opcję bypassCache w fetchPrInfo',
            detail: 'Pozwól reset() wywołać fetchPrInfo(url, { fresh: true }), zostawiając cache dla zwykłych otwarć.',
            severity: 'major',
            anchor: { file: 'server/src/github.ts', line: 29, side: 'R' },
          },
        ],
        coversLineIds: [],
        layout: {
          blocks: [
            { id: 'code0', type: 'code', seg: 0, col: 1, row: 1, w: 6, h: 4 },
            { id: 'intro', type: 'intro', col: 1, row: 5, w: 6, h: 4 },
            { id: 'code1', type: 'code', seg: 1, col: 7, row: 1, w: 6, h: 5 },
            { id: 'sugg', type: 'suggestions', col: 7, row: 6, w: 6, h: 3 },
          ],
          links: [{ from: { block: 'code0', line: 414, side: 'R' }, to: { block: 'code1', line: 33, side: 'R' }, kind: 'conflict', label: 'stary traf' }],
        },
      },
      {
        id: 'demo-r2-2',
        round: 2,
        kind: 'decision',
        title: 'Retry globalnie w sh() czy tylko dla odczytów?',
        intro: {
          what: 'Ocenia decyzję o ponawianiu każdej komendy w sh() kontra tylko zapytań read-only.',
          why: 'ensureWorktree() uruchamia przez sh() także git clone i git worktree add.',
          watch: 'Rozważ jawne { retry: true } tylko dla zapytań sieciowych.',
        },
        segments: [SEG_UNCHANGED_WORKTREE],
        suggestions: [
          {
            id: 's-r2-2a',
            title: 'Włącz retry jawnie tylko dla komend sieciowych',
            detail: 'Ponawiaj fetchPrInfo, fetchDiff i git fetch, ale zostaw tworzenie lokalnego worktree bez retry.',
            severity: 'minor',
            anchor: { file: 'server/src/github.ts', line: 72, side: 'R' },
          },
        ],
        coversLineIds: [],
        layout: {
          blocks: [
            { id: 'code0', type: 'code', seg: 0, col: 1, row: 1, w: 7, h: 5 },
            { id: 'intro', type: 'intro', col: 8, row: 1, w: 5, h: 4 },
            { id: 'note0', type: 'note', title: 'Pytanie projektowe', body: 'Czy automatyczny retry jest bezpieczny dla lokalnych mutacji jak `git worktree add`?', tone: 'question', col: 1, row: 6, w: 7, h: 3 },
            { id: 'sugg', type: 'suggestions', col: 8, row: 5, w: 5, h: 4 },
          ],
          links: [{ from: { block: 'code0', line: 72, side: 'R' }, to: { block: 'note0' }, kind: 'relates', label: 'stanowe' }],
        },
      },
    ],
    skipTake: {
      'demo-r1-1': {
        id: 'demo-r1-1-skip',
        round: 1,
        kind: 'hunk',
        title: 'Inne ujęcie: skrajne przypadki klasyfikacji błędów',
        intro: {
          what: 'Patrzy na isTransientError() pod kątem tego, gdzie Node execFile zapisuje treść błędu.',
          why: 'Komunikaty z gh CLI trafiają często do err.stderr zamiast err.message.',
          watch: 'Sprawdź zarówno pominięcie stderr, jak i przypadkowe dopasowanie gołych cyfr 502/503.',
        },
        segments: [SEG_RETRY_MATCHER],
        suggestions: [
          {
            id: 's-r1-1-sk',
            title: 'Sprawdzaj także err.stderr oprócz err.message',
            detail: 'Połącz err.message i err.stderr przed szukaniem wzorców błędów przejściowych.',
            severity: 'major',
            anchor: { file: 'server/src/retry.ts', line: 11, side: 'R' },
          },
        ],
        coversLineIds: linesOf([SEG_RETRY_MATCHER]),
      },
      'demo-r1-2': {
        id: 'demo-r1-2-skip',
        round: 1,
        kind: 'hunk',
        title: 'Inne ujęcie: czasy oczekiwania i anulowanie',
        intro: {
          what: 'Analizuje maksymalne opóźnienie (400ms + 800ms) i brak wsparcia dla AbortSignal.',
          why: 'Reset sesji nie przerwie trwającego oczekiwania setTimeout wewnątrz pętli.',
          watch: 'Sprawdź, czy 3 próby od 400ms są wystarczająco szybkie dla interaktywnego ładowania.',
        },
        segments: [SEG_GH_SH, SEG_RETRY_LOOP],
        suggestions: [
          {
            id: 's-r1-2-sk',
            title: 'Dodaj losowy jitter do opóźnienia',
            detail: 'Pomnóż delay przez losowy czynnik 0.75–1.25, by uniknąć zsynchronizowanych powtórek.',
            severity: 'minor',
            anchor: { file: 'server/src/retry.ts', line: 28, side: 'R' },
          },
        ],
        coversLineIds: linesOf([SEG_GH_SH, SEG_RETRY_LOOP]),
      },
      'demo-r1-3': {
        id: 'demo-r1-3-skip',
        round: 1,
        kind: 'hunk',
        title: 'Inne ujęcie: cykl życia i rozmiar cache',
        intro: {
          what: 'Skupia się na wzroście mapy prCache i wygasłych wpisach przy dłuższej pracy serwera.',
          why: 'Przeterminowane wpisy zostają w Map do kolejnego zapytania o ten sam PR.',
          watch: 'Warto usuwać wygasłe wpisy przy odczycie lub ograniczyć rozmiar mapy.',
        },
        segments: [SEG_GH_CACHE_DECL, SEG_GH_FETCH_PR],
        suggestions: [
          {
            id: 's-r1-3-sk',
            title: 'Usuwaj wygasłe wpisy przy pudle cache',
            detail: 'Wywołaj prCache.delete(key), gdy hit.expiresAt <= Date.now(), i ogranicz maksymalny rozmiar.',
            severity: 'info',
            anchor: { file: 'server/src/github.ts', line: 33, side: 'R' },
          },
        ],
        coversLineIds: linesOf([SEG_GH_CACHE_DECL, SEG_GH_FETCH_PR]),
      },
    },
    unsureTake: {
      'demo-r1-1': {
        id: 'demo-r1-1-unsure',
        round: 1,
        kind: 'context',
        title: 'Prościej: jak kod odróżnia błędy chwilowe od stałych',
        intro: {
          what: 'Gdy gh zwróci błąd, funkcja szuka w treści słów sugerujących chwilowy problem (np. 503, timeout).',
          why: 'Chwilowe błędy warto ponowić, a np. brak dostępu od razu pokazać użytkownikowi.',
          watch: 'Ponieważ szuka gołego tekstu "503", może błędnie ponawiać zapytania dla PR numer #503.',
        },
        segments: [SEG_RETRY_MATCHER],
        suggestions: [
          {
            id: 's-r1-1-un',
            title: 'Użyj dokładniejszego regexu jak /\\bHTTP 50[23]\\b/',
            detail: 'Unikniesz przypadkowego ponawiania, gdy numer PR lub ścieżka zawiera 502 albo 503.',
            severity: 'major',
            anchor: { file: 'server/src/retry.ts', line: 8, side: 'R' },
          },
        ],
        coversLineIds: linesOf([SEG_RETRY_MATCHER]),
      },
      'demo-r1-2': {
        id: 'demo-r1-2-unsure',
        round: 1,
        kind: 'context',
        title: 'Prościej: co dokładnie uruchamia sh()',
        intro: {
          what: 'Wcześniej sh() odpalało gh/git raz; teraz próbuje do 3 razy z przerwami 0,4s i 0,8s.',
          why: 'Obok widać niezmienione ensureWorktree(), które też korzysta z sh() do tworzenia katalogów.',
          watch: 'Ponawianie pobierania z sieci jest super, ale ponawianie git worktree add może trafić na już utworzony katalog.',
        },
        segments: [SEG_GH_SH, SEG_RETRY_LOOP, SEG_UNCHANGED_WORKTREE],
        suggestions: [
          {
            id: 's-r1-2-un',
            title: 'Ponawiaj tylko komendy sieciowe, nie worktree add',
            detail: 'Przekazuj flagę retry do sh(), żeby lokalne operacje na dysku nie powtarzały się w ciemno.',
            severity: 'major',
            anchor: { file: 'server/src/github.ts', line: 22, side: 'R' },
          },
        ],
        coversLineIds: linesOf([SEG_GH_SH, SEG_RETRY_LOOP]),
      },
      'demo-r1-3': {
        id: 'demo-r1-3-unsure',
        round: 1,
        kind: 'context',
        title: 'Prościej: dlaczego 60s cache wpływa na Reset',
        intro: {
          what: 'fetchPrInfo() zapamiętuje teraz dane o PR na 60 sekund, zamiast za każdym razem pytać GitHuba.',
          why: 'Obok widać niezmienione SessionManager.reset(), które woła fetchPrInfo(), by pobrać nowe commity.',
          watch: 'Jeśli wypchniesz nowy commit i klikniesz Reset przed upływem 60s, dostaniesz stary commit z cache.',
        },
        segments: [SEG_GH_CACHE_DECL, SEG_GH_FETCH_PR, SEG_UNCHANGED_RESET],
        suggestions: [
          {
            id: 's-r1-3-un',
            title: 'Pozwól reset() ominąć 60-sekundowy cache',
            detail: 'Dodaj opcjonalny parametr fresh=true, aby Reset zawsze pobierał najnowszy commit z GitHuba.',
            severity: 'major',
            anchor: { file: 'server/src/github.ts', line: 33, side: 'R' },
          },
        ],
        coversLineIds: linesOf([SEG_GH_CACHE_DECL, SEG_GH_FETCH_PR]),
      },
    },
  },

  es: {
    prMap: {
      summary: 'Añade reintentos con backoff exponencial a las llamadas de GitHub CLI y una caché en memoria de 60 segundos para metadatos de PR.',
      modules: [
        { name: 'Helper de reintentos', files: ['server/src/retry.ts'], role: 'Detección de errores transitorios y bucle de backoff' },
        { name: 'Cliente GitHub', files: ['server/src/github.ts'], role: 'Envuelve sh() con reintentos y cachea metadatos de PR' },
      ],
      designDecisions: [
        'Los reintentos se aplican globalmente dentro de sh() en lugar de por comando.',
        'Los metadatos del PR se cachean en un Map local con TTL fijo de 60s y sin opción de omisión.',
      ],
      dependencies: [
        { from: 'server/src/github.ts', to: 'server/src/retry.ts', note: 'sh() delega cada comando gh/git a withRetry()' },
        { from: 'server/src/sessions.ts', to: 'server/src/github.ts', note: 'reset() espera un headSha actualizado desde fetchPrInfo()' },
      ],
    },
    intro: [
      {
        id: 'demo-i0',
        round: 1,
        kind: 'intro',
        title: '📦 PR de un vistazo',
        intro: { what: 'Reintentos con backoff y caché de metadatos PR para GitHub CLI' },
        segments: [],
        suggestions: [],
        coversLineIds: [],
        story: {
          style: 'glance',
          emoji: '📦',
          headline: 'Reintentos con backoff y caché de metadatos PR para GitHub CLI',
          body: 'Añade reintentos automáticos con backoff exponencial para fallos transitorios de gh / git y una caché en memoria de 60 segundos para consultas de PR.',
          facts: ['📄 2 archivos', '➕ 46  ➖ 2', '⚠️ sin cambios en pruebas', '✏️ retry.ts +33/−0', '✏️ github.ts +13/−2'],
        },
      },
      {
        id: 'demo-i1',
        round: 1,
        kind: 'intro',
        title: 'Cómo fluyen ahora las consultas',
        intro: { what: 'Flujo de llamadas GitHub CLI con caché y reintentos' },
        segments: [],
        suggestions: [],
        coversLineIds: [],
        story: {
          style: 'flow',
          emoji: '🔀',
          headline: 'Primero caché, luego reintento ante fallos',
          body: 'Las consultas de metadatos revisan la caché de 60s antes de ejecutar gh; cada comando reintenta fallos temporales.',
          steps: [
            { emoji: '🔍', label: 'URL del PR' },
            { emoji: '⚡', label: 'Caché Map 60s' },
            { emoji: '🔁', label: 'withRetry (3x)' },
            { emoji: '🐙', label: 'gh / git CLI' },
          ],
        },
      },
      {
        id: 'demo-i2',
        round: 1,
        kind: 'intro',
        title: 'Antes y después',
        intro: { what: 'Cómo se comportan los errores transitorios y consultas repetidas' },
        segments: [],
        suggestions: [],
        coversLineIds: [],
        story: {
          style: 'compare',
          emoji: '⚖️',
          headline: 'Resiliente ante 502/503 y menos llamadas gh',
          body: 'Un corte momentáneo de red ya no aborta toda la sesión de revisión.',
          before: 'Un único 503 de GitHub o ECONNRESET hacía fallar la sesión, y cada apertura repetía gh pr view.',
          after: 'Los fallos temporales se reintentan hasta 3 veces con backoff y los metadatos se reutilizan durante 60 segundos.',
        },
      },
      {
        id: 'demo-i3',
        round: 1,
        kind: 'intro',
        title: 'En números',
        intro: { what: 'Parámetros clave introducidos en este PR' },
        segments: [],
        suggestions: [],
        coversLineIds: [],
        story: {
          style: 'stat',
          emoji: '📊',
          headline: 'Cambio pequeño, umbrales claros',
          body: 'Todos los umbrales de reintento y TTL son constantes por ahora.',
          stats: [
            { value: '3', label: 'intentos máximos' },
            { value: '400ms', label: 'backoff inicial' },
            { value: '60s', label: 'TTL de metadatos' },
          ],
        },
      },
    ],
    round1: [
      {
        id: 'demo-r1-1',
        round: 1,
        kind: 'hunk',
        title: 'Detector de errores transitorios',
        intro: {
          what: 'Define RetryOptions y detecta errores temporales buscando subcadenas sin distinguir mayúsculas.',
          why: 'Evita reintentar fallos permanentes como errores de autenticación o URLs inválidas.',
          watch: 'Buscar "502"/"503" sueltos puede dar falsos positivos en números de PR (#503) o rutas.',
        },
        segments: [SEG_RETRY_MATCHER],
        suggestions: [
          {
            id: 's-r1-1a',
            title: '"502"/"503" sueltos coinciden con números de PR',
            detail: 'includes("503") coincide con errores que mencionen pull/503; usa patrones de código HTTP.',
            severity: 'major',
            anchor: { file: 'server/src/retry.ts', line: 8, side: 'R' },
          },
          {
            id: 's-r1-1b',
            title: 'execFile guarda la salida del CLI en err.stderr',
            detail: 'Node execFile suele dejar los códigos HTTP de GitHub en err.stderr y no solo en err.message.',
            severity: 'minor',
            anchor: { file: 'server/src/retry.ts', line: 11, side: 'R' },
          },
        ],
        coversLineIds: linesOf([SEG_RETRY_MATCHER]),
        layout: {
          blocks: [
            { id: 'code0', type: 'code', seg: 0, col: 1, row: 1, w: 7, h: 8 },
            { id: 'intro', type: 'intro', col: 8, row: 1, w: 5, h: 3 },
            { id: 'note0', type: 'note', title: 'Riesgo de falso positivo', body: 'Cualquier stderr con `pull/503` disparará 3 reintentos incluso ante un 404 permanente.', tone: 'warn', col: 8, row: 4, w: 5, h: 2 },
            { id: 'sugg', type: 'suggestions', col: 8, row: 6, w: 5, h: 3 },
          ],
          links: [{ from: { block: 'code0', line: 8, side: 'R' }, to: { block: 'note0' }, kind: 'depends', label: 'coincide' }],
        },
      },
      {
        id: 'demo-r1-2',
        round: 1,
        kind: 'hunk',
        title: 'Backoff exponencial conectado a sh()',
        intro: {
          what: 'Añade el bucle withRetry() y envuelve todas las invocaciones de gh/git en sh().',
          why: 'Se recupera automáticamente de cortes breves de red o límites de velocidad.',
          watch: 'El backoff no tiene jitter y sh() también ejecuta comandos no idempotentes como git worktree add.',
        },
        segments: [SEG_GH_SH, SEG_RETRY_LOOP],
        suggestions: [
          {
            id: 's-r1-2a',
            title: 'Añade jitter aleatorio al retraso de backoff',
            detail: 'Llamadas paralelas que fallen juntas reintentarán exactamente a los 400ms y 800ms sin jitter.',
            severity: 'minor',
            anchor: { file: 'server/src/retry.ts', line: 28, side: 'R' },
          },
          {
            id: 's-r1-2b',
            title: 'sh() también reintenta comandos git no idempotentes',
            detail: 'Si git worktree add falla a medias, el reintento puede fallar con "already exists".',
            severity: 'major',
            anchor: { file: 'server/src/github.ts', line: 22, side: 'R' },
          },
          {
            id: 's-r1-2c',
            title: 'attempts = 0 lanza undefined silenciosamente',
            detail: 'Valida attempts >= 1 para que lastErr nunca se lance como undefined.',
            severity: 'info',
            anchor: { file: 'server/src/retry.ts', line: 16, side: 'R' },
          },
        ],
        coversLineIds: linesOf([SEG_GH_SH, SEG_RETRY_LOOP]),
        layout: {
          blocks: [
            { id: 'code0', type: 'code', seg: 0, col: 1, row: 1, w: 6, h: 4 },
            { id: 'intro', type: 'intro', col: 1, row: 5, w: 6, h: 4 },
            { id: 'code1', type: 'code', seg: 1, col: 7, row: 1, w: 6, h: 5 },
            { id: 'sugg', type: 'suggestions', col: 7, row: 6, w: 6, h: 3 },
          ],
          links: [{ from: { block: 'code0', line: 22, side: 'R' }, to: { block: 'code1', line: 15, side: 'R' }, kind: 'calls', label: 'reintenta' }],
        },
      },
      {
        id: 'demo-r1-3',
        round: 1,
        kind: 'hunk',
        title: 'Caché en memoria de 60s para metadatos del PR',
        intro: {
          what: 'Guarda objetos PrInfo en un Map por owner/repo#número durante 60 segundos.',
          why: 'Evita llamadas repetidas a gh pr view al reabrir o refrescar el mismo PR.',
          watch: 'reset() espera commits nuevos, pero recibirá un headSha obsoleto durante 60 segundos.',
        },
        segments: [SEG_GH_CACHE_DECL, SEG_GH_FETCH_PR],
        suggestions: [
          {
            id: 's-r1-3a',
            title: 'reset() recibe un headSha obsoleto durante 60s',
            detail: 'Pasa una opción bypassCache desde reset() para ver nuevos commits inmediatamente.',
            severity: 'major',
            anchor: { file: 'server/src/github.ts', line: 33, side: 'R' },
          },
          {
            id: 's-r1-3b',
            title: 'Faltan tests unitarios para retry y caché',
            detail: 'Añade pruebas vitest para el backoff, detección de errores y expiración TTL.',
            severity: 'minor',
            anchor: { file: 'server/src/github.ts', line: 40, side: 'R' },
          },
        ],
        coversLineIds: linesOf([SEG_GH_CACHE_DECL, SEG_GH_FETCH_PR]),
        layout: {
          blocks: [
            { id: 'code0', type: 'code', seg: 0, col: 1, row: 1, w: 6, h: 3 },
            { id: 'code1', type: 'code', seg: 1, col: 1, row: 4, w: 6, h: 5 },
            { id: 'intro', type: 'intro', col: 7, row: 1, w: 6, h: 3 },
            { id: 'note0', type: 'note', title: 'Impacto en Reiniciar', body: '`SessionManager.reset()` promete traer nuevos commits, chocando con la caché de 60s.', tone: 'warn', col: 7, row: 4, w: 6, h: 2 },
            { id: 'sugg', type: 'suggestions', col: 7, row: 6, w: 6, h: 3 },
          ],
          links: [
            { from: { block: 'code0', line: 13, side: 'R' }, to: { block: 'code1', line: 32, side: 'R' }, kind: 'data', label: 'lee/escribe' },
            { from: { block: 'code1', line: 33, side: 'R' }, to: { block: 'note0' }, kind: 'conflict', label: 'SHA viejo' },
          ],
        },
      },
    ],
    round2: [
      {
        id: 'demo-r2-1',
        round: 2,
        kind: 'context',
        title: 'El flujo de Reset choca con la caché de 60s',
        intro: {
          what: 'Muestra el código intacto de SessionManager.reset() llamando al nuevo fetchPrInfo() cacheado.',
          why: 'El revisor pulsa Reiniciar tras subir cambios esperando ver el último commit.',
          watch: 'Sin invalidar la caché, Reiniciar vuelve a revisar el commit anterior durante un minuto.',
        },
        segments: [SEG_UNCHANGED_RESET, SEG_GH_FETCH_PR],
        suggestions: [
          {
            id: 's-r2-1a',
            title: 'Exponer opción bypassCache en fetchPrInfo',
            detail: 'Permite a reset() llamar fetchPrInfo(url, { fresh: true }) manteniendo la caché normal.',
            severity: 'major',
            anchor: { file: 'server/src/github.ts', line: 29, side: 'R' },
          },
        ],
        coversLineIds: [],
        layout: {
          blocks: [
            { id: 'code0', type: 'code', seg: 0, col: 1, row: 1, w: 6, h: 4 },
            { id: 'intro', type: 'intro', col: 1, row: 5, w: 6, h: 4 },
            { id: 'code1', type: 'code', seg: 1, col: 7, row: 1, w: 6, h: 5 },
            { id: 'sugg', type: 'suggestions', col: 7, row: 6, w: 6, h: 3 },
          ],
          links: [{ from: { block: 'code0', line: 414, side: 'R' }, to: { block: 'code1', line: 33, side: 'R' }, kind: 'conflict', label: 'caché vieja' }],
        },
      },
      {
        id: 'demo-r2-2',
        round: 2,
        kind: 'decision',
        title: '¿Reintentos dentro de sh() o por llamada?',
        intro: {
          what: 'Evalúa reintentar todo en sh() frente a aplicarlo solo a consultas de solo lectura.',
          why: 'ensureWorktree() ejecuta git clone y git worktree add a través del mismo sh().',
          watch: 'Decide si sh() debería aceptar { retry: boolean } activado solo en lecturas.',
        },
        segments: [SEG_UNCHANGED_WORKTREE],
        suggestions: [
          {
            id: 's-r2-2a',
            title: 'Hacer los reintentos opcionales solo para lecturas',
            detail: 'Activa retry en fetchPrInfo, fetchDiff y git fetch, pero mantén worktree add sin reintentos.',
            severity: 'minor',
            anchor: { file: 'server/src/github.ts', line: 72, side: 'R' },
          },
        ],
        coversLineIds: [],
        layout: {
          blocks: [
            { id: 'code0', type: 'code', seg: 0, col: 1, row: 1, w: 7, h: 5 },
            { id: 'intro', type: 'intro', col: 8, row: 1, w: 5, h: 4 },
            { id: 'note0', type: 'note', title: 'Pregunta de diseño', body: '¿Es seguro reintentar automáticamente mutaciones locales como `git worktree add`?', tone: 'question', col: 1, row: 6, w: 7, h: 3 },
            { id: 'sugg', type: 'suggestions', col: 8, row: 5, w: 5, h: 4 },
          ],
          links: [{ from: { block: 'code0', line: 72, side: 'R' }, to: { block: 'note0' }, kind: 'relates', label: 'con estado' }],
        },
      },
    ],
    skipTake: {
      'demo-r1-1': {
        id: 'demo-r1-1-skip',
        round: 1,
        kind: 'hunk',
        title: 'Otro enfoque: casos límite al clasificar errores',
        intro: {
          what: 'Analiza isTransientError() desde cómo Node execFile expone los errores del CLI.',
          why: 'Los mensajes de gh CLI suelen vivir en err.stderr además de err.message.',
          watch: 'Comprueba tanto falsos negativos (sin stderr) como falsos positivos (dígitos 502/503).',
        },
        segments: [SEG_RETRY_MATCHER],
        suggestions: [
          {
            id: 's-r1-1-sk',
            title: 'Inspeccionar err.stderr junto con err.message',
            detail: 'Combina err.message y err.stderr antes de buscar patrones transitorios.',
            severity: 'major',
            anchor: { file: 'server/src/retry.ts', line: 11, side: 'R' },
          },
        ],
        coversLineIds: linesOf([SEG_RETRY_MATCHER]),
      },
      'demo-r1-2': {
        id: 'demo-r1-2-skip',
        round: 1,
        kind: 'hunk',
        title: 'Otro enfoque: tiempos de espera y cancelación',
        intro: {
          what: 'Revisa la latencia total (400ms + 800ms) y la falta de soporte para AbortSignal.',
          why: 'Un reinicio de sesión no puede interrumpir un setTimeout de reintento activo.',
          watch: 'Verifica si 3 intentos desde 400ms son suficientemente rápidos al cargar un PR.',
        },
        segments: [SEG_GH_SH, SEG_RETRY_LOOP],
        suggestions: [
          {
            id: 's-r1-2-sk',
            title: 'Añadir jitter aleatorio al backoff',
            detail: 'Multiplica delay por 0.75–1.25 para evitar picos sincronizados al reintentar.',
            severity: 'minor',
            anchor: { file: 'server/src/retry.ts', line: 28, side: 'R' },
          },
        ],
        coversLineIds: linesOf([SEG_GH_SH, SEG_RETRY_LOOP]),
      },
      'demo-r1-3': {
        id: 'demo-r1-3-skip',
        round: 1,
        kind: 'hunk',
        title: 'Otro enfoque: ciclo de vida y límite de memoria',
        intro: {
          what: 'Se enfoca en el crecimiento de prCache y las entradas expiradas en servidores largos.',
          why: 'Las entradas vencidas permanecen en el Map hasta que se vuelva a pedir ese mismo PR.',
          watch: 'Conviene borrar entradas caducadas al leer o fijar un tamaño máximo.',
        },
        segments: [SEG_GH_CACHE_DECL, SEG_GH_FETCH_PR],
        suggestions: [
          {
            id: 's-r1-3-sk',
            title: 'Eliminar entrada caducada al fallar la caché',
            detail: 'Llama prCache.delete(key) cuando hit.expiresAt <= Date.now() y limita el tamaño.',
            severity: 'info',
            anchor: { file: 'server/src/github.ts', line: 33, side: 'R' },
          },
        ],
        coversLineIds: linesOf([SEG_GH_CACHE_DECL, SEG_GH_FETCH_PR]),
      },
    },
    unsureTake: {
      'demo-r1-1': {
        id: 'demo-r1-1-unsure',
        round: 1,
        kind: 'context',
        title: 'Más simple: cómo detecta errores temporales',
        intro: {
          what: 'Cuando gh falla, esta función busca palabras que indiquen un fallo pasajero (503, timeout).',
          why: 'Los errores temporales merecen reintento; los de permisos o sintaxis, no.',
          watch: 'Como solo busca subcadenas, hasta un PR llamado #503 puede coincidir con "503".',
        },
        segments: [SEG_RETRY_MATCHER],
        suggestions: [
          {
            id: 's-r1-1-un',
            title: 'Usar regex estricta como /\\bHTTP 50[23]\\b/',
            detail: 'Evita reintentos accidentales si un número de PR o ruta contiene 502 o 503.',
            severity: 'major',
            anchor: { file: 'server/src/retry.ts', line: 8, side: 'R' },
          },
        ],
        coversLineIds: linesOf([SEG_RETRY_MATCHER]),
      },
      'demo-r1-2': {
        id: 'demo-r1-2-unsure',
        round: 1,
        kind: 'context',
        title: 'Más simple: qué ejecuta realmente sh()',
        intro: {
          what: 'Antes sh() ejecutaba gh/git una vez; ahora reintenta hasta 3 veces esperando 0.4s y 0.8s.',
          why: 'Abajo se ve ensureWorktree() sin cambios, que también llama a sh() para crear worktrees.',
          watch: 'Reintentar descargas de red es útil, pero reintentar git worktree add puede chocar con carpetas a medias.',
        },
        segments: [SEG_GH_SH, SEG_RETRY_LOOP, SEG_UNCHANGED_WORKTREE],
        suggestions: [
          {
            id: 's-r1-2-un',
            title: 'Reintentar solo comandos de red, no worktree add',
            detail: 'Añade un parámetro retry a sh() para que las operaciones locales no se repitan a ciegas.',
            severity: 'major',
            anchor: { file: 'server/src/github.ts', line: 22, side: 'R' },
          },
        ],
        coversLineIds: linesOf([SEG_GH_SH, SEG_RETRY_LOOP]),
      },
      'demo-r1-3': {
        id: 'demo-r1-3-unsure',
        round: 1,
        kind: 'context',
        title: 'Más simple: por qué la caché de 60s afecta a Reiniciar',
        intro: {
          what: 'fetchPrInfo() recuerda ahora los datos del PR durante 60 segundos sin volver a consultar GitHub.',
          why: 'Al lado se ve SessionManager.reset(), que llama a fetchPrInfo() para cargar nuevos commits.',
          watch: 'Si subes un commit y pulsas Reiniciar antes de 60s, la caché devuelve el SHA anterior.',
        },
        segments: [SEG_GH_CACHE_DECL, SEG_GH_FETCH_PR, SEG_UNCHANGED_RESET],
        suggestions: [
          {
            id: 's-r1-3-un',
            title: 'Permitir que reset() salte la caché de 60s',
            detail: 'Añade un parámetro opcional fresh=true para que Reiniciar siempre lea el último commit.',
            severity: 'major',
            anchor: { file: 'server/src/github.ts', line: 33, side: 'R' },
          },
        ],
        coversLineIds: linesOf([SEG_GH_CACHE_DECL, SEG_GH_FETCH_PR]),
      },
    },
  },
};

interface SarcasticReelOverride {
  title?: string;
  intro?: Partial<Reel['intro']>;
  story?: Partial<StorySlide>;
  notes?: Record<string, { title?: string; body?: string }>;
  suggestions?: Record<string, { title?: string; detail?: string }>;
}

const SARCASTIC_OVERRIDES: Record<UiLang, Record<string, SarcasticReelOverride>> = {
  en: {
    'demo-i0': {
      title: '🌶️ PR at a glance (buckle up)',
      story: {
        emoji: '🔥',
        headline: 'Retry everything, cache for 60s, zero tests — pure adrenaline',
        body: 'Because why handle errors thoughtfully when you can slap a 3x retry loop on every shell command and hope the internet apologizes?',
      },
    },
    'demo-i1': {
      story: {
        emoji: '🎰',
        headline: 'First the memory lottery, then the retry slot machine',
        body: 'Every lookup hits a forever-growing Map before playing 3 rounds of Russian roulette with gh and git.',
      },
    },
    'demo-i2': {
      story: {
        emoji: '🍿',
        headline: 'From instant crash to politely delayed chaos',
        body: 'Progress! Instead of failing once, now we can fail three times with dramatic pauses.',
        before: 'One GitHub 503 killed your review session on the spot like a Victorian cold.',
        after: 'Now it bravely retries 3 times, even on local git commands that really did not ask for an encore.',
      },
    },
    'demo-i3': {
      story: {
        emoji: '🎲',
        headline: 'Three magic numbers pulled straight from the vibes dimension',
        body: 'Hardcoded like ancient commandments carved in TypeScript.',
      },
    },
    'demo-r1-1': {
      title: 'Error matching by pure horoscope',
      intro: {
        what: 'Checks if an error is "transient" by scanning the message for five lucky strings like a fortune teller.',
        why: 'Meant to skip permanent errors — assuming nobody on Earth ever opens PR #503.',
        watch: 'Matching bare "502"/"503" is like pulling the fire alarm every time someone mentions apartment 503.',
      },
      notes: {
        note0: {
          title: 'PR #503 is cursed forever',
          body: 'Any stderr mentioning `pull/503` now earns 3 glorious retries on a dead 404. Thoughts and prayers.',
        },
      },
      suggestions: {
        's-r1-1a': {
          title: 'Bare "502"/"503" will ambush PR #503',
          detail: 'includes("503") treats a PR number like an HTTP outage — match actual status phrases before PR #503 becomes haunted.',
        },
        's-r1-1b': {
          title: 'execFile hides the juicy errors in err.stderr',
          detail: 'Only reading err.message is like reading the movie poster and skipping the plot; check err.stderr too.',
        },
      },
    },
    'demo-r1-2': {
      title: 'Synchronized DDoS & fearless git encores',
      intro: {
        what: 'Wraps every single gh and git call inside sh() with a jitter-free exponential backoff loop.',
        why: 'Network blips happen, so we decided to retry literally everything — even commands that mutate the filesystem.',
        watch: 'No jitter means parallel callers retry in military formation, and git worktree add hates being asked twice.',
      },
      suggestions: {
        's-r1-2a': {
          title: 'Zero jitter = synchronized team DDoS',
          detail: 'Without random jitter, 4 failing workers slam GitHub at the exact same millisecond like an angry flash mob.',
        },
        's-r1-2b': {
          title: 'sh() retries git worktree add like it is harmless',
          detail: 'If worktree creation dies halfway, retrying it is like trying to park a second car on top of the first one.',
        },
        's-r1-2c': {
          title: 'attempts = 0 throws literal undefined',
          detail: 'Passing attempts: 0 throws undefined — the JavaScript equivalent of ghosting your own stack trace.',
        },
      },
    },
    'demo-r1-3': {
      title: 'A 60-second time machine nobody ordered',
      intro: {
        what: 'Stashes PR metadata in an immortal module-level Map for 60 seconds with no escape hatch.',
        why: 'Saves a gh pr view call, at the tiny cost of gaslighting anyone who just pushed a fix and hit Reset.',
        watch: 'For 60 seconds after a push, Reset will smile and hand you the old commit SHA anyway.',
      },
      notes: {
        note0: {
          title: 'Reset button: decorative for 60s',
          body: '`SessionManager.reset()` promises fresh commits, while `prCache` serves lukewarm leftovers from a minute ago.',
        },
      },
      suggestions: {
        's-r1-3a': {
          title: 'Reset gets gaslit by a 60s stale SHA',
          detail: 'Give fetchPrInfo a bypassCache flag so Reset actually resets instead of playing last minute’s greatest hits.',
        },
        's-r1-3b': {
          title: '0 tests — living dangerously in production',
          detail: 'Shipping retry timing and TTL caching with zero tests is basically tightrope walking without a net or shoes.',
        },
      },
    },
    'demo-r2-1': {
      title: 'Reset walks straight into the cache trap',
      intro: {
        what: 'Unchanged SessionManager.reset() innocently calls fetchPrInfo(), blissfully unaware of the 60s memory wall.',
        why: 'Nothing sparks joy like pushing a hotfix, smashing Reset, and staring at the exact same broken diff.',
        watch: 'Wire a { fresh: true } bypass before reviewers start questioning their own sanity.',
      },
    },
    'demo-r2-2': {
      title: 'Should sh() really retry filesystem surgery?',
      intro: {
        what: 'ensureWorktree() runs clone and worktree creation through the exact same sh() we just taught to retry blindly.',
        why: 'Retrying a GET is smart; retrying "create this directory" is just asking for a fight with the OS.',
        watch: 'Make retries opt-in for read-only network calls so local git commands stay single-shot.',
      },
    },
  },

  pl: {
    'demo-i0': {
      title: '🌶️ PR w skrócie (zapnij pasy)',
      story: {
        emoji: '🔥',
        headline: 'Retry na wszystko, cache 60s, zero testów — czysta jazda bez trzymanki',
        body: 'Bo po co subtelna obsługa błędów, skoro można owinąć każdą komendę w 3 próby i liczyć, że internet się ogarnie?',
      },
    },
    'demo-i1': {
      story: {
        emoji: '🎰',
        headline: 'Najpierw loteria z Mapą, potem jednoręki bandyta retry',
        body: 'Każdy lookup zagląda do wiecznie żywej Mapy, a potem gra 3 rundy rosyjskiej ruletki z gh i git.',
      },
    },
    'demo-i2': {
      story: {
        emoji: '🍿',
        headline: 'Od natychmiastowego dzwonu do elegancko opóźnionego chaosu',
        body: 'Postęp! Zamiast wybuchnąć raz, teraz możemy wybuchnąć trzy razy z dramatyczną pauzą.',
        before: 'Jedno 503 z GitHuba kładło całą sesję review szybciej niż katar w XIX wieku.',
        after: 'Teraz dzielnie ponawia 3 razy — nawet lokalne komendy git, które wcale nie prosiły o bis.',
      },
    },
    'demo-i3': {
      story: {
        emoji: '🎲',
        headline: 'Trzy magiczne liczby wyjęte prosto z intuicji',
        body: 'Zahardcodowane na twardo jak tablice Mojżeszowe w TypeScripcie.',
      },
    },
    'demo-r1-1': {
      title: 'Wykrywanie błędów metodą horoskopu',
      intro: {
        what: 'Sprawdza, czy błąd jest „chwilowy”, wróżąc z pięciu gołych podciągów w komunikacie jak z fusów.',
        why: 'Miało omijać błędy stałe — przy śmiałym założeniu, że nikt nigdy nie otworzy PR-a numer #503.',
        watch: 'Szukanie gołego "502"/"503" to jak włączanie alarmu pożarowego za każdym razem, gdy ktoś powie „pokój 503”.',
      },
      notes: {
        note0: {
          title: 'PR #503 jest przeklęty na wieki',
          body: 'Każdy stderr z `pull/503` dostanie 3 honorowe powtórki nawet na martwym 404. Szacunek za upór.',
        },
      },
      suggestions: {
        's-r1-1a': {
          title: 'Gołe "502"/"503" zrobią zasadzkę na PR #503',
          detail: 'includes("503") traktuje numer PR jak awarię serwera — dopasuj wzorzec kodu HTTP, zanim PR #503 stanie się nawiedzony.',
        },
        's-r1-1b': {
          title: 'execFile chowa mięso błędów w err.stderr',
          detail: 'Czytanie samego err.message to jak ocenianie filmu po plakacie — zajrzyj też do err.stderr.',
        },
      },
    },
    'demo-r1-2': {
      title: 'Zsynchronizowany DDoS i bezstraszne bisy gita',
      intro: {
        what: 'Owija każde wywołanie gh i git w sh() pętlą backoff bez krzty jittera.',
        why: 'Sieć bywa kapryśna, więc ponawiamy absolutnie wszystko — nawet operacje modyfikujące dysk.',
        watch: 'Brak jittera ustawia równoległe wątki w szyku bojowym na GitHuba, a git worktree add nie znosi powtórek.',
      },
      suggestions: {
        's-r1-2a': {
          title: 'Zero jittera = zespołowy flash mob DDoS',
          detail: 'Bez losowego rozrzutu 4 workery uderzą w GitHuba w tej samej milisekundzie jak synchroniczne pływanie.',
        },
        's-r1-2b': {
          title: 'sh() ponawia git worktree add jakby to był niewinny GET',
          detail: 'Jeśli worktree padnie w połowie, retry to jak próba zaparkowania drugiego auta na dachu pierwszego.',
        },
        's-r1-2c': {
          title: 'attempts = 0 rzuci gołe undefined',
          detail: 'Przekazanie attempts: 0 rzuci undefined — JavaScriptowy odpowiednik zostawienia stack trace’a na przeczytane.',
        },
      },
    },
    'demo-r1-3': {
      title: '60-sekundowy wehikuł czasu, o który nikt nie prosił',
      intro: {
        what: 'Chowa metadane PR w nieśmiertelnej Mapie na 60 sekund bez żadnego przycisku ewakuacyjnego.',
        why: 'Oszczędza jedno wywołanie gh pr view, kosztem gaslightingu każdego, kto właśnie wypchnął poprawkę i kliknął Reset.',
        watch: 'Przez minutę po pushu przycisk Reset uśmiechnie się szeroko i odda Ci stary commit SHA.',
      },
      notes: {
        note0: {
          title: 'Przycisk Reset: ozdobny przez 60s',
          body: '`SessionManager.reset()` obiecuje świeże commity, a `prCache` serwuje odgrzewanego kotleta sprzed minuty.',
        },
      },
      suggestions: {
        's-r1-3a': {
          title: 'Reset dostaje przez 60s przeterminowane SHA',
          detail: 'Dodaj flagę bypassCache do fetchPrInfo, żeby Reset faktycznie resetował zamiast puszczać powtórki z rozrywki.',
        },
        's-r1-3b': {
          title: '0 testów — życie na krawędzi w pełnej krasie',
          detail: 'Wrzucanie pętli retry i TTL cache bez jednego testu to chodzenie po linie bez siatki i z zawiązanymi oczami.',
        },
      },
    },
    'demo-r2-1': {
      title: 'Reset wchodzi prosto na minę cache 60s',
      intro: {
        what: 'Niezmienione SessionManager.reset() niewinnie woła fetchPrInfo(), nie wiedząc o nowej ścianie pamięci.',
        why: 'Nic tak nie budzi z rana jak wypchnięcie poprawki, kliknięcie Reset i zobaczenie dokładnie tego samego starego diffu.',
        watch: 'Przekaż { fresh: true }, zanim reviewerzy zaczną sprawdzać, czy na pewno zrobili git push.',
      },
    },
    'demo-r2-2': {
      title: 'Czy sh() na pewno powinno powtarzać chirurgię na dysku?',
      intro: {
        what: 'ensureWorktree() robi clone i worktree add przez dokładnie to samo sh(), które teraz ślepo ponawia wszystko.',
        why: 'Ponowić zapytanie HTTP to rozsądek; ponowić „utwórz katalog” to proszenie się o kłótnię z systemem plików.',
        watch: 'Włączaj retry jawnie tylko dla komend sieciowych read-only.',
      },
    },
  },

  es: {
    'demo-i0': {
      title: '🌶️ PR de un vistazo (abróchate el cinturón)',
      story: {
        emoji: '🔥',
        headline: 'Reintentar todo, caché de 60s, cero tests — pura adrenalina',
        body: '¿Para qué manejar errores con bisturí cuando puedes envolver cada comando en 3 reintentos y rezarle al Wi-Fi?',
      },
    },
    'demo-i1': {
      story: {
        emoji: '🎰',
        headline: 'Primero la lotería del Map, luego la tragaperras del retry',
        body: 'Cada consulta prueba suerte en un Map inmortal antes de jugar 3 rondas de ruleta rusa con gh y git.',
      },
    },
    'demo-i2': {
      story: {
        emoji: '🍿',
        headline: 'De fallo instantáneo a caos elegantemente pospuesto',
        body: '¡Progreso! En vez de fallar una vez, ahora fallamos tres veces con pausas dramáticas.',
        before: 'Un solo 503 de GitHub tumbaba la sesión más rápido que un resfriado del siglo XIX.',
        after: 'Ahora reintenta con valentía 3 veces, incluso comandos locales de git que nadie pidió repetir.',
      },
    },
    'demo-i3': {
      story: {
        emoji: '🎲',
        headline: 'Tres números mágicos traídos directo del plano astral',
        body: 'Grabados en piedra dentro de TypeScript como si fueran leyes físicas.',
      },
    },
    'demo-r1-1': {
      title: 'Clasificación de errores por horóscopo',
      intro: {
        what: 'Decide si un fallo es temporal buscando cinco palabras sueltas como si leyera posos de café.',
        why: 'Quería evitar errores permanentes — asumiendo con fe ciega que nadie abrirá jamás el PR #503.',
        watch: 'Buscar "502"/"503" sueltos es como activar la alarma de incendios cada vez que alguien dice "piso 503".',
      },
      notes: {
        note0: {
          title: 'El PR #503 está maldito para siempre',
          body: 'Cualquier stderr con `pull/503` ganará 3 gloriosos reintentos incluso en un 404 muerto.',
        },
      },
      suggestions: {
        's-r1-1a': {
          title: '"502"/"503" sueltos emboscarán al PR #503',
          detail: 'includes("503") confunde un número de PR con una caída HTTP; usa un patrón de código HTTP real.',
        },
        's-r1-1b': {
          title: 'execFile esconde el chisme en err.stderr',
          detail: 'Leer solo err.message es como leer la portada y saltarse el libro; revisa también err.stderr.',
        },
      },
    },
    'demo-r1-2': {
      title: 'DDoS sincronizado y bises sin miedo en git',
      intro: {
        what: 'Envuelve cada llamada a gh y git dentro de sh() con backoff exponencial sin una pizca de jitter.',
        why: 'La red falla, así que reintentamos absolutamente todo — hasta mutaciones del disco duro.',
        watch: 'Sin jitter, los workers atacan GitHub al unísono, y git worktree add odia que le pidan otra ronda.',
      },
      suggestions: {
        's-r1-2a': {
          title: 'Cero jitter = flash mob DDoS contra GitHub',
          detail: 'Sin aleatoriedad, 4 workers golpearán la API en el mismo milisegundo como natación sincronizada.',
        },
        's-r1-2b': {
          title: 'sh() reintenta git worktree add como si fuera inofensivo',
          detail: 'Reintentar un worktree a medias es como intentar aparcar un segundo coche encima del primero.',
        },
        's-r1-2c': {
          title: 'attempts = 0 lanza un undefined salvaje',
          detail: 'Pasar attempts: 0 lanza undefined — el equivalente en JavaScript a dejar en visto tu propio stack trace.',
        },
      },
    },
    'demo-r1-3': {
      title: 'Una máquina del tiempo de 60s que nadie pidió',
      intro: {
        what: 'Guarda los metadatos del PR en un Map inmortal durante 60 segundos sin salida de emergencia.',
        why: 'Ahorra un gh pr view, a cambio de hacerle gaslighting a cualquiera que suba un fix y pulse Reiniciar.',
        watch: 'Durante un minuto tras un push, Reiniciar te sonreirá y te devolverá el SHA viejo igualmente.',
      },
      notes: {
        note0: {
          title: 'Botón Reiniciar: decorativo por 60s',
          body: '`SessionManager.reset()` promete commits frescos mientras `prCache` sirve sobras de hace un minuto.',
        },
      },
      suggestions: {
        's-r1-3a': {
          title: 'Reiniciar recibe un SHA caducado durante 60s',
          detail: 'Añade bypassCache a fetchPrInfo para que Reiniciar realmente reinicie en vez de poner repeticiones.',
        },
        's-r1-3b': {
          title: '0 tests — viviendo al límite en producción',
          detail: 'Desplegar reintentos y caché TTL sin un solo test es caminar por la cuerda floja sin red ni zapatos.',
        },
      },
    },
    'demo-r2-1': {
      title: 'Reiniciar cae directo en la trampa de la caché',
      intro: {
        what: 'SessionManager.reset() intacto llama a fetchPrInfo() sin sospechar del muro de 60 segundos.',
        why: 'Nada despierta tanto como subir un hotfix, darle a Reiniciar y ver exactamente el mismo diff viejo.',
        watch: 'Pasa { fresh: true } antes de que el equipo empiece a dudar de la realidad.',
      },
    },
    'demo-r2-2': {
      title: '¿De verdad sh() debe reintentar cirugía de disco?',
      intro: {
        what: 'ensureWorktree() ejecuta clone y worktree add pasando por el mismo sh() que ahora reintenta a ciegas.',
        why: 'Reintentar un GET es listo; reintentar «crea esta carpeta» es buscar pelea con el sistema de archivos.',
        watch: 'Activa los reintentos solo para comandos de red de solo lectura.',
      },
    },
  },
};

function applySarcastic(reels: Reel[], map: Record<string, SarcasticReelOverride>): Reel[] {
  return reels.map((r) => {
    const ov = map[r.id];
    if (!ov) return r;
    const copy = structuredClone(r);
    if (ov.title) copy.title = ov.title;
    if (ov.intro) copy.intro = { ...copy.intro, ...ov.intro };
    if (ov.story && copy.story) copy.story = { ...copy.story, ...ov.story };
    if (ov.notes && copy.layout) {
      copy.layout.blocks = copy.layout.blocks.map((b) => {
        const nb = ov.notes?.[b.id];
        return nb ? { ...b, ...nb } : b;
      });
    }
    if (ov.suggestions) {
      copy.suggestions = copy.suggestions.map((s) => {
        const sb = ov.suggestions?.[s.id];
        return sb ? { ...s, ...sb } : s;
      });
    }
    return copy;
  });
}

export function getDemoPack(lang: UiLang = 'en', tone: ReviewTone = 'corporate'): DemoPack {
  const base = PACKS[lang] ?? PACKS.en;
  if (tone !== 'sarcastic') return base;
  const ov = SARCASTIC_OVERRIDES[lang] ?? SARCASTIC_OVERRIDES.en;
  return {
    ...base,
    intro: applySarcastic(base.intro, ov),
    round1: applySarcastic(base.round1, ov),
    round2: applySarcastic(base.round2, ov),
  };
}
