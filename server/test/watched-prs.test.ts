import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { computeWatchedBoardStatus, mapRawWatchedPr, summarizeChecks, WatchedPrsManager } from '../src/watchedPrs.js';

describe('Watched PRs manager & mapper', () => {
  it('computes checks summary and board statuses cleanly', () => {
    const okChecks = summarizeChecks([
      { status: 'COMPLETED', conclusion: 'SUCCESS' },
      { status: 'COMPLETED', conclusion: 'SKIPPED' },
    ]);
    expect(okChecks.state).toBe('SUCCESS');
    expect(okChecks.passed).toBe(1);

    const failChecks = summarizeChecks([
      { status: 'COMPLETED', conclusion: 'SUCCESS' },
      { status: 'COMPLETED', conclusion: 'FAILURE' },
    ]);
    expect(failChecks.state).toBe('FAILURE');
    expect(failChecks.failed).toBe(1);

    expect(
      computeWatchedBoardStatus({
        state: 'OPEN',
        isDraft: false,
        mergeable: 'MERGEABLE',
        checksState: 'SUCCESS',
        reviewDecision: 'APPROVED',
      }),
    ).toBe('ready_to_merge');

    expect(
      computeWatchedBoardStatus({
        state: 'MERGED',
        isDraft: false,
        mergeable: 'UNKNOWN',
        checksState: 'NONE',
        reviewDecision: 'APPROVED',
      }),
    ).toBe('merged');
  });

  it('adds, persists, reloads, updates note, and removes watched PR URLs', async () => {
    const tmpDir = mkdtempSync(path.join(tmpdir(), 'dr-watch-test-'));
    const filePath = path.join(tmpDir, 'watched.json');
    const mockFetcher = async (entry: { url: string; owner: string; repo: string; number: number; addedAt: string; note?: string }) =>
      mapRawWatchedPr(
        entry,
        { nameWithOwner: `${entry.owner}/${entry.repo}`, name: entry.repo, owner: { login: entry.owner }, isPrivate: true },
        {
          id: `PR_${entry.number}`,
          number: entry.number,
          title: `Feature ${entry.number}`,
          url: entry.url,
          state: 'OPEN',
          isDraft: false,
          mergeable: 'MERGEABLE',
          mergeStateStatus: 'CLEAN',
          reviewDecision: 'APPROVED',
          additions: 10,
          deletions: 2,
          changedFiles: 1,
          headRefName: 'feat/test',
          baseRefName: 'main',
          createdAt: entry.addedAt,
          updatedAt: entry.addedAt,
          author: { login: 'kasia' },
          comments: { totalCount: 2 },
          labels: { nodes: [] },
          reviewThreads: { nodes: [{ isResolved: false }] },
          reviews: { nodes: [] },
          reviewRequests: { nodes: [] },
          commits: { nodes: [{ commit: { statusCheckRollup: { contexts: { nodes: [{ status: 'COMPLETED', conclusion: 'SUCCESS' }] } } } }] },
        },
      );

    try {
      const mgr = new WatchedPrsManager({ filePath, fetcher: mockFetcher });
      const r1 = await mgr.add('https://github.com/acme/payments-api/pull/512', 'Release blocker');
      expect(r1.totalCount).toBe(1);
      expect(r1.prs[0].boardStatus).toBe('ready_to_merge');
      expect(r1.prs[0].note).toBe('Release blocker');
      expect(r1.prs[0].unresolvedThreads).toBe(1);

      // Deduplikacja tego samego URL + aktualizacja notatki
      const r2 = await mgr.add('https://github.com/acme/payments-api/pull/512/', 'Updated note');
      expect(r2.totalCount).toBe(1);
      expect(r2.prs[0].note).toBe('Updated note');

      // Reload z dysku
      const reloaded = new WatchedPrsManager({ filePath, fetcher: mockFetcher });
      const r3 = await reloaded.list(true);
      expect(r3.totalCount).toBe(1);
      expect(r3.prs[0].title).toBe('Feature 512');

      // Usunięcie
      const r4 = await reloaded.remove('https://github.com/acme/payments-api/pull/512');
      expect(r4.totalCount).toBe(0);
    } finally {
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
