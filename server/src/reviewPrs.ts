import { spawn } from 'node:child_process';
import type {
  GitHubTeamInfo,
  MyPrLabel,
  MyPrReviewer,
  MyPrStateFilter,
  MyReviewState,
  PrChecksState,
  PrMergeStatus,
  PrReviewDecision,
  ReviewPrItem,
  ReviewPrReason,
  ReviewPrsResponse,
  ReviewRadarStatus,
} from '@dr/shared';
import { deriveBoardStatus, parseChecks, runGhGraphql, type GhGraphqlExecutor } from './myPrs.js';

const CACHE_TTL_MS = 60_000;
const TEAMS_CACHE_TTL_MS = 5 * 60_000;
const SEARCH_LIMIT = 40;
const MAX_UNIQUE_IDS = 80;
const MAX_SELECTED_TEAMS = 12;
const NODE_BATCH_SIZE = 8;
const MAX_CONCURRENCY = 4;

const TEAM_SLUG_RE = /^[a-zA-Z0-9._-]+\/[a-zA-Z0-9._-]+$/;

/** Normalizuje, waliduje i deduplikuje wybrane teamy (org/slug). */
export function normalizeSelectedTeams(teams?: string[]): string[] {
  if (!teams?.length) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of teams) {
    const trimmed = raw.trim().replace(/^@/, '');
    if (!TEAM_SLUG_RE.test(trimmed)) continue;
    const lower = trimmed.toLowerCase();
    if (seen.has(lower)) continue;
    seen.add(lower);
    out.push(trimmed);
    if (out.length >= MAX_SELECTED_TEAMS) break;
  }
  return out.sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()));
}

/** Buduje dynamiczne zapytanie Fazy 1: direct user-review-requested + reviewed-by + opcjonalnie wybrane teamy. */
export function buildReviewIdsGraphqlQuery(teamCount: number): string {
  const varDecls = ['$directQ: String!', '$reviewedQ: String!', '$first: Int!'];
  const teamBlocks: string[] = [];
  for (let i = 0; i < teamCount; i++) {
    varDecls.push(`$teamQ${i}: String!`);
    teamBlocks.push(
      `  team_${i}: search(query: $teamQ${i}, type: ISSUE, first: $first) {\n    issueCount\n    nodes {\n      ... on PullRequest { id }\n    }\n  }`,
    );
  }
  return [
    `query(${varDecls.join(', ')}) {`,
    '  viewer {',
    '    login',
    '    name',
    '    avatarUrl',
    '  }',
    '  direct: search(query: $directQ, type: ISSUE, first: $first) {',
    '    issueCount',
    '    nodes {',
    '      ... on PullRequest { id }',
    '    }',
    '  }',
    '  reviewed: search(query: $reviewedQ, type: ISSUE, first: $first) {',
    '    issueCount',
    '    nodes {',
    '      ... on PullRequest { id }',
    '    }',
    '  }',
    ...teamBlocks,
    '}',
  ].join('\n');
}

/** Faza 2: paczkowana hydracja PR-ów z sygnałami dla reviewera (moje review, nowe commity, wątki, teamy). */
export const REVIEW_PRS_NODES_QUERY = `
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
      headRefOid
      author {
        login
        avatarUrl
      }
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
      reviewThreads(first: 40) {
        nodes {
          isResolved
          isOutdated
          comments(last: 10) {
            nodes {
              author { login }
              createdAt
            }
          }
        }
      }
      reviewRequests(first: 15) {
        nodes {
          requestedReviewer {
            __typename
            ... on User { login avatarUrl }
            ... on Team {
              name
              slug
              combinedSlug
              organization { login }
            }
          }
        }
      }
      latestReviews(first: 15) {
        nodes {
          state
          submittedAt
          author { login avatarUrl }
          commit { oid }
        }
      }
      reviews(last: 30) {
        nodes {
          state
          submittedAt
          author { login }
          commit { oid }
        }
      }
      recentCommits: commits(last: 20) {
        nodes {
          commit {
            oid
            committedDate
            pushedDate
          }
        }
      }
      latestCommit: commits(last: 1) {
        nodes {
          commit {
            oid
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

export function buildReviewSearchQueries(
  state: MyPrStateFilter,
  selectedTeams: string[] = [],
): { directQ: string; reviewedQ: string; teamQueries: { team: string; query: string }[] } {
  const suffix =
    state === 'open'
      ? 'is:open sort:updated-desc'
      : state === 'merged'
        ? 'is:merged sort:updated-desc'
        : state === 'closed'
          ? 'is:closed is:unmerged sort:updated-desc'
          : 'sort:updated-desc';

  const normalized = normalizeSelectedTeams(selectedTeams);
  return {
    directQ: `is:pr user-review-requested:@me -author:@me ${suffix}`,
    reviewedQ: `is:pr reviewed-by:@me -author:@me ${suffix}`,
    teamQueries: normalized.map((team) => ({
      team,
      query: `is:pr team-review-requested:${team} -author:@me ${suffix}`,
    })),
  };
}

export type GhRestExecutor = (endpoint: string) => Promise<unknown>;

function runGhRestPaginated(endpoint: string): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const child = spawn('gh', ['api', '--paginate', '--slurp', endpoint], { stdio: ['ignore', 'pipe', 'pipe'] });
    const stdoutChunks: Buffer[] = [];
    const stderrChunks: Buffer[] = [];

    child.stdout.on('data', (chunk: Buffer) => stdoutChunks.push(chunk));
    child.stderr.on('data', (chunk: Buffer) => stderrChunks.push(chunk));

    child.on('error', (err: NodeJS.ErrnoException) => {
      if (err.code === 'ENOENT') {
        reject(new Error('GitHub CLI (gh) not found.'));
      } else {
        reject(new Error(`GitHub CLI error: ${err.message}`));
      }
    });

    child.on('close', (code) => {
      const stdout = Buffer.concat(stdoutChunks).toString('utf8').trim();
      const stderr = Buffer.concat(stderrChunks).toString('utf8').trim();
      if (code === 0 && stdout) {
        try {
          resolve(JSON.parse(stdout));
          return;
        } catch {
          reject(new Error('Invalid JSON from GitHub teams API.'));
          return;
        }
      }
      const detail = (stderr || stdout || `exit code ${code}`).split('\n')[0];
      reject(new Error(detail));
    });
  });
}

interface RawRestTeam {
  slug?: string;
  name?: string;
  organization?: { login?: string } | null;
}

export function parseUserTeamsResponse(raw: unknown): GitHubTeamInfo[] {
  const flat: unknown[] = Array.isArray(raw) ? raw.flat(2) : [];
  const seen = new Set<string>();
  const out: GitHubTeamInfo[] = [];

  for (const item of flat) {
    if (!item || typeof item !== 'object') continue;
    const t = item as RawRestTeam;
    const org = t.organization?.login?.trim();
    const slug = t.slug?.trim();
    if (!org || !slug) continue;
    const combinedSlug = `${org}/${slug}`;
    const key = combinedSlug.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      combinedSlug,
      org,
      slug,
      name: t.name?.trim() || slug,
    });
  }

  return out.sort((a, b) => a.combinedSlug.toLowerCase().localeCompare(b.combinedSlug.toLowerCase()));
}

let teamsCache: { expiresAt: number; teams: GitHubTeamInfo[]; error?: string } | null = null;

export async function fetchMyGitHubTeams(
  forceRefresh = false,
  executeRest: GhRestExecutor = runGhRestPaginated,
): Promise<{ teams: GitHubTeamInfo[]; error?: string }> {
  if (!forceRefresh && teamsCache && teamsCache.expiresAt > Date.now()) {
    return { teams: teamsCache.teams, error: teamsCache.error };
  }
  try {
    const raw = await executeRest('/user/teams?per_page=100');
    const teams = parseUserTeamsResponse(raw);
    teamsCache = { expiresAt: Date.now() + TEAMS_CACHE_TTL_MS, teams };
    return { teams };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const hint = /403|read:org|scope|forbidden/i.test(msg)
      ? 'Missing read:org scope in gh CLI. Run "gh auth refresh -s read:org" to list your teams.'
      : msg;
    // Krótki cache błędu (15s), żeby nie blokować retry po gh auth refresh
    teamsCache = { expiresAt: Date.now() + 15_000, teams: [], error: hint };
    return { teams: [], error: hint };
  }
}

interface RawReviewNode {
  state?: string;
  submittedAt?: string | null;
  author?: { login?: string; avatarUrl?: string } | null;
  commit?: { oid?: string | null } | null;
}

interface RawThreadNode {
  isResolved?: boolean;
  isOutdated?: boolean;
  comments?: {
    nodes?: ({
      author?: { login?: string } | null;
      createdAt?: string | null;
    } | null)[];
  } | null;
}

interface RawCommitMeta {
  oid?: string | null;
  committedDate?: string | null;
  pushedDate?: string | null;
}

export interface RawReviewPrNode {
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
  headRefOid?: string | null;
  author?: { login?: string; avatarUrl?: string } | null;
  repository?: {
    nameWithOwner?: string;
    name?: string;
    isPrivate?: boolean;
    owner?: { login?: string };
  } | null;
  labels?: { nodes?: ({ name?: string; color?: string } | null)[] } | null;
  comments?: { totalCount?: number } | null;
  reviewThreads?: { nodes?: (RawThreadNode | null)[] } | null;
  reviewRequests?: {
    nodes?: ({
      requestedReviewer?: {
        __typename?: string;
        login?: string;
        avatarUrl?: string;
        name?: string;
        slug?: string;
        combinedSlug?: string;
        organization?: { login?: string } | null;
      } | null;
    } | null)[];
  } | null;
  latestReviews?: { nodes?: (RawReviewNode | null)[] } | null;
  reviews?: { nodes?: (RawReviewNode | null)[] } | null;
  recentCommits?: { nodes?: ({ commit?: RawCommitMeta | null } | null)[] } | null;
  latestCommit?: {
    nodes?: ({
      commit?: {
        oid?: string | null;
        statusCheckRollup?: Parameters<typeof parseChecks>[0];
      } | null;
    } | null)[];
  } | null;
}

export function countCommitsSinceReview(
  commits: RawCommitMeta[],
  lastReviewCommitOid: string | undefined,
  lastReviewAt: string | undefined,
): number {
  if (!commits.length || (!lastReviewCommitOid && !lastReviewAt)) return 0;

  if (lastReviewCommitOid) {
    const idx = commits.findIndex((c) => c.oid === lastReviewCommitOid);
    if (idx >= 0) {
      return Math.max(0, commits.length - 1 - idx);
    }
  }

  if (lastReviewAt) {
    const reviewMs = Date.parse(lastReviewAt);
    if (Number.isFinite(reviewMs)) {
      let count = 0;
      for (const c of commits) {
        const ts = c.pushedDate || c.committedDate;
        if (!ts) continue;
        const ms = Date.parse(ts);
        if (Number.isFinite(ms) && ms > reviewMs) count++;
      }
      return count;
    }
  }

  return 0;
}

export function deriveReviewRadarStatus(input: {
  state: 'OPEN' | 'MERGED' | 'CLOSED';
  isDraft: boolean;
  reviewDecision: PrReviewDecision;
  checksState: PrChecksState;
  isDirectlyRequested: boolean;
  isTeamRequestedForMe: boolean;
  requestedTeams: string[];
  matchedTeams?: string[];
  myLastReviewState: MyReviewState;
  commitsSinceMyReview: number;
  threadsAwaitingMyReply: number;
}): { radarStatus: ReviewRadarStatus; radarReason: ReviewPrReason; needsMyAttention: boolean } {
  if (input.state === 'MERGED') {
    return { radarStatus: 'merged', radarReason: { kind: 'merged' }, needsMyAttention: false };
  }
  if (input.state === 'CLOSED') {
    return { radarStatus: 'closed', radarReason: { kind: 'closed' }, needsMyAttention: false };
  }

  const hasReviewed = input.myLastReviewState !== 'NONE';

  if (input.isDraft) {
    return {
      radarStatus: hasReviewed ? 'waiting_author' : 'draft',
      radarReason: { kind: 'draft' },
      needsMyAttention: false,
    };
  }

  if (hasReviewed) {
    // 1. Autor jawnie poprosił ponownie o Twoje review — zawsze na górze
    if (input.isDirectlyRequested) {
      return {
        radarStatus: 're_review_needed',
        radarReason: {
          kind: 're_requested',
          count: input.commitsSinceMyReview > 0 ? input.commitsSinceMyReview : undefined,
        },
        needsMyAttention: true,
      };
    }

    // 2. Już dałeś Approved
    if (input.myLastReviewState === 'APPROVED') {
      if (input.threadsAwaitingMyReply > 0) {
        return {
          radarStatus: 'reply_needed',
          radarReason: { kind: 'author_replied', count: input.threadsAwaitingMyReply },
          needsMyAttention: true,
        };
      }
      if (input.commitsSinceMyReview > 0 && input.reviewDecision !== 'APPROVED') {
        return {
          radarStatus: 're_review_needed',
          radarReason: { kind: 'new_commits', count: input.commitsSinceMyReview },
          needsMyAttention: true,
        };
      }
      return {
        radarStatus: 'done',
        radarReason: { kind: 'approved_by_you' },
        needsMyAttention: false,
      };
    }

    // 3. Dałeś Changes requested / Commented / Dismissed
    if (input.commitsSinceMyReview > 0 && input.checksState !== 'FAILURE') {
      return {
        radarStatus: 're_review_needed',
        radarReason: { kind: 'new_commits', count: input.commitsSinceMyReview },
        needsMyAttention: true,
      };
    }

    if (input.threadsAwaitingMyReply > 0) {
      return {
        radarStatus: 'reply_needed',
        radarReason: { kind: 'author_replied', count: input.threadsAwaitingMyReply },
        needsMyAttention: true,
      };
    }

    if (input.commitsSinceMyReview > 0 && input.checksState === 'FAILURE') {
      return {
        radarStatus: 'waiting_author',
        radarReason: { kind: 'ci_failing' },
        needsMyAttention: false,
      };
    }

    if (input.myLastReviewState === 'COMMENTED' && input.reviewDecision === 'APPROVED') {
      return {
        radarStatus: 'done',
        radarReason: { kind: 'already_approved' },
        needsMyAttention: false,
      };
    }

    return {
      radarStatus: 'waiting_author',
      radarReason: { kind: 'waiting_changes' },
      needsMyAttention: false,
    };
  }

  // Nie robiłeś jeszcze review
  if (input.isDirectlyRequested) {
    return {
      radarStatus: 'review_requested',
      radarReason: { kind: 'direct_request' },
      needsMyAttention: true,
    };
  }

  if (input.isTeamRequestedForMe) {
    if (input.reviewDecision === 'APPROVED') {
      return {
        radarStatus: 'done',
        radarReason: { kind: 'already_approved' },
        needsMyAttention: false,
      };
    }
    const displayTeam = input.matchedTeams?.[0] ?? input.requestedTeams[0];
    return {
      radarStatus: 'team_review',
      radarReason: { kind: 'team_request', teamName: displayTeam },
      needsMyAttention: false,
    };
  }

  return {
    radarStatus: 'done',
    radarReason: { kind: 'already_approved' },
    needsMyAttention: false,
  };
}

function normalizeReviewState(raw?: string | null): MyReviewState {
  const up = (raw ?? '').toUpperCase();
  if (up === 'APPROVED' || up === 'CHANGES_REQUESTED' || up === 'COMMENTED' || up === 'DISMISSED') {
    return up;
  }
  return 'NONE';
}

export function parseReviewPrNode(
  node: RawReviewPrNode,
  viewerLogin: string,
  matchedTeamsFromSearch: string[] = [],
  selectedTeams: string[] = [],
): ReviewPrItem | null {
  if (!node?.id || !node.number || !node.url || !node.repository?.nameWithOwner) return null;

  const viewerLower = viewerLogin.toLowerCase();
  if (node.author?.login && node.author.login.toLowerCase() === viewerLower) return null;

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

  const latestCommitNode = node.latestCommit?.nodes?.[0]?.commit;
  const checks = parseChecks(latestCommitNode?.statusCheckRollup);
  const headSha = node.headRefOid || latestCommitNode?.oid || '';

  let isDirectlyRequested = false;
  const requestedTeams: string[] = [];
  const reviewerMap = new Map<string, MyPrReviewer>();

  for (const rev of node.latestReviews?.nodes ?? []) {
    const login = rev?.author?.login;
    if (!login) continue;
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
    if (rr.__typename === 'Team' || (!rr.login && (rr.combinedSlug || rr.name || rr.slug))) {
      const fullSlug =
        rr.combinedSlug ||
        (rr.organization?.login && rr.slug ? `${rr.organization.login}/${rr.slug}` : rr.slug || rr.name);
      if (!fullSlug) continue;
      if (!requestedTeams.some((t) => t.toLowerCase() === fullSlug.toLowerCase())) {
        requestedTeams.push(fullSlug);
      }
      const key = `team:${fullSlug.toLowerCase()}`;
      if (!reviewerMap.has(key)) {
        reviewerMap.set(key, { login: fullSlug, state: 'PENDING', isTeam: true });
      }
    } else if (rr.login) {
      const key = rr.login.toLowerCase();
      if (key === viewerLower) isDirectlyRequested = true;
      const existing = reviewerMap.get(key);
      if (!existing || existing.state === 'COMMENTED') {
        reviewerMap.set(key, { login: rr.login, avatarUrl: rr.avatarUrl, state: 'PENDING' });
      }
    }
  }

  // Dopasowanie wybranych teamów: z wyników searcha team_i oraz z reviewRequests
  const selectedTeamLower = new Set(selectedTeams.map((t) => t.toLowerCase()));
  const matchedTeamMap = new Map<string, string>();
  for (const t of matchedTeamsFromSearch) {
    matchedTeamMap.set(t.toLowerCase(), t);
  }
  for (const t of requestedTeams) {
    const lower = t.toLowerCase();
    if (selectedTeamLower.has(lower) && !matchedTeamMap.has(lower)) {
      matchedTeamMap.set(lower, t);
    }
  }
  const matchedTeams = [...matchedTeamMap.values()];
  const isTeamRequestedForMe = matchedTeams.length > 0 && !isDirectlyRequested;

  const myReviews = [
    ...(node.reviews?.nodes ?? []),
    ...(node.reviews?.nodes?.length ? [] : node.latestReviews?.nodes ?? []),
  ]
    .filter((r): r is RawReviewNode => Boolean(r?.author?.login && r.author.login.toLowerCase() === viewerLower))
    .filter((r) => normalizeReviewState(r.state) !== 'NONE')
    .sort((a, b) => (a.submittedAt ?? '').localeCompare(b.submittedAt ?? ''));

  const myLastReview = myReviews.length > 0 ? myReviews[myReviews.length - 1] : undefined;
  const myLastReviewState: MyReviewState = myLastReview ? normalizeReviewState(myLastReview.state) : 'NONE';
  const myLastReviewAt = myLastReview?.submittedAt ?? undefined;
  const myLastReviewCommitOid = myLastReview?.commit?.oid ?? undefined;

  const recentCommits = (node.recentCommits?.nodes ?? [])
    .map((n) => n?.commit)
    .filter((c): c is RawCommitMeta => Boolean(c));

  const commitsSinceMyReview =
    myLastReviewState !== 'NONE'
      ? countCommitsSinceReview(recentCommits, myLastReviewCommitOid, myLastReviewAt)
      : 0;

  const threadNodes = (node.reviewThreads?.nodes ?? []).filter((t): t is RawThreadNode => Boolean(t));
  let unresolvedThreads = 0;
  let myUnresolvedThreads = 0;
  let threadsAwaitingMyReply = 0;

  for (const thread of threadNodes) {
    if (thread.isResolved) continue;
    unresolvedThreads++;
    const comments = (thread.comments?.nodes ?? []).filter(
      (c): c is { author?: { login?: string } | null; createdAt?: string | null } => Boolean(c),
    );
    const iParticipated = comments.some((c) => c.author?.login?.toLowerCase() === viewerLower);
    if (!iParticipated) continue;
    myUnresolvedThreads++;
    const lastComment = comments[comments.length - 1];
    const lastAuthor = lastComment?.author?.login?.toLowerCase();
    if (lastAuthor && lastAuthor !== viewerLower) {
      threadsAwaitingMyReply++;
    }
  }

  const reviewers = [...reviewerMap.values()];
  const labels: MyPrLabel[] = (node.labels?.nodes ?? [])
    .filter((l): l is { name: string; color?: string } => Boolean(l?.name))
    .map((l) => ({ name: l.name, color: l.color || '8b949e' }));

  const boardStatus = deriveBoardStatus({
    state,
    isDraft,
    mergeable,
    mergeStateStatus,
    reviewDecision,
    checksState: checks.state,
    reviewers,
  });

  const { radarStatus, radarReason, needsMyAttention } = deriveReviewRadarStatus({
    state,
    isDraft,
    reviewDecision,
    checksState: checks.state,
    isDirectlyRequested,
    isTeamRequestedForMe,
    requestedTeams,
    matchedTeams,
    myLastReviewState,
    commitsSinceMyReview,
    threadsAwaitingMyReply,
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
    author: {
      login: node.author?.login ?? 'ghost',
      avatarUrl: node.author?.avatarUrl,
    },
    headSha,
    state,
    isDraft,
    boardStatus,
    radarStatus,
    radarReason,
    needsMyAttention,
    isDirectlyRequested,
    requestedTeams,
    matchedTeams,
    myLastReviewState,
    myLastReviewAt,
    commitsSinceMyReview,
    myUnresolvedThreads,
    threadsAwaitingMyReply,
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

async function fetchNodesBatch(ids: string[], execute: GhGraphqlExecutor): Promise<(RawReviewPrNode | null)[]> {
  try {
    const res = (await execute(REVIEW_PRS_NODES_QUERY, { ids })) as {
      data?: { nodes?: (RawReviewPrNode | null)[] };
    };
    return res?.data?.nodes ?? [];
  } catch (err) {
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

const cache = new Map<string, { expiresAt: number; data: ReviewPrsResponse }>();

export function clearReviewPrsCache(): void {
  cache.clear();
  teamsCache = null;
}

export async function fetchReviewPrs(
  state: MyPrStateFilter = 'open',
  forceRefresh = false,
  selectedTeamsInput: string[] = [],
  execute: GhGraphqlExecutor = runGhGraphql,
  executeRest: GhRestExecutor = runGhRestPaginated,
): Promise<ReviewPrsResponse> {
  const selectedTeams = normalizeSelectedTeams(selectedTeamsInput);
  const cacheKey = `${state}|${selectedTeams.map((t) => t.toLowerCase()).join(',')}`;

  if (!forceRefresh) {
    const hit = cache.get(cacheKey);
    if (hit && hit.expiresAt > Date.now()) return hit.data;
  }

  const { directQ, reviewedQ, teamQueries } = buildReviewSearchQueries(state, selectedTeams);
  const idsQuery = buildReviewIdsGraphqlQuery(teamQueries.length);
  const vars: Record<string, unknown> = {
    directQ,
    reviewedQ,
    first: SEARCH_LIMIT,
  };
  teamQueries.forEach((tq, i) => {
    vars[`teamQ${i}`] = tq.query;
  });

  // Równolegle pobieramy listę ID PR-ów (GraphQL) i listę teamów użytkownika (REST /user/teams)
  const [firstResRaw, teamsResult] = await Promise.all([
    execute(idsQuery, vars),
    fetchMyGitHubTeams(forceRefresh, executeRest),
  ]);

  const firstRes = firstResRaw as {
    data?: Record<string, unknown> & {
      viewer?: { login?: string; name?: string | null; avatarUrl?: string | null };
      direct?: { issueCount?: number; nodes?: ({ id?: string } | null)[] };
      reviewed?: { issueCount?: number; nodes?: ({ id?: string } | null)[] };
    };
    errors?: { message?: string }[];
  };

  const viewer = firstRes?.data?.viewer;
  if (!viewer?.login || (!firstRes?.data?.direct && !firstRes?.data?.reviewed)) {
    const msg = firstRes?.errors?.[0]?.message ?? 'Could not fetch review pull requests from GitHub.';
    throw new Error(msg);
  }

  const uniqueIds: string[] = [];
  const seen = new Set<string>();
  const matchedTeamsByPrId = new Map<string, string[]>();

  const pushId = (id?: string) => {
    if (!id || seen.has(id) || uniqueIds.length >= MAX_UNIQUE_IDS) return;
    seen.add(id);
    uniqueIds.push(id);
  };

  for (const n of firstRes.data.direct?.nodes ?? []) pushId(n?.id);
  for (const n of firstRes.data.reviewed?.nodes ?? []) pushId(n?.id);
  teamQueries.forEach((tq, i) => {
    const bucket = firstRes.data?.[`team_${i}`] as { nodes?: ({ id?: string } | null)[] } | undefined;
    for (const n of bucket?.nodes ?? []) {
      if (!n?.id) continue;
      pushId(n.id);
      const list = matchedTeamsByPrId.get(n.id) ?? [];
      if (!list.includes(tq.team)) list.push(tq.team);
      matchedTeamsByPrId.set(n.id, list);
    }
  });

  const batches = chunk(uniqueIds, NODE_BATCH_SIZE);
  const batchResults = await runPool(batches, MAX_CONCURRENCY, (batch) => fetchNodesBatch(batch, execute));

  const prs = batchResults
    .flat()
    .map((n) =>
      n ? parseReviewPrNode(n, viewer.login!, n.id ? matchedTeamsByPrId.get(n.id) ?? [] : [], selectedTeams) : null,
    )
    .filter((p): p is ReviewPrItem => p !== null);

  const attentionCount = prs.filter((p) => p.needsMyAttention).length;

  const response: ReviewPrsResponse = {
    viewer: {
      login: viewer.login,
      name: viewer.name ?? undefined,
      avatarUrl: viewer.avatarUrl ?? undefined,
    },
    state,
    selectedTeams,
    myTeams: teamsResult.teams,
    teamsError: teamsResult.error,
    totalCount: prs.length,
    attentionCount,
    fetchedAt: new Date().toISOString(),
    prs,
  };

  cache.set(cacheKey, { expiresAt: Date.now() + CACHE_TTL_MS, data: response });
  return response;
}
