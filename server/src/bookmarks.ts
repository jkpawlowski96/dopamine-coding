import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type {
  BookmarkPriority,
  BookmarkSummary,
  CreateBookmarkRequest,
  ReviewBookmark,
  SessionBookmarksResponse,
} from '@dr/shared';
import { DATA_DIR } from './github.js';

const DEFAULT_BOOKMARKS_DIR = path.join(DATA_DIR, 'bookmarks');

export function summarizeBookmarks(items: ReviewBookmark[]): BookmarkSummary {
  const files = new Set<string>();
  let unresolved = 0;
  let highPriority = 0;

  for (const item of items) {
    files.add(item.file);
    if (!item.resolved) {
      unresolved += 1;
      if (item.priority === 'high') {
        highPriority += 1;
      }
    }
  }

  return {
    total: items.length,
    unresolved,
    highPriority,
    filesCovered: files.size,
  };
}

export class ReviewBookmarkStore {
  private readonly dir: string;

  constructor(dir: string = DEFAULT_BOOKMARKS_DIR) {
    this.dir = dir;
    if (!existsSync(this.dir)) {
      mkdirSync(this.dir, { recursive: true });
    }
  }

  private filePathFor(sessionId: string): string {
    return path.join(this.dir, `${sessionId}.json`);
  }

  private load(sessionId: string): ReviewBookmark[] {
    const target = this.filePathFor(sessionId);
    if (!existsSync(target)) return [];
    try {
      const raw = readFileSync(target, 'utf8');
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as ReviewBookmark[]) : [];
    } catch {
      return [];
    }
  }

  private save(sessionId: string, items: ReviewBookmark[]): void {
    const target = this.filePathFor(sessionId);
    writeFileSync(target, JSON.stringify(items, null, 2), 'utf8');
  }

  list(sessionId: string, opts?: { priority?: BookmarkPriority; onlyUnresolved?: boolean }): SessionBookmarksResponse {
    const all = this.load(sessionId);
    const filtered = all.filter((item) => {
      if (opts?.onlyUnresolved && item.resolved) return false;
      if (opts?.priority && item.priority !== opts.priority) return false;
      return true;
    });

    return {
      sessionId,
      items: filtered,
      summary: summarizeBookmarks(all),
    };
  }

  add(sessionId: string, input: CreateBookmarkRequest): ReviewBookmark {
    const all = this.load(sessionId);
    const bookmark: ReviewBookmark = {
      id: `bm_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
      sessionId,
      file: input.file.trim(),
      line: input.line,
      side: input.side ?? 'R',
      note: input.note.trim(),
      priority: input.priority ?? 'normal',
      resolved: false,
      createdAt: new Date().toISOString(),
    };

    all.push(bookmark);
    this.save(sessionId, all);
    return bookmark;
  }

  toggleResolved(sessionId: string, bookmarkId: string): ReviewBookmark | null {
    const all = this.load(sessionId);
    const target = all.find((item) => item.id === bookmarkId);
    if (!target) return null;

    target.resolved = !target.resolved;
    this.save(sessionId, all);
    return target;
  }

  remove(sessionId: string, bookmarkId: string): boolean {
    const all = this.load(sessionId);
    const next = all.filter((item) => item.id !== bookmarkId);
    if (next.length === all.length) return false;

    this.save(sessionId, next);
    return true;
  }
}
