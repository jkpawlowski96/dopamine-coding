// Pomiar czasu wywołania rolek intro (szybki model) — gdzie ucieka czas.
import { parseDiff } from '../src/diff.js';
import { ClaudeCliEngine } from '../src/engine/claudeEngine.js';
import { fetchDiff, fetchPrInfo } from '../src/github.js';

const url = process.argv[2];
let t = Date.now();
const lap = (label: string) => {
  console.log(`${label}: ${((Date.now() - t) / 1000).toFixed(1)}s`);
  t = Date.now();
};
const pr = await fetchPrInfo(url);
lap('gh pr view');
const files = parseDiff(await fetchDiff(pr));
lap('gh pr diff');
const engine = new ClaudeCliEngine();
const reels = await engine.introReels({ pr, files });
lap(`introReels (${reels.length} reels, $${engine.totalCostUsd.toFixed(4)})`);
