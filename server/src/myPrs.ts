import { spawn } from 'node:child_process';
import type {
  MyPrCheckSummary,
  MyPrItem,
  MyPrLabel,
  MyPrReviewer,
  MyPrStateFilter,
  MyPrsResponse,
  PrBoardStatus,
  PrChecksState,
  PrMergeStatus,
  PrReviewDecision,
} from '@dr/shared';

const CACHE_TTL_MS = 60_000;
const DEFAULT_LIMIT = 50;
const NODE_BATCH_SIZE = 8;
const MAX_CONCURRENCY = 4;

/** Faza 1: lekkie zapytanie o viewer + listę ID PR-ów (nie wylicza mergeable/CI, więc nie dostaje 502). */
export const MY_PRS_IDS_QUERY = `
query($q: String!, $first: Int!) {
  viewer {
    login
    name
    avatarUrl
  }
  search(query: $q, type: ISSUE, first: $first) {
    issueCount
    nodes {
      ... on PullRequest {
        id
      }
    }
  }
}
`.trim();

/** Faza 2: pobranie pełnych metadanych w małych paczkach po ID równolegle (szybkie i odporne na timeout GitHuba). */
export const MY_PRS_NODES_QUERY = `
query($ids: [ID!]!) {
  nodes(ids: $ids) {
    ... on PullRequest {
      id
      number
      title
      url
      state
      isDraft
      createdAt
      updatedAt
      mergedAt
      mergeable
      mergeStateStatus
      reviewDecision
      additions
      deletions
      changedFiles
      headRefName
      baseRefName
      repository {
        nameWithOwner
        name
        isPrivate
        owner { login }
      }
      labels(first: 15) {
        nodes { name color }
      }
      comments { totalCount }
      reviewThreads(first: 30) {
        nodes { isResolved }
      }
      reviewRequests(first: 10) {
        nodes {
          requestedReviewer {
            __typename
            ... on User { login avatarUrl }
            ... on Team { name slug }
          }
        }
      }
      latestReviews(first: 10) {
        nodes {
          state
          author { login avatarUrl }
        }
      }
      commits(last: 1) {
        nodes {
          commit {
            statusCheckRollup {
              state
              contexts(last: 100) {
                totalCount
                nodes {
                  __typename
                  ... on CheckRun {
                    name
                    status
                    conclusion
                    startedAt
                    completedAt
                  }
                  ... on StatusContext {
                    context
                    state
                    createdAt
                  }
                }
              }
            }
          }
        }
      }
    }
  }
}
`.trim();

export type GhGraphqlExecutor = (query: string, variables: Record<string, unknown>) => Promise<unknown>;

export function runGhGraphql(query: string, variables: Record<string, unknown>): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const child = spawn('gh', ['api', 'graphql', '--input', '-'], { stdio: ['pipe', 'pipe', 'pipe'] });
    const stdoutChunks: Buffer[] = [];
    const stderrChunks: Buffer[] = [];

    child.stdout.on('data', (chunk: Buffer) => stdoutChunks.push(chunk));
    child.stderr.on('data', (chunk: Buffer) => stderrChunks.push(chunk));

    child.on('error', (err: NodeJS.ErrnoException) => {
      if (err.code === 'ENOENT') {
        reject(new Error('GitHub CLI (gh) not found. Install it and run "gh auth login".'));
      } else {
        reject(new Error(`GitHub CLI error: ${err.message}`));
      }
    });

    child.on('close', (code) => {
      const stdout = Buffer.concat(stdoutChunks).toString('utf8');
      const stderr = Buffer.concat(stderrChunks).toString('utf8');

      // Częściowe błędy GraphQL (np. jedna organizacja bez SAML SSO) nadal zwracają `data` w stdout.
      if (stdout.trim().startsWith('{')) {
        try {
          const parsed = JSON.parse(stdout) as { data?: unknown; errors?: { message?: string }[] };
          if (parsed && parsed.data) {
            resolve(parsed);
            return;
          }
          if (code !== 0 && parsed?.errors?.[0]?.message) {
            reject(new Error(`GitHub GraphQL error: ${parsed.errors[0].message}`));
            return;
          }
        } catch {
          /* niepoprawny JSON, obsłużymy poniżej */
        }
      }

      if (code === 0) {
        reject(new Error('Unexpected response from GitHub CLI (invalid JSON).'));
        return;
      }

      const detail = (stderr || stdout || `exit code ${code}`).trim();
      if (/not logged into|gh auth login|authentication/i.test(detail)) {
        reject(new Error('Not authenticated with GitHub CLI. Run "gh auth login" in your terminal.'));
        return;
      }
      reject(new Error(`GitHub CLI error: ${detail.split('\n')[0]}`));
    });

    child.stdin.end(JSON.stringify({ query, variables }));
  });
}

export function buildSearchQuery(state: MyPrStateFilter): string {
  switch (state) {
    case 'open':
      return 'is:pr author:@me is:open sort:updated-desc';
    case 'merged':
      return 'is:pr author:@me is:merged sort:updated-desc';
    case 'closed':
      return 'is:pr author:@me is:closed is:unmerged sort:updated-desc';
    case 'all':
      return 'is:pr author:@me sort:updated-desc';
  }
}

interface RawCheckContext {
  __typename?: string;
  name?: string;
  context?: string;
  status?: string;
  conclusion?: string | null;
  state?: string;
  startedAt?: string | null;
  completedAt?: string | null;
  createdAt?: string | null;
}

interface RawRollup {
  state?: string | null;
  contexts?: {
    totalCount?: number;
    nodes?: (RawCheckContext | null)[];
  } | null;
}

interface RawPrNode {
  id?: string;
  number?: number;
  title?: string;
  url?: string;
  state?: 'OPEN' | 'MERGED' | 'CLOSED';
  isDraft?: boolean;
  createdAt?: string;
  updatedAt?: string;
  mergedAt?: string | null;
  mergeable?: string | null;
  mergeStateStatus?: string | null;
  reviewDecision?: string | null;
  additions?: number;
  deletions?: number;
  changedFiles?: number;
  headRefName?: string;
  baseRefName?: string;
  repository?: {
    nameWithOwner?: string;
    name?: string;
    isPrivate?: boolean;
    owner?: { login?: string };
  } | null;
  labels?: { nodes?: ({ name?: string; color?: string } | null)[] } | null;
  comments?: { totalCount?: number } | null;
  reviewThreads?: { nodes?: ({ isResolved?: boolean } | null)[] } | null;
  reviewRequests?: {
    nodes?: ({
      requestedReviewer?: {
        __typename?: string;
        login?: string;
        avatarUrl?: string;
        name?: string;
        slug?: string;
      } | null;
    } | null)[];
  } | null;
  latestReviews?: {
    nodes?: ({
      state?: string;
      author?: { login?: string; avatarUrl?: string } | null;
    } | null)[];
  } | null;
  commits?: {
    nodes?: ({
      commit?: {
        statusCheckRollup?: RawRollup | null;
      } | null;
    } | null)[];
  } | null;
}

/**
 * Agreguje checki z GitHuba podobnie do `gh pr checks`:
 * - deduplikuje wielokrotne uruchomienia tego samego checka (zostawia najnowszy po timestampie),
 * - traktuje SKIPPED / NEUTRAL / STALE / CANCELLED jako pominięte (nie jako błąd CI),
 * - nie ufa ślepo surowemu `rollup.state`, bo stare anulowane runy potrafią zawyżyć go do FAILURE.
 */
export function parseChecks(rollup?: RawRollup | null): MyPrCheckSummary {
  if (!rollup) return { state: 'NONE', passed: 0, failed: 0, pending: 0, skipped: 0, total: 0 };

  const nodes = (rollup.contexts?.nodes ?? []).filter((c): c is RawCheckContext => Boolean(c));

  // Deduplikacja po nazwie checka / kontekstu — najnowszy wpis wygrywa
  const latestByKey = new Map<string, { ctx: RawCheckContext; ts: string; idx: number }>();
  nodes.forEach((ctx, idx) => {
    const isStatus = ctx.__typename === 'StatusContext' || (!ctx.status && Boolean(ctx.state));
    const rawName = isStatus ? ctx.context : ctx.name;
    const key = rawName ? `${isStatus ? 's' : 'c'}:${rawName.toLowerCase()}` : `anon:${idx}`;
    const ts = ctx.completedAt || ctx.startedAt || ctx.createdAt || '';
    const prev = latestByKey.get(key);
    if (!prev || (ts && (!prev.ts || ts > prev.ts)) || (ts === prev.ts && idx > prev.idx)) {
      latestByKey.set(key, { ctx, ts, idx });
    }
  });

  let passed = 0;
  let failed = 0;
  let pending = 0;
  let skipped = 0;

  for (const { ctx } of latestByKey.values()) {
    const isStatus = ctx.__typename === 'StatusContext' || (!ctx.status && Boolean(ctx.state));
    if (isStatus) {
      const s = (ctx.state ?? '').toUpperCase();
      if (s === 'SUCCESS') passed++;
      else if (s === 'PENDING' || s === 'EXPECTED') pending++;
      else failed++;
    } else {
      const status = (ctx.status ?? '').toUpperCase();
      const conclusion = (ctx.conclusion ?? '').toUpperCase();
      if (status !== 'COMPLETED') {
        pending++;
      } else if (conclusion === 'SUCCESS') {
        passed++;
      } else if (
        conclusion === 'SKIPPED' ||
        conclusion === 'NEUTRAL' ||
        conclusion === 'STALE' ||
        conclusion === 'CANCELLED'
      ) {
        skipped++;
      } else {
        // FAILURE, TIMED_OUT, ACTION_REQUIRED, STARTUP_FAILURE
        failed++;
      }
    }
  }

  // W mianowniku liczymy tylko aktywne (niepominięte) checki; 4 stany: czerwony / żółty / zielony / szary (NONE)
  const total = passed + failed + pending;
  let state: PrChecksState = 'NONE';
  if (latestByKey.size > 0) {
    if (failed > 0) state = 'FAILURE';
    else if (pending > 0) state = 'PENDING';
    else if (passed > 0) state = 'SUCCESS';
    else state = 'NONE'; // same skipped/neutral -> szary
  } else {
    const rawState = (rollup.state ?? '').toUpperCase();
    if (rawState === 'SUCCESS') state = 'SUCCESS';
    else if (rawState === 'FAILURE' || rawState === 'ERROR') state = 'FAILURE';
    else if (rawState === 'PENDING' || rawState === 'EXPECTED') state = 'PENDING';
  }

  return { state, passed, failed, pending, skipped, total };
}

export function deriveBoardStatus(input: {
  state: 'OPEN' | 'MERGED' | 'CLOSED';
  isDraft: boolean;
  mergeable: PrMergeStatus;
  mergeStateStatus: string;
  reviewDecision: PrReviewDecision;
  checksState: PrChecksState;
  reviewers: MyPrReviewer[];
}): PrBoardStatus {
  if (input.state === 'MERGED') return 'merged';
  if (input.state === 'CLOSED') return 'closed';
  if (input.isDraft) return 'draft';
  if (input.mergeable === 'CONFLICTING' || input.mergeStateStatus === 'DIRTY') return 'conflicts';
  if (input.reviewDecision === 'CHANGES_REQUESTED' || input.reviewers.some((r) => r.state === 'CHANGES_REQUESTED')) {
    return 'changes_requested';
  }
  if (input.checksState === 'FAILURE') return 'ci_failing';
  if (input.checksState === 'PENDING') return 'ci_running';
  if (
    input.reviewDecision === 'APPROVED' ||
    (input.reviewDecision === 'NONE' && input.reviewers.some((r) => r.state === 'APPROVED'))
  ) {
    return 'ready_to_merge';
  }
  return 'awaiting_review';
}

export function parsePrNode(node: RawPrNode, viewerLogin: string): MyPrItem | null {
  if (!node?.id || !node.number || !node.url || !node.repository?.nameWithOwner) return null;

  const state: 'OPEN' | 'MERGED' | 'CLOSED' =
    node.state === 'MERGED' || node.state === 'CLOSED' ? node.state : 'OPEN';
  const isDraft = Boolean(node.isDraft);

  const rawDecision = (node.reviewDecision ?? '').toUpperCase();
  const reviewDecision: PrReviewDecision =
    rawDecision === 'APPROVED' || rawDecision === 'CHANGES_REQUESTED' || rawDecision === 'REVIEW_REQUIRED'
      ? rawDecision
      : 'NONE';

  const rawMergeable = (node.mergeable ?? '').toUpperCase();
  const mergeable: PrMergeStatus =
    rawMergeable === 'MERGEABLE' || rawMergeable === 'CONFLICTING' ? rawMergeable : 'UNKNOWN';
  const mergeStateStatus = (node.mergeStateStatus ?? 'UNKNOWN').toUpperCase();

  const rollup = node.commits?.nodes?.[0]?.commit?.statusCheckRollup;
  const checks = parseChecks(rollup);

  const reviewerMap = new Map<string, MyPrReviewer>();
  for (const rev of node.latestReviews?.nodes ?? []) {
    const login = rev?.author?.login;
    if (!login || login.toLowerCase() === viewerLogin.toLowerCase()) continue;
    const revState = (rev.state ?? '').toUpperCase();
    if (revState !== 'APPROVED' && revState !== 'CHANGES_REQUESTED' && revState !== 'COMMENTED') continue;
    reviewerMap.set(login.toLowerCase(), {
      login,
      avatarUrl: rev.author?.avatarUrl,
      state: revState,
    });
  }

  for (const req of node.reviewRequests?.nodes ?? []) {
    const rr = req?.requestedReviewer;
    if (!rr) continue;
    if (rr.__typename === 'Team' || (!rr.login && (rr.name || rr.slug))) {
      const teamName = rr.name || rr.slug;
      if (!teamName) continue;
      const key = `team:${teamName.toLowerCase()}`;
      if (!reviewerMap.has(key)) {
        reviewerMap.set(key, { login: teamName, state: 'PENDING', isTeam: true });
      }
    } else if (rr.login) {
      const key = rr.login.toLowerCase();
      const existing = reviewerMap.get(key);
      if (!existing || existing.state === 'COMMENTED') {
        reviewerMap.set(key, { login: rr.login, avatarUrl: rr.avatarUrl, state: 'PENDING' });
      }
    }
  }

  const reviewers = [...reviewerMap.values()];
  const labels: MyPrLabel[] = (node.labels?.nodes ?? [])
    .filter((l): l is { name: string; color?: string } => Boolean(l?.name))
    .map((l) => ({ name: l.name, color: l.color || '8b949e' }));

  const unresolvedThreads = (node.reviewThreads?.nodes ?? []).filter((t) => t && !t.isResolved).length;
  const boardStatus = deriveBoardStatus({
    state,
    isDraft,
    mergeable,
    mergeStateStatus,
    reviewDecision,
    checksState: checks.state,
    reviewers,
  });

  const [fallbackOwner = '', fallbackRepo = ''] = node.repository.nameWithOwner.split('/');

  return {
    id: node.id,
    number: node.number,
    title: node.title ?? `#${node.number}`,
    url: node.url,
    repo: node.repository.nameWithOwner,
    owner: node.repository.owner?.login ?? fallbackOwner,
    repoName: node.repository.name ?? fallbackRepo,
    isPrivate: Boolean(node.repository.isPrivate),
    state,
    isDraft,
    boardStatus,
    reviewDecision,
    mergeable,
    mergeStateStatus,
    checks,
    reviewers,
    labels,
    unresolvedThreads,
    totalComments: node.comments?.totalCount ?? 0,
    additions: node.additions ?? 0,
    deletions: node.deletions ?? 0,
    changedFiles: node.changedFiles ?? 0,
    headRefName: node.headRefName ?? '',
    baseRefName: node.baseRefName ?? '',
    createdAt: node.createdAt ?? '',
    updatedAt: node.updatedAt ?? '',
    mergedAt: node.mergedAt ?? undefined,
  };
}

function chunk<T>(arr: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

async function fetchNodesBatch(ids: string[], execute: GhGraphqlExecutor): Promise<(RawPrNode | null)[]> {
  try {
    const res = (await execute(MY_PRS_NODES_QUERY, { ids })) as {
      data?: { nodes?: (RawPrNode | null)[] };
    };
    return res?.data?.nodes ?? [];
  } catch (err) {
    // Jeśli większa paczka dostała 502 / timeout z GitHuba, dzielimy ją na pół i ponawiamy.
    if (ids.length > 2) {
      const mid = Math.ceil(ids.length / 2);
      const [left, right] = await Promise.all([
        fetchNodesBatch(ids.slice(0, mid), execute),
        fetchNodesBatch(ids.slice(mid), execute),
      ]);
      return [...left, ...right];
    }
    throw err;
  }
}

async function runPool<T, R>(items: T[], concurrency: number, worker: (item: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const runners = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (next < items.length) {
      const idx = next++;
      results[idx] = await worker(items[idx]);
    }
  });
  await Promise.all(runners);
  return results;
}

const cache = new Map<MyPrStateFilter, { expiresAt: number; data: MyPrsResponse }>();

export function clearMyPrsCache(): void {
  cache.clear();
}

export async function fetchMyPrs(
  state: MyPrStateFilter = 'open',
  forceRefresh = false,
  execute: GhGraphqlExecutor = runGhGraphql,
): Promise<MyPrsResponse> {
  if (!forceRefresh) {
    const hit = cache.get(state);
    if (hit && hit.expiresAt > Date.now()) return hit.data;
  }

  const q = buildSearchQuery(state);
  const firstRes = (await execute(MY_PRS_IDS_QUERY, { q, first: DEFAULT_LIMIT })) as {
    data?: {
      viewer?: { login?: string; name?: string | null; avatarUrl?: string | null };
      search?: { issueCount?: number; nodes?: ({ id?: string } | null)[] };
    };
    errors?: { message?: string }[];
  };

  const viewer = firstRes?.data?.viewer;
  const search = firstRes?.data?.search;
  if (!viewer?.login || !search) {
    const msg = firstRes?.errors?.[0]?.message ?? 'Could not fetch your pull requests from GitHub.';
    throw new Error(msg);
  }

  const ids = (search.nodes ?? [])
    .map((n) => n?.id)
    .filter((id): id is string => typeof id === 'string' && id.length > 0);

  const batches = chunk(ids, NODE_BATCH_SIZE);
  const batchResults = await runPool(batches, MAX_CONCURRENCY, (batch) => fetchNodesBatch(batch, execute));

  const prs = batchResults
    .flat()
    .map((n) => (n ? parsePrNode(n, viewer.login!) : null))
    .filter((p): p is MyPrItem => p !== null);

  const response: MyPrsResponse = {
    viewer: {
      login: viewer.login,
      name: viewer.name ?? undefined,
      avatarUrl: viewer.avatarUrl ?? undefined,
    },
    state,
    totalCount: search.issueCount ?? prs.length,
    fetchedAt: new Date().toISOString(),
    prs,
  };

  cache.set(state, { expiresAt: Date.now() + CACHE_TTL_MS, data: response });
  return response;
}
