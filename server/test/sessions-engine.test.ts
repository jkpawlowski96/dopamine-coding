import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { callAgy, parseAgyModels } from '../src/engine/agyCli.js';
import { callClaude } from '../src/engine/claudeCli.js';
import { FakeEngine } from '../src/engine/fakeEngine.js';
import { batchPrompt, introPrompt, mapPrPrompt } from '../src/engine/prompts.js';
import { RouterEngine } from '../src/engine/providers.js';
import { glanceReel } from '../src/glance.js';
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

function manager(engine: FakeEngine = new FakeEngine()) {
  return new SessionManager(new Store(':memory:'), engine, {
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
    expect(preview.inline.find((c) => c.body === 'in diff')?.snippet?.length).toBeGreaterThan(0);
    expect(preview.ghCommand).toContain('gh api -X POST repos/o/r/pulls/1/reviews --input -');
    expect(preview.folded.some((c) => c.body === 'outside diff')).toBe(true);
    expect(preview.body).toContain('outside diff');

    const generated = await m.generateComments(s.id, 'en');
    expect(generated.body).toContain('[fake]');
    expect(generated.inline.some((c) => c.body.includes('[fake polished]') && c.line === 2)).toBe(true);
    expect(generated.ghCommand).toContain('gh api -X POST repos/o/r/pulls/1/reviews');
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
    process.env.DC_CLAUDE_BIN = bin;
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
    process.env.DC_CLAUDE_BIN = bin;
    await expect(callClaude({ prompt: 'hi', schema, cwd: tmpdir(), repoAccess: false })).rejects.toThrow(/schema/);
  });

  it('surfaces claude errors', async () => {
    const { bin } = fakeBin(JSON.stringify({ is_error: true, result: 'rate limited' }));
    process.env.DC_CLAUDE_BIN = bin;
    await expect(callClaude({ prompt: 'hi', schema, cwd: tmpdir(), repoAccess: false })).rejects.toThrow(/rate limited/);
  });
});

describe('callAgy and providers', () => {
  function fakeAgy(output: string) {
    const dir = mkdtempSync(path.join(tmpdir(), 'dr-agy-'));
    const argsFile = path.join(dir, 'args.txt');
    const bin = path.join(dir, 'agy');
    writeFileSync(bin, `#!/bin/sh\nprintf '%s\\0' "$@" > '${argsFile}'\ncat <<'EOF'\n${output}\nEOF\n`);
    chmodSync(bin, 0o755);
    return { bin, argsFile };
  }
  const schema = z.object({ n: z.number() });

  it('parses structured_output and passes model, effort and print prompt', async () => {
    const { bin, argsFile } = fakeAgy(JSON.stringify({ status: 'SUCCESS', structured_output: { n: 42 }, duration_seconds: 1.2 }));
    process.env.DC_AGY_BIN = bin;
    const r = await callAgy({ prompt: 'review this', schema, cwd: tmpdir(), model: 'gemini-4-neon-high', effort: 'low', repoAccess: false });
    expect(r.data).toEqual({ n: 42 });
    const args = readFileSync(argsFile, 'utf8').split('\0');
    expect(args).toContain('--output-format');
    expect(args[args.indexOf('--output-format') + 1]).toBe('json');
    expect(args).toContain('--disable-slash-commands');
    expect(args).toContain('--model');
    expect(args[args.indexOf('--model') + 1]).toBe('gemini-4-neon-high');
    expect(args).toContain('--effort');
    expect(args[args.indexOf('--effort') + 1]).toBe('low');
    expect(args.some((a) => a.startsWith('--print=') && a.includes('review this'))).toBe(true);
  });

  it('falls back to parsing JSON from response field when structured_output is absent', async () => {
    const { bin } = fakeAgy(JSON.stringify({ status: 'SUCCESS', response: 'Here you go:\n```json\n{"n": 9}\n```' }));
    process.env.DC_AGY_BIN = bin;
    const r = await callAgy({ prompt: 'hi', schema, cwd: tmpdir(), repoAccess: true });
    expect(r.data).toEqual({ n: 9 });
  });

  it('surfaces agy errors and rejects invalid schema', async () => {
    const errBin = fakeAgy(JSON.stringify({ status: 'ERROR', error: 'quota exceeded' }));
    process.env.DC_AGY_BIN = errBin.bin;
    await expect(callAgy({ prompt: 'hi', schema, cwd: tmpdir(), repoAccess: false })).rejects.toThrow(/quota exceeded/);

    const badBin = fakeAgy(JSON.stringify({ status: 'SUCCESS', structured_output: { n: 'nope' } }));
    process.env.DC_AGY_BIN = badBin.bin;
    await expect(callAgy({ prompt: 'hi', schema, cwd: tmpdir(), repoAccess: false })).rejects.toThrow(/schema/);
  });

  it('parses agy models output including spinner carriage returns', () => {
    const raw =
      '\r⠋ Fetching available models...\rgemini-4-neon-high             Gemini 4 Neon (High)\n' +
      'gemini-4-carbon-low            Gemini 4 Carbon (Low)\n' +
      'claude-sonnet-5-5-high         Claude Sonnet 5.5 (High)\n';
    const models = parseAgyModels(raw);
    expect(models).toEqual([
      { id: 'gemini-4-neon-high', label: 'Gemini 4 Neon (High)', emoji: '🧠', group: 'Gemini 4 Neon' },
      { id: 'gemini-4-carbon-low', label: 'Gemini 4 Carbon (Low)', emoji: '⚡', group: 'Gemini 4 Carbon' },
      { id: 'claude-sonnet-5-5-high', label: 'Claude Sonnet 5.5 (High)', emoji: '🧠', group: 'Claude (via Antigravity)' },
    ]);
  });

  it('RouterEngine dispatches to the provider selected in session options', async () => {
    const calls: string[] = [];
    class SpyEngine extends FakeEngine {
      constructor(private tag: string) {
        super();
      }
      override async mapPr(ctx: Parameters<FakeEngine['mapPr']>[0]) {
        calls.push(`${this.tag}:${ctx.model ?? 'default'}`);
        return super.mapPr(ctx);
      }
    }
    const router = new RouterEngine({ claude: new SpyEngine('claude'), agy: new SpyEngine('agy') }, 'claude');
    const m = new SessionManager(new Store(':memory:'), router, {
      fetchPrInfo: async () => pr,
      fetchDiff: async () => DIFF,
      ensureWorktree: async () => mkdtempSync(path.join(tmpdir(), 'dr-wt-')),
    });
    const s = await m.create(pr.url, { skipTests: false, provider: 'agy', model: 'gemini-4-neon-high' });
    await waitFor(() => m.get(s.id)!.generatingRound === null);
    expect(calls).toContain('agy:gemini-4-neon-high');
    expect(calls.some((c) => c.startsWith('claude:'))).toBe(false);
  });

  it('forwards chosen language (en/pl/es) to prompts, glance slide and engine context', async () => {
    const files = parseDiff(DIFF);
    expect(mapPrPrompt(pr, files, 'pl')).toContain('Polish');
    expect(mapPrPrompt(pr, files, 'pl', 'sarcastic')).toContain('SARCASTIC MODE');
    expect(introPrompt(pr, files, 'es', 'corporate')).toContain('CORPORATE MODE');
    expect(introPrompt(pr, files, 'es')).toContain('Spanish');
    expect(batchPrompt(pr, undefined, [], 'en')).toContain('English');
    expect(glanceReel(pr, files, 'g1', 'pl').title).toContain('w skrócie');
    expect(glanceReel(pr, files, 'g2', 'es').title).toContain('vistazo');

    const langs: (string | undefined)[] = [];
    class LangSpy extends FakeEngine {
      override async mapPr(ctx: Parameters<FakeEngine['mapPr']>[0]) {
        langs.push(ctx.lang);
        return super.mapPr(ctx);
      }
    }
    const m = new SessionManager(new Store(':memory:'), new LangSpy(), {
      fetchPrInfo: async () => pr,
      fetchDiff: async () => DIFF,
      ensureWorktree: async () => mkdtempSync(path.join(tmpdir(), 'dr-wt-')),
    });
    const s = await m.create(pr.url, { skipTests: false, intro: true, lang: 'es' });
    await waitFor(() => m.get(s.id)!.generatingRound === null);
    expect(langs).toEqual(['es']);
    expect(m.get(s.id)!.reels[0].title).toContain('vistazo');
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

  it('explain better records complicated vs clear feedback, queues deeper slides, and explain more appends extra context', async () => {
    const m = manager();
    const s = await m.create(pr.url, { skipTests: false, intro: true });
    await waitFor(() => m.get(s.id)!.generatingRound === null && !m.get(s.id)!.introPending);

    const sess = m.get(s.id)!;
    const intro0 = sess.reels.filter((r) => r.kind === 'intro')[0];
    const intro1 = sess.reels.filter((r) => r.kind === 'intro')[1];

    // 1. Got it na intro0 -> zapamiętane jako clear
    m.decide(s.id, intro0.id, { verdict: 'ok', chosenSuggestionIds: [], customComments: [] });
    expect(m.get(s.id)!.introFeedback?.find((f) => f.reelId === intro0.id)?.status).toBe('clear');

    // 2. Explain better na intro1 -> zapamiętane jako complicated i wstawia placeholder zaraz za intro1
    const countBefore = m.get(s.id)!.reels.filter((r) => r.kind === 'intro').length;
    m.explainIntroBetter(s.id, intro1.id);
    const mid = m.get(s.id)!;
    expect(mid.introFeedback?.find((f) => f.reelId === intro1.id)?.status).toBe('complicated');
    expect(mid.introExpanding).toBe(true);
    expect(mid.reels.find((r) => r.id === intro1.id)?.expanded).toBe(true);

    await waitFor(() => !m.get(s.id)!.introExpanding);
    const afterBetter = m.get(s.id)!;
    const introAfterBetter = afterBetter.reels.filter((r) => r.kind === 'intro');
    expect(introAfterBetter.length).toBeGreaterThan(countBefore);
    expect(introAfterBetter.some((r) => r.parentIntroId === intro1.id)).toBe(true);

    // 3. Explain more na końcu intro -> dokłada kolejne slajdy kontekstu
    m.explainIntroMore(s.id);
    expect(m.get(s.id)!.introExpanding).toBe(true);
    await waitFor(() => !m.get(s.id)!.introExpanding);
    const introAfterMore = m.get(s.id)!.reels.filter((r) => r.kind === 'intro');
    expect(introAfterMore.length).toBeGreaterThan(introAfterBetter.length);
    expect(introAfterMore.length).toBeLessThanOrEqual(m.get(s.id)!.introMaxSlides ?? 18);
  });

  it('persists custom single & multi-line comments before, during, and after decisions (including undo)', async () => {
    const m = manager();
    const s = await m.create(pr.url, { skipTests: false, intro: false });
    await waitFor(() => m.get(s.id)!.generatingRound === null);

    const sess = m.get(s.id)!;
    const codeReel = sess.reels.find((r) => r.segments.length > 0)!;
    const seg = codeReel.segments[0];
    const firstLine = seg.lines[0];
    const lastLine = seg.lines[seg.lines.length - 1];
    const comment = {
      id: 'c-multi-1',
      file: seg.file,
      line: lastLine.no,
      side: (lastLine.kind === 'del' ? 'L' : 'R') as 'L' | 'R',
      ...(firstLine.no < lastLine.no
        ? { startLine: firstLine.no, startSide: (firstLine.kind === 'del' ? 'L' : 'R') as 'L' | 'R' }
        : {}),
      body: 'Hey @anna-k please double-check this block',
    };

    // 1. Zapis uwagi PRZED decyzją OK/Bad -> trafia do draftComments i od razu do podglądu publikacji
    m.setComments(s.id, codeReel.id, [comment]);
    expect(m.get(s.id)!.draftComments?.[codeReel.id]).toHaveLength(1);
    const prevDraft = buildPreview(m.get(s.id)!, m.filesOf(s.id));
    expect(prevDraft.inline.some((c) => c.body.includes('@anna-k'))).toBe(true);
    if (firstLine.no < lastLine.no) {
      expect(prevDraft.inline[0].startLine).toBe(firstLine.no);
      expect(prevDraft.ghCommand).toContain('"start_line"');
    }

    // 2. Decyzja przenosi uwagi na decision i czyści draftComments
    m.decide(s.id, codeReel.id, { verdict: 'ok', chosenSuggestionIds: [], customComments: [comment] });
    expect(m.get(s.id)!.draftComments?.[codeReel.id]).toBeUndefined();
    expect(m.get(s.id)!.decisions[codeReel.id].customComments).toHaveLength(1);

    // 3. Edycja uwagi na już ocenionej rolce zapisuje się natychmiast w decision
    const updatedComment = { ...comment, body: 'Updated note for @marek-dev' };
    m.setComments(s.id, codeReel.id, [updatedComment]);
    expect(m.get(s.id)!.decisions[codeReel.id].customComments[0].body).toBe('Updated note for @marek-dev');

    // 4. Undo zachowuje uwagi w draftComments zamiast je kasować
    m.undo(s.id, codeReel.id);
    expect(m.get(s.id)!.decisions[codeReel.id]).toBeUndefined();
    expect(m.get(s.id)!.draftComments?.[codeReel.id]?.[0].body).toBe('Updated note for @marek-dev');
  });

  it('stopGenerating cancels in-flight background reel preparation without losing existing reels', async () => {
    let releaseLateBatch!: () => void;
    const lateBatchGate = new Promise<void>((resolve) => {
      releaseLateBatch = resolve;
    });
    const base = new FakeEngine();
    let batchCalls = 0;
    const slowEngine = Object.assign(Object.create(Object.getPrototypeOf(base)), base, {
      async mapPr(ctx: Parameters<FakeEngine['mapPr']>[0]) {
        await lateBatchGate;
        return base.mapPr(ctx);
      },
      async reelsForBatch(
        ctx: Parameters<FakeEngine['reelsForBatch']>[0],
        batch: Parameters<FakeEngine['reelsForBatch']>[1],
        opts: Parameters<FakeEngine['reelsForBatch']>[2],
      ) {
        batchCalls += 1;
        if (batchCalls > 1) await lateBatchGate;
        return base.reelsForBatch(ctx, batch, opts);
      },
    });

    const m = manager(slowEngine);
    const s = await m.create(pr.url, { skipTests: false, intro: false });
    // Poczekaj aż warm start załaduje przynajmniej jedną rolkę, ale sesja nadal generuje resztę
    await waitFor(() => m.get(s.id)!.reels.length > 0);
    expect(m.get(s.id)!.generatingRound).toBe(1);

    const reelsBeforeStop = m.get(s.id)!.reels.length;
    const stopped = m.stopGenerating(s.id);
    expect(stopped.generatingRound).toBeNull();
    expect(stopped.status).toBe('ready');
    expect(stopped.reels.length).toBe(reelsBeforeStop);

    // Zwolnij zablokowane zadania AI — wyniki muszą zostać odrzucone, bez dokładania nowych rolek
    releaseLateBatch();
    await new Promise((r) => setTimeout(r, 60));
    expect(m.get(s.id)!.generatingRound).toBeNull();
    expect(m.get(s.id)!.reels.length).toBe(reelsBeforeStop);
  });
});
