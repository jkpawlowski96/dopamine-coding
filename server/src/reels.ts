import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import type { FileDiff, LineId, Reel, Segment } from '@dr/shared';
import type { RawReel, RawRef } from './engine/schemas.js';
import { trimContext } from './diff.js';
import { normalizeLayout } from './layout.js';

/** Cała rolka musi się mieścić na jednym ekranie: łączny budżet linii kodu. */
export const MAX_REEL_LINES = 14;
const MAX_REFS = 3;
const MAX_SUGGESTIONS = 3;

interface Resolved {
  segment: Segment;
  covers: LineId[];
}

/** Zamienia referencję AI na prawdziwy kod: z diffu (zmienione) albo z checkoutu (niezmienione). */
export function resolveRef(files: FileDiff[], ref: RawRef, worktree: string | undefined, maxLines = MAX_REEL_LINES): Resolved | null {
  const start = Math.min(ref.start, ref.end);
  const end = Math.max(ref.start, ref.end);
  const fd = files.find((f) => f.file === ref.file);

  if (fd && !fd.binary) {
    const flat = fd.hunks.flatMap((h) => h.lines);
    const hit: number[] = [];
    flat.forEach((l, i) => {
      if (ref.side === 'R' && l.kind !== 'del' && l.no >= start && l.no <= end) hit.push(i);
      if (ref.side === 'L' && l.kind === 'del' && l.no >= start && l.no <= end) hit.push(i);
    });
    if (hit.length) {
      // zakres indeksów włącznie z liniami usuniętymi wewnątrz
      const slice = trimContext(flat.slice(hit[0], hit[hit.length - 1] + 1), 1).slice(0, maxLines);
      const covers = slice.filter((l) => l.kind !== 'ctx').map((l) => l.id);
      const rLines = slice.filter((l) => l.side === 'R');
      const lLines = slice.filter((l) => l.side === 'L');
      return {
        covers,
        segment: {
          file: fd.file,
          side: rLines.length ? 'R' : 'L',
          startLine: (rLines[0] ?? lLines[0]).no,
          endLine: (rLines[rLines.length - 1] ?? lLines[lLines.length - 1]).no,
          changed: covers.length > 0,
          label: ref.label,
          lines: slice.map((l) => ({ no: l.no, kind: l.kind, text: l.text })),
        },
      };
    }
  }

  // niezmieniony kod z checkoutu PR
  if (!worktree) return null;
  const abs = path.resolve(worktree, ref.file);
  if (!abs.startsWith(path.resolve(worktree) + path.sep) || !existsSync(abs)) return null; // path traversal / brak pliku
  let text: string;
  try {
    text = readFileSync(abs, 'utf8');
  } catch {
    return null;
  }
  const all = text.split('\n');
  const s = Math.max(1, start);
  const e = Math.min(all.length, end, s + maxLines - 1);
  if (e < s) return null;
  return {
    covers: [],
    segment: {
      file: ref.file,
      side: 'R',
      startLine: s,
      endLine: e,
      changed: false,
      label: ref.label,
      lines: all.slice(s - 1, e).map((t, i) => ({ no: s + i, kind: 'ctx' as const, text: t })),
    },
  };
}

const STOP = new Set(
  'self this that return import from const function def class true false none null undefined async await print string number boolean list dict type value values result data args kwargs else elif while break continue with pass raise except finally lambda yield export default public private static void final super init __init__ typeof interface extends implements package object assert expect optional str int float bool any some when then case match'.split(' '),
);

/** Identyfikatory fragmentu (nazwy funkcji/klas/pól, min. 4 znaki) + nazwa pliku bez rozszerzenia. */
function identifiers(seg: Segment): Set<string> {
  const ids = new Set<string>();
  for (const l of seg.lines) for (const m of l.text.matchAll(/[A-Za-z_][A-Za-z0-9_]{3,}/g)) if (!STOP.has(m[0].toLowerCase())) ids.add(m[0]);
  const stem = path.posix.basename(seg.file).replace(/\.[^.]+$/, '');
  if (stem.length >= 4) ids.add(stem);
  return ids;
}

const NEAR_LINES = 40;

/** Dwa fragmenty są powiązane: ten sam plik i blisko siebie, albo wspólny identyfikator. */
function related(a: Segment, b: Segment, ia: Set<string>, ib: Set<string>): boolean {
  if (a.file === b.file && Math.min(Math.abs(a.startLine - b.endLine), Math.abs(b.startLine - a.endLine)) <= NEAR_LINES) return true;
  for (const id of ia) if (ib.has(id)) return true;
  return false;
}

/**
 * Strażnik: jedna rolka nie może sklejać niezależnego kodu. Zostaje spójna grupa powiązana z pierwszym
 * fragmentem; resztę odrzucamy — jej linie wracają jako luki i dostają własne rolki (łatanie luk / awaryjne).
 */
export function relatedSubset(segments: Segment[]): number[] {
  if (segments.length <= 1) return segments.map((_, i) => i);
  const ids = segments.map(identifiers);
  const keep = new Set([0]);
  const queue = [0];
  while (queue.length) {
    const i = queue.shift()!;
    segments.forEach((s, j) => {
      if (!keep.has(j) && related(segments[i], s, ids[i], ids[j])) {
        keep.add(j);
        queue.push(j);
      }
    });
  }
  return [...keep].sort((a, b) => a - b);
}

export function buildReels(
  raws: RawReel[],
  files: FileDiff[],
  worktree: string | undefined,
  round: number,
  startIndex: number,
): Reel[] {
  const out: Reel[] = [];
  let n = startIndex;
  for (const raw of raws) {
    const refs = raw.refs.slice(0, MAX_REFS);
    const perRef = Math.max(4, Math.floor(MAX_REEL_LINES / Math.max(1, refs.length)));
    const resolved: { refIdx: number; r: Resolved }[] = [];
    for (const [refIdx, ref] of refs.entries()) {
      const r = resolveRef(files, ref, worktree, perRef);
      if (r) resolved.push({ refIdx, r });
    }
    const keep = relatedSubset(resolved.map((x) => x.r.segment));
    const dropped = keep.length < resolved.length;
    const segments: Segment[] = [];
    const covers = new Set<LineId>();
    const refToSeg = new Map<number, number>();
    for (const k of keep) {
      const { refIdx, r } = resolved[k];
      refToSeg.set(refIdx, segments.length);
      segments.push(r.segment);
      r.covers.forEach((id) => covers.add(id));
    }
    // rolka kod-owa bez żadnego rozwiązanego fragmentu nie ma sensu; "decision" może być bez kodu
    if (!segments.length && raw.kind !== 'decision' && raw.kind !== 'intro') continue;
    const id = `r${round}-${n++}`;
    const suggestions = raw.suggestions.slice(0, MAX_SUGGESTIONS).map((s, i) => ({ id: `${id}-s${i}`, ...s }));
    out.push({
      id,
      round,
      kind: raw.kind,
      title: raw.title,
      intro: raw.intro,
      segments,
      suggestions,
      // po odrzuceniu fragmentu układ AI miałby dziury — wtedy układ domyślny
      layout: normalizeLayout(dropped ? undefined : raw.layout, refToSeg, segments.length, suggestions.length > 0),
      coversLineIds: [...covers],
    });
  }
  return out;
}
