import { describe, expect, it } from 'vitest';
import type { Decision, Reel } from '@dr/shared';
import { changedLineIds, isTestFile, parseDiff } from '../src/diff.js';
import { buildFallbackReels, computeCoverage, uncoveredLineIds } from '../src/coverage.js';

const DIFF = `diff --git a/src/app.ts b/src/app.ts
index 111..222 100644
--- a/src/app.ts
+++ b/src/app.ts
@@ -1,4 +1,5 @@ function main
 const a = 1;
-const b = 2;
+const b = 3;
+const c = 4;
 export {};
diff --git a/src/new.ts b/src/new.ts
new file mode 100644
--- /dev/null
+++ b/src/new.ts
@@ -0,0 +1,2 @@
+export const x = 1;
+export const y = 2;
diff --git a/src/old.ts b/src/old.ts
deleted file mode 100644
--- a/src/old.ts
+++ /dev/null
@@ -1,2 +0,0 @@
-gone1
-gone2
diff --git a/src/before.ts b/src/after.ts
similarity index 100%
rename from src/before.ts
rename to src/after.ts
diff --git a/logo.png b/logo.png
Binary files a/logo.png and b/logo.png differ
diff --git a/src/app.test.ts b/src/app.test.ts
--- a/src/app.test.ts
+++ b/src/app.test.ts
@@ -1,1 +1,2 @@
 it('x');
+it('y');
`;

describe('parseDiff', () => {
  const files = parseDiff(DIFF);

  it('parses all files with status', () => {
    expect(files.map((f) => [f.file, f.status])).toEqual([
      ['src/app.ts', 'modified'],
      ['src/new.ts', 'added'],
      ['src/old.ts', 'deleted'],
      ['src/after.ts', 'renamed'],
      ['logo.png', 'modified'],
      ['src/app.test.ts', 'modified'],
    ]);
    expect(files[3].oldFile).toBe('src/before.ts');
    expect(files[4].binary).toBe(true);
  });

  it('numbers lines on both sides', () => {
    const lines = files[0].hunks[0].lines;
    expect(lines.map((l) => [l.kind, l.side, l.no])).toEqual([
      ['ctx', 'R', 1],
      ['del', 'L', 2],
      ['add', 'R', 2],
      ['add', 'R', 3],
      ['ctx', 'R', 4],
    ]);
    expect(lines[1].id).toBe('src/app.ts:L:2');
  });

  it('handles deleted files', () => {
    const del = files[2].hunks[0].lines;
    expect(del.every((l) => l.kind === 'del' && l.side === 'L')).toBe(true);
  });

  it('marks test files', () => {
    expect(files[5].isTest).toBe(true);
    expect(isTestFile('pkg/__tests__/a.ts')).toBe(true);
    expect(isTestFile('src/app.ts')).toBe(false);
  });
});

describe('changedLineIds / coverage', () => {
  const files = parseDiff(DIFF);

  it('counts add+del only, skipping binary, optionally tests', () => {
    expect(changedLineIds(files, { skipTests: false }).size).toBe(3 + 2 + 2 + 1);
    expect(changedLineIds(files, { skipTests: true }).size).toBe(3 + 2 + 2);
  });

  it('overlapping reels do not double count', () => {
    const ids = [...changedLineIds(files, { skipTests: true })];
    const mk = (id: string, cov: string[]): Reel => ({
      id, round: 1, kind: 'hunk', title: id, intro: { what: '' }, segments: [], suggestions: [], coversLineIds: cov,
    });
    const reels = [mk('a', ids.slice(0, 4)), mk('b', ids.slice(2, 5))];
    const decisions: Record<string, Decision> = {
      a: { reelId: 'a', verdict: 'ok', chosenSuggestionIds: [], customComments: [], decidedAt: '' },
    };
    const cov = computeCoverage(files, reels, decisions, { skipTests: true });
    expect(cov.totalLines).toBe(7);
    expect(cov.coveredLines).toBe(5);
    expect(cov.reviewedLines).toBe(4);
  });

  it('fallback reels cover everything the AI missed', () => {
    const missing = uncoveredLineIds(files, [], { skipTests: true });
    const fb = buildFallbackReels(files, missing, 1, 0);
    const cov = computeCoverage(files, fb, {}, { skipTests: true });
    expect(cov.generated).toBe(1);
    expect(fb.every((r) => r.fallback)).toBe(true);
  });

  it('ignores cover ids that are not changed lines', () => {
    const r: Reel = {
      id: 'x', round: 1, kind: 'hunk', title: '', intro: { what: '' }, segments: [], suggestions: [],
      coversLineIds: ['src/app.ts:R:1', 'nope:R:9'],
    };
    expect(computeCoverage(files, [r], {}, { skipTests: true }).coveredLines).toBe(0);
  });
});

describe('one-screen budget', () => {
  it('trimContext keeps changes plus a little context', async () => {
    const { trimContext } = await import('../src/diff.js');
    const mk = (kind: 'add' | 'del' | 'ctx') => ({ kind });
    const lines = [mk('ctx'), mk('ctx'), mk('ctx'), mk('add'), mk('ctx'), mk('ctx'), mk('ctx')];
    expect(trimContext(lines, 1).map((l) => l.kind)).toEqual(['ctx', 'add', 'ctx']);
  });

  it('a reel never exceeds the line budget and uncovered lines fall to fallback reels', async () => {
    const { buildReels, MAX_REEL_LINES } = await import('../src/reels.js');
    const body = Array.from({ length: 60 }, (_, i) => `+line${i}`).join('\n');
    const files = parseDiff(`diff --git a/big.ts b/big.ts\nnew file mode 100644\n--- /dev/null\n+++ b/big.ts\n@@ -0,0 +1,60 @@\n${body}\n`);
    const raw = [{
      kind: 'hunk' as const, title: 't', intro: { what: 'a', why: 'b', watch: 'c' },
      refs: [{ file: 'big.ts', side: 'R' as const, start: 1, end: 60 }], suggestions: [],
    }];
    const reels = buildReels(raw, files, undefined, 1, 0);
    expect(reels[0].segments[0].lines.length).toBeLessThanOrEqual(MAX_REEL_LINES);
    const missing = uncoveredLineIds(files, reels, { skipTests: false });
    expect(missing.size).toBe(60 - reels[0].coversLineIds.length);
    const fb = buildFallbackReels(files, missing, 1, 0);
    expect(computeCoverage(files, [...reels, ...fb], {}, { skipTests: false }).generated).toBe(1);
    expect(fb.every((r) => r.segments[0].lines.length <= 14)).toBe(true);
  });
});

describe('layout validation', () => {
  const refToSeg = new Map([[0, 0], [1, 1]]);
  const blk = (o: object) => ({ id: 'x', type: 'note' as const, col: 1, row: 1, w: 4, h: 2, ...o });
  const good = {
    blocks: [
      blk({ id: 'intro', type: 'intro', col: 1, row: 1, w: 12, h: 2 }),
      blk({ id: 'a', type: 'code', ref: 0, col: 1, row: 3, w: 6, h: 4 }),
      blk({ id: 'b', type: 'code', ref: 1, col: 7, row: 3, w: 6, h: 4 }),
      blk({ id: 'n', type: 'note', title: 'Contract', body: 'Caller expects a list.', col: 1, row: 7, w: 4, h: 2 }),
      blk({ id: 's', type: 'suggestions', col: 5, row: 7, w: 8, h: 2 }),
    ],
    links: [
      { from: { block: 'a', line: 12 }, to: { block: 'b', line: 3 }, kind: 'calls' as const, label: 'calls' },
      { from: { block: 'a' }, to: { block: 'ghost' }, kind: 'data' as const },
    ],
  };

  it('accepts a valid AI layout and drops links to unknown blocks', async () => {
    const { normalizeLayout } = await import('../src/layout.js');
    const out = normalizeLayout(good, refToSeg, 2, true);
    expect(out.blocks.map((b) => b.id)).toEqual(['intro', 'a', 'b', 'n', 's']);
    expect(out.blocks[1].seg).toBe(0);
    expect(out.links).toHaveLength(1);
    expect(out.links[0].kind).toBe('calls');
  });

  it('falls back to the default layout on overlap, out-of-grid, missing intro or a segment shown twice', async () => {
    const { normalizeLayout } = await import('../src/layout.js');
    const { defaultLayout } = await import('@dr/shared');
    const def = defaultLayout(2, true);
    const overlap = { ...good, blocks: [...good.blocks.slice(0, 4), blk({ id: 's', type: 'suggestions', col: 3, row: 7, w: 8, h: 2 })] };
    const outside = { ...good, blocks: [...good.blocks.slice(0, 4), blk({ id: 's', type: 'suggestions', col: 9, row: 7, w: 8, h: 2 })] };
    const noIntro = { ...good, blocks: good.blocks.slice(1) };
    const twice = { ...good, blocks: good.blocks.map((b) => (b.id === 'b' ? { ...b, ref: 0 } : b)) };
    for (const bad of [overlap, outside, noIntro, twice]) expect(normalizeLayout(bad, refToSeg, 2, true)).toEqual(def);
    expect(normalizeLayout(undefined, refToSeg, 2, true)).toEqual(def);
  });

  it('default layout has no overlaps and shows every segment once', async () => {
    const { defaultLayout, GRID } = await import('@dr/shared');
    for (const n of [0, 1, 2, 3]) {
      const occ = new Set<string>();
      const l = defaultLayout(n, true);
      for (const b of l.blocks) for (let r = b.row; r < b.row + b.h; r++) for (let c = b.col; c < b.col + b.w; c++) {
        expect(occ.has(`${r}:${c}`)).toBe(false);
        occ.add(`${r}:${c}`);
        expect(r <= GRID.rows && c <= GRID.cols).toBe(true);
      }
      expect(l.blocks.filter((b) => b.type === 'code').length).toBe(n);
    }
  });
});

describe('related fragments guard', () => {
  const two = (a: string, b: string) =>
    parseDiff(
      `diff --git a/src/a.py b/src/a.py\n--- a/src/a.py\n+++ b/src/a.py\n@@ -1,1 +1,2 @@\n ctx\n+${a}\n` +
        `diff --git a/lib/b.py b/lib/b.py\n--- a/lib/b.py\n+++ b/lib/b.py\n@@ -1,1 +1,2 @@\n ctx\n+${b}\n`,
    );
  const raw = (layout?: object) => [{
    kind: 'hunk' as const, title: 't', intro: { what: 'a' }, suggestions: [],
    refs: [{ file: 'src/a.py', side: 'R' as const, start: 2, end: 2 }, { file: 'lib/b.py', side: 'R' as const, start: 2, end: 2 }],
    ...(layout ? { layout } : {}),
  }];

  it('drops an unrelated fragment so its lines get their own reel', async () => {
    const { buildReels } = await import('../src/reels.js');
    const files = two('alpha_value = compute_alpha()', 'zebra_count = 3');
    const [reel] = buildReels(raw() as never, files, undefined, 1, 0);
    expect(reel.segments.map((s) => s.file)).toEqual(['src/a.py']);
    expect(uncoveredLineIds(files, [reel], { skipTests: false })).toEqual(new Set(['lib/b.py:R:2']));
  });

  it('keeps fragments that share an identifier', async () => {
    const { buildReels } = await import('../src/reels.js');
    const files = two('def compute_total(items):', 'grand = compute_total(cart)');
    const [reel] = buildReels(raw() as never, files, undefined, 1, 0);
    expect(reel.segments.map((s) => s.file)).toEqual(['src/a.py', 'lib/b.py']);
  });
});

describe('PR at a glance', () => {
  it('is an instant story slide with facts, and flags a thin description', async () => {
    const { glanceReel } = await import('../src/glance.js');
    const files = parseDiff(DIFF);
    const pr = { owner: 'o', repo: 'r', number: 1, title: 'Fix things', body: '', baseRef: 'main', headSha: 'x', url: 'u' };
    const r = glanceReel(pr, files, 'g1');
    expect(r.kind).toBe('intro');
    expect(r.coversLineIds).toEqual([]);
    expect(r.story?.headline).toBe('Fix things');
    expect(r.story?.facts).toContain('⚠️ thin description');
  });

  it('lead sentences skip a heading that repeats the title', async () => {
    const { leadSentences } = await import('../src/glance.js');
    const title = 'FOCT-1: Set status when the case closes';
    const body = `# ${title}\n\nBuilds on #2, merged. Second sentence here. Third one.\n\n## Testing\n- unit`;
    expect(leadSentences(body, title)).toBe('Builds on #2, merged. Second sentence here.');
  });
});

describe('intro slides', () => {
  it('keeps a style that has its data and falls back to statement when it does not', async () => {
    const { normalizeSlide } = await import('../src/intro.js');
    const flow = normalizeSlide({ style: 'flow', emoji: '🔀', headline: 'h', body: 'b', steps: [{ label: 'a' }, { label: 'b' }] });
    expect(flow.style).toBe('flow');
    expect(flow.steps).toHaveLength(2);
    expect(normalizeSlide({ style: 'flow', emoji: '🔀', headline: 'h', body: 'b', steps: [{ label: 'only' }] }).style).toBe('statement');
    expect(normalizeSlide({ style: 'compare', emoji: '⚖️', headline: 'h', body: 'b', before: 'x' }).style).toBe('statement');
    const list = normalizeSlide({ style: 'list', emoji: '🧩', headline: 'h', body: '', points: ['one', 'two', 'three', 'four', 'five', 'six'] });
    expect(list.points).toHaveLength(5);
    expect(list.body).toContain('one');
  });
});
