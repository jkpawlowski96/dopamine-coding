import { beforeEach, describe, expect, it, vi } from 'vitest';
import { buildSearchQuery, clearMyPrsCache, deriveBoardStatus, fetchMyPrs, parseChecks, parsePrNode } from '../src/myPrs.js';

describe('myPrs', () => {
  beforeEach(() => {
    clearMyPrsCache();
  });

  it('builds GitHub search queries for each state filter', () => {
    expect(buildSearchQuery('open')).toBe('is:pr author:@me is:open sort:updated-desc');
    expect(buildSearchQuery('merged')).toBe('is:pr author:@me is:merged sort:updated-desc');
    expect(buildSearchQuery('closed')).toBe('is:pr author:@me is:closed is:unmerged sort:updated-desc');
    expect(buildSearchQuery('all')).toBe('is:pr author:@me sort:updated-desc');
  });

  it('aggregates CheckRun and StatusContext results accurately, deduplicating re-runs and ignoring skipped/cancelled', () => {
    expect(parseChecks(null)).toEqual({ state: 'NONE', passed: 0, failed: 0, pending: 0, skipped: 0, total: 0 });

    const summary = parseChecks({
      state: 'FAILURE',
      contexts: {
        totalCount: 6,
        nodes: [
          { __typename: 'CheckRun', name: 'unit', status: 'COMPLETED', conclusion: 'SUCCESS', completedAt: '2026-12-03T10:00:00Z' },
          { __typename: 'CheckRun', name: 'optional-skip', status: 'COMPLETED', conclusion: 'SKIPPED', completedAt: '2026-12-03T10:00:00Z' },
          // Starszy run anulowany, nowszy tej samej nazwy przeszedł — nie może oznaczyć PR jako failing!
          { __typename: 'CheckRun', name: 'cmt-sync', status: 'COMPLETED', conclusion: 'CANCELLED', completedAt: '2026-12-03T09:00:00Z' },
          { __typename: 'CheckRun', name: 'cmt-sync', status: 'COMPLETED', conclusion: 'SUCCESS', completedAt: '2026-12-03T10:05:00Z' },
          { __typename: 'CheckRun', name: 'lint', status: 'COMPLETED', conclusion: 'FAILURE', completedAt: '2026-12-03T10:00:00Z' },
          { __typename: 'CheckRun', name: 'e2e', status: 'IN_PROGRESS', conclusion: null, startedAt: '2026-12-03T10:01:00Z' },
          { __typename: 'StatusContext', context: 'buildkite/main', state: 'SUCCESS', createdAt: '2026-12-03T10:02:00Z' },
        ],
      },
    });

    expect(summary).toEqual({ state: 'FAILURE', passed: 3, failed: 1, pending: 1, skipped: 1, total: 5 });

    // Gdy rollup.state to FAILURE przez stare CANCELLED/SKIPPED, ale wszystkie najnowsze checki przeszły -> SUCCESS
    const falseAlarm = parseChecks({
      state: 'FAILURE',
      contexts: {
        totalCount: 3,
        nodes: [
          { __typename: 'CheckRun', name: 'cmt-sync', status: 'COMPLETED', conclusion: 'CANCELLED', completedAt: '2026-12-03T09:00:00Z' },
          { __typename: 'CheckRun', name: 'cmt-sync', status: 'COMPLETED', conclusion: 'SUCCESS', completedAt: '2026-12-03T10:00:00Z' },
          { __typename: 'CheckRun', name: 'on-opened', status: 'COMPLETED', conclusion: 'SKIPPED', completedAt: '2026-12-03T10:00:00Z' },
        ],
      },
    });

    expect(falseAlarm).toEqual({ state: 'SUCCESS', passed: 1, failed: 0, pending: 0, skipped: 1, total: 1 });

    // Same skipped/neutral bez żadnego passed -> szary (NONE), nie zielony i nie czerwony
    const allSkipped = parseChecks({
      state: 'FAILURE',
      contexts: {
        totalCount: 2,
        nodes: [
          { __typename: 'CheckRun', name: 'on-opened', status: 'COMPLETED', conclusion: 'SKIPPED' },
          { __typename: 'CheckRun', name: 'mergify', status: 'COMPLETED', conclusion: 'NEUTRAL' },
        ],
      },
    });
    expect(allSkipped).toEqual({ state: 'NONE', passed: 0, failed: 0, pending: 0, skipped: 2, total: 0 });
  });

  it('derives board status with proper priority order', () => {
    const base = {
      state: 'OPEN' as const,
      isDraft: false,
      mergeable: 'MERGEABLE' as const,
      mergeStateStatus: 'CLEAN',
      reviewDecision: 'NONE' as const,
      checksState: 'SUCCESS' as const,
      reviewers: [],
    };

    expect(deriveBoardStatus({ ...base, state: 'MERGED' })).toBe('merged');
    expect(deriveBoardStatus({ ...base, state: 'CLOSED' })).toBe('closed');
    expect(deriveBoardStatus({ ...base, isDraft: true })).toBe('draft');
    expect(deriveBoardStatus({ ...base, mergeable: 'CONFLICTING', reviewDecision: 'APPROVED' })).toBe('conflicts');
    expect(deriveBoardStatus({ ...base, reviewDecision: 'CHANGES_REQUESTED' })).toBe('changes_requested');
    expect(deriveBoardStatus({ ...base, checksState: 'FAILURE', reviewDecision: 'APPROVED' })).toBe('ci_failing');
    expect(deriveBoardStatus({ ...base, checksState: 'PENDING', reviewDecision: 'APPROVED' })).toBe('ci_running');
    expect(deriveBoardStatus({ ...base, reviewDecision: 'APPROVED' })).toBe('ready_to_merge');
    // Bez branch protection: jeśli ktoś zatwierdził w latestReviews, to również ready_to_merge
    expect(
      deriveBoardStatus({
        ...base,
        reviewDecision: 'NONE',
        reviewers: [{ login: 'alice', state: 'APPROVED' }],
      }),
    ).toBe('ready_to_merge');
    // Nowy PR bez recenzji nie powinien pokazywać ready_to_merge
    expect(deriveBoardStatus(base)).toBe('awaiting_review');
  });

  it('parses a PR node: filters self-reviews, merges team requests, counts unresolved threads', () => {
    const item = parsePrNode(
      {
        id: 'PR_1',
        number: 42,
        title: 'Add webhook retries',
        url: 'https://github.com/acme/payments/pull/42',
        state: 'OPEN',
        isDraft: false,
        createdAt: '2026-12-01T10:00:00Z',
        updatedAt: '2026-12-03T12:00:00Z',
        mergeable: 'MERGEABLE',
        mergeStateStatus: 'CLEAN',
        reviewDecision: 'APPROVED',
        additions: 120,
        deletions: 35,
        changedFiles: 5,
        headRefName: 'feat/webhook-retries',
        baseRefName: 'main',
        repository: { nameWithOwner: 'acme/payments', name: 'payments', isPrivate: true, owner: { login: 'acme' } },
        labels: { nodes: [{ name: 'backend', color: '1f6feb' }] },
        comments: { totalCount: 4 },
        reviewThreads: { nodes: [{ isResolved: false }, { isResolved: true }, { isResolved: false }] },
        latestReviews: {
          nodes: [
            { state: 'COMMENTED', author: { login: 'jakub' } }, // self-review -> pominięty
            { state: 'APPROVED', author: { login: 'anna', avatarUrl: 'https://a/anna' } },
            { state: 'COMMENTED', author: { login: 'marek' } },
          ],
        },
        reviewRequests: {
          nodes: [
            { requestedReviewer: { __typename: 'User', login: 'marek' } }, // re-requested -> PENDING
            { requestedReviewer: { __typename: 'Team', name: 'platform-team', slug: 'platform-team' } },
          ],
        },
        commits: {
          nodes: [
            {
              commit: {
                statusCheckRollup: {
                  state: 'SUCCESS',
                  contexts: { totalCount: 2, nodes: [{ __typename: 'CheckRun', status: 'COMPLETED', conclusion: 'SUCCESS' }, { __typename: 'CheckRun', status: 'COMPLETED', conclusion: 'SUCCESS' }] },
                },
              },
            },
          ],
        },
      },
      'jakub',
    );

    expect(item).not.toBeNull();
    expect(item!.repo).toBe('acme/payments');
    expect(item!.isPrivate).toBe(true);
    expect(item!.boardStatus).toBe('ready_to_merge');
    expect(item!.unresolvedThreads).toBe(2);
    expect(item!.checks).toEqual({ state: 'SUCCESS', passed: 2, failed: 0, pending: 0, skipped: 0, total: 2 });
    expect(item!.reviewers).toEqual([
      { login: 'anna', avatarUrl: 'https://a/anna', state: 'APPROVED' },
      { login: 'marek', avatarUrl: undefined, state: 'PENDING' },
      { login: 'platform-team', state: 'PENDING', isTeam: true },
    ]);
  });

  it('caches fetchMyPrs results per state, batches node hydration, and bypasses cache on forceRefresh', async () => {
    const execute = vi.fn(async (_query: string, vars: Record<string, unknown>) => {
      if ('q' in vars) {
        return {
          data: {
            viewer: { login: 'jakub', name: 'Jakub', avatarUrl: 'https://a/jakub' },
            search: {
              issueCount: 1,
              nodes: [null, { id: 'PR_9' }], // symuluje pominięty węzeł (np. brak dostępu SSO)
            },
          },
        };
      }
      return {
        data: {
          nodes: [
            {
              id: 'PR_9',
              number: 9,
              title: 'Fix cache TTL',
              url: 'https://github.com/jakub/app/pull/9',
              state: 'OPEN',
              isDraft: true,
              createdAt: '2026-12-02T10:00:00Z',
              updatedAt: '2026-12-03T10:00:00Z',
              repository: { nameWithOwner: 'jakub/app', name: 'app', isPrivate: false, owner: { login: 'jakub' } },
            },
          ],
        },
      };
    });

    const r1 = await fetchMyPrs('open', false, execute);
    const r2 = await fetchMyPrs('open', false, execute);
    const r3 = await fetchMyPrs('open', true, execute);

    // 2 zapytania na fetch (search IDs + nodes batch) * 2 (r1 + r3; r2 z cache) = 4
    expect(execute).toHaveBeenCalledTimes(4);
    expect(r1.viewer.login).toBe('jakub');
    expect(r1.prs).toHaveLength(1);
    expect(r1.prs[0].boardStatus).toBe('draft');
    expect(r2.fetchedAt).toBe(r1.fetchedAt);
    expect(r3.prs).toHaveLength(1);
  });

  it('splits a failing node batch in half and retries on transient GitHub errors', async () => {
    const execute = vi.fn(async (_query: string, vars: Record<string, unknown>) => {
      if ('q' in vars) {
        return {
          data: {
            viewer: { login: 'jakub' },
            search: { issueCount: 4, nodes: [{ id: '1' }, { id: '2' }, { id: '3' }, { id: '4' }] },
          },
        };
      }
      const ids = vars.ids as string[];
      if (ids.length === 4) throw new Error('GitHub CLI error: gh: HTTP 502');
      return {
        data: {
          nodes: ids.map((id) => ({
            id,
            number: Number(id),
            title: `PR ${id}`,
            url: `https://github.com/jakub/app/pull/${id}`,
            state: 'OPEN',
            isDraft: false,
            repository: { nameWithOwner: 'jakub/app', name: 'app', isPrivate: false, owner: { login: 'jakub' } },
          })),
        },
      };
    });

    const res = await fetchMyPrs('open', true, execute);
    expect(res.prs.map((p) => p.id)).toEqual(['1', '2', '3', '4']);
  });
});
