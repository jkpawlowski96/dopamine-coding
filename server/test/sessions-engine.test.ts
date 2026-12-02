import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { callClaude } from '../src/engine/claudeCli.js';
import { FakeEngine } from '../src/engine/fakeEngine.js';
import { buildPreview } from '../src/publish.js';
import { parseDiff } from '../src/diff.js';
import { SessionManager } from '../src/sessions.js';
import { Store } from '../src/store.js';

// plik z dwoma hunkami: FakeEngine celowo pomija ostatni, więc musi zadziałać rolka awaryjna
const DIFF = `diff --git a/src/a.ts b/src/a.ts
--- a/src/a.ts
+++ b/src/a.ts
@@ -1,3 +1,3 @@
 one
-two
+TWO
 three
@@ -20,3 +20,3 @@
 x
-y
+Y
 z
`;

const pr = { owner: 'o', repo: 'r', number: 1, title: 'T', body: '', baseRef: 'main', headSha: 'abc', url: 'https://github.com/o/r/pull/1' };

async function waitFor(cond: () => boolean, ms = 5000) {
  const t = Date.now();
  while (!cond()) {
    if (Date.now() - t > ms) throw new Error('timeout');
    await new Promise((r) => setTimeout(r, 25));
  }
}

function manager() {
  return new SessionManager(new Store(':memory:'), new FakeEngine(), {
    fetchPrInfo: async () => pr,
    fetchDiff: async () => DIFF,
    ensureWorktree: async () => mkdtempSync(path.join(tmpdir(), 'dr-wt-')),
  });
}

describe('SessionManager', () => {
  it('guarantees full coverage via fallback reels and unlocks round 2 only after review', async () => {
    const m = manager();
    const s = await m.create(pr.url, { skipTests: false });
    await waitFor(() => m.get(s.id)!.generatingRound === null);
    const sess = m.get(s.id)!;

    expect(sess.coverage.generated).toBe(1);
    // FakeEngine pomija ostatni hunk pliku; drugie przejście AI (łatanie luk) go pokrywa, więc bez rolek awaryjnych
    expect(sess.reels.some((r) => r.fallback)).toBe(false);
    expect(sess.canUnlockNext).toBe(false);
    await expect(m.unlockNext(s.id)).rejects.toThrow(/Review every reel/);

    for (const r of sess.reels) m.decide(s.id, r.id, { verdict: r.fallback ? 'bad' : 'ok', chosenSuggestionIds: [], customComments: [] });
    expect(m.get(s.id)!.coverage.reviewed).toBe(1);
    expect(m.get(s.id)!.canUnlockNext).toBe(true);

    await m.unlockNext(s.id);
    await waitFor(() => m.get(s.id)!.generatingRound === null);
    expect(m.get(s.id)!.currentRound).toBe(2);
    expect(m.get(s.id)!.reels.some((r) => r.round === 2 && r.kind === 'decision')).toBe(true);
    // nowa runda znowu wymaga review przed kolejnym odblokowaniem
    expect(m.get(s.id)!.canUnlockNext).toBe(false);
  });

  it('skip replaces the reel in place with a fresh take and keeps coverage', async () => {
    const m = manager();
    const s = await m.create(pr.url, { skipTests: false });
    await waitFor(() => m.get(s.id)!.generatingRound === null);
    const target = m.get(s.id)!.reels[0];

    m.skip(s.id, target.id);
    expect(m.get(s.id)!.reels[0].pending).toBe(true);
    expect(m.get(s.id)!.coverage.generated).toBe(1);

    await waitFor(() => !m.get(s.id)!.reels.some((r) => r.pending));
    const after = m.get(s.id)!;
    expect(after.reels[0].id).not.toBe(target.id);
    expect(after.reels[0].title).toContain('another view');
    expect(after.coverage.generated).toBe(1);
    expect(after.skipped).toEqual([{ title: target.title }]);
    expect(new Set(after.reels.map((r) => r.id)).size).toBe(after.reels.length);

    m.decide(s.id, after.reels[0].id, { verdict: 'ok', chosenSuggestionIds: [], customComments: [] });
    expect(() => m.skip(s.id, after.reels[0].id)).toThrow(/already has an answer/);
  });

  it('falls back to raw reels when the AI covers nothing, still 100% coverage', async () => {
    class SilentEngine extends FakeEngine {
      async reelsForBatch() {
        return [];
      }
    }
    const m = new SessionManager(new Store(':memory:'), new SilentEngine(), {
      fetchPrInfo: async () => pr,
      fetchDiff: async () => DIFF,
      ensureWorktree: async () => mkdtempSync(path.join(tmpdir(), 'dr-wt-')),
    });
    const s = await m.create(pr.url, { skipTests: false });
    await waitFor(() => m.get(s.id)!.generatingRound === null);
    const sess = m.get(s.id)!;
    expect(sess.coverage.generated).toBe(1);
    expect(sess.reels.length).toBeGreaterThan(0);
    expect(sess.reels.every((r) => r.fallback)).toBe(true);
  });

  it('publish preview anchors comments inside the diff and folds the rest', async () => {
    const m = manager();
    const s = await m.create(pr.url, { skipTests: false });
    await waitFor(() => m.get(s.id)!.generatingRound === null);
    const sess = m.get(s.id)!;
    const reel = sess.reels[0];
    m.decide(s.id, reel.id, {
      verdict: 'bad',
      chosenSuggestionIds: [reel.suggestions[0]?.id].filter(Boolean) as string[],
      customComments: [
        { id: 'c1', file: 'src/a.ts', line: 2, side: 'R', body: 'in diff' },
        { id: 'c2', file: 'src/a.ts', line: 999, side: 'R', body: 'outside diff' },
      ],
    });
    const preview = buildPreview(m.get(s.id)!, parseDiff(DIFF));
    expect(preview.inline.some((c) => c.body === 'in diff' && c.side === 'RIGHT')).toBe(true);
    expect(preview.folded.some((c) => c.body === 'outside diff')).toBe(true);
    expect(preview.body).toContain('outside diff');
  });
});

describe('callClaude', () => {
  function fakeBin(output: string) {
    const dir = mkdtempSync(path.join(tmpdir(), 'dr-bin-'));
    const argsFile = path.join(dir, 'args.txt');
    const bin = path.join(dir, 'claude');
    writeFileSync(bin, `#!/bin/sh\nprintf '%s\\n' "$@" > '${argsFile}'\ncat > /dev/null\ncat <<'EOF'\n${output}\nEOF\n`);
    chmodSync(bin, 0o755);
    return { bin, argsFile };
  }
  const schema = z.object({ n: z.number() });

  it('parses structured_output and always strips MCP tools', async () => {
    const { bin, argsFile } = fakeBin(JSON.stringify({ is_error: false, structured_output: { n: 7 }, total_cost_usd: 0.01 }));
    process.env.DR_CLAUDE_BIN = bin;
    const r = await callClaude({ prompt: 'hi', schema, cwd: tmpdir(), repoAccess: true });
    expect(r.data).toEqual({ n: 7 });
    expect(r.costUsd).toBe(0.01);
    const args = readFileSync(argsFile, 'utf8').split('\n');
    expect(args).toContain('--disallowedTools');
    expect(args[args.indexOf('--disallowedTools') + 1]).toBe('mcp__*');
    expect(args).toContain('--no-session-persistence');
  });

  it('rejects output that does not match the schema', async () => {
    const { bin } = fakeBin(JSON.stringify({ is_error: false, structured_output: { n: 'x' } }));
    process.env.DR_CLAUDE_BIN = bin;
    await expect(callClaude({ prompt: 'hi', schema, cwd: tmpdir(), repoAccess: false })).rejects.toThrow(/schema/);
  });

  it('surfaces claude errors', async () => {
    const { bin } = fakeBin(JSON.stringify({ is_error: true, result: 'rate limited' }));
    process.env.DR_CLAUDE_BIN = bin;
    await expect(callClaude({ prompt: 'hi', schema, cwd: tmpdir(), repoAccess: false })).rejects.toThrow(/rate limited/);
  });
});

describe('reset', () => {
  it('discards reels, answers and skips, then regenerates the whole PR from scratch', async () => {
    const m = manager();
    const s = await m.create(pr.url, { skipTests: false });
    await waitFor(() => m.get(s.id)!.generatingRound === null);
    const first = m.get(s.id)!;
    const countFresh = first.reels.length;
    m.decide(s.id, first.reels[0].id, { verdict: 'bad', chosenSuggestionIds: [], customComments: [] });
    m.skip(s.id, first.reels[1].id);
    const oldIds = new Set(m.get(s.id)!.reels.map((r) => r.id));

    const r = m.reset(s.id);
    expect(r.status).toBe('preparing');
    expect(r.reels).toEqual([]);
    expect(r.decisions).toEqual({});
    expect(r.skipped).toEqual([]);
    expect(r.generation).toBe(1);

    await waitFor(() => m.get(s.id)!.generatingRound === null && !m.get(s.id)!.reels.some((x) => x.pending));
    const after = m.get(s.id)!;
    expect(after.status).toBe('ready');
    expect(after.reels.length).toBe(countFresh);
    expect(after.coverage.generated).toBe(1);
    expect(after.coverage.reviewed).toBe(0);
    expect(after.reels.some((x) => oldIds.has(x.id))).toBe(false);
  });

  it('drops late AI results from the generation that was reset', async () => {
    const m = manager();
    const s = await m.create(pr.url, { skipTests: false });
    m.reset(s.id); // pierwsza generacja wciąż pracuje w tle
    await waitFor(() => m.get(s.id)!.generatingRound === null);
    await new Promise((res) => setTimeout(res, 800)); // daj starej generacji czas, żeby spróbowała coś zapisać
    const after = m.get(s.id)!;
    const ids = after.reels.map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
    // tyle rolek, ile daje jedna generacja (bez duplikatów ze starej)
    const fresh = manager();
    const f = await fresh.create(pr.url, { skipTests: false });
    await waitFor(() => fresh.get(f.id)!.generatingRound === null);
    expect(after.reels.length).toBe(fresh.get(f.id)!.reels.length);
  });
});

describe('reset app data', () => {
  it('wipes every session and drops in-flight AI work', async () => {
    const m = manager();
    const a = await m.create(pr.url, { skipTests: false });
    await waitFor(() => m.get(a.id)!.generatingRound === null);
    await m.create(pr.url, { skipTests: false }); // druga sesja jeszcze generuje
    expect(m.resetAll(false)).toEqual({ sessions: 2 });
    expect(m.list()).toEqual([]);
    await new Promise((res) => setTimeout(res, 800));
    expect(m.list()).toEqual([]);
  });
});

describe('intro reels, faster, not sure', () => {
  it('intro reels from the PR description come first and do not change coverage', async () => {
    const m = manager();
    const s = await m.create(pr.url, { skipTests: false, intro: true });
    await waitFor(() => m.get(s.id)!.generatingRound === null);
    const sess = m.get(s.id)!;
    const intro = sess.reels.filter((r) => r.kind === 'intro');
    expect(intro.length).toBeGreaterThanOrEqual(3);
    expect(intro.length).toBeLessThanOrEqual(10); // 3–9 od AI + „PR at a glance”
    expect(sess.reels.slice(0, intro.length).every((r) => r.kind === 'intro')).toBe(true);
    expect(sess.reels[0].title).toContain('PR at a glance'); // natychmiast, bez AI
    expect(intro.every((r) => r.segments.length === 0 && r.coversLineIds.length === 0)).toBe(true);
    expect(intro.every((r) => r.story && r.story.body.length > 0)).toBe(true);
    expect(new Set(intro.map((r) => r.story!.style)).size).toBeGreaterThanOrEqual(3); // różne style
    // intro nie blokuje rundy 2, a przeczytane w całości zalicza opis PR
    for (const r of sess.reels.filter((x) => x.kind !== 'intro')) m.decide(s.id, r.id, { verdict: 'ok', chosenSuggestionIds: [], customComments: [] });
    expect(m.get(s.id)!.canUnlockNext).toBe(true);
    expect(m.get(s.id)!.introDone).toBe(false);
    for (const r of intro) m.decide(s.id, r.id, { verdict: 'ok', chosenSuggestionIds: [], customComments: [] });
    expect(m.get(s.id)!.introDone).toBe(true);
    expect(sess.coverage.generated).toBe(1);
  });

  it('faster adds 3 quick reels that count towards the review and switches to fast mode', async () => {
    const m = manager();
    const s = await m.create(pr.url, { skipTests: false });
    m.faster(s.id);
    expect(m.get(s.id)!.fast).toBe(true);
    await waitFor(() => m.get(s.id)!.generatingRound === null);
    const sess = m.get(s.id)!;
    const quick = sess.reels.filter((r) => r.title.includes('quick'));
    expect(quick.length).toBeGreaterThan(0);
    expect(quick.every((r) => r.coversLineIds.length > 0)).toBe(true);
    expect(sess.coverage.generated).toBe(1);
    expect(() => m.faster(s.id)).toThrow(/while the first code reels are loading/);
  });

  it('not sure moves the code a few reels later, explained simpler, coverage kept', async () => {
    const m = manager();
    const s = await m.create(pr.url, { skipTests: false, intro: true });
    await waitFor(() => m.get(s.id)!.generatingRound === null);
    const before = m.get(s.id)!;
    const target = before.reels.find((r) => r.kind === 'hunk')!;
    const idx = before.reels.indexOf(target);

    m.unsure(s.id, target.id);
    const mid = m.get(s.id)!;
    expect(mid.reels.some((r) => r.id === target.id)).toBe(false);
    const pIdx = mid.reels.findIndex((r) => r.pending);
    expect(pIdx).toBe(Math.min(idx + 3, mid.reels.length - 1));
    expect(mid.coverage.generated).toBe(1);

    await waitFor(() => !m.get(s.id)!.reels.some((r) => r.pending));
    const after = m.get(s.id)!;
    expect(after.reels.some((r) => r.title.includes('explained simpler'))).toBe(true);
    expect(after.skipped).toEqual([{ title: target.title, unsure: true }]);
    expect(after.coverage.generated).toBe(1);
  });
});
