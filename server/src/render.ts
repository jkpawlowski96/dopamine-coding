import type { FileDiff, Hunk } from '@dr/shared';

/** Fragment diffu przekazywany AI w jednym wywołaniu (cały plik albo grupa hunków dużego pliku). */
export interface Piece {
  file: FileDiff;
  hunks: Hunk[];
}

export function renderHunk(h: Hunk): string {
  const rows = h.lines.map((l) => {
    const mark = l.kind === 'add' ? '+' : l.kind === 'del' ? '-' : ' ';
    return `${l.side}${l.no}${mark} ${l.text}`;
  });
  return `${h.header}\n${rows.join('\n')}`;
}

export function renderPiece(p: Piece): string {
  const st = p.file.status === 'renamed' ? `renamed from ${p.file.oldFile}` : p.file.status;
  return `### FILE ${p.file.file} (${st})\n${p.hunks.map(renderHunk).join('\n')}`;
}

/** Paczka tylko z hunków, które zawierają którąś ze wskazanych linii (łatanie luk po pierwszym przejściu AI). */
export function piecesFor(files: FileDiff[], lineIds: Set<string>): Piece[] {
  const out: Piece[] = [];
  for (const f of files) {
    const hunks = f.hunks.filter((h) => h.lines.some((l) => lineIds.has(l.id)));
    if (hunks.length) out.push({ file: f, hunks });
  }
  return out;
}
