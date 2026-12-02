import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { existsSync, mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import type { FileDiff, PrInfo } from '@dr/shared';
import { withRetry } from './retry.js';

const run = promisify(execFile);

export const DATA_DIR = process.env.DR_DATA_DIR ?? path.join(homedir(), '.dopamine-review');
const PR_CACHE_TTL_MS = 60_000;
const prCache = new Map<string, { value: PrInfo; expiresAt: number }>();

export function parsePrUrl(url: string): { owner: string; repo: string; number: number } {
  const m = url.trim().match(/github\.com\/([^/\s]+)\/([^/\s]+)\/pull\/(\d+)/);
  if (!m) throw new Error('That does not look like a PR link (expected https://github.com/<owner>/<repo>/pull/<n>)');
  return { owner: m[1], repo: m[2], number: Number(m[3]) };
}

async function sh(cmd: string, args: string[], cwd?: string): Promise<string> {
  const { stdout } = await withRetry(() => run(cmd, args, { cwd, maxBuffer: 256 * 1024 * 1024 }), {
    attempts: 3,
    baseMs: 400,
  });
  return stdout;
}

export async function fetchPrInfo(url: string): Promise<PrInfo> {
  const { owner, repo, number } = parsePrUrl(url);
  const key = `${owner}/${repo}#${number}`;
  const hit = prCache.get(key);
  if (hit && hit.expiresAt > Date.now()) return hit.value;
  const out = await sh('gh', [
    'pr', 'view', String(number), '--repo', `${owner}/${repo}`,
    '--json', 'title,body,baseRefName,headRefOid,url',
  ]);
  const j = JSON.parse(out);
  const info: PrInfo = { owner, repo, number, title: j.title, body: j.body ?? '', baseRef: j.baseRefName, headSha: j.headRefOid, url: j.url };
  prCache.set(key, { value: info, expiresAt: Date.now() + PR_CACHE_TTL_MS });
  return info;
}

export async function fetchDiff(pr: PrInfo): Promise<string> {
  return sh('gh', ['pr', 'diff', String(pr.number), '--repo', `${pr.owner}/${pr.repo}`, '--color=never']);
}

/** Katalogi do sparse checkoutu: 2 pierwsze segmenty katalogu każdego zmienionego (nieusuniętego) pliku. */
export function sparseDirs(files: FileDiff[]): string[] {
  const dirs = new Set<string>();
  for (const f of files) {
    if (f.status === 'deleted') continue;
    const parts = path.posix.dirname(f.file).split('/').filter((p) => p && p !== '.');
    if (parts.length) dirs.add(parts.slice(0, 2).join('/'));
  }
  return [...dirs].sort();
}

/**
 * Checkout wersji HEAD PR-a, żeby AI mogło czytać także niezmieniony kod.
 * Monorepo potrafi mieć dziesiątki GB, więc: klon płytki (depth 1, bez blobów) + osobny worktree na PR
 * ze sparse checkoutem tylko katalogów dotkniętych PR-em. DR_FULL_CHECKOUT=1 wyłącza sparse.
 */
export async function ensureWorktree(pr: PrInfo, files: FileDiff[] = []): Promise<string> {
  const repoDir = path.join(DATA_DIR, 'repos', `${pr.owner}__${pr.repo}`);
  const wtDir = path.join(DATA_DIR, 'worktrees', `${pr.owner}__${pr.repo}__${pr.number}__${pr.headSha.slice(0, 8)}`);
  if (existsSync(wtDir)) return wtDir;
  mkdirSync(path.dirname(repoDir), { recursive: true });
  mkdirSync(path.dirname(wtDir), { recursive: true });
  if (!existsSync(repoDir)) {
    await sh('gh', ['repo', 'clone', `${pr.owner}/${pr.repo}`, repoDir, '--', '--depth=1', '--filter=blob:none', '--no-checkout']);
  }
  await sh('git', ['fetch', '--depth=1', 'origin', `pull/${pr.number}/head`], repoDir);
  await sh('git', ['worktree', 'add', '--detach', '--no-checkout', wtDir, 'FETCH_HEAD'], repoDir);
  const dirs = process.env.DR_FULL_CHECKOUT ? [] : sparseDirs(files);
  if (dirs.length) await sh('git', ['sparse-checkout', 'set', '--cone', ...dirs], wtDir);
  await sh('git', ['checkout'], wtDir);
  return wtDir;
}
