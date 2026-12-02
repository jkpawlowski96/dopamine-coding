import type { LayoutBlock, ReelLayout } from './types';

/** Siatka, na której AI układa komponenty rolki. Rolka zawsze mieści się w jednym ekranie. */
export const GRID = { cols: 12, rows: 8 } as const;

/** Układ domyślny „kod obok kontekstu": kod po lewej (8 kol.), intro i sugestie po prawej (4 kol.). */
export function defaultLayout(segCount: number, hasSuggestions: boolean): ReelLayout {
  const blocks: LayoutBlock[] = [];
  if (segCount > 0) {
    const codeW = 8;
    const h = Math.floor(GRID.rows / segCount);
    for (let i = 0; i < segCount; i++) {
      blocks.push({ id: `code${i}`, type: 'code', seg: i, col: 1, row: 1 + i * h, w: codeW, h: i === segCount - 1 ? GRID.rows - h * (segCount - 1) : h });
    }
    blocks.push({ id: 'intro', type: 'intro', col: codeW + 1, row: 1, w: GRID.cols - codeW, h: hasSuggestions ? 3 : 4 });
    if (hasSuggestions) blocks.push({ id: 'suggestions', type: 'suggestions', col: codeW + 1, row: 4, w: GRID.cols - codeW, h: 5 });
  } else {
    blocks.push({ id: 'intro', type: 'intro', col: 1, row: 1, w: GRID.cols, h: hasSuggestions ? 4 : 8 });
    if (hasSuggestions) blocks.push({ id: 'suggestions', type: 'suggestions', col: 1, row: 5, w: GRID.cols, h: 4 });
  }
  return { blocks, links: [] };
}
