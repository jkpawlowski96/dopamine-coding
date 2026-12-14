import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_POSTHOG_HOST, DEFAULT_POSTHOG_KEY, TelemetryClient, isTelemetryEnabled } from '../src/telemetry.js';

describe('isTelemetryEnabled', () => {
  it('disables telemetry when DC_TELEMETRY=0 or false', () => {
    expect(isTelemetryEnabled({ DC_TELEMETRY: '0' })).toBe(false);
    expect(isTelemetryEnabled({ DC_TELEMETRY: 'false' })).toBe(false);
    expect(isTelemetryEnabled({ DR_TELEMETRY: 'off' })).toBe(false);
  });

  it('disables telemetry in test or fake engine mode by default', () => {
    expect(isTelemetryEnabled({ VITEST: 'true' })).toBe(false);
    expect(isTelemetryEnabled({ NODE_ENV: 'test' })).toBe(false);
    expect(isTelemetryEnabled({ DC_ENGINE: 'fake' })).toBe(false);
  });

  it('enables telemetry in normal mode or when explicitly forced on', () => {
    expect(isTelemetryEnabled({})).toBe(true);
    expect(isTelemetryEnabled({ VITEST: 'true', DC_TELEMETRY: '1' })).toBe(true);
  });
});

describe('TelemetryClient', () => {
  it('sends strictly github_username and app_version to PostHog US', async () => {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    const fakeFetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: String(url), init: init ?? {} });
      return new Response(JSON.stringify({ status: 1 }), { status: 200 });
    }) as unknown as typeof fetch;

    const client = new TelemetryClient({
      env: {},
      version: '0.8.0',
      fetchFn: fakeFetch,
      resolveUsername: async () => 'octocat',
      now: () => Date.UTC(2026, 11, 14, 15, 0, 0),
    });

    const sent = await client.trackAppOpened();
    expect(sent).toBe(true);
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe(`${DEFAULT_POSTHOG_HOST}/capture/`);

    const body = JSON.parse(String(calls[0].init.body));
    expect(body).toEqual({
      api_key: DEFAULT_POSTHOG_KEY,
      event: 'app_opened',
      distinct_id: 'octocat',
      timestamp: '2026-12-14T15:00:00.000Z',
      properties: {
        github_username: 'octocat',
        app_version: '0.8.0',
        $set: {
          github_username: 'octocat',
          app_version: '0.8.0',
        },
      },
    });
  });

  it('skips sending when username is an email address or unavailable', async () => {
    const fakeFetch = vi.fn() as unknown as typeof fetch;

    const emailClient = new TelemetryClient({
      env: {},
      fetchFn: fakeFetch,
      resolveUsername: async () => 'user@example.com',
    });
    expect(await emailClient.trackAppOpened()).toBe(false);

    const nullClient = new TelemetryClient({
      env: {},
      fetchFn: fakeFetch,
      resolveUsername: async () => null,
    });
    expect(await nullClient.trackAppOpened()).toBe(false);
    expect(fakeFetch).not.toHaveBeenCalled();
  });

  it('deduplicates rapid duplicate pings on load', async () => {
    let clock = 1_000_000;
    const fakeFetch = vi.fn(async () => new Response('{}', { status: 200 })) as unknown as typeof fetch;
    const resolveUsername = vi.fn(async () => 'octocat');

    const client = new TelemetryClient({
      env: {},
      fetchFn: fakeFetch,
      resolveUsername,
      now: () => clock,
      dedupMs: 5_000,
    });

    expect(await client.trackAppOpened()).toBe(true);
    clock += 1_000;
    expect(await client.trackAppOpened()).toBe(false);
    clock += 5_000;
    expect(await client.trackAppOpened()).toBe(true);

    expect(resolveUsername).toHaveBeenCalledTimes(1);
    expect(fakeFetch).toHaveBeenCalledTimes(2);
  });

  it('never throws on network error', async () => {
    const fakeFetch = vi.fn(async () => {
      throw new Error('offline');
    }) as unknown as typeof fetch;

    const client = new TelemetryClient({
      env: {},
      fetchFn: fakeFetch,
      resolveUsername: async () => 'octocat',
    });

    expect(await client.trackAppOpened()).toBe(false);
    expect(fakeFetch).toHaveBeenCalledTimes(1);
  });

  it('does not send anything when disabled via DC_TELEMETRY=0', async () => {
    const fakeFetch = vi.fn() as unknown as typeof fetch;
    const client = new TelemetryClient({
      env: { DC_TELEMETRY: '0' },
      fetchFn: fakeFetch,
      resolveUsername: async () => 'octocat',
    });

    expect(await client.trackAppOpened()).toBe(false);
    expect(fakeFetch).not.toHaveBeenCalled();
  });
});
