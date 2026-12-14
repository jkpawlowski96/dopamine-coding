import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { existsSync, mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import type { FileDiff, GitHubCliStatus, PrInfo } from '@dr/shared';
import { dcEnv } from './env.js';

const run = promisify(execFile);

export const DATA_DIR = dcEnv('DATA_DIR') ?? path.join(homedir(), '.dopamine-review');

export function parsePrUrl(url: string): { owner: string; repo: string; number: number } {
  const m = url.trim().match(/github\.com\/([^/\s]+)\/([^/\s]+)\/pull\/(\d+)/);
  if (!m) throw new Error('That does not look like a PR link (expected https://github.com/<owner>/<repo>/pull/<n>)');
  return { owner: m[1], repo: m[2], number: Number(m[3]) };
}

async function sh(cmd: string, args: string[], cwd?: string): Promise<string> {
  const { stdout } = await run(cmd, args, { cwd, maxBuffer: 256 * 1024 * 1024 });
  return stdout;
}

export async function fetchPrInfo(url: string): Promise<PrInfo> {
  const { owner, repo, number } = parsePrUrl(url);
  const out = await sh('gh', [
    'pr', 'view', String(number), '--repo', `${owner}/${repo}`,
    '--json', 'title,body,baseRefName,headRefOid,url',
  ]);
  const j = JSON.parse(out);
  return { owner, repo, number, title: j.title, body: j.body ?? '', baseRef: j.baseRefName, headSha: j.headRefOid, url: j.url };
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
 * ze sparse checkoutem tylko katalogów dotkniętych PR-em. DC_FULL_CHECKOUT=1 wyłącza sparse.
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
  const dirs = dcEnv('FULL_CHECKOUT') ? [] : sparseDirs(files);
  if (dirs.length) await sh('git', ['sparse-checkout', 'set', '--cone', ...dirs], wtDir);
  await sh('git', ['checkout'], wtDir);
  return wtDir;
}

const GH_STATUS_TTL_MS = 30_000;
let ghStatusCache: { value: GitHubCliStatus; expiresAt: number } | null = null;

function stripAnsiGh(text: string): string {
  // eslint-disable-next-line no-control-regex
  return text.replace(/\u001b\[[0-9;]*m/g, '');
}

async function runGhSafe(args: string[]): Promise<{ ok: boolean; stdout: string; stderr: string; code?: number | string }> {
  try {
    const { stdout, stderr } = await run('gh', args, {
      timeout: 15_000,
      maxBuffer: 4 * 1024 * 1024,
      env: { ...process.env, NO_COLOR: '1' },
    });
    return { ok: true, stdout: stdout ?? '', stderr: stderr ?? '' };
  } catch (err: unknown) {
    const e = err as { stdout?: string; stderr?: string; code?: number | string; message?: string };
    return {
      ok: false,
      stdout: typeof e.stdout === 'string' ? e.stdout : '',
      stderr: typeof e.stderr === 'string' ? e.stderr : e.message ?? String(err),
      code: e.code,
    };
  }
}

export async function getGitHubCliStatus(refresh = false): Promise<GitHubCliStatus> {
  if (!refresh && ghStatusCache && ghStatusCache.expiresAt > Date.now()) {
    return ghStatusCache.value;
  }

  const checkedAt = new Date().toISOString();
  const verRes = await runGhSafe(['--version']);
  if (!verRes.ok && (verRes.code === 'ENOENT' || /enoent|not found/i.test(verRes.stderr))) {
    const res: GitHubCliStatus = {
      installed: false,
      authenticated: false,
      platform: process.platform,
      error: 'gh binary not found in PATH',
      checkedAt,
    };
    ghStatusCache = { value: res, expiresAt: Date.now() + GH_STATUS_TTL_MS };
    return res;
  }

  const verRaw = stripAnsiGh(verRes.stdout || verRes.stderr).trim();
  const version = verRaw.match(/gh version\s+([^\s(]+)/i)?.[1] ?? verRaw.match(/(\d+\.\d+\.\d+[^\s]*)/)?.[1];

  const authRes = await runGhSafe(['auth', 'status']);
  const combined = stripAnsiGh(`${authRes.stdout}\n${authRes.stderr}`).trim();
  const lower = combined.toLowerCase();

  const notLoggedIn =
    !authRes.ok ||
    lower.includes('not logged into any github') ||
    lower.includes('not logged in') ||
    lower.includes('failed to log in') ||
    lower.includes('token in') && lower.includes('invalid');

  const hostMatch = combined.match(/Logged in to\s+([^\s]+)\s+(?:account|as)\s+([^\s(]+)/i);
  const host = hostMatch?.[1] ?? (combined.includes('github.com') ? 'github.com' : undefined);
  const login = hostMatch?.[2]?.replace(/[()]/g, '');

  const scopesLine = combined.match(/Token scopes:\s*([^\n\r]+)/i)?.[1];
  const scopes = scopesLine
    ? scopesLine
        .split(',')
        .map((s) => s.replace(/['"\s]/g, '').trim())
        .filter(Boolean)
    : undefined;

  const res: GitHubCliStatus = {
    installed: true,
    version,
    authenticated: !notLoggedIn && Boolean(login || lower.includes('logged in to')),
    login,
    host,
    scopes,
    platform: process.platform,
    rawStatus: combined.slice(0, 1200) || undefined,
    error: !notLoggedIn ? undefined : combined || 'Not authenticated with GitHub CLI (run: gh auth login)',
    checkedAt,
  };

  ghStatusCache = { value: res, expiresAt: Date.now() + GH_STATUS_TTL_MS };
  return res;
}
