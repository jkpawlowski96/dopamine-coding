import { execFile, spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import {
  compareSemver,
  entriesFromCurrentVersion,
  newerEntriesThan,
  parseChangelogFile,
  type AppUpdateStatus,
  type AppVersionInfo,
  type ChangelogEntry,
  type ChangelogFile,
} from '@dr/shared';
import { dcEnv } from './env.js';
import { DATA_DIR } from './github.js';

const execFileAsync = promisify(execFile);

const THIS_DIR = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_REPO_ROOT = path.resolve(THIS_DIR, '../..');
const WORKER_PATH = path.resolve(THIS_DIR, 'updateWorker.mjs');
const DEFAULT_CACHE_TTL_MS = 5 * 60_000;
const STALE_UPDATE_MS = 10 * 60_000;

export interface UpdaterOptions {
  repoRoot?: string;
  statusFile?: string;
  serviceName?: string | null;
  cacheTtlMs?: number;
  skipInstall?: boolean;
  skipBuild?: boolean;
  skipRestart?: boolean;
}

/** Normalizuje URL zdalnego repozytorium git do linku HTTPS GitHuba. */
export function normalizeRepoUrl(raw: string | null): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  const ssh = trimmed.match(/^git@github\.com:([^/]+\/[^/]+?)(?:\.git)?$/);
  if (ssh) return `https://github.com/${ssh[1]}`;
  const https = trimmed.match(/^https?:\/\/github\.com\/([^/]+\/[^/]+?)(?:\.git)?\/?$/);
  if (https) return `https://github.com/${https[1]}`;
  return undefined;
}

/** Zwraca nazwę aktywnego LaunchAgenta macOS, jeśli serwer działa pod kontrolą launchd. */
export function detectLaunchdService(env: NodeJS.ProcessEnv = process.env): string | null {
  if (process.platform !== 'darwin') return null;
  const explicit = dcEnv('LAUNCHD_SERVICE', env)?.trim();
  if (explicit) return explicit;
  const xpc = env.XPC_SERVICE_NAME?.trim();
  if (!xpc || xpc === '0' || xpc.startsWith('application.')) return null;
  return xpc;
}

export class AppUpdater {
  private repoRoot: string;
  private statusFile: string;
  private serviceName: string | null;
  private cacheTtlMs: number;
  private skipInstall: boolean;
  private skipBuild: boolean;
  private skipRestart: boolean;
  private lastFetchAt = 0;
  private cachedInfo: AppVersionInfo | null = null;
  private inFlightCheck: Promise<AppVersionInfo> | null = null;

  constructor(opts: UpdaterOptions = {}) {
    this.repoRoot = opts.repoRoot ?? DEFAULT_REPO_ROOT;
    this.statusFile = opts.statusFile ?? path.join(DATA_DIR, 'update-status.json');
    this.serviceName = opts.serviceName !== undefined ? opts.serviceName : detectLaunchdService();
    this.cacheTtlMs = opts.cacheTtlMs ?? DEFAULT_CACHE_TTL_MS;
    this.skipInstall = opts.skipInstall ?? false;
    this.skipBuild = opts.skipBuild ?? false;
    this.skipRestart = opts.skipRestart ?? false;
  }

  private readPackageVersion(): string {
    for (const candidate of [
      path.join(this.repoRoot, 'package.json'),
      path.join(this.repoRoot, 'server', 'package.json'),
    ]) {
      try {
        if (!existsSync(candidate)) continue;
        const pkg = JSON.parse(readFileSync(candidate, 'utf8')) as { version?: string };
        if (pkg.version) return pkg.version;
      } catch {
        /* ignore */
      }
    }
    return '0.1.0';
  }

  private async git(args: string[], timeoutMs = 15_000): Promise<string> {
    const { stdout } = await execFileAsync('git', args, {
      cwd: this.repoRoot,
      timeout: timeoutMs,
      maxBuffer: 8 * 1024 * 1024,
      env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
    });
    return stdout.trim();
  }

  private async tryGit(args: string[], timeoutMs = 10_000): Promise<string | null> {
    try {
      return await this.git(args, timeoutMs);
    } catch {
      return null;
    }
  }

  private readRawStatus(): AppUpdateStatus & { originPid?: number } {
    try {
      if (!existsSync(this.statusFile)) return { state: 'idle' };
      return JSON.parse(readFileSync(this.statusFile, 'utf8')) as AppUpdateStatus & { originPid?: number };
    } catch {
      return { state: 'idle' };
    }
  }

  private writeStatus(status: AppUpdateStatus): void {
    mkdirSync(path.dirname(this.statusFile), { recursive: true });
    const tmp = `${this.statusFile}.${process.pid}.tmp`;
    writeFileSync(tmp, JSON.stringify(status, null, 2), 'utf8');
    renameSync(tmp, this.statusFile);
  }

  async checkVersion(forceRefresh = false): Promise<AppVersionInfo> {
    const now = Date.now();
    if (!forceRefresh && this.cachedInfo && now - this.lastFetchAt < this.cacheTtlMs) {
      // Odśwież lokalny status dirty/HEAD na lekko bez git fetch
      return this.buildInfo(false);
    }
    if (this.inFlightCheck) return this.inFlightCheck;
    this.inFlightCheck = this.buildInfo(true).finally(() => {
      this.inFlightCheck = null;
    });
    return this.inFlightCheck;
  }

  private readLocalChangelog(): ChangelogFile | null {
    const filePath = path.join(this.repoRoot, 'changelog.json');
    try {
      if (!existsSync(filePath)) return null;
      return parseChangelogFile(JSON.parse(readFileSync(filePath, 'utf8')));
    } catch {
      return null;
    }
  }

  private async readRemoteChangelogFromGit(upstream: string | null): Promise<ChangelogFile | null> {
    const refs = [upstream, 'origin/main', 'origin/master'].filter((x, i, arr): x is string => Boolean(x) && arr.indexOf(x) === i);
    for (const ref of refs) {
      const raw = await this.tryGit(['show', `${ref}:changelog.json`], 5_000);
      if (!raw) continue;
      try {
        const parsed = parseChangelogFile(JSON.parse(raw));
        if (parsed) return parsed;
      } catch {
        /* ignore malformed json */
      }
    }
    return null;
  }

  private async fetchRemoteChangelogFromGitHub(repoUrl?: string): Promise<ChangelogFile | null> {
    if (!repoUrl) return null;
    const m = repoUrl.match(/^https:\/\/github\.com\/([^/]+\/[^/]+)$/);
    if (!m) return null;
    const slug = m[1];
    for (const branch of ['main', 'master']) {
      try {
        const res = await fetch(`https://raw.githubusercontent.com/${slug}/${branch}/changelog.json`, {
          signal: AbortSignal.timeout(4_500),
          headers: { Accept: 'application/json' },
        });
        if (!res.ok) continue;
        const parsed = parseChangelogFile(await res.json());
        if (parsed) return parsed;
      } catch {
        /* sieć niedostępna lub timeout — zostajemy przy git */
      }
    }
    return null;
  }

  private async buildInfo(doFetch: boolean): Promise<AppVersionInfo> {
    const localChangelogFile = this.readLocalChangelog();
    const version = localChangelogFile?.latest || this.readPackageVersion();
    const checkedAt = new Date().toISOString();
    const currentSha = await this.tryGit(['rev-parse', 'HEAD']);
    const currentShortSha = currentSha ? currentSha.slice(0, 7) : null;
    const branchRaw = await this.tryGit(['rev-parse', '--abbrev-ref', 'HEAD']);
    const branch = branchRaw && branchRaw !== 'HEAD' ? branchRaw : null;
    const currentDate = currentSha ? await this.tryGit(['show', '-s', '--format=%cI', 'HEAD']) : null;
    const currentSubject = currentSha ? await this.tryGit(['show', '-s', '--format=%s', 'HEAD']) : null;
    const remoteRaw = await this.tryGit(['remote', 'get-url', 'origin']);
    const repoUrl = normalizeRepoUrl(remoteRaw);
    const porcelain = await this.tryGit(['status', '--porcelain']);
    const dirty = Boolean(porcelain && porcelain.length > 0);

    let checkError: string | undefined;
    if (doFetch && currentSha) {
      try {
        await this.git(['fetch', '--quiet', 'origin'], 20_000);
        this.lastFetchAt = Date.now();
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        checkError = msg.split('\n')[0];
      }
    }

    let upstream = await this.tryGit(['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{u}']);
    if (!upstream && branch) {
      const candidate = `origin/${branch}`;
      if (await this.tryGit(['rev-parse', '--verify', candidate])) upstream = candidate;
    }
    if (!upstream && (await this.tryGit(['rev-parse', '--verify', 'origin/main']))) {
      upstream = 'origin/main';
    }

    let remoteSha: string | null = null;
    let remoteShortSha: string | null = null;
    let remoteDate: string | null = null;
    let remoteSubject: string | null = null;
    let commitsBehind = 0;
    let commitsAhead = 0;

    if (upstream && currentSha) {
      remoteSha = await this.tryGit(['rev-parse', upstream]);
      remoteShortSha = remoteSha ? remoteSha.slice(0, 7) : null;
      remoteDate = remoteSha ? await this.tryGit(['show', '-s', '--format=%cI', upstream]) : null;
      remoteSubject = remoteSha ? await this.tryGit(['show', '-s', '--format=%s', upstream]) : null;
      const behindStr = await this.tryGit(['rev-list', '--count', `HEAD..${upstream}`]);
      const aheadStr = await this.tryGit(['rev-list', '--count', `${upstream}..HEAD`]);
      commitsBehind = behindStr ? Number(behindStr) || 0 : 0;
      commitsAhead = aheadStr ? Number(aheadStr) || 0 : 0;
    }

    let remoteChangelogFile: ChangelogFile | null = await this.readRemoteChangelogFromGit(upstream);
    if (doFetch && repoUrl) {
      const ghChangelog = await this.fetchRemoteChangelogFromGitHub(repoUrl);
      if (
        ghChangelog &&
        (!remoteChangelogFile || compareSemver(ghChangelog.latest, remoteChangelogFile.latest) >= 0)
      ) {
        remoteChangelogFile = ghChangelog;
      }
    }

    const localEntries: ChangelogEntry[] = localChangelogFile
      ? entriesFromCurrentVersion(localChangelogFile.entries, version)
      : [];
    const remoteEntries: ChangelogEntry[] = remoteChangelogFile?.entries ?? localEntries;
    const remoteVersion = remoteChangelogFile?.latest ?? version;
    const newerFromChangelog = newerEntriesThan(remoteEntries, version);
    const changelogBehindCount = newerFromChangelog.length;
    const semverBehind = Boolean(remoteVersion && compareSemver(remoteVersion, version) > 0);

    const updateAvailable = commitsBehind > 0 || semverBehind;
    let blockedReason: AppVersionInfo['blockedReason'];
    if (!upstream || !currentSha) blockedReason = 'no-upstream';
    else if (dirty) blockedReason = 'dirty';
    else if (commitsAhead > 0) blockedReason = 'diverged';

    const canUpdate = updateAvailable && !blockedReason;

    const info: AppVersionInfo = {
      version,
      remoteVersion,
      changelogBehindCount,
      branch,
      currentSha,
      currentShortSha,
      currentDate,
      currentSubject,
      upstream,
      remoteSha,
      remoteShortSha,
      remoteDate,
      remoteSubject,
      commitsBehind,
      commitsAhead,
      dirty,
      updateAvailable,
      canUpdate,
      blockedReason,
      repoUrl,
      repoPath: this.repoRoot,
      platform: process.platform,
      managedService: this.serviceName,
      localChangelog: localEntries,
      remoteChangelog: remoteEntries,
      checkedAt,
      checkError,
    };

    this.cachedInfo = info;
    return info;
  }

  async getUpdateStatus(): Promise<AppUpdateStatus> {
    const raw = this.readRawStatus();
    const { originPid, ...status } = raw;
    if (status.state === 'restarting' && status.toSha) {
      // Po launchctl kickstart -k nowy proces serwera ma inny PID niż originPid
      const isNewProcess = typeof originPid !== 'number' || originPid !== process.pid;
      if (isNewProcess) {
        const head = await this.tryGit(['rev-parse', 'HEAD']);
        if (head && head === status.toSha) {
          const done: AppUpdateStatus = {
            ...status,
            state: 'done',
            finishedAt: status.finishedAt ?? new Date().toISOString(),
          };
          this.writeStatus(done);
          this.lastFetchAt = 0;
          this.cachedInfo = null;
          return done;
        }
      }
    }

    // Zabezpieczenie przed zawieszonym statusem po niespodziewanym ubiciu procesu
    const activeStates = new Set(['pulling', 'installing', 'building', 'restarting']);
    if (activeStates.has(status.state) && status.startedAt) {
      const age = Date.now() - Date.parse(status.startedAt);
      if (Number.isFinite(age) && age > STALE_UPDATE_MS) {
        const failed: AppUpdateStatus = {
          ...status,
          state: 'error',
          finishedAt: new Date().toISOString(),
          error: 'Update timed out',
        };
        this.writeStatus(failed);
        return failed;
      }
    }

    return status;
  }

  async startUpdate(): Promise<AppUpdateStatus> {
    const currentStatus = await this.getUpdateStatus();
    if (
      currentStatus.state === 'pulling' ||
      currentStatus.state === 'installing' ||
      currentStatus.state === 'building' ||
      currentStatus.state === 'restarting'
    ) {
      return currentStatus;
    }

    const info = await this.checkVersion(true);
    if (!info.currentSha || !info.upstream) {
      throw new Error('Cannot update: git upstream branch is not configured.');
    }
    if (info.dirty) {
      throw new Error('Cannot auto-update: local repository has uncommitted changes.');
    }
    if (info.commitsAhead > 0) {
      throw new Error('Cannot auto-update: local branch has unpushed commits ahead of origin.');
    }
    if (!info.updateAvailable) {
      return {
        state: 'done',
        startedAt: new Date().toISOString(),
        finishedAt: new Date().toISOString(),
        fromSha: info.currentSha,
        toSha: info.currentSha,
        restarted: false,
      };
    }

    const startedAt = new Date().toISOString();
    const initial: AppUpdateStatus = {
      state: 'pulling',
      startedAt,
      fromSha: info.currentSha,
    };
    this.writeStatus(initial);
    this.lastFetchAt = 0;
    this.cachedInfo = null;

    const spec = JSON.stringify({
      repoRoot: this.repoRoot,
      statusFile: this.statusFile,
      fromSha: info.currentSha,
      upstream: info.upstream,
      serviceName: this.serviceName,
      originPid: process.pid,
      startedAt,
      skipInstall: this.skipInstall,
      skipBuild: this.skipBuild,
      skipRestart: this.skipRestart,
    });

    // Odpalony jako detached proces Node, żeby przeżył restart tsx watch i launchctl kickstart
    const child = spawn(process.execPath, [WORKER_PATH, spec], {
      cwd: this.repoRoot,
      detached: true,
      stdio: 'ignore',
      env: process.env,
    });
    child.unref();

    return initial;
  }
}
