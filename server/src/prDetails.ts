import { spawn } from 'node:child_process';
import type {
  MyPrLabel,
  MyPrReviewer,
  PrChecksState,
  PrDetailCheck,
  PrDetailComment,
  PrDetailCommit,
  PrDetailDiffHunk,
  PrDetailDiffLine,
  PrDetailFile,
  PrDetailPreview,
  PrDetailReviewThread,
  PrReviewDecision,
} from '@dr/shared';
import { parsePrUrl } from './github.js';

const CACHE_TTL_MS = 45_000;
const MAX_LINES_PER_FILE = 900;
const cache = new Map<string, { at: number; data: PrDetailPreview }>();

export const PR_DETAILS_QUERY = `
query($owner: String!, $repo: String!, $number: Int!) {
  repository(owner: $owner, name: $repo) {
    nameWithOwner
    name
    pullRequest(number: $number) {
      number
      title
      body
      url
      state
      isDraft
      createdAt
      updatedAt
      mergedAt
      headRefName
      baseRefName
      mergeable
      mergeStateStatus
      reviewDecision
      additions
      deletions
      changedFiles
      author { login avatarUrl }
      labels(first: 20) {
        nodes { name color }
      }
      reviewRequests(first: 15) {
        nodes {
          requestedReviewer {
            __typename
            ... on User { login avatarUrl }
            ... on Team { name slug }
          }
        }
      }
      latestReviews(first: 15) {
        nodes {
          state
          author { login avatarUrl }
        }
      }
      comments(last: 40) {
        nodes {
          id
          body
          createdAt
          url
          author { login avatarUrl }
        }
      }
      reviewThreads(first: 60) {
        nodes {
          id
          path
          line
          originalLine
          startLine
          originalStartLine
          diffSide
          isResolved
          isOutdated
          comments(first: 25) {
            nodes {
              id
              body
              createdAt
              url
              diffHunk
              author { login avatarUrl }
            }
          }
        }
      }
      files(first: 100) {
        nodes {
          path
          additions
          deletions
          changeType
        }
      }
      commits(last: 30) {
        nodes {
          commit {
            oid
            abbreviatedOid
            messageHeadline
            committedDate
            url
            author {
              name
              user { login }
            }
            statusCheckRollup {
              state
              contexts(last: 100) {
                nodes {
                  __typename
                  ... on CheckRun {
                    name
                    status
                    conclusion
                    detailsUrl
                  }
                  ... on StatusContext {
                    context
                    state
                    targetUrl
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

function runGhCommand(args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    const proc = spawn('gh', args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    let err = '';
    proc.stdout.on('data', (d) => (out += d.toString('utf8')));
    proc.stderr.on('data', (d) => (err += d.toString('utf8')));
    proc.on('error', (e) => reject(e));
    proc.on('close', (code) => {
      if (code === 0) resolve(out);
      else reject(new Error(err.trim() || `gh ${args[0]} failed with code ${code}`));
    });
  });
}

function stripDiffPrefix(p: string): string {
  return p.replace(/^"?[ab]\//, '').replace(/"$/, '');
}

const HUNK_HEADER_RE = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/;

export interface ParsedPreviewDiffFile {
  path: string;
  oldPath?: string;
  binary: boolean;
  truncated: boolean;
  hunks: PrDetailDiffHunk[];
}

/** Parsuje surowy unified diff (`gh pr diff`) na mapę plików z dokładnymi numerami linii `oldLine` / `newLine`. */
export function parseUnifiedDiffForPreview(rawDiff: string): Map<string, ParsedPreviewDiffFile> {
  const byPath = new Map<string, ParsedPreviewDiffFile>();
  if (!rawDiff.trim()) return byPath;

  const chunks = rawDiff.split(/^diff --git /m).slice(1);
  for (const chunk of chunks) {
    const rows = chunk.split('\n');
    const head = rows[0] ?? '';
    let oldPath: string | undefined;
    let filePath: string | undefined;
    let binary = false;
    let renameFrom: string | undefined;
    let renameTo: string | undefined;
    let isDeleted = false;

    const m = head.match(/^(.+) (.+)$/);
    if (m) {
      const half = (head.length - 1) / 2;
      if (Number.isInteger(half) && head.slice(0, half).replace(/^a\//, '') === head.slice(half + 1).replace(/^b\//, '')) {
        oldPath = stripDiffPrefix(head.slice(0, half));
        filePath = stripDiffPrefix(head.slice(half + 1));
      } else {
        oldPath = stripDiffPrefix(m[1]);
        filePath = stripDiffPrefix(m[2]);
      }
    }

    const hunks: PrDetailDiffHunk[] = [];
    let cur: PrDetailDiffHunk | undefined;
    let oldNo = 0;
    let newNo = 0;
    let lineCount = 0;
    let truncated = false;

    for (let i = 1; i < rows.length; i++) {
      const row = rows[i];
      if (!cur) {
        if (row.startsWith('deleted file mode')) isDeleted = true;
        else if (row.startsWith('rename from ')) renameFrom = row.slice(12);
        else if (row.startsWith('rename to ')) renameTo = row.slice(10);
        else if (row.startsWith('Binary files') || row.startsWith('GIT binary patch')) binary = true;
        else if (row.startsWith('--- ') && row !== '--- /dev/null') oldPath = stripDiffPrefix(row.slice(4));
        else if (row.startsWith('+++ ') && row !== '+++ /dev/null') filePath = stripDiffPrefix(row.slice(4));
      }
      const hm = row.match(HUNK_HEADER_RE);
      if (hm) {
        if (lineCount >= MAX_LINES_PER_FILE) {
          truncated = true;
          break;
        }
        oldNo = Number(hm[1]);
        newNo = Number(hm[3]);
        cur = { header: row, lines: [] };
        hunks.push(cur);
        continue;
      }
      if (!cur) continue;
      const tag = row[0];
      if (tag === '\\') continue;
      if (tag !== '+' && tag !== '-' && tag !== ' ') continue;
      if (lineCount >= MAX_LINES_PER_FILE) {
        truncated = true;
        break;
      }
      lineCount += 1;
      const text = row.slice(1);
      let line: PrDetailDiffLine;
      if (tag === '+') {
        line = { kind: 'add', oldLine: null, newLine: newNo++, text };
      } else if (tag === '-') {
        line = { kind: 'del', oldLine: oldNo++, newLine: null, text };
      } else {
        line = { kind: 'ctx', oldLine: oldNo++, newLine: newNo++, text };
      }
      cur.lines.push(line);
    }

    if (renameFrom && renameTo) {
      oldPath = renameFrom;
      filePath = renameTo;
    }
    if (isDeleted && oldPath) filePath = oldPath;
    if (!filePath) continue;

    byPath.set(filePath, {
      path: filePath,
      oldPath: oldPath && oldPath !== filePath ? oldPath : undefined,
      binary,
      truncated,
      hunks,
    });
  }

  return byPath;
}

function normalizeCheckStatus(node: Record<string, unknown>): PrDetailCheck {
  if (node.__typename === 'StatusContext') {
    const state = String(node.state ?? '').toUpperCase();
    const status: PrDetailCheck['status'] =
      state === 'SUCCESS'
        ? 'passed'
        : state === 'FAILURE' || state === 'ERROR'
          ? 'failed'
          : 'running';
    return {
      name: String(node.context ?? 'Status check'),
      status,
      conclusion: state || undefined,
      url: typeof node.targetUrl === 'string' && node.targetUrl ? node.targetUrl : undefined,
    };
  }
  const runStatus = String(node.status ?? '').toUpperCase();
  const conclusion = String(node.conclusion ?? '').toUpperCase();
  let status: PrDetailCheck['status'] = 'running';
  if (runStatus === 'COMPLETED') {
    if (conclusion === 'SUCCESS') status = 'passed';
    else if (conclusion === 'NEUTRAL' || conclusion === 'SKIPPED') status = 'skipped';
    else status = 'failed';
  }
  return {
    name: String(node.name ?? 'Check'),
    status,
    conclusion: conclusion || runStatus || undefined,
    url: typeof node.detailsUrl === 'string' && node.detailsUrl ? node.detailsUrl : undefined,
  };
}

export function normalizePrDetailPayload(
  raw: Record<string, unknown>,
  fallback: { owner: string; repo: string; number: number; url: string },
  rawDiff = '',
): PrDetailPreview {
  const data = (raw.data ?? raw) as Record<string, unknown>;
  const repoObj = (data.repository ?? {}) as Record<string, unknown>;
  const pr = (repoObj.pullRequest ?? null) as Record<string, unknown> | null;
  if (!pr) {
    throw new Error(`Pull request ${fallback.owner}/${fallback.repo}#${fallback.number} not found`);
  }

  const labelsRaw = ((pr.labels as { nodes?: unknown[] } | undefined)?.nodes ?? []) as Record<string, unknown>[];
  const labels: MyPrLabel[] = labelsRaw
    .filter((l) => l && typeof l.name === 'string')
    .map((l) => ({ name: String(l.name), color: String(l.color ?? '6e7681') }));

  const reviewerMap = new Map<string, MyPrReviewer>();
  const latestReviews = ((pr.latestReviews as { nodes?: unknown[] } | undefined)?.nodes ?? []) as Record<
    string,
    unknown
  >[];
  for (const rev of latestReviews) {
    const author = (rev.author ?? null) as { login?: string; avatarUrl?: string } | null;
    if (!author?.login) continue;
    const st = String(rev.state ?? 'COMMENTED').toUpperCase();
    const mapped: MyPrReviewer['state'] =
      st === 'APPROVED' || st === 'CHANGES_REQUESTED' || st === 'COMMENTED' ? st : 'COMMENTED';
    reviewerMap.set(author.login, {
      login: author.login,
      avatarUrl: author.avatarUrl,
      state: mapped,
    });
  }
  const reqs = ((pr.reviewRequests as { nodes?: unknown[] } | undefined)?.nodes ?? []) as Record<string, unknown>[];
  for (const req of reqs) {
    const r = (req.requestedReviewer ?? null) as Record<string, unknown> | null;
    if (!r) continue;
    if (r.__typename === 'Team' && typeof r.name === 'string') {
      const key = `team:${String(r.slug ?? r.name)}`;
      if (!reviewerMap.has(key)) {
        reviewerMap.set(key, { login: `@${r.name}`, state: 'PENDING' });
      }
    } else if (typeof r.login === 'string') {
      if (!reviewerMap.has(r.login)) {
        reviewerMap.set(r.login, {
          login: r.login,
          avatarUrl: typeof r.avatarUrl === 'string' ? r.avatarUrl : undefined,
          state: 'PENDING',
        });
      }
    }
  }

  const commentsRaw = ((pr.comments as { nodes?: unknown[] } | undefined)?.nodes ?? []) as Record<string, unknown>[];
  const comments: PrDetailComment[] = commentsRaw.filter(Boolean).map((c) => {
    const a = (c.author ?? null) as { login?: string; avatarUrl?: string } | null;
    return {
      id: String(c.id ?? ''),
      author: a?.login ?? 'ghost',
      avatarUrl: a?.avatarUrl,
      body: String(c.body ?? ''),
      createdAt: String(c.createdAt ?? ''),
      url: typeof c.url === 'string' ? c.url : undefined,
    };
  });

  const threadsRaw = ((pr.reviewThreads as { nodes?: unknown[] } | undefined)?.nodes ?? []) as Record<
    string,
    unknown
  >[];
  const reviewThreads: PrDetailReviewThread[] = threadsRaw
    .filter(Boolean)
    .map((th) => {
      const thCommentsRaw = ((th.comments as { nodes?: unknown[] } | undefined)?.nodes ?? []) as Record<
        string,
        unknown
      >[];
      const diffHunk =
        typeof thCommentsRaw[0]?.diffHunk === 'string' ? String(thCommentsRaw[0].diffHunk) : undefined;
      const thComments: PrDetailComment[] = thCommentsRaw.filter(Boolean).map((c) => {
        const a = (c.author ?? null) as { login?: string; avatarUrl?: string } | null;
        return {
          id: String(c.id ?? ''),
          author: a?.login ?? 'ghost',
          avatarUrl: a?.avatarUrl,
          body: String(c.body ?? ''),
          createdAt: String(c.createdAt ?? ''),
          url: typeof c.url === 'string' ? c.url : undefined,
        };
      });
      const lineNum =
        typeof th.line === 'number'
          ? th.line
          : typeof th.originalLine === 'number'
            ? th.originalLine
            : null;
      const startLineNum =
        typeof th.startLine === 'number'
          ? th.startLine
          : typeof th.originalStartLine === 'number'
            ? th.originalStartLine
            : null;
      const diffSide: 'LEFT' | 'RIGHT' =
        String(th.diffSide ?? 'RIGHT').toUpperCase() === 'LEFT' ? 'LEFT' : 'RIGHT';
      return {
        id: String(th.id ?? ''),
        path: String(th.path ?? ''),
        line: lineNum,
        startLine: startLineNum,
        diffSide,
        isResolved: Boolean(th.isResolved),
        isOutdated: Boolean(th.isOutdated),
        diffHunk,
        comments: thComments,
      };
    })
    .filter((th) => th.comments.length > 0);

  const parsedDiffMap = parseUnifiedDiffForPreview(rawDiff);
  const filesRaw = ((pr.files as { nodes?: unknown[] } | undefined)?.nodes ?? []) as Record<string, unknown>[];
  const files: PrDetailFile[] = filesRaw.filter(Boolean).map((f) => {
    const filePath = String(f.path ?? '');
    const rawType = String(f.changeType ?? 'MODIFIED').toUpperCase();
    const changeType: PrDetailFile['changeType'] =
      rawType === 'ADDED' ||
      rawType === 'MODIFIED' ||
      rawType === 'DELETED' ||
      rawType === 'RENAMED' ||
      rawType === 'COPIED' ||
      rawType === 'CHANGED'
        ? rawType
        : 'MODIFIED';
    const diffInfo = parsedDiffMap.get(filePath);
    return {
      path: filePath,
      oldPath: diffInfo?.oldPath,
      additions: Number(f.additions ?? 0),
      deletions: Number(f.deletions ?? 0),
      changeType,
      binary: diffInfo?.binary || undefined,
      truncated: diffInfo?.truncated || undefined,
      hunks: diffInfo?.hunks,
    };
  });

  const commitsNodes = ((pr.commits as { nodes?: unknown[] } | undefined)?.nodes ?? []) as {
    commit?: Record<string, unknown>;
  }[];
  const commits: PrDetailCommit[] = commitsNodes
    .map((n) => n?.commit)
    .filter((c): c is Record<string, unknown> => Boolean(c))
    .map((c) => {
      const a = (c.author ?? null) as { name?: string; user?: { login?: string } } | null;
      return {
        oid: String(c.oid ?? ''),
        shortOid: String(c.abbreviatedOid ?? String(c.oid ?? '').slice(0, 7)),
        messageHeadline: String(c.messageHeadline ?? ''),
        author: a?.user?.login ?? a?.name ?? 'unknown',
        committedDate: String(c.committedDate ?? ''),
        url: typeof c.url === 'string' ? c.url : undefined,
      };
    });

  const lastCommit = commitsNodes[commitsNodes.length - 1]?.commit;
  const rollup = (lastCommit?.statusCheckRollup ?? null) as {
    state?: string;
    contexts?: { nodes?: Record<string, unknown>[] };
  } | null;
  const checkNodes = (rollup?.contexts?.nodes ?? []).filter(Boolean);
  const checkByName = new Map<string, PrDetailCheck>();
  for (const cn of checkNodes) {
    const norm = normalizeCheckStatus(cn);
    checkByName.set(norm.name, norm);
  }
  const checks = [...checkByName.values()].sort((a, b) => {
    const rank = { failed: 0, running: 1, passed: 2, skipped: 3 };
    return rank[a.status] - rank[b.status] || a.name.localeCompare(b.name);
  });

  let checksState: PrChecksState = 'NONE';
  if (checks.some((c) => c.status === 'failed')) checksState = 'FAILURE';
  else if (checks.some((c) => c.status === 'running')) checksState = 'PENDING';
  else if (checks.some((c) => c.status === 'passed')) checksState = 'SUCCESS';

  const authorObj = (pr.author ?? null) as { login?: string; avatarUrl?: string } | null;
  const rawState = String(pr.state ?? 'OPEN').toUpperCase();
  const state: PrDetailPreview['state'] =
    rawState === 'MERGED' ? 'MERGED' : rawState === 'CLOSED' ? 'CLOSED' : 'OPEN';
  const rawMergeable = String(pr.mergeable ?? 'UNKNOWN').toUpperCase();
  const mergeable: PrDetailPreview['mergeable'] =
    rawMergeable === 'MERGEABLE' || rawMergeable === 'CONFLICTING' ? rawMergeable : 'UNKNOWN';
  const rawDecision = typeof pr.reviewDecision === 'string' ? pr.reviewDecision.toUpperCase() : undefined;
  const reviewDecision: PrReviewDecision | undefined =
    rawDecision === 'APPROVED' || rawDecision === 'CHANGES_REQUESTED' || rawDecision === 'REVIEW_REQUIRED'
      ? rawDecision
      : undefined;

  return {
    url: String(pr.url ?? fallback.url),
    owner: fallback.owner,
    repo: String(repoObj.nameWithOwner ?? `${fallback.owner}/${fallback.repo}`),
    repoName: String(repoObj.name ?? fallback.repo),
    number: Number(pr.number ?? fallback.number),
    title: String(pr.title ?? ''),
    body: String(pr.body ?? ''),
    state,
    isDraft: Boolean(pr.isDraft),
    author: authorObj?.login ?? 'unknown',
    authorAvatarUrl: authorObj?.avatarUrl,
    createdAt: String(pr.createdAt ?? ''),
    updatedAt: String(pr.updatedAt ?? ''),
    mergedAt: typeof pr.mergedAt === 'string' ? pr.mergedAt : undefined,
    headRef: String(pr.headRefName ?? ''),
    baseRef: String(pr.baseRefName ?? ''),
    mergeable,
    mergeStateStatus: typeof pr.mergeStateStatus === 'string' ? pr.mergeStateStatus : undefined,
    reviewDecision,
    additions: Number(pr.additions ?? 0),
    deletions: Number(pr.deletions ?? 0),
    changedFiles: Number(pr.changedFiles ?? files.length),
    labels,
    reviewers: [...reviewerMap.values()],
    checksState,
    checks,
    comments,
    reviewThreads,
    files,
    commits,
    fetchedAt: new Date().toISOString(),
  };
}

export async function fetchPrDetails(prUrl: string, forceRefresh = false): Promise<PrDetailPreview> {
  const parsed = parsePrUrl(prUrl);
  const key = `${parsed.owner}/${parsed.repo}#${parsed.number}`.toLowerCase();
  const hit = cache.get(key);
  if (!forceRefresh && hit && Date.now() - hit.at < CACHE_TTL_MS) {
    return hit.data;
  }

  // Równolegle: metadane GraphQL + surowy diff z `gh pr diff` (żeby zakładka Pliki od razu pokazała cały diff + inline comments!)
  const [gqlOut, rawDiff] = await Promise.all([
    runGhCommand([
      'api',
      'graphql',
      '-f',
      `query=${PR_DETAILS_QUERY}`,
      '-f',
      `owner=${parsed.owner}`,
      '-f',
      `repo=${parsed.repo}`,
      '-F',
      `number=${parsed.number}`,
    ]),
    runGhCommand([
      'pr',
      'diff',
      String(parsed.number),
      '--repo',
      `${parsed.owner}/${parsed.repo}`,
      '--color=never',
    ]).catch(() => ''),
  ]);

  const json = JSON.parse(gqlOut) as Record<string, unknown>;
  if (Array.isArray(json.errors) && json.errors.length > 0 && !(json.data as Record<string, unknown> | undefined)?.repository) {
    const msg = (json.errors[0] as { message?: string })?.message ?? 'GitHub GraphQL error';
    throw new Error(msg);
  }
  const normalized = normalizePrDetailPayload(
    json,
    {
      owner: parsed.owner,
      repo: parsed.repo,
      number: parsed.number,
      url: prUrl,
    },
    rawDiff,
  );
  cache.set(key, { at: Date.now(), data: normalized });
  return normalized;
}
