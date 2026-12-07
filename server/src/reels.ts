import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import {
  defaultLayout,
  type FileDiff,
  type LayoutBlock,
  type LayoutLink,
  type LineId,
  type Reel,
  type ReelLayout,
  type ReelStyle,
  type ReelWidget,
  type Segment,
} from '@dr/shared';
import type { RawLightLink, RawLightNote, RawReel, RawReelWidget, RawRef } from './engine/schemas.js';
import { trimContext } from './diff.js';
import { normalizeLayout } from './layout.js';

/** Cała rolka musi się mieścić na jednym ekranie: łączny budżet linii kodu. */
export const MAX_REEL_LINES = 14;
const MAX_REFS = 3;
const MAX_SUGGESTIONS = 3;

const clip = (s: string | undefined, n: number) => (s && s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s ?? '');

/**
 * Normalizuje wybrany przez AI styl rolki (1 z 10) i dane jej dedykowanego komponentu (`widget`).
 * Jeśli AI podało styl bez jego wymaganych danych (np. `before_after` bez `before`/`after`),
 * styl spada bezpiecznie do `'spotlight'`, żeby karta nigdy nie pokazała pustego widgetu.
 */
export function normalizeReelStyleAndWidget(
  rawStyle: ReelStyle | undefined,
  rawWidget: RawReelWidget | undefined,
): { style: ReelStyle; widget?: ReelWidget } {
  const style: ReelStyle = rawStyle ?? 'spotlight';
  if (style === 'spotlight' || !rawWidget) return { style: 'spotlight' };

  switch (style) {
    case 'bug_hunt': {
      const trigger = clip(rawWidget.trigger?.trim(), 160);
      if (!trigger && !rawWidget.risk) return { style: 'spotlight' };
      return {
        style,
        widget: {
          risk: rawWidget.risk ?? 'med',
          ...(trigger ? { trigger } : {}),
        },
      };
    }
    case 'before_after': {
      const before = clip(rawWidget.before?.trim(), 160);
      const after = clip(rawWidget.after?.trim(), 160);
      if (!before || !after) return { style: 'spotlight' };
      return { style, widget: { before, after } };
    }
    case 'flow_trace': {
      const steps = (rawWidget.steps ?? [])
        .filter((s) => s.label?.trim())
        .slice(0, 5)
        .map((s) => ({ ...(s.emoji?.trim() ? { emoji: s.emoji.trim() } : {}), label: clip(s.label.trim(), 36) }));
      if (steps.length < 2) return { style: 'spotlight' };
      return { style, widget: { steps } };
    }
    case 'contract_check': {
      const contract = (rawWidget.contract ?? [])
        .filter((c) => c.text?.trim())
        .slice(0, 4)
        .map((c) => ({ kind: c.kind, text: clip(c.text.trim(), 96) }));
      if (contract.length < 1) return { style: 'spotlight' };
      return { style, widget: { contract } };
    }
    case 'blast_radius': {
      const impacts = (rawWidget.impacts ?? [])
        .filter((x) => x.target?.trim() && x.note?.trim())
        .slice(0, 4)
        .map((x) => ({
          target: clip(x.target.trim(), 48),
          note: clip(x.note.trim(), 96),
          ...(x.level ? { level: x.level } : {}),
        }));
      if (impacts.length < 1) return { style: 'spotlight' };
      return { style, widget: { impacts } };
    }
    case 'edge_cases': {
      const cases = (rawWidget.cases ?? [])
        .filter((c) => c.scenario?.trim())
        .slice(0, 4)
        .map((c) => ({
          scenario: clip(c.scenario.trim(), 72),
          status: c.status,
          ...(c.note?.trim() ? { note: clip(c.note.trim(), 84) } : {}),
        }));
      if (cases.length < 1) return { style: 'spotlight' };
      return { style, widget: { cases } };
    }
    case 'security_guard': {
      const checks = (rawWidget.checks ?? [])
        .filter((c) => c.label?.trim())
        .slice(0, 4)
        .map((c) => ({
          label: clip(c.label.trim(), 48),
          status: c.status,
          ...(c.note?.trim() ? { note: clip(c.note.trim(), 88) } : {}),
        }));
      if (checks.length < 1) return { style: 'spotlight' };
      return { style, widget: { checks } };
    }
    case 'perf_cost': {
      const metrics = (rawWidget.metrics ?? [])
        .filter((m) => m.value?.trim() && m.label?.trim())
        .slice(0, 3)
        .map((m) => ({
          value: clip(m.value.trim(), 22),
          label: clip(m.label.trim(), 44),
        }));
      if (metrics.length < 1) return { style: 'spotlight' };
      return { style, widget: { metrics } };
    }
    case 'tradeoff': {
      const pros = (rawWidget.pros ?? []).map((p) => clip(p.trim(), 90)).filter(Boolean).slice(0, 3);
      const cons = (rawWidget.cons ?? []).map((c) => clip(c.trim(), 90)).filter(Boolean).slice(0, 3);
      const alternative = clip(rawWidget.alternative?.trim(), 140);
      if (pros.length === 0 && cons.length === 0) return { style: 'spotlight' };
      return {
        style,
        widget: {
          ...(pros.length ? { pros } : {}),
          ...(cons.length ? { cons } : {}),
          ...(alternative ? { alternative } : {}),
        },
      };
    }
    default:
      return { style: 'spotlight' };
  }
}

/**
 * Zamienia lekkie notatki i powiązania od AI (bez współrzędnych siatki 12x8) na poprawny `ReelLayout`,
 * dzięki czemu wszystkie pigułki powiązań i podświetlanie linii w `ReelCard` działają tanio i niezawodnie.
 */
export function synthesizeLayoutFromLight(
  notes: RawLightNote[] | undefined,
  links: RawLightLink[] | undefined,
  refToSeg: Map<number, number>,
  segCount: number,
  hasSuggestions: boolean,
): ReelLayout {
  const base = defaultLayout(segCount, hasSuggestions);
  const blocks: LayoutBlock[] = [...base.blocks];
  const outLinks: LayoutLink[] = [];

  const validNotes = (notes ?? []).filter((n) => n.body?.trim()).slice(0, 3);
  validNotes.forEach((n, idx) => {
    const id = `note${idx}`;
    blocks.push({
      id,
      type: 'note',
      title: clip(n.title?.trim(), 36) || undefined,
      body: clip(n.body.trim(), 160),
      tone: n.tone ?? 'info',
      col: 9,
      row: Math.min(8, 4 + idx),
      w: 4,
      h: 1,
    });
    const seg = n.ref === undefined ? undefined : refToSeg.get(n.ref);
    if (seg !== undefined) {
      outLinks.push({
        from: { block: `code${seg}`, line: n.line, side: n.side },
        to: { block: id },
        kind: n.tone === 'warn' ? 'conflict' : 'relates',
      });
    }
  });

  for (const l of (links ?? []).slice(0, 5)) {
    const fromSeg = refToSeg.get(l.fromRef);
    const toSeg = refToSeg.get(l.toRef);
    if (fromSeg === undefined || toSeg === undefined || fromSeg === toSeg) continue;
    outLinks.push({
      from: { block: `code${fromSeg}`, line: l.fromLine, side: l.fromSide },
      to: { block: `code${toSeg}`, line: l.toLine, side: l.toSide },
      kind: l.kind,
      label: clip(l.label?.trim(), 24) || undefined,
    });
  }

  return { blocks, links: outLinks };
}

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
  if (!abs.startsWith(path.resolve(worktree) + path.sep) || !existsSync(abs)) return null;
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
    if (!segments.length && raw.kind !== 'decision' && raw.kind !== 'intro') continue;
    const id = `r${round}-${n++}`;
    const suggestions = raw.suggestions.slice(0, MAX_SUGGESTIONS).map((s, i) => ({ id: `${id}-s${i}`, ...s }));
    const { style, widget } = normalizeReelStyleAndWidget(raw.style, raw.widget);

    const hasLight = Boolean((raw.notes && raw.notes.length > 0) || (raw.links && raw.links.length > 0));
    const layout = hasLight
      ? synthesizeLayoutFromLight(raw.notes, raw.links, refToSeg, segments.length, suggestions.length > 0)
      : normalizeLayout(dropped ? undefined : raw.layout, refToSeg, segments.length, suggestions.length > 0);

    out.push({
      id,
      round,
      kind: raw.kind,
      style,
      ...(widget ? { widget } : {}),
      title: raw.title,
      intro: raw.intro,
      segments,
      suggestions,
      layout,
      coversLineIds: [...covers],
    });
  }
  return out;
}
