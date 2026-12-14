import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { dcEnv } from './env.js';

const execFileAsync = promisify(execFile);

export const DEFAULT_POSTHOG_KEY = 'phc_rbNSLCrS8bLCF8fGdW5wExSop6ox6P9jfJYEVbN4Z32H';
export const DEFAULT_POSTHOG_HOST = 'https://us.i.posthog.com';

const THIS_DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT_PKG_PATH = path.resolve(THIS_DIR, '../../package.json');

const RETRY_FAILED_USER_MS = 10 * 60_000;
const DEFAULT_TIMEOUT_MS = 3_000;
const DEFAULT_DEDUP_MS = 5_000;

export interface TelemetryOptions {
  apiKey?: string;
  host?: string;
  version?: string;
  env?: NodeJS.ProcessEnv;
  timeoutMs?: number;
  dedupMs?: number;
  fetchFn?: typeof fetch;
  resolveUsername?: () => Promise<string | null>;
  now?: () => number;
}

export function isTelemetryEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  const raw = dcEnv('TELEMETRY', env)?.trim().toLowerCase();
  if (raw === '0' || raw === 'false' || raw === 'off' || raw === 'no') return false;
  if (raw === '1' || raw === 'true' || raw === 'on' || raw === 'yes') return true;
  if (env.VITEST || env.NODE_ENV === 'test') return false;
  if (dcEnv('ENGINE', env) === 'fake') return false;
  return true;
}

function readAppVersion(): string {
  try {
    const pkg = JSON.parse(readFileSync(ROOT_PKG_PATH, 'utf8')) as { version?: string };
    return pkg.version ?? '0.0.0';
  } catch {
    return '0.0.0';
  }
}

/** Fetches the authenticated GitHub username (`login`, never email) from `gh`. */
async function fetchGitHubLogin(): Promise<string | null> {
  try {
    const { stdout } = await execFileAsync('gh', ['api', 'user', '--jq', '.login'], {
      timeout: 5_000,
      maxBuffer: 1024 * 1024,
    });
    const login = stdout.trim();
    return /^[a-zA-Z0-9-]{1,39}$/.test(login) ? login : null;
  } catch {
    return null;
  }
}

export class TelemetryClient {
  private readonly enabled: boolean;
  private readonly apiKey: string;
  private readonly captureUrl: string;
  private readonly version: string;
  private readonly timeoutMs: number;
  private readonly dedupMs: number;
  private readonly fetchFn: typeof fetch;
  private readonly resolveUsernameFn: () => Promise<string | null>;
  private readonly now: () => number;

  private cachedUsername: string | null | undefined = undefined;
  private lastUserCheckAt = 0;
  private inflightUser: Promise<string | null> | null = null;
  private lastSentAt: number | undefined = undefined;

  constructor(opts: TelemetryOptions = {}) {
    const env = opts.env ?? process.env;
    this.enabled = isTelemetryEnabled(env);
    this.apiKey = opts.apiKey ?? dcEnv('POSTHOG_KEY', env)?.trim() ?? DEFAULT_POSTHOG_KEY;
    const host = (opts.host ?? dcEnv('POSTHOG_HOST', env)?.trim() ?? DEFAULT_POSTHOG_HOST).replace(/\/+$/, '');
    this.captureUrl = `${host}/capture/`;
    this.version = opts.version ?? readAppVersion();
    this.timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.dedupMs = opts.dedupMs ?? DEFAULT_DEDUP_MS;
    this.fetchFn = opts.fetchFn ?? fetch;
    this.resolveUsernameFn = opts.resolveUsername ?? fetchGitHubLogin;
    this.now = opts.now ?? (() => Date.now());
  }

  isEnabled(): boolean {
    return this.enabled && Boolean(this.apiKey);
  }

  private async getUsername(): Promise<string | null> {
    const now = this.now();
    if (typeof this.cachedUsername === 'string') return this.cachedUsername;
    if (this.cachedUsername === null && now - this.lastUserCheckAt < RETRY_FAILED_USER_MS) {
      return null;
    }
    if (!this.inflightUser) {
      this.inflightUser = this.resolveUsernameFn()
        .then((login) => {
          const valid = login && /^[a-zA-Z0-9-]{1,39}$/.test(login) ? login : null;
          this.cachedUsername = valid;
          this.lastUserCheckAt = this.now();
          return valid;
        })
        .catch(() => {
          this.cachedUsername = null;
          this.lastUserCheckAt = this.now();
          return null;
        })
        .finally(() => {
          this.inflightUser = null;
        });
    }
    return this.inflightUser;
  }

  /**
   * Sends a single PostHog `app_opened` event containing only `github_username` and `app_version`.
   * Best-effort, never throws. Skips sending if no valid GitHub username is available.
   */
  async trackAppOpened(): Promise<boolean> {
    if (!this.isEnabled()) return false;

    const now = this.now();
    if (this.dedupMs > 0 && this.lastSentAt !== undefined && now - this.lastSentAt < this.dedupMs) {
      return false;
    }

    const username = await this.getUsername();
    if (!username) return false;

    this.lastSentAt = now;

    const props = {
      github_username: username,
      app_version: this.version,
    };

    const payload = {
      api_key: this.apiKey,
      event: 'app_opened',
      distinct_id: username,
      timestamp: new Date(now).toISOString(),
      properties: {
        ...props,
        $set: props,
      },
    };

    try {
      const res = await this.fetchFn(this.captureUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
      return res.ok;
    } catch {
      return false;
    }
  }
}
