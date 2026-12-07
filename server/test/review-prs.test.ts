import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buildReviewIdsGraphqlQuery,
  buildReviewSearchQueries,
  clearReviewPrsCache,
  countCommitsSinceReview,
  deriveReviewRadarStatus,
  fetchReviewPrs,
  normalizeSelectedTeams,
  parseReviewPrNode,
  parseUserTeamsResponse,
} from '../src/reviewPrs.js';

describe('reviewPrs', () => {
  beforeEach(() => {
    clearReviewPrsCache();
  });

  it('builds direct user-review-requested + reviewed-by queries by default and adds selected team queries', () => {
    expect(buildReviewSearchQueries('open')).toEqual({
      directQ: 'is:pr user-review-requested:@me -author:@me is:open sort:updated-desc',
      reviewedQ: 'is:pr reviewed-by:@me -author:@me is:open sort:updated-desc',
      teamQueries: [],
    });

    expect(buildReviewSearchQueries('open', ['acme/payments-ops', '@acme/data-platform', 'invalid!!'])).toEqual({
      directQ: 'is:pr user-review-requested:@me -author:@me is:open sort:updated-desc',
      reviewedQ: 'is:pr reviewed-by:@me -author:@me is:open sort:updated-desc',
      teamQueries: [
        { team: 'acme/data-platform', query: 'is:pr team-review-requested:acme/data-platform -author:@me is:open sort:updated-desc' },
        {
          team: 'acme/payments-ops',
          query: 'is:pr team-review-requested:acme/payments-ops -author:@me is:open sort:updated-desc',
        },
      ],
    });

    expect(normalizeSelectedTeams(['acme/core', 'ACME/core', 'bad slug'])).toEqual(['acme/core']);
    expect(buildReviewIdsGraphqlQuery(2)).toContain('team_0: search(query: $teamQ0');
    expect(buildReviewIdsGraphqlQuery(2)).toContain('team_1: search(query: $teamQ1');
  });

  it('parses paginated GitHub /user/teams REST responses into sorted unique teams', () => {
    const slurped = [
      [
        { slug: 'engineering', name: 'engineering', organization: { login: 'acme' } },
        { slug: 'data-platform', name: 'Data Platform', organization: { login: 'acme' } },
      ],
      [
        { slug: 'data-platform', name: 'Data Platform', organization: { login: 'acme' } },
        { slug: 'payments-ops', name: 'payments-ops', organization: { login: 'acme' } },
      ],
    ];
    expect(parseUserTeamsResponse(slurped)).toEqual([
      { combinedSlug: 'acme/data-platform', org: 'acme', slug: 'data-platform', name: 'Data Platform' },
      { combinedSlug: 'acme/engineering', org: 'acme', slug: 'engineering', name: 'engineering' },
      { combinedSlug: 'acme/payments-ops', org: 'acme', slug: 'payments-ops', name: 'payments-ops' },
    ]);
  });

  it('counts commits pushed after my last review via OID match or timestamp fallback', () => {
    const commits = [
      { oid: 'aaa', committedDate: '2026-12-01T10:00:00Z' },
      { oid: 'bbb', committedDate: '2026-12-01T11:00:00Z' },
      { oid: 'ccc', committedDate: '2026-12-01T13:00:00Z' },
      { oid: 'ddd', committedDate: '2026-12-01T14:00:00Z' },
    ];
    expect(countCommitsSinceReview(commits, 'bbb', '2026-12-01T12:00:00Z')).toBe(2);
    expect(countCommitsSinceReview(commits, 'ddd', '2026-12-01T15:00:00Z')).toBe(0);
    expect(countCommitsSinceReview(commits, 'rewritten-oid', '2026-12-01T12:00:00Z')).toBe(2);
  });

  it('derives accurate reviewer radar statuses for every workflow stage', () => {
    const base = {
      state: 'OPEN' as const,
      isDraft: false,
      reviewDecision: 'REVIEW_REQUIRED' as const,
      checksState: 'SUCCESS' as const,
      isDirectlyRequested: false,
      isTeamRequestedForMe: false,
      requestedTeams: [] as string[],
      matchedTeams: [] as string[],
      myLastReviewState: 'NONE' as const,
      commitsSinceMyReview: 0,
      threadsAwaitingMyReply: 0,
    };

    expect(deriveReviewRadarStatus({ ...base, isDirectlyRequested: true })).toEqual({
      radarStatus: 'review_requested',
      radarReason: { kind: 'direct_request' },
      needsMyAttention: true,
    });

    expect(
      deriveReviewRadarStatus({
        ...base,
        myLastReviewState: 'CHANGES_REQUESTED',
        isDirectlyRequested: true,
        commitsSinceMyReview: 2,
      }),
    ).toEqual({
      radarStatus: 're_review_needed',
      radarReason: { kind: 're_requested', count: 2 },
      needsMyAttention: true,
    });

    expect(
      deriveReviewRadarStatus({
        ...base,
        myLastReviewState: 'CHANGES_REQUESTED',
        commitsSinceMyReview: 3,
      }),
    ).toEqual({
      radarStatus: 're_review_needed',
      radarReason: { kind: 'new_commits', count: 3 },
      needsMyAttention: true,
    });

    expect(
      deriveReviewRadarStatus({
        ...base,
        myLastReviewState: 'CHANGES_REQUESTED',
        commitsSinceMyReview: 1,
        checksState: 'FAILURE',
      }),
    ).toEqual({
      radarStatus: 'waiting_author',
      radarReason: { kind: 'ci_failing' },
      needsMyAttention: false,
    });

    expect(
      deriveReviewRadarStatus({
        ...base,
        myLastReviewState: 'COMMENTED',
        threadsAwaitingMyReply: 2,
      }),
    ).toEqual({
      radarStatus: 'reply_needed',
      radarReason: { kind: 'author_replied', count: 2 },
      needsMyAttention: true,
    });

    expect(
      deriveReviewRadarStatus({
        ...base,
        myLastReviewState: 'APPROVED',
        reviewDecision: 'APPROVED',
      }),
    ).toEqual({
      radarStatus: 'done',
      radarReason: { kind: 'approved_by_you' },
      needsMyAttention: false,
    });

    // Selected team matched -> shows matched team name, not unrelated noisy org team
    expect(
      deriveReviewRadarStatus({
        ...base,
        isTeamRequestedForMe: true,
        requestedTeams: ['acme/engineering', 'acme/payments-ops'],
        matchedTeams: ['acme/payments-ops'],
      }),
    ).toEqual({
      radarStatus: 'team_review',
      radarReason: { kind: 'team_request', teamName: 'acme/payments-ops' },
      needsMyAttention: false,
    });

    expect(
      deriveReviewRadarStatus({
        ...base,
        isTeamRequestedForMe: true,
        matchedTeams: ['acme/payments-ops'],
        reviewDecision: 'APPROVED',
      }),
    ).toEqual({
      radarStatus: 'done',
      radarReason: { kind: 'already_approved' },
      needsMyAttention: false,
    });
  });

  it('parses PR node: detects author replies, commits since review, matchedTeams, and ignores own PRs', () => {
    expect(
      parseReviewPrNode(
        {
          id: 'PR_SELF',
          number: 1,
          url: 'https://github.com/acme/app/pull/1',
          author: { login: 'jakub' },
          repository: { nameWithOwner: 'acme/app' },
        },
        'jakub',
      ),
    ).toBeNull();

    const item = parseReviewPrNode(
      {
        id: 'PR_10',
        number: 10,
        title: 'Refactor auth session store',
        url: 'https://github.com/acme/app/pull/10',
        state: 'OPEN',
        isDraft: false,
        createdAt: '2026-12-01T10:00:00Z',
        updatedAt: '2026-12-03T15:00:00Z',
        headRefOid: 'c3',
        headRefName: 'feat/session-store',
        baseRefName: 'main',
        author: { login: 'anna', avatarUrl: 'https://a/anna' },
        repository: { nameWithOwner: 'acme/app', name: 'app', isPrivate: true, owner: { login: 'acme' } },
        reviewDecision: 'CHANGES_REQUESTED',
        reviews: {
          nodes: [
            { state: 'CHANGES_REQUESTED', submittedAt: '2026-12-02T12:00:00Z', author: { login: 'jakub' }, commit: { oid: 'c1' } },
          ],
        },
        recentCommits: {
          nodes: [
            { commit: { oid: 'c1', committedDate: '2026-12-01T11:00:00Z' } },
            { commit: { oid: 'c2', committedDate: '2026-12-03T10:00:00Z' } },
            { commit: { oid: 'c3', committedDate: '2026-12-03T14:00:00Z' } },
          ],
        },
        reviewThreads: {
          nodes: [
            {
              isResolved: false,
              comments: {
                nodes: [
                  { author: { login: 'jakub' }, createdAt: '2026-12-02T12:00:00Z' },
                  { author: { login: 'anna' }, createdAt: '2026-12-03T14:30:00Z' },
                ],
              },
            },
          ],
        },
        latestCommit: {
          nodes: [
            {
              commit: {
                oid: 'c3',
                statusCheckRollup: {
                  state: 'SUCCESS',
                  contexts: {
                    totalCount: 1,
                    nodes: [{ __typename: 'CheckRun', name: 'test', status: 'COMPLETED', conclusion: 'SUCCESS' }],
                  },
                },
              },
            },
          ],
        },
      },
      'jakub',
    );

    expect(item).not.toBeNull();
    expect(item!.commitsSinceMyReview).toBe(2);
    expect(item!.threadsAwaitingMyReply).toBe(1);
    expect(item!.radarStatus).toBe('re_review_needed');
    expect(item!.radarReason).toEqual({ kind: 'new_commits', count: 2 });
  });

  it('fetches myTeams in parallel, isolates cache by selectedTeams, and degrades gracefully if teams API fails', async () => {
    const execute = vi.fn(async (_query: string, vars: Record<string, unknown>) => {
      if ('directQ' in vars) {
        return {
          data: {
            viewer: { login: 'jakub', name: 'Jakub' },
            direct: { issueCount: 1, nodes: [{ id: 'PR_1' }] },
            reviewed: { issueCount: 0, nodes: [] },
            team_0: vars.teamQ0 ? { issueCount: 1, nodes: [{ id: 'PR_2' }] } : undefined,
          },
        };
      }
      const ids = vars.ids as string[];
      return {
        data: {
          nodes: ids.map((id) =>
            id === 'PR_1'
              ? {
                  id: 'PR_1',
                  number: 1,
                  title: 'Direct request',
                  url: 'https://github.com/acme/app/pull/1',
                  state: 'OPEN',
                  author: { login: 'alice' },
                  repository: { nameWithOwner: 'acme/app' },
                  reviewRequests: { nodes: [{ requestedReviewer: { __typename: 'User', login: 'jakub' } }] },
                }
              : {
                  id: 'PR_2',
                  number: 2,
                  title: 'Payments ops team PR',
                  url: 'https://github.com/acme/app/pull/2',
                  state: 'OPEN',
                  author: { login: 'bob' },
                  reviewDecision: 'REVIEW_REQUIRED',
                  repository: { nameWithOwner: 'acme/app' },
                  reviewRequests: {
                    nodes: [
                      {
                        requestedReviewer: {
                          __typename: 'Team',
                          slug: 'payments-ops',
                          combinedSlug: 'acme/payments-ops',
                          organization: { login: 'acme' },
                        },
                      },
                    ],
                  },
                },
          ),
        },
      };
    });

    const executeRest = vi.fn(async () => [
      [{ slug: 'payments-ops', name: 'payments-ops', organization: { login: 'acme' } }],
    ]);

    // 1. Default (no teams selected) -> only PR_1
    const rDefault = await fetchReviewPrs('open', false, [], execute, executeRest);
    expect(rDefault.prs.map((p) => p.id)).toEqual(['PR_1']);
    expect(rDefault.myTeams).toEqual([
      { combinedSlug: 'acme/payments-ops', org: 'acme', slug: 'payments-ops', name: 'payments-ops' },
    ]);

    // 2. With selected team -> fetches PR_1 + PR_2 and attributes matchedTeams
    const rWithTeam = await fetchReviewPrs('open', false, ['acme/payments-ops'], execute, executeRest);
    expect(rWithTeam.prs.map((p) => p.id)).toEqual(['PR_1', 'PR_2']);
    expect(rWithTeam.prs[1].radarStatus).toBe('team_review');
    expect(rWithTeam.prs[1].matchedTeams).toEqual(['acme/payments-ops']);
    expect(rWithTeam.prs[1].radarReason).toEqual({ kind: 'team_request', teamName: 'acme/payments-ops' });

    // 3. If REST /user/teams fails with 403 -> still returns PRs + helpful teamsError
    clearReviewPrsCache();
    const failRest = vi.fn(async () => {
      throw new Error('gh: HTTP 403 missing read:org scope');
    });
    const rNoScope = await fetchReviewPrs('open', true, [], execute, failRest);
    expect(rNoScope.prs).toHaveLength(1);
    expect(rNoScope.myTeams).toEqual([]);
    expect(rNoScope.teamsError).toContain('read:org');
  });
});
