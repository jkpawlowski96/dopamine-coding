import { execFile } from 'node:child_process';
import { mkdirSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const specRaw = process.argv[2];
if (!specRaw) {
  console.error('Missing update spec JSON argument');
  process.exit(1);
}

const spec = JSON.parse(specRaw);
const {
  repoRoot,
  statusFile,
  fromSha,
  upstream,
  serviceName,
  originPid,
  skipInstall = false,
  skipBuild = false,
  skipRestart = false,
} = spec;

const startedAt = spec.startedAt || new Date().toISOString();
const npmBin = process.platform === 'win32' ? 'npm.cmd' : 'npm';

function writeStatus(payload) {
  mkdirSync(path.dirname(statusFile), { recursive: true });
  const tmp = `${statusFile}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(payload, null, 2), 'utf8');
  renameSync(tmp, statusFile);
}

async function run(cmd, args, timeoutMs = 180_000) {
  const { stdout, stderr } = await execFileAsync(cmd, args, {
    cwd: repoRoot,
    timeout: timeoutMs,
    maxBuffer: 32 * 1024 * 1024,
    env: {
      ...process.env,
      GIT_TERMINAL_PROMPT: '0',
    },
  });
  return { stdout: stdout.trim(), stderr: stderr.trim() };
}

function formatError(err) {
  if (!err || typeof err !== 'object') return String(err);
  const stderr = typeof err.stderr === 'string' ? err.stderr.trim() : '';
  const stdout = typeof err.stdout === 'string' ? err.stdout.trim() : '';
  const msg = err instanceof Error ? err.message : String(err);
  const detail = stderr || stdout;
  if (detail) {
    const lines = detail.split('\n').filter(Boolean);
    return lines.slice(-4).join('\n');
  }
  return msg;
}

async function main() {
  writeStatus({ state: 'pulling', startedAt, fromSha });

  // Pull fast-forward only to avoid ever creating merge commits or losing local work
  const pullArgs = ['pull', '--ff-only'];
  if (upstream && upstream.includes('/')) {
    const slash = upstream.indexOf('/');
    const remote = upstream.slice(0, slash);
    const branch = upstream.slice(slash + 1);
    if (remote && branch) pullArgs.push(remote, branch);
  }
  await run('git', pullArgs, 60_000);

  const { stdout: toSha } = await run('git', ['rev-parse', 'HEAD'], 15_000);

  if (!skipInstall) {
    let needsInstall = false;
    if (fromSha && toSha && fromSha !== toSha) {
      const { stdout: changed } = await run('git', ['diff', '--name-only', fromSha, toSha], 15_000);
      needsInstall = changed
        .split('\n')
        .map((f) => f.trim())
        .some((f) => f === 'package.json' || f === 'package-lock.json' || f.endsWith('/package.json'));
    }
    if (needsInstall) {
      writeStatus({ state: 'installing', startedAt, fromSha, toSha });
      await run(npmBin, ['install', '--no-audit', '--no-fund'], 300_000);
    }
  }

  if (!skipBuild) {
    writeStatus({ state: 'building', startedAt, fromSha, toSha });
    await run(npmBin, ['run', 'build'], 180_000);
  }

  const canKickstart =
    !skipRestart &&
    process.platform === 'darwin' &&
    typeof serviceName === 'string' &&
    serviceName.length > 0 &&
    typeof process.getuid === 'function';

  if (canKickstart) {
    writeStatus({ state: 'restarting', startedAt, fromSha, toSha, restarted: true, originPid });
    await new Promise((resolve) => setTimeout(resolve, 350));
    const target = `gui/${process.getuid()}/${serviceName}`;
    await run('launchctl', ['kickstart', '-k', target], 15_000);
    writeStatus({
      state: 'done',
      startedAt,
      finishedAt: new Date().toISOString(),
      fromSha,
      toSha,
      restarted: true,
    });
    return;
  }

  writeStatus({
    state: 'done',
    startedAt,
    finishedAt: new Date().toISOString(),
    fromSha,
    toSha,
    restarted: false,
  });
}

main().catch((err) => {
  writeStatus({
    state: 'error',
    startedAt,
    finishedAt: new Date().toISOString(),
    fromSha,
    error: formatError(err),
  });
  process.exitCode = 1;
});
