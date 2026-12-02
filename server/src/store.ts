import { createRequire } from 'node:module';
import type { DatabaseSync as DatabaseSyncType } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import type { Session } from '@dr/shared';
import { DATA_DIR } from './github.js';

// createRequire: Vite/vitest nie rozpoznaje jeszcze `node:sqlite` jako modułu wbudowanego
const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite');

export interface StoredSession {
  session: Session;
  rawDiff: string;
}

export class Store {
  private db: DatabaseSyncType;

  constructor(file = path.join(DATA_DIR, 'sessions.db')) {
    if (file !== ':memory:') mkdirSync(path.dirname(file), { recursive: true });
    this.db = new DatabaseSync(file);
    this.db.exec(`CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      json TEXT NOT NULL,
      raw_diff TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`);
  }

  save(s: StoredSession): void {
    this.db
      .prepare(
        `INSERT INTO sessions (id, json, raw_diff, updated_at) VALUES (?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET json = excluded.json, raw_diff = excluded.raw_diff, updated_at = excluded.updated_at`,
      )
      .run(s.session.id, JSON.stringify(s.session), s.rawDiff, new Date().toISOString());
  }

  loadAll(): StoredSession[] {
    const rows = this.db.prepare('SELECT json, raw_diff FROM sessions ORDER BY updated_at DESC').all() as {
      json: string;
      raw_diff: string;
    }[];
    return rows.map((r) => ({ session: JSON.parse(r.json) as Session, rawDiff: r.raw_diff }));
  }

  clear(): void {
    this.db.exec('DELETE FROM sessions');
  }

  delete(id: string): void {
    this.db.prepare('DELETE FROM sessions WHERE id = ?').run(id);
  }
}
