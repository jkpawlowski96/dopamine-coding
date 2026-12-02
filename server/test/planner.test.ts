import { describe, expect, it } from 'vitest';
import { parseDiff } from '../src/diff.js';
import { IDEAL_BATCH, MAX_BATCH, pickWarmStart, planBatches } from '../src/planner.js';
import type { Piece } from '../src/render.js';

/** Plik z `hunks` hunkami po `lines` dodanych linii. */
function fileDiff(name: string, hunks: number, lines: number): string {
  let out = `diff --git a/${name} b/${name}\n--- a/${name}\n+++ b/${name}\n`;
  for (let h = 0; h < hunks; h++) {
    const start = 1 + h * 1000;
    out += `@@ -${start},1 +${start},${lines + 1} @@\n ctx\n`;
    for (let i = 0; i < lines; i++) out += `+line_${h}_${i}\n`;
  }
  return out;
}
const size = (b: Piece[]) => b.reduce((n, p) => n + p.hunks.reduce((m, h) => m + h.lines.filter((l) => l.kind !== 'ctx').length, 0), 0);
const hunkIds = (bs: Piece[][]) => bs.flatMap((b) => b.flatMap((p) => p.hunks.map((h) => h.id)));

describe('planner', () => {
  it('small PR = one warm batch, nothing left to plan', () => {
    const files = parseDiff(fileDiff('src/a.ts', 2, 40) + fileDiff('src/b.ts', 1, 30));
    const warm = pickWarmStart(files, { skipTests: false })!;
    expect(size(warm.batch)).toBe(110);
    expect(planBatches(files, { skipTests: false, exclude: warm.hunkIds })).toEqual([]);
  });

  it('big PR: small warm batch first, the rest balanced and every hunk planned exactly once', () => {
    const diff = ['api', 'core', 'db', 'ui'].map((d) => fileDiff(`src/${d}/x.ts`, 6, 50)).join('');
    const files = parseDiff(diff); // 4 × 300 = 1200 linii
    const warm = pickWarmStart(files, { skipTests: false })!;
    expect(size(warm.batch)).toBeLessThanOrEqual(120);
    const rest = planBatches(files, { skipTests: false, exclude: warm.hunkIds });
    const all = [...hunkIds([warm.batch]), ...hunkIds(rest)];
    expect(new Set(all).size).toBe(all.length);
    expect(all.length).toBe(24);
    for (const b of rest) expect(size(b)).toBeLessThanOrEqual(MAX_BATCH);
    expect(rest.length).toBe(Math.ceil((1200 - size(warm.batch)) / IDEAL_BATCH));
  });

  it('keeps files of one PR-map module together when they fit', () => {
    const diff = fileDiff('src/a/model.ts', 1, 60) + fileDiff('src/z/view.ts', 1, 60) + fileDiff('src/m/other.ts', 1, 280) + fileDiff('src/n/more.ts', 1, 250);
    const files = parseDiff(diff);
    const rest = planBatches(files, { skipTests: false, modules: [['src/a/model.ts', 'src/z/view.ts']] });
    const withModel = rest.find((b) => b.some((p) => p.file.file === 'src/a/model.ts'))!;
    expect(withModel.some((p) => p.file.file === 'src/z/view.ts')).toBe(true);
  });

  it('skips test files when asked', () => {
    const files = parseDiff(fileDiff('src/a.ts', 1, 20) + fileDiff('src/a.test.ts', 1, 20));
    const warm = pickWarmStart(files, { skipTests: true })!;
    expect(warm.batch.map((p) => p.file.file)).toEqual(['src/a.ts']);
  });
});
