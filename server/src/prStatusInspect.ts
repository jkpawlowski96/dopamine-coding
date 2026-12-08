import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { AirflowPrStatusOptions, AirflowPrStatusSummaryMeta } from '@dr/shared';

const execFileAsync = promisify(execFile);

export interface PrInspectionDossier {
  meta: AirflowPrStatusSummaryMeta;
  bodySnippet: string;
  recentCommits: { headline: string; pushedAt?: string }[];
  reviews: { author: string; state: string; body?: string; submittedAt?: string }[];
  comments: { author: string; body: string; createdAt?: string }[];
  unresolvedThreads: {
    path: string;
    line?: number;
    comments: { author: string; body: string }[];
  }[];
  requestedReviewers: string[];
}

export function parseGithubPrUrl(rawUrl: string): { owner: string; repo: string; number: number; canonicalUrl: string } {
  const m = rawUrl.trim().match(/github\.com\/([^/\s]+)\/([^/\s]+)\/pull\/(\d+)/i);
  if (!m) {
    throw new Error('Invalid GitHub PR URL. Expected format: https://github.com/owner/repo/pull/123');
  }
  const owner = m[1];
  const repo = m[2].replace(/\.git$/i, '');
  const number = Number(m[3]);
  return {
    owner,
    repo,
    number,
    canonicalUrl: `https://github.com/${owner}/${repo}/pull/${number}`,
  };
}

const INSPECT_PR_QUERY = `
query($owner: String!, $repo: String!, $number: Int!) {
  viewer { login }
  repository(owner: $owner, name: $repo) {
    pullRequest(number: $number) {
      number
      title
      body
      url
      state
      isDraft
      mergeable
      mergeStateStatus
      reviewDecision
      headRefName
      baseRefName
      updatedAt
      author { login }
      reviewRequests(first: 15) {
        nodes {
          requestedReviewer {
            ... on User { login }
            ... on Team { combinedSlug name }
          }
        }
      }
      reviews(last: 12) {
        nodes {
          state
          body
          submittedAt
          author { login }
        }
      }
      comments(last: 8) {
        nodes {
          body
          createdAt
          author { login }
        }
      }
      reviewThreads(last: 20) {
        nodes {
          isResolved
          path
          line
          comments(last: 3) {
            nodes {
              body
              author { login }
            }
          }
        }
      }
      commits(last: 5) {
        nodes {
          commit {
            messageHeadline
            committedDate
            statusCheckRollup {
              contexts(last: 40) {
                nodes {
                  ... on CheckRun { name status conclusion }
                  ... on StatusContext { context state }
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

function clip(text: string | null | undefined, max: number): string {
  const clean = (text ?? '').replace(/\s+/g, ' ').trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

export async function fetchSinglePrInspection(prUrl: string): Promise<PrInspectionDossier> {
  const parsed = parseGithubPrUrl(prUrl);

  let stdout = '';
  try {
    const res = await execFileAsync(
      'gh',
      [
        'api',
        'graphql',
        '-f',
        `query=${INSPECT_PR_QUERY}`,
        '-F',
        `owner=${parsed.owner}`,
        '-F',
        `repo=${parsed.repo}`,
        '-F',
        `number=${parsed.number}`,
      ],
      { maxBuffer: 8 * 1024 * 1024, timeout: 25_000 },
    );
    stdout = res.stdout;
  } catch (err: any) {
    const detail = String(err?.stderr || err?.message || err).slice(0, 300);
    throw new Error(`GitHub PR lookup failed: ${detail}`);
  }

  const json = JSON.parse(stdout) as any;
  const pr = json?.data?.repository?.pullRequest;
  if (!pr) {
    throw new Error(`Pull request ${parsed.owner}/${parsed.repo}#${parsed.number} not found or inaccessible.`);
  }

  const viewerLogin = String(json?.data?.viewer?.login ?? '').toLowerCase();
  const authorLogin = String(pr.author?.login ?? 'unknown');

  const requestedReviewers: string[] = [];
  let viewerRequested = false;
  for (const node of pr.reviewRequests?.nodes ?? []) {
    const r = node?.requestedReviewer;
    if (!r) continue;
    if (r.login) {
      requestedReviewers.push(r.login);
      if (String(r.login).toLowerCase() === viewerLogin) viewerRequested = true;
    } else if (r.combinedSlug || r.name) {
      requestedReviewers.push(String(r.combinedSlug ?? r.name));
    }
  }

  const reviews: PrInspectionDossier['reviews'] = (pr.reviews?.nodes ?? []).map((rv: any) => ({
    author: String(rv?.author?.login ?? 'unknown'),
    state: String(rv?.state ?? 'COMMENTED'),
    body: clip(rv?.body, 240) || undefined,
    submittedAt: rv?.submittedAt,
  }));

  const viewerReviewed = reviews.some((r) => r.author.toLowerCase() === viewerLogin);
  const viewerRole: AirflowPrStatusSummaryMeta['viewerRole'] =
    authorLogin.toLowerCase() === viewerLogin
      ? 'author'
      : viewerRequested || viewerReviewed
        ? 'reviewer'
        : 'observer';

  const commitNodes = pr.commits?.nodes ?? [];
  const recentCommits = commitNodes.map((n: any) => ({
    headline: clip(n?.commit?.messageHeadline, 120),
    pushedAt: n?.commit?.committedDate,
  }));

  const lastCommit = commitNodes[commitNodes.length - 1]?.commit;
  const contexts = lastCommit?.statusCheckRollup?.contexts?.nodes ?? [];
  const failedChecks: string[] = [];
  let pendingChecks = 0;
  for (const c of contexts) {
    if ('conclusion' in c) {
      const concl = String(c.conclusion ?? '').toUpperCase();
      const status = String(c.status ?? '').toUpperCase();
      if (concl === 'FAILURE' || concl === 'TIMED_OUT' || concl === 'ACTION_REQUIRED' || concl === 'STARTUP_FAILURE') {
        failedChecks.push(String(c.name ?? 'check'));
      } else if (status && status !== 'COMPLETED') {
        pendingChecks++;
      }
    } else if ('state' in c) {
      const st = String(c.state ?? '').toUpperCase();
      if (st === 'FAILURE' || st === 'ERROR') failedChecks.push(String(c.context ?? 'status'));
      else if (st === 'PENDING' || st === 'EXPECTED') pendingChecks++;
    }
  }

  const unresolvedThreads: PrInspectionDossier['unresolvedThreads'] = [];
  for (const th of pr.reviewThreads?.nodes ?? []) {
    if (th?.isResolved) continue;
    const threadComments = (th?.comments?.nodes ?? [])
      .map((c: any) => ({
        author: String(c?.author?.login ?? 'unknown'),
        body: clip(c?.body, 220),
      }))
      .filter((c: { body: string }) => c.body.length > 0);
    unresolvedThreads.push({
      path: String(th?.path ?? ''),
      line: typeof th?.line === 'number' ? th.line : undefined,
      comments: threadComments,
    });
  }

  const comments: PrInspectionDossier['comments'] = (pr.comments?.nodes ?? [])
    .map((c: any) => ({
      author: String(c?.author?.login ?? 'unknown'),
      body: clip(c?.body, 240),
      createdAt: c?.createdAt,
    }))
    .filter((c: { body: string }) => c.body.length > 0);

  return {
    meta: {
      repo: `${parsed.owner}/${parsed.repo}`,
      number: parsed.number,
      title: String(pr.title ?? `PR ${parsed.number}`),
      url: String(pr.url ?? parsed.canonicalUrl),
      author: authorLogin,
      viewerRole,
      state: pr.state === 'MERGED' || pr.state === 'CLOSED' ? pr.state : 'OPEN',
      isDraft: Boolean(pr.isDraft),
      mergeable: String(pr.mergeable ?? 'UNKNOWN'),
      reviewDecision: String(pr.reviewDecision ?? 'NONE'),
      unresolvedThreads: unresolvedThreads.length,
      failedChecks: [...new Set(failedChecks)].slice(0, 10),
      pendingChecks,
    },
    bodySnippet: clip(pr.body, 500),
    recentCommits,
    reviews,
    comments,
    unresolvedThreads,
    requestedReviewers,
  };
}

export function formatSinglePrDossierForAi(dossier: PrInspectionDossier, opts: AirflowPrStatusOptions): string {
  const { meta } = dossier;
  const repoClean = meta.repo.includes('/') ? meta.repo.split('/').pop()!.replace(/[-_]+/g, ' ') : meta.repo;
  const tail = String(meta.number).length >= 4 ? `ending ${String(meta.number).slice(-2)}` : `nr ${meta.number}`;

  const parts: string[] = [
    `PR Title: "${meta.title}" (repo: ${repoClean}, ${tail})`,
    `Author: ${meta.author} | Current user role: ${meta.viewerRole}`,
    `State: ${meta.state}${meta.isDraft ? ' (DRAFT)' : ''} | Review decision: ${meta.reviewDecision} | Mergeable: ${meta.mergeable}`,
  ];

  if (dossier.requestedReviewers.length > 0) {
    parts.push(`Pending requested reviewers: ${dossier.requestedReviewers.join(', ')}`);
  }
  if (dossier.bodySnippet) {
    parts.push(`Description snippet: ${dossier.bodySnippet}`);
  }

  if (opts.includeChecks) {
    parts.push(
      `CI Checks: failed=${dossier.meta.failedChecks.length}${dossier.meta.failedChecks.length ? ` (${dossier.meta.failedChecks.join(', ')})` : ''}, pending=${dossier.meta.pendingChecks}`,
    );
  }

  if (opts.includeCommits && dossier.recentCommits.length > 0) {
    parts.push(
      'Latest commits:\n' + dossier.recentCommits.map((c) => `- ${c.headline}`).join('\n'),
    );
  }

  if (dossier.reviews.length > 0) {
    parts.push(
      'Recent reviews:\n' +
        dossier.reviews
          .slice(-6)
          .map((r) => `- ${r.author}: ${r.state}${r.body ? ` — "${r.body}"` : ''}`)
          .join('\n'),
    );
  }

  if (opts.includeComments) {
    if (dossier.unresolvedThreads.length > 0) {
      parts.push(
        `Unresolved review threads (${dossier.unresolvedThreads.length}):\n` +
          dossier.unresolvedThreads
            .slice(0, 8)
            .map((th) => {
              const last = th.comments[th.comments.length - 1];
              return `- ${th.path}${th.line ? `:${th.line}` : ''}${last ? ` (last by ${last.author}: "${last.body}")` : ''}`;
            })
            .join('\n'),
      );
    }
    if (dossier.comments.length > 0) {
      parts.push(
        'Recent general comments:\n' +
          dossier.comments
            .slice(-5)
            .map((c) => `- ${c.author}: "${c.body}"`)
            .join('\n'),
      );
    }
  }

  return parts.join('\n');
}
