import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { compareSemver, entriesFromCurrentVersion, newerEntriesThan } from '@dr/shared';
import { AppUpdater, detectLaunchdService, normalizeRepoUrl } from '../src/updater.js';

const temps: string[] = [];

afterEach(() => {
  while (temps.length) {
    rmSync(temps.pop()!, { recursive: true, force: true });
  }
});

function git(cwd: string, args: string[]): string {
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: 'Test User',
      GIT_AUTHOR_EMAIL: 'test@example.com',
      GIT_COMMITTER_NAME: 'Test User',
      GIT_COMMITTER_EMAIL: 'test@example.com',
    },
  }).trim();
}

function setupFixtureRepos() {
  const root = mkdtempSync(path.join(tmpdir(), 'dc-updater-'));
  temps.push(root);

  const bare = path.join(root, 'origin.git');
  const author = path.join(root, 'author');
  const app = path.join(root, 'app');
  const statusFile = path.join(root, 'update-status.json');

  execFileSync('git', ['init', '--bare', '--initial-branch=main', bare]);
  execFileSync('git', ['clone', bare, author]);
  writeFileSync(path.join(author, 'package.json'), JSON.stringify({ name: 'dopamine-coding', version: '0.2.0' }));
  writeFileSync(path.join(author, 'README.md'), 'v1\n');
  git(author, ['add', '.']);
  git(author, ['commit', '-m', 'Initial commit']);
  git(author, ['push', '-u', 'origin', 'main']);

  execFileSync('git', ['clone', bare, app]);

  return { root, bare, author, app, statusFile };
}

describe('AppUpdater', () => {
  it('normalizes SSH and HTTPS GitHub URLs', () => {
    expect(normalizeRepoUrl('git@github.com:jkpawlowski96/DopamineCodeReview.git')).toBe(
      'https://github.com/jkpawlowski96/DopamineCodeReview',
    );
    expect(normalizeRepoUrl('https://github.com/jkpawlowski96/DopamineCodeReview.git')).toBe(
      'https://github.com/jkpawlowski96/DopamineCodeReview',
    );
    expect(normalizeRepoUrl('https://github.com/jkpawlowski96/DopamineCodeReview/')).toBe(
      'https://github.com/jkpawlowski96/DopamineCodeReview',
    );
    expect(normalizeRepoUrl(null)).toBeUndefined();
  });

  it('detects launchd service name from environment on macOS', () => {
    if (process.platform !== 'darwin') return;
    expect(detectLaunchdService({ XPC_SERVICE_NAME: 'com.dopamine-coding' })).toBe('com.dopamine-coding');
    expect(detectLaunchdService({ DC_LAUNCHD_SERVICE: 'com.custom.dc', XPC_SERVICE_NAME: '0' })).toBe('com.custom.dc');
    expect(detectLaunchdService({ DR_LAUNCHD_SERVICE: 'com.legacy.dr', XPC_SERVICE_NAME: '0' })).toBe('com.legacy.dr');
    expect(detectLaunchdService({ XPC_SERVICE_NAME: '0' })).toBeNull();
    expect(detectLaunchdService({ XPC_SERVICE_NAME: 'application.com.apple.Terminal.123' })).toBeNull();
  });

  it('detects upstream updates, blocks dirty repos, and pulls updates cleanly via worker', async () => {
    const { author, app, statusFile } = setupFixtureRepos();

    const updater = new AppUpdater({
      repoRoot: app,
      statusFile,
      serviceName: null,
      cacheTtlMs: 0,
      skipInstall: true,
      skipBuild: true,
      skipRestart: true,
    });

    // 1. Początkowo aktualne
    const v0 = await updater.checkVersion(true);
    expect(v0.version).toBe('0.2.0');
    expect(v0.branch).toBe('main');
    expect(v0.updateAvailable).toBe(false);
    expect(v0.commitsBehind).toBe(0);
    expect(v0.dirty).toBe(false);

    // 2. Nowy commit na zdalnym origin
    writeFileSync(path.join(author, 'README.md'), 'v2 with new feature\n');
    git(author, ['add', 'README.md']);
    git(author, ['commit', '-m', 'Add shiny v2 feature']);
    git(author, ['push', 'origin', 'main']);
    const remoteSha = git(author, ['rev-parse', 'HEAD']);

    const v1 = await updater.checkVersion(true);
    expect(v1.updateAvailable).toBe(true);
    expect(v1.commitsBehind).toBe(1);
    expect(v1.remoteSha).toBe(remoteSha);
    expect(v1.remoteSubject).toBe('Add shiny v2 feature');
    expect(v1.canUpdate).toBe(true);

    // 3. Brudne repo blokuje auto-update
    writeFileSync(path.join(app, 'uncommitted.txt'), 'wip\n');
    const vDirty = await updater.checkVersion(true);
    expect(vDirty.dirty).toBe(true);
    expect(vDirty.updateAvailable).toBe(true);
    expect(vDirty.canUpdate).toBe(false);
    expect(vDirty.blockedReason).toBe('dirty');
    await expect(updater.startUpdate()).rejects.toThrow(/uncommitted changes/i);

    // 4. Sprzątamy i odpalamy faktyczny update przez detached worker
    rmSync(path.join(app, 'uncommitted.txt'));
    const started = await updater.startUpdate();
    expect(started.state).toBe('pulling');

    // Czekamy aż odłączony worker skończy git pull i zapisze status 'done'
    let status = await updater.getUpdateStatus();
    const deadline = Date.now() + 10_000;
    while (status.state !== 'done' && status.state !== 'error' && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 100));
      status = await updater.getUpdateStatus();
    }

    expect(status.state).toBe('done');
    expect(status.toSha).toBe(remoteSha);
    expect(readFileSync(path.join(app, 'README.md'), 'utf8')).toBe('v2 with new feature\n');

    // 5. Po update repo jest aktualne
    const v2 = await updater.checkVersion(true);
    expect(v2.currentSha).toBe(remoteSha);
    expect(v2.updateAvailable).toBe(false);
    expect(v2.commitsBehind).toBe(0);
  }, 15_000);

  it('compares local vs remote multilingual changelog.json and detects newer releases', async () => {
    expect(compareSemver('0.5.0', '0.4.0')).toBeGreaterThan(0);
    expect(compareSemver('0.4.0', '0.4.0')).toBe(0);
    expect(compareSemver('0.3.9', '0.4.0')).toBeLessThan(0);

    const { author, app, statusFile } = setupFixtureRepos();
    const cl1 = {
      latest: '0.4.0',
      entries: [
        {
          version: '0.4.0',
          date: '2026-12-08',
          title: { en: 'v0.4.0 EN', pl: 'v0.4.0 PL', es: 'v0.4.0 ES' },
          summary: { en: 's1', pl: 's1', es: 's1' },
          highlights: { en: ['a'], pl: ['a'], es: ['a'] },
        },
        {
          version: '0.3.0',
          date: '2026-12-07',
          title: { en: 'v0.3.0 EN', pl: 'v0.3.0 PL', es: 'v0.3.0 ES' },
          summary: { en: 's0', pl: 's0', es: 's0' },
          highlights: { en: ['b'], pl: ['b'], es: ['b'] },
        },
      ],
    };
    writeFileSync(path.join(app, 'changelog.json'), JSON.stringify(cl1, null, 2));
    writeFileSync(path.join(author, 'changelog.json'), JSON.stringify(cl1, null, 2));
    git(author, ['add', 'changelog.json']);
    git(author, ['commit', '-m', 'Add changelog v0.4.0']);
    git(author, ['push', 'origin', 'main']);
    git(app, ['add', 'changelog.json']);
    git(app, ['reset', '--hard', 'origin/main']);
    git(app, ['fetch', 'origin']);
    git(app, ['reset', '--hard', 'origin/main']);

    // Autor publikuje nowszą wersję 0.5.0 na remote main
    const cl2 = {
      latest: '0.5.0',
      entries: [
        {
          version: '0.5.0',
          date: '2026-12-09',
          title: { en: 'v0.5.0 EN', pl: 'v0.5.0 PL', es: 'v0.5.0 ES' },
          summary: { en: 'new', pl: 'nowe', es: 'nuevo' },
          highlights: { en: ['shiny'], pl: ['super'], es: ['genial'] },
        },
        ...cl1.entries,
      ],
    };
    writeFileSync(path.join(author, 'changelog.json'), JSON.stringify(cl2, null, 2));
    git(author, ['add', 'changelog.json']);
    git(author, ['commit', '-m', 'Release v0.5.0']);
    git(author, ['push', 'origin', 'main']);

    const updater = new AppUpdater({ repoRoot: app, statusFile, serviceName: null, skipInstall: true, skipBuild: true, skipRestart: true });
    const info = await updater.checkVersion(true);
    expect(info.version).toBe('0.4.0');
    expect(info.remoteVersion).toBe('0.5.0');
    expect(info.changelogBehindCount).toBe(1);
    expect(info.updateAvailable).toBe(true);
    expect(entriesFromCurrentVersion(info.localChangelog ?? [], '0.4.0').map((e) => e.version)).toEqual(['0.4.0', '0.3.0']);
    expect(newerEntriesThan(info.remoteChangelog ?? [], '0.4.0').map((e) => e.version)).toEqual(['0.5.0']);
  });
});
