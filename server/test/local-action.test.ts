import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildTerminalScript,
  extractGithubReposFromGitConfig,
  findLocalRepoPaths,
  launchInTerminal,
  pickDirectory,
  shellQuote,
} from '../src/localAction.js';

const temps: string[] = [];

afterEach(() => {
  while (temps.length) {
    const dir = temps.pop()!;
    rmSync(dir, { recursive: true, force: true });
  }
});

describe('localAction', () => {
  it('extracts owner/repo slugs from SSH and HTTPS git remotes', () => {
    const cfg = `
[remote "origin"]
  url = git@github.com:acme/monorepo-app.git
[remote "upstream"]
  url = https://github.com/jkpawlowski96/DopamineCodeReview.git
`;
    expect(extractGithubReposFromGitConfig(cfg)).toEqual([
      'acme/monorepo-app',
      'jkpawlowski96/dopaminecodereview',
    ]);
  });

  it('finds local repo clones even when folder name differs from GitHub repo name', () => {
    const root = mkdtempSync(path.join(tmpdir(), 'dr-repos-'));
    temps.push(root);

    const renamedRepo = path.join(root, 'dopamine-review');
    mkdirSync(path.join(renamedRepo, '.git'), { recursive: true });
    writeFileSync(
      path.join(renamedRepo, '.git', 'config'),
      '[remote "origin"]\n  url = git@github.com:jkpawlowski96/DopamineCodeReview.git\n',
    );

    const exactRepo = path.join(root, 'monorepo-app');
    mkdirSync(path.join(exactRepo, '.git'), { recursive: true });
    writeFileSync(path.join(exactRepo, '.git', 'config'), '[remote "origin"]\n  url = https://github.com/acme/monorepo-app\n');

    const found = findLocalRepoPaths(
      ['jkpawlowski96/DopamineCodeReview', 'acme/monorepo-app', 'acme/missing-repo'],
      [root],
    );

    expect(found).toEqual({
      'jkpawlowski96/DopamineCodeReview': renamedRepo,
      'acme/monorepo-app': exactRepo,
    });
  });

  it('safely quotes paths and commands when building terminal scripts', () => {
    expect(shellQuote("it's /tmp/my dir")).toBe("'it'\\''s /tmp/my dir'");
    expect(buildTerminalScript('/tmp/my dir', 'gh pr checkout 42')).toBe("cd '/tmp/my dir' && gh pr checkout 42");
    expect(buildTerminalScript('/tmp/repo', '   ')).toBe("cd '/tmp/repo'");
  });

  it('invokes osascript with argv on darwin and rejects non-existent cwd', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'dr-cwd-'));
    temps.push(dir);
    const runner = vi.fn(async (_args: string[]) => undefined);

    const res = await launchInTerminal(
      { cwd: dir, command: 'claude "fix CI"', terminal: 'terminal' },
      { platform: 'darwin', runner },
    );

    expect(res).toEqual({ ok: true, terminal: 'terminal', cwd: path.resolve(dir) });
    expect(runner).toHaveBeenCalledTimes(1);
    const args = runner.mock.calls[0][0];
    expect(args[0]).toBe('-e');
    expect(args[2]).toBe('--');
    expect(args[3]).toBe(`cd '${path.resolve(dir)}' && claude "fix CI"`);

    await expect(
      launchInTerminal({ cwd: path.join(dir, 'nope'), command: 'ls' }, { platform: 'darwin', runner }),
    ).rejects.toThrow(/Directory does not exist/);

    await expect(
      launchInTerminal({ cwd: dir, command: 'ls' }, { platform: 'linux', runner }),
    ).rejects.toThrow(/supported on macOS/);
  });

  it('picks a folder via native OS dialog and handles cancel cleanly', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'dr-pick-'));
    temps.push(dir);

    const okRunner = vi.fn(async () => ({ stdout: `${dir}/\n` }));
    const picked = await pickDirectory({ defaultPath: dir }, { platform: 'darwin', runner: okRunner });
    expect(picked).toEqual({ cancelled: false, path: dir });
    expect(okRunner).toHaveBeenCalledTimes(1);

    const cancelRunner = vi.fn(async () => {
      throw new Error('execution error: User canceled. (-128)');
    });
    const cancelled = await pickDirectory({ defaultPath: dir }, { platform: 'darwin', runner: cancelRunner });
    expect(cancelled).toEqual({ cancelled: true });
  });
});
