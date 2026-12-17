import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ReviewBookmarkStore, summarizeBookmarks } from '../src/bookmarks.js';

describe('ReviewBookmarkStore', () => {
  let tempDir: string;
  let store: ReviewBookmarkStore;

  beforeEach(() => {
    tempDir = mkdtempSync(path.join(tmpdir(), 'dr-bookmarks-test-'));
    store = new ReviewBookmarkStore(tempDir);
  });

  afterEach(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  it('adds, lists, filters, and summarizes bookmarks for a session', () => {
    const first = store.add('sess-1', {
      file: 'server/src/index.ts',
      line: 42,
      note: 'Verify error status code on invalid payload',
      priority: 'high',
    });
    store.add('sess-1', {
      file: 'web/src/api.ts',
      line: 108,
      side: 'L',
      note: 'Double check retry behavior',
      priority: 'low',
    });

    const all = store.list('sess-1');
    expect(all.items).toHaveLength(2);
    expect(all.summary).toEqual({
      total: 2,
      unresolved: 2,
      highPriority: 1,
      filesCovered: 2,
    });

    const highOnly = store.list('sess-1', { priority: 'high' });
    expect(highOnly.items).toHaveLength(1);
    expect(highOnly.items[0].id).toBe(first.id);
  });

  it('toggles resolved status and removes bookmarks', () => {
    const bm = store.add('sess-2', {
      file: 'shared/src/types.ts',
      line: 15,
      note: 'Check backwards compatibility',
      priority: 'high',
    });

    const toggled = store.toggleResolved('sess-2', bm.id);
    expect(toggled?.resolved).toBe(true);

    const unresolved = store.list('sess-2', { onlyUnresolved: true });
    expect(unresolved.items).toHaveLength(0);
    expect(unresolved.summary.highPriority).toBe(0);

    expect(store.remove('sess-2', bm.id)).toBe(true);
    expect(store.remove('sess-2', bm.id)).toBe(false);
    expect(store.list('sess-2').items).toHaveLength(0);
  });

  it('counts unique files in summarizeBookmarks', () => {
    const summary = summarizeBookmarks([
      {
        id: '1',
        sessionId: 's',
        file: 'a.ts',
        line: 1,
        side: 'R',
        note: 'n1',
        priority: 'high',
        resolved: false,
        createdAt: '2026-12-17T00:00:00.000Z',
      },
      {
        id: '2',
        sessionId: 's',
        file: 'a.ts',
        line: 12,
        side: 'R',
        note: 'n2',
        priority: 'normal',
        resolved: true,
        createdAt: '2026-12-17T00:00:00.000Z',
      },
    ]);

    expect(summary).toEqual({
      total: 2,
      unresolved: 1,
      highPriority: 1,
      filesCovered: 1,
    });
  });
});
