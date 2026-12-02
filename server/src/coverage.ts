import type { Coverage, Decision, FileDiff, LineId, Reel, Segment } from '@dr/shared';
import { changedLineIds, trimContext } from './diff.js';

export function computeCoverage(
  files: FileDiff[],
  reels: Reel[],
  decisions: Record<string, Decision>,
  opts: { skipTests: boolean },
): Coverage {
  const changed = changedLineIds(files, opts);
  const covered = new Set<LineId>();
  const reviewed = new Set<LineId>();
  for (const r of reels) {
    for (const id of r.coversLineIds) {
      if (!changed.has(id)) continue;
      covered.add(id);
      if (decisions[r.id]) reviewed.add(id);
    }
  }
  const total = changed.size;
  return {
    totalLines: total,
    coveredLines: covered.size,
    reviewedLines: reviewed.size,
    generated: total === 0 ? 1 : covered.size / total,
    reviewed: total === 0 ? 1 : reviewed.size / total,
  };
}

export function uncoveredLineIds(files: FileDiff[], reels: Reel[], opts: { skipTests: boolean }): Set<LineId> {
  const missing = changedLineIds(files, opts);
  for (const r of reels) for (const id of r.coversLineIds) missing.delete(id);
  return missing;
}

const FALLBACK_MAX_CHANGED = 10;

/**
 * Deterministyczne rolki dla linii, których AI nie pokryło. Gwarantują, że nic nie wypadnie z review.
 * Dzielą po hunkach i po FALLBACK_MAX_CHANGED zmienionych liniach, żeby karta była czytelna.
 */
export function buildFallbackReels(
  files: FileDiff[],
  missing: Set<LineId>,
  round: number,
  startIndex: number,
): Reel[] {
  const reels: Reel[] = [];
  let n = startIndex;
  for (const f of files) {
    for (const h of f.hunks) {
      let chunk: typeof h.lines = [];
      let changedInChunk = 0;
      const flush = () => {
        if (!chunk.some((l) => missing.has(l.id))) {
          chunk = [];
          changedInChunk = 0;
          return;
        }
        const covers = chunk.filter((l) => missing.has(l.id)).map((l) => l.id);
        const rLines = chunk.filter((l) => l.side === 'R');
        const lLines = chunk.filter((l) => l.side === 'L');
        const seg: Segment = {
          file: f.file,
          side: rLines.length ? 'R' : 'L',
          startLine: (rLines[0] ?? lLines[0]).no,
          endLine: (rLines[rLines.length - 1] ?? lLines[lLines.length - 1]).no,
          changed: true,
          lines: trimContext(chunk).map((l) => ({ no: l.no, kind: l.kind, text: l.text })),
        };
        reels.push({
          id: `r${round}-fb${n++}`,
          round,
          kind: 'hunk',
          title: `${f.file} (no AI description)`,
          intro: { what: 'Not covered by any AI reel, shown raw so nothing is left out of the review.' },
          segments: [seg],
          suggestions: [],
          coversLineIds: covers,
          fallback: true,
        });
        chunk = [];
        changedInChunk = 0;
      };
      for (const l of h.lines) {
        chunk.push(l);
        if (l.kind !== 'ctx') changedInChunk++;
        if (changedInChunk >= FALLBACK_MAX_CHANGED) flush();
      }
      flush();
    }
  }
  return reels;
}
