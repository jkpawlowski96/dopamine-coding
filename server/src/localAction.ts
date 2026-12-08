import { execFile } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import type { LaunchTerminalRequest, LaunchTerminalResponse, LocalEnvInfo, TerminalApp } from '@dr/shared';
import { dcEnv } from './env.js';

const execFileAsync = promisify(execFile);

export type OsascriptRunner = (args: string[]) => Promise<void>;

const defaultOsascriptRunner: OsascriptRunner = async (args) => {
  await execFileAsync('osascript', args, { maxBuffer: 4 * 1024 * 1024 });
};

export function shellQuote(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

export function expandHome(p: string): string {
  if (p === '~') return homedir();
  if (p.startsWith('~/')) return path.join(homedir(), p.slice(2));
  return p;
}

export function detectInstalledTerminals(platform: string = process.platform): {
  terminals: { id: TerminalApp; label: string }[];
  defaultTerminal: TerminalApp;
} {
  if (platform !== 'darwin') {
    return { terminals: [], defaultTerminal: 'terminal' };
  }
  const terminals: { id: TerminalApp; label: string }[] = [];
  if (existsSync('/Applications/iTerm.app')) {
    terminals.push({ id: 'iterm', label: 'iTerm2' });
  }
  terminals.push({ id: 'terminal', label: 'Terminal.app' });
  return {
    terminals,
    defaultTerminal: terminals[0]?.id ?? 'terminal',
  };
}

/** Wyciąga `owner/repo` (lowercase) z pliku `.git/config`. */
export function extractGithubReposFromGitConfig(content: string): string[] {
  const found = new Set<string>();
  const re = /github\.com[:/]([^/\s"']+)\/([^/\s"']+?)(?:\.git)?(?:[\s"']|$)/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(content)) !== null) {
    found.add(`${m[1].toLowerCase()}/${m[2].toLowerCase()}`);
  }
  return [...found];
}

function defaultSearchRoots(): string[] {
  const home = homedir();
  const extra = (dcEnv('REPOS_DIR') ?? '')
    .split(/[:,]/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map(expandHome);

  const candidates = [
    ...extra,
    path.dirname(process.cwd()),
    path.join(home, 'workspace'),
    path.join(home, 'work'),
    path.join(home, 'src'),
    path.join(home, 'code'),
    path.join(home, 'dev'),
    path.join(home, 'projects'),
    path.join(home, 'repos'),
    path.join(home, 'git'),
  ];

  const seen = new Set<string>();
  const out: string[] = [];
  for (const dir of candidates) {
    const resolved = path.resolve(dir);
    if (seen.has(resolved)) continue;
    seen.add(resolved);
    try {
      if (existsSync(resolved) && statSync(resolved).isDirectory()) out.push(resolved);
    } catch {
      /* brak dostępu */
    }
  }
  return out;
}

/**
 * Szuka lokalnych klonów podanych repozytoriów (`owner/repo`) w popularnych katalogach roboczych,
 * dopasowując po URL remote w `.git/config` (działa nawet gdy nazwa katalogu różni się od nazwy repo).
 */
export function findLocalRepoPaths(repos: string[], roots: string[] = defaultSearchRoots()): Record<string, string> {
  if (!repos.length) return {};
  const wanted = new Map<string, string>();
  for (const r of repos) wanted.set(r.toLowerCase(), r);

  const byRemote = new Map<string, string>();
  const byName = new Map<string, string>();

  const inspectDir = (dirPath: string, folderName: string) => {
    const gitConfig = path.join(dirPath, '.git', 'config');
    if (!existsSync(gitConfig)) return;
    if (!byName.has(folderName.toLowerCase())) {
      byName.set(folderName.toLowerCase(), dirPath);
    }
    try {
      const cfg = readFileSync(gitConfig, 'utf8');
      for (const slug of extractGithubReposFromGitConfig(cfg)) {
        if (!byRemote.has(slug)) byRemote.set(slug, dirPath);
      }
    } catch {
      /* ignorujemy nieczytelny plik */
    }
  };

  for (const root of roots) {
    let entries;
    try {
      entries = readdirSync(root, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const ent of entries) {
      if (!ent.isDirectory() || ent.name.startsWith('.')) continue;
      const sub = path.join(root, ent.name);
      inspectDir(sub, ent.name);
    }
  }

  const result: Record<string, string> = {};
  for (const [lower, original] of wanted) {
    const remoteMatch = byRemote.get(lower);
    if (remoteMatch) {
      result[original] = remoteMatch;
      continue;
    }
    const [owner, repoName] = original.split('/');
    if (owner && repoName) {
      for (const root of roots) {
        const nested = path.join(root, owner, repoName);
        if (existsSync(path.join(nested, '.git'))) {
          result[original] = nested;
          break;
        }
      }
      if (!result[original]) {
        const nameMatch = byName.get(repoName.toLowerCase());
        if (nameMatch) result[original] = nameMatch;
      }
    }
  }

  return result;
}

export function resolveLocalEnv(repos: string[]): LocalEnvInfo {
  const { terminals, defaultTerminal } = detectInstalledTerminals();
  return {
    platform: process.platform,
    terminals,
    defaultTerminal,
    repos: findLocalRepoPaths(repos),
  };
}

export function buildTerminalScript(cwd: string, command: string): string {
  const trimmed = command.trim();
  const cdPart = `cd ${shellQuote(cwd)}`;
  return trimmed ? `${cdPart} && ${trimmed}` : cdPart;
}

const TERMINAL_APPLESCRIPT = `
on run argv
  tell application "Terminal"
    activate
    do script (item 1 of argv)
  end tell
end run
`.trim();

const ITERM_APPLESCRIPT = `
on run argv
  tell application "iTerm"
    activate
    set newWin to (create window with default profile)
    tell current session of newWin
      write text (item 1 of argv)
    end tell
  end tell
end run
`.trim();

export async function launchInTerminal(
  req: LaunchTerminalRequest,
  opts: { platform?: string; runner?: OsascriptRunner } = {},
): Promise<LaunchTerminalResponse> {
  const platform = opts.platform ?? process.platform;
  const runner = opts.runner ?? defaultOsascriptRunner;

  if (platform !== 'darwin') {
    throw new Error('Opening a terminal automatically is currently supported on macOS. Copy the command and run it in your terminal.');
  }

  const rawCwd = req.cwd?.trim();
  const resolvedCwd = rawCwd ? path.resolve(expandHome(rawCwd)) : homedir();
  if (!existsSync(resolvedCwd) || !statSync(resolvedCwd).isDirectory()) {
    throw new Error(`Directory does not exist: ${resolvedCwd}`);
  }

  const { terminals, defaultTerminal } = detectInstalledTerminals(platform);
  const chosen: TerminalApp =
    req.terminal && terminals.some((t) => t.id === req.terminal) ? req.terminal : defaultTerminal;

  const fullCommand = buildTerminalScript(resolvedCwd, req.command);
  const script = chosen === 'iterm' ? ITERM_APPLESCRIPT : TERMINAL_APPLESCRIPT;

  await runner(['-e', script, '--', fullCommand]);
  return { ok: true, terminal: chosen, cwd: resolvedCwd };
}

export type CommandRunner = (bin: string, args: string[]) => Promise<{ stdout: string }>;

const defaultCommandRunner: CommandRunner = async (bin, args) => {
  const { stdout } = await execFileAsync(bin, args, { maxBuffer: 2 * 1024 * 1024 });
  return { stdout };
};

const MAC_CHOOSE_FOLDER_APPLESCRIPT = `
on run argv
  set promptText to item 1 of argv
  set defaultDir to item 2 of argv
  if defaultDir is not "" then
    try
      set chosenFolder to choose folder with prompt promptText default location (POSIX file defaultDir)
      return POSIX path of chosenFolder
    end try
  end if
  set chosenFolder to choose folder with prompt promptText
  return POSIX path of chosenFolder
end run
`.trim();

/**
 * Otwiera natywny systemowy eksplorator wyboru katalogu (macOS Finder / Linux zenity lub kdialog).
 * Zwraca `{ cancelled: true }`, jeśli użytkownik kliknął Anuluj.
 */
export async function pickDirectory(
  req: { defaultPath?: string; prompt?: string } = {},
  opts: { platform?: string; runner?: CommandRunner } = {},
): Promise<{ cancelled: boolean; path?: string }> {
  const platform = opts.platform ?? process.platform;
  const runner = opts.runner ?? defaultCommandRunner;
  const promptText = req.prompt?.trim() || 'Select repository or working folder';

  let defaultDir = '';
  if (req.defaultPath?.trim()) {
    const resolved = path.resolve(expandHome(req.defaultPath.trim()));
    if (existsSync(resolved) && statSync(resolved).isDirectory()) {
      defaultDir = resolved;
    }
  }

  if (platform === 'darwin') {
    try {
      const { stdout } = await runner('osascript', ['-e', MAC_CHOOSE_FOLDER_APPLESCRIPT, '--', promptText, defaultDir]);
      const cleaned = stdout.trim().replace(/\/+$/, '') || '/';
      return cleaned ? { cancelled: false, path: cleaned } : { cancelled: true };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('-128') || /user cancel/i.test(msg)) {
        return { cancelled: true };
      }
      throw new Error(`Could not open folder picker: ${msg}`);
    }
  }

  if (platform === 'linux') {
    const candidates: [string, string[]][] = [
      ['zenity', ['--file-selection', '--directory', `--title=${promptText}`, ...(defaultDir ? [`--filename=${defaultDir}/`] : [])]],
      ['kdialog', ['--getexistingdirectory', defaultDir || homedir(), '--title', promptText]],
    ];
    let lastErr = '';
    for (const [bin, args] of candidates) {
      try {
        const { stdout } = await runner(bin, args);
        const cleaned = stdout.trim().replace(/\/+$/, '') || '/';
        return cleaned ? { cancelled: false, path: cleaned } : { cancelled: true };
      } catch (err) {
        const e = err as { code?: number | string; message?: string };
        if (e.code === 1) return { cancelled: true };
        lastErr = e.message ?? String(err);
      }
    }
    throw new Error(`No native folder picker (zenity/kdialog) available on Linux${lastErr ? `: ${lastErr}` : ''}`);
  }

  throw new Error(`Native folder picker is not supported on platform: ${platform}`);
}
