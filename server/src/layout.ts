import { GRID, defaultLayout, type LayoutBlock, type LayoutLink, type ReelLayout } from '@dr/shared';
import type { RawLayout } from './engine/schemas.js';

const clip = (s: string | undefined, n: number) => (s && s.length > n ? s.slice(0, n - 1) + '…' : s);

/**
 * Waliduje układ zaproponowany przez AI. Każda wątpliwość (nakładanie, wyjście poza siatkę,
 * brak intro, segment pokazany 0 albo 2 razy) = układ domyślny. Nic nie może zniknąć z ekranu.
 */
export function normalizeLayout(
  raw: RawLayout | undefined,
  refToSeg: Map<number, number>,
  segCount: number,
  hasSuggestions: boolean,
): ReelLayout {
  const fallback = defaultLayout(segCount, hasSuggestions);
  if (!raw) return fallback;

  const blocks: LayoutBlock[] = [];
  const ids = new Set<string>();
  const occupied = new Set<string>();
  const shown = new Set<number>();
  let intro = 0;
  let sugg = 0;
  let notes = 0;

  for (const b of raw.blocks) {
    if (ids.has(b.id)) return fallback;
    const inGrid =
      b.col >= 1 && b.row >= 1 && b.w >= 1 && b.h >= 1 && b.col + b.w - 1 <= GRID.cols && b.row + b.h - 1 <= GRID.rows;
    if (!inGrid) return fallback;

    const out: LayoutBlock = { id: b.id, type: b.type, col: b.col, row: b.row, w: b.w, h: b.h };
    if (b.type === 'code') {
      const seg = b.ref === undefined ? undefined : refToSeg.get(b.ref);
      if (seg === undefined) continue; // ref nierozwiązany (np. zły plik) — pomijamy blok
      if (shown.has(seg)) return fallback;
      shown.add(seg);
      out.seg = seg;
    } else if (b.type === 'intro') {
      if (++intro > 1) return fallback;
    } else if (b.type === 'suggestions') {
      if (!hasSuggestions) continue;
      if (++sugg > 1) return fallback;
    } else {
      if (++notes > 3) return fallback;
      out.body = clip(b.body?.trim(), 160);
      if (!out.body) continue;
      out.title = clip(b.title?.trim(), 36);
      out.tone = b.tone ?? 'info';
    }

    for (let r = b.row; r < b.row + b.h; r++) {
      for (let c = b.col; c < b.col + b.w; c++) {
        const key = `${r}:${c}`;
        if (occupied.has(key)) return fallback;
        occupied.add(key);
      }
    }
    ids.add(b.id);
    blocks.push(out);
  }

  if (intro !== 1 || shown.size !== segCount || (hasSuggestions && sugg !== 1)) return fallback;

  const byId = new Map(blocks.map((b) => [b.id, b]));
  const ep = (e: { block: string; line?: number; side?: 'L' | 'R' }) => ({
    block: e.block,
    line: byId.get(e.block)?.type === 'code' ? e.line : undefined,
    side: e.side,
  });
  const links: LayoutLink[] = raw.links
    .filter((l) => byId.has(l.from.block) && byId.has(l.to.block) && l.from.block !== l.to.block)
    .slice(0, 6)
    .map((l) => ({ from: ep(l.from), to: ep(l.to), kind: l.kind, label: clip(l.label?.trim(), 24) }));

  return { blocks, links };
}
