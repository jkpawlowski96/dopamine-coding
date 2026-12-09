import { describe, expect, it } from 'vitest';
import { normalizePrDetailPayload, parseUnifiedDiffForPreview } from '../src/prDetails.js';

const SAMPLE_DIFF = `diff --git a/src/retry.ts b/src/retry.ts
index 1111111..2222222 100644
--- a/src/retry.ts
+++ b/src/retry.ts
@@ -39,5 +39,7 @@ export function computeDelayMs(attempt: number, baseMs: number) {
   const cap = 4000;
-  return baseMs * 2 ** attempt;
+  const exp = Math.min(attempt, 16);
+  const raw = Math.min(cap, baseMs * 2 ** exp);
+  return Math.round(raw * (0.75 + Math.random() * 0.5));
 }
`;

describe('PR Detail Preview & unified diff parser', () => {
  it('parses unified diff hunks with exact oldLine and newLine numbers', () => {
    const map = parseUnifiedDiffForPreview(SAMPLE_DIFF);
    const file = map.get('src/retry.ts');
    expect(file).toBeDefined();
    expect(file?.hunks).toHaveLength(1);
    const lines = file!.hunks[0].lines;
    expect(lines[0]).toEqual({ kind: 'ctx', oldLine: 39, newLine: 39, text: '  const cap = 4000;' });
    expect(lines[1]).toEqual({ kind: 'del', oldLine: 40, newLine: null, text: '  return baseMs * 2 ** attempt;' });
    expect(lines[2]).toEqual({ kind: 'add', oldLine: null, newLine: 40, text: '  const exp = Math.min(attempt, 16);' });
    expect(lines[4]).toEqual({
      kind: 'add',
      oldLine: null,
      newLine: 42,
      text: '  return Math.round(raw * (0.75 + Math.random() * 0.5));',
    });
  });

  it('normalizes GraphQL PR details with diff hunks and inline review threads', () => {
    const payload = {
      data: {
        repository: {
          nameWithOwner: 'acme/payments-api',
          name: 'payments-api',
          pullRequest: {
            number: 418,
            title: 'Add jitter to retry backoff',
            body: '## Summary\nAdds bounded jitter.',
            url: 'https://github.com/acme/payments-api/pull/418',
            state: 'OPEN',
            isDraft: false,
            createdAt: '2026-12-08T10:00:00Z',
            updatedAt: '2026-12-08T12:00:00Z',
            headRefName: 'feat/jitter',
            baseRefName: 'main',
            mergeable: 'MERGEABLE',
            reviewDecision: 'CHANGES_REQUESTED',
            additions: 92,
            deletions: 14,
            changedFiles: 1,
            author: { login: 'jakub', avatarUrl: 'https://example.com/a.png' },
            labels: { nodes: [{ name: 'backend', color: '0e8a16' }] },
            latestReviews: {
              nodes: [{ state: 'CHANGES_REQUESTED', author: { login: 'anna' } }],
            },
            reviewRequests: {
              nodes: [{ requestedReviewer: { __typename: 'Team', name: 'Core', slug: 'core' } }],
            },
            comments: { nodes: [] },
            reviewThreads: {
              nodes: [
                {
                  id: 'th1',
                  path: 'src/retry.ts',
                  line: 42,
                  startLine: 40,
                  diffSide: 'RIGHT',
                  isResolved: false,
                  isOutdated: false,
                  comments: {
                    nodes: [
                      {
                        id: 'tc1',
                        body: 'Looks clean — nice clamp on `exp`!',
                        createdAt: '2026-12-08T11:30:00Z',
                        diffHunk: '@@ -39,5 +39,7 @@',
                        author: { login: 'anna' },
                      },
                    ],
                  },
                },
              ],
            },
            files: {
              nodes: [{ path: 'src/retry.ts', additions: 3, deletions: 1, changeType: 'MODIFIED' }],
            },
            commits: {
              nodes: [
                {
                  commit: {
                    oid: '1234567890abcdef',
                    abbreviatedOid: '1234567',
                    messageHeadline: 'feat: add retry jitter',
                    committedDate: '2026-12-08T10:30:00Z',
                    url: 'https://github.com/acme/payments-api/pull/418/commits/1234567890abcdef',
                    author: { name: 'Jakub', user: { login: 'jakub' } },
                    statusCheckRollup: {
                      state: 'FAILURE',
                      contexts: {
                        nodes: [
                          { __typename: 'CheckRun', name: 'unit-tests', status: 'COMPLETED', conclusion: 'SUCCESS', detailsUrl: 'https://ci/1' },
                          { __typename: 'CheckRun', name: 'lint', status: 'COMPLETED', conclusion: 'FAILURE', detailsUrl: 'https://ci/2' },
                        ],
                      },
                    },
                  },
                },
              ],
            },
          },
        },
      },
    };

    const res = normalizePrDetailPayload(
      payload,
      { owner: 'acme', repo: 'payments-api', number: 418, url: 'https://github.com/acme/payments-api/pull/418' },
      SAMPLE_DIFF,
    );

    expect(res.checksState).toBe('FAILURE');
    expect(res.files[0].hunks).toHaveLength(1);
    expect(res.files[0].hunks![0].lines).toHaveLength(6);
    expect(res.reviewThreads[0]).toMatchObject({
      path: 'src/retry.ts',
      line: 42,
      startLine: 40,
      diffSide: 'RIGHT',
    });
  });
});
