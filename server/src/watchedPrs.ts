import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import type {
  MyPrCheckSummary,
  MyPrLabel,
  MyPrReviewer,
  PrBoardStatus,
  PrMergeStatus,
  PrReviewDecision,
  WatchedPrItem,
  WatchedPrsResponse,
} from '@dr/shared';
import { DATA_DIR } from './github.js';
import { parseGithubPrUrl } from './prStatusInspect.js';

const execFileAsync = promisify(execFile);

const WATCH_CACHE_TTL_MS = 60_000;
const MAX_WATCHED_PRS = 40;

export interface WatchedPrEntry {
  url: string;
  owner: string;
  repo: string;
  number: number;
  addedAt: string;
  note?: string;
}

const SINGLE_WATCH_PR_QUERY = `
query($owner: String!, $repo: String!, $number: Int!) {
  repository(owner: $owner, name: $repo) {
    isPrivate
    nameWithOwner
    name
    owner { login }
    pullRequest(number: $number) {
      id
      number
      title
      url
      state
      isDraft
      mergeable
      mergeStateStatus
      reviewDecision
      additions
      deletions
      changedFiles
      headRefName
      baseRefName
      createdAt
      updatedAt
      mergedAt
      author { login avatarUrl }
      comments { totalCount }
      labels(first: 10) { nodes { name color } }
      reviewThreads(first: 50) { nodes { isResolved } }
      reviews(last: 20) {
        nodes {
          state
          author { login avatarUrl }
        }
      }
      reviewRequests(first: 10) {
        nodes {
          requestedReviewer {
            ... on User { login avatarUrl }
            ... on Team { name slug }
          }
        }
      }
      commits(last: 1) {
        nodes {
          commit {
            statusCheckRollup {
              contexts(last: 50) {
                nodes {
                  ... on CheckRun { status conclusion }
                  ... on StatusContext { state }
                }
              }
            }
          }
        }
      }
    }
  }
}
`;

export function summarizeChecks(contexts: any[]): MyPrCheckSummary {
  let passed = 0;
  let failed = 0;
  let pending = 0;
  let skipped = 0;
  for (const c of contexts ?? []) {
    if (!c) continue;
    if ('conclusion' in c || 'status' in c) {
      const status = String(c.status ?? '').toUpperCase();
      const concl = String(c.conclusion ?? '').toUpperCase();
      if (status && status !== 'COMPLETED') pending++;
      else if (concl === 'SUCCESS') passed++;
      else if (concl === 'SKIPPED' || concl === 'NEUTRAL') skipped++;
      else if (concl) failed++;
    } else if ('state' in c) {
      const st = String(c.state ?? '').toUpperCase();
      if (st === 'SUCCESS') passed++;
      else if (st === 'PENDING' || st === 'EXPECTED') pending++;
      else if (st) failed++;
    }
  }
  const total = passed + failed + pending;
  const state = failed > 0 ? 'FAILURE' : pending > 0 ? 'PENDING' : passed > 0 ? 'SUCCESS' : 'NONE';
  return { state, passed, failed, pending, skipped, total };
}

export function computeWatchedBoardStatus(pr: {
  state: 'OPEN' | 'MERGED' | 'CLOSED';
  isDraft: boolean;
  mergeable: PrMergeStatus;
  checksState: MyPrCheckSummary['state'];
  reviewDecision: PrReviewDecision;
}): PrBoardStatus {
  if (pr.state === 'MERGED') return 'merged';
  if (pr.state === 'CLOSED') return 'closed';
  if (pr.isDraft) return 'draft';
  if (pr.mergeable === 'CONFLICTING') return 'conflicts';
  if (pr.checksState === 'FAILURE') return 'ci_failing';
  if (pr.reviewDecision === 'CHANGES_REQUESTED') return 'changes_requested';
  if (pr.checksState === 'PENDING') return 'ci_running';
  if (pr.reviewDecision === 'APPROVED' && pr.mergeable === 'MERGEABLE') return 'ready_to_merge';
  return 'awaiting_review';
}

export function mapRawWatchedPr(entry: WatchedPrEntry, repoNode: any, prNode: any): WatchedPrItem {
  const state: 'OPEN' | 'MERGED' | 'CLOSED' =
    prNode.state === 'MERGED' || prNode.state === 'CLOSED' ? prNode.state : 'OPEN';
  const mergeable: PrMergeStatus =
    prNode.mergeable === 'MERGEABLE' || prNode.mergeable === 'CONFLICTING' ? prNode.mergeable : 'UNKNOWN';
  const reviewDecision: PrReviewDecision =
    prNode.reviewDecision === 'APPROVED' ||
    prNode.reviewDecision === 'CHANGES_REQUESTED' ||
    prNode.reviewDecision === 'REVIEW_REQUIRED'
      ? prNode.reviewDecision
      : 'NONE';

  const contexts = prNode.commits?.nodes?.[0]?.commit?.statusCheckRollup?.contexts?.nodes ?? [];
  const checks = summarizeChecks(contexts);
  const boardStatus = computeWatchedBoardStatus({
    state,
    isDraft: Boolean(prNode.isDraft),
    mergeable,
    checksState: checks.state,
    reviewDecision,
  });

  const reviewerMap = new Map<string, MyPrReviewer>();
  for (const r of prNode.reviews?.nodes ?? []) {
    const login = r?.author?.login;
    if (!login) continue;
    const st = String(r.state ?? 'COMMENTED').toUpperCase();
    const mappedState: MyPrReviewer['state'] =
      st === 'APPROVED' ? 'APPROVED' : st === 'CHANGES_REQUESTED' ? 'CHANGES_REQUESTED' : 'COMMENTED';
    reviewerMap.set(login.toLowerCase(), {
      login,
      avatarUrl: r.author.avatarUrl || undefined,
      state: mappedState,
    });
  }
  for (const req of prNode.reviewRequests?.nodes ?? []) {
    const rr = req?.requestedReviewer;
    if (!rr) continue;
    const login = rr.login ?? rr.name ?? rr.slug;
    if (!login) continue;
    const key = String(login).toLowerCase();
    if (!reviewerMap.has(key)) {
      reviewerMap.set(key, {
        login: String(login),
        avatarUrl: rr.avatarUrl || undefined,
        state: 'PENDING',
        isTeam: !rr.login,
      });
    }
  }

  const labels: MyPrLabel[] = (prNode.labels?.nodes ?? [])
    .filter((l: any) => l?.name)
    .map((l: any) => ({ name: String(l.name), color: String(l.color ?? '888888') }));

  const unresolvedThreads = (prNode.reviewThreads?.nodes ?? []).filter((t: any) => t && !t.isResolved).length;

  return {
    id: String(prNode.id ?? `${entry.owner}/${entry.repo}#${entry.number}`),
    number: entry.number,
    title: String(prNode.title ?? `PR #${entry.number}`),
    url: String(prNode.url ?? entry.url),
    repo: String(repoNode?.nameWithOwner ?? `${entry.owner}/${entry.repo}`),
    owner: String(repoNode?.owner?.login ?? entry.owner),
    repoName: String(repoNode?.name ?? entry.repo),
    isPrivate: Boolean(repoNode?.isPrivate),
    state,
    isDraft: Boolean(prNode.isDraft),
    boardStatus,
    reviewDecision,
    mergeable,
    mergeStateStatus: String(prNode.mergeStateStatus ?? 'UNKNOWN'),
    checks,
    reviewers: [...reviewerMap.values()],
    labels,
    unresolvedThreads,
    totalComments: Number(prNode.comments?.totalCount ?? 0),
    additions: Number(prNode.additions ?? 0),
    deletions: Number(prNode.deletions ?? 0),
    changedFiles: Number(prNode.changedFiles ?? 0),
    headRefName: String(prNode.headRefName ?? ''),
    baseRefName: String(prNode.baseRefName ?? ''),
    createdAt: String(prNode.createdAt ?? entry.addedAt),
    updatedAt: String(prNode.updatedAt ?? entry.addedAt),
    mergedAt: prNode.mergedAt || undefined,
    author: {
      login: String(prNode.author?.login ?? 'unknown'),
      avatarUrl: prNode.author?.avatarUrl || undefined,
    },
    addedAt: entry.addedAt,
    note: entry.note,
  };
}

function makeFallbackWatchedItem(entry: WatchedPrEntry, errorMessage: string): WatchedPrItem {
  return {
    id: `${entry.owner}/${entry.repo}#${entry.number}`,
    number: entry.number,
    title: `${entry.owner}/${entry.repo}#${entry.number}`,
    url: entry.url,
    repo: `${entry.owner}/${entry.repo}`,
    owner: entry.owner,
    repoName: entry.repo,
    isPrivate: false,
    state: 'OPEN',
    isDraft: false,
    boardStatus: 'awaiting_review',
    reviewDecision: 'NONE',
    mergeable: 'UNKNOWN',
    mergeStateStatus: 'UNKNOWN',
    checks: { state: 'NONE', passed: 0, failed: 0, pending: 0, total: 0 },
    reviewers: [],
    labels: [],
    unresolvedThreads: 0,
    totalComments: 0,
    additions: 0,
    deletions: 0,
    changedFiles: 0,
    headRefName: '',
    baseRefName: '',
    createdAt: entry.addedAt,
    updatedAt: entry.addedAt,
    author: { login: 'unknown' },
    addedAt: entry.addedAt,
    note: entry.note,
    fetchError: errorMessage,
  };
}

async function fetchSingleWatchedFromGh(entry: WatchedPrEntry): Promise<WatchedPrItem> {
  try {
    const { stdout } = await execFileAsync(
      'gh',
      [
        'api',
        'graphql',
        '-f',
        `query=${SINGLE_WATCH_PR_QUERY}`,
        '-F',
        `owner=${entry.owner}`,
        '-F',
        `repo=${entry.repo}`,
        '-F',
        `number=${entry.number}`,
      ],
      { maxBuffer: 4 * 1024 * 1024, timeout: 20_000 },
    );
    const json = JSON.parse(stdout) as any;
    const repoNode = json?.data?.repository;
    const prNode = repoNode?.pullRequest;
    if (!prNode) {
      return makeFallbackWatchedItem(entry, 'PR not found or inaccessible on GitHub.');
    }
    return mapRawWatchedPr(entry, repoNode, prNode);
  } catch (err: any) {
    const msg = String(err?.stderr || err?.message || err).slice(0, 220);
    return makeFallbackWatchedItem(entry, msg);
  }
}

export class WatchedPrsManager {
  private entries: WatchedPrEntry[] = [];
  private cache: { at: number; data: WatchedPrsResponse } | null = null;
  private filePath: string | null;
  private fetcher: (entry: WatchedPrEntry) => Promise<WatchedPrItem>;

  constructor(opts?: { filePath?: string | null; fetcher?: (entry: WatchedPrEntry) => Promise<WatchedPrItem> }) {
    this.filePath = opts?.filePath !== undefined ? opts.filePath : path.join(DATA_DIR, 'watched-prs.json');
    this.fetcher = opts?.fetcher ?? fetchSingleWatchedFromGh;
    this.entries = this.load();
  }

  private load(): WatchedPrEntry[] {
    if (!this.filePath || !existsSync(this.filePath)) return [];
    try {
      const raw = JSON.parse(readFileSync(this.filePath, 'utf8'));
      if (!Array.isArray(raw)) return [];
      const seen = new Set<string>();
      const out: WatchedPrEntry[] = [];
      for (const item of raw) {
        if (!item || typeof item.url !== 'string') continue;
        try {
          const p = parseGithubPrUrl(item.url);
          const key = p.canonicalUrl.toLowerCase();
          if (seen.has(key)) continue;
          seen.add(key);
          out.push({
            url: p.canonicalUrl,
            owner: p.owner,
            repo: p.repo,
            number: p.number,
            addedAt: typeof item.addedAt === 'string' ? item.addedAt : new Date().toISOString(),
            note: typeof item.note === 'string' && item.note.trim() ? item.note.trim().slice(0, 140) : undefined,
          });
        } catch {
          /* skip invalid entry */
        }
      }
      return out.slice(0, MAX_WATCHED_PRS);
    } catch {
      return [];
    }
  }

  private save(): void {
    if (!this.filePath) return;
    try {
      mkdirSync(path.dirname(this.filePath), { recursive: true });
      writeFileSync(this.filePath, JSON.stringify(this.entries, null, 2), 'utf8');
    } catch {
      /* ignore write error */
    }
  }

  async list(forceRefresh = false): Promise<WatchedPrsResponse> {
    if (!forceRefresh && this.cache && Date.now() - this.cache.at < WATCH_CACHE_TTL_MS) {
      return this.cache.data;
    }
    const prs = await Promise.all(this.entries.map((entry) => this.fetcher(entry)));
    const data: WatchedPrsResponse = {
      totalCount: prs.length,
      fetchedAt: new Date().toISOString(),
      prs,
    };
    this.cache = { at: Date.now(), data };
    return data;
  }

  async add(rawUrl: string, note?: string): Promise<WatchedPrsResponse> {
    const parsed = parseGithubPrUrl(rawUrl);
    const key = parsed.canonicalUrl.toLowerCase();
    const existing = this.entries.find((e) => e.url.toLowerCase() === key);
    const cleanNote = note?.trim() ? note.trim().slice(0, 140) : undefined;

    if (existing) {
      if (cleanNote !== undefined) existing.note = cleanNote;
    } else {
      if (this.entries.length >= MAX_WATCHED_PRS) {
        throw new Error(`Watchlist limit reached (max ${MAX_WATCHED_PRS} PRs).`);
      }
      this.entries.unshift({
        url: parsed.canonicalUrl,
        owner: parsed.owner,
        repo: parsed.repo,
        number: parsed.number,
        addedAt: new Date().toISOString(),
        note: cleanNote,
      });
    }
    this.save();
    this.cache = null;
    return this.list(true);
  }

  async remove(rawUrl: string): Promise<WatchedPrsResponse> {
    const target = rawUrl.trim().replace(/\/+$/, '').toLowerCase();
    this.entries = this.entries.filter((e) => e.url.replace(/\/+$/, '').toLowerCase() !== target);
    this.save();
    this.cache = null;
    return this.list(true);
  }
}
