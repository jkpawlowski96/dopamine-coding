// Smoke test prawdziwego silnika (claude -p / agy -p) na jednym PR, bez UI i bez zapisu do bazy aplikacji.
// Użycie: DC_DATA_DIR=... npx tsx scripts/smoke-real.ts <pr-url> [model] [mode] [provider]
import { defaultLayout, type AiProvider } from '@dr/shared';
import { AgyCliEngine } from '../src/engine/agyEngine.js';
import { ClaudeCliEngine } from '../src/engine/claudeEngine.js';
import { SessionManager } from '../src/sessions.js';
import { Store } from '../src/store.js';

const [url, model, mode, rawProvider] = process.argv.slice(2);
if (!url) throw new Error('usage: smoke-real.ts <pr-url> [model] [mode] [claude|agy]');

const provider: AiProvider = rawProvider === 'agy' || (process.env.DC_ENGINE ?? process.env.DR_ENGINE) === 'agy' ? 'agy' : 'claude';
const engine = provider === 'agy' ? new AgyCliEngine() : new ClaudeCliEngine();
const m = new SessionManager(new Store(':memory:'), engine);
const t0 = Date.now();
const s = await m.create(url, { skipTests: true, provider, model, intro: true });
let firstIntro = 0;
let firstCode = 0;
let firstAny = 0;
if (mode === 'faster') setTimeout(() => m.faster(s.id), 2000);
await new Promise<void>((resolve) => {
  const check = () => {
    const cur = m.get(s.id)!;
    const t = (Date.now() - t0) / 1000;
    if (!firstAny && cur.reels.length) firstAny = t;
    if (!firstIntro && cur.reels.some((r) => r.kind === 'intro' && !r.title.includes('at a glance'))) firstIntro = t;
    if (!firstCode && cur.reels.some((r) => r.kind !== 'intro' && !r.fallback)) firstCode = t;
    if (cur.generatingRound === null || cur.status === 'error') resolve();
    else setTimeout(check, 1000);
  };
  check();
});

const out = m.get(s.id)!;
console.log(`status=${out.status} detail=${out.statusDetail ?? '-'} time=${((Date.now() - t0) / 1000).toFixed(0)}s cost=$${engine.totalCostUsd.toFixed(3)}`);
console.log(`first reel after ${firstAny.toFixed(0)}s, first AI intro after ${firstIntro.toFixed(0)}s, first code reel after ${firstCode.toFixed(0)}s, fast=${!!m.get(s.id)!.fast}`);
console.log(`prMap=${out.prMap ? 'yes' : 'no'} reels=${out.reels.length} coverage=${Math.round(out.coverage.generated * 100)}% (${out.coverage.coveredLines}/${out.coverage.totalLines})`);
for (const r of out.reels) {
  const def = JSON.stringify(defaultLayout(r.segments.length, r.suggestions.length > 0));
  const aiLayout = r.layout && JSON.stringify(r.layout) !== def;
  const lines = r.segments.reduce((n, sg) => n + sg.lines.length, 0);
  console.log(
    `- [${r.kind}${r.fallback ? '/fallback' : ''}] ${r.title}\n    what: ${r.intro.what}\n    why: ${r.intro.why ?? '-'}\n    check: ${r.intro.watch ?? '-'}\n` +
      `    segments=${r.segments.length} codeLines=${lines} suggestions=${r.suggestions.length} layout=${aiLayout ? 'AI' : 'default'} ` +
      `blocks=${r.layout?.blocks.map((b) => b.type).join(',')} links=${r.layout?.links.map((l) => `${l.kind}${l.label ? `(${l.label})` : ''}`).join(',') || '-'}`,
  );
}
process.exit(0);
