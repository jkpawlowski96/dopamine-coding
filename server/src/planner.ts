import path from 'node:path';
import type { FileDiff, Hunk } from '@dr/shared';
import type { Piece } from './render.js';

/**
 * Planowanie paczek dla AI — szybciej, ale bez utraty jakości:
 *  - mały PR: jedna paczka od razu (nie czeka na mapę PR);
 *  - duży PR: mała paczka startowa leci od razu, równolegle z mapą PR (pierwsze rolki szybko),
 *    reszta czeka na mapę — dostaje jej kontekst i jest grupowana po modułach z mapy (powiązany kod razem);
 *  - grupy wyrównywane do ~IDEAL_BATCH zmienionych linii (tyle AI dobrze ogarnia w jednym wywołaniu)
 *    algorytmem first-fit decreasing do najmniej obciążonej paczki, z limitem 1,25× celu.
 */
export const IDEAL_BATCH = 300;
export const MAX_BATCH = 400;
export const WARM_BATCH = 120;
export const SMALL_PR = 200;

interface Unit {
  file: FileDiff;
  hunk: Hunk;
  size: number;
  order: number;
}

const changed = (h: Hunk) => h.lines.reduce((n, l) => n + (l.kind === 'ctx' ? 0 : 1), 0);
const sizeOf = (us: Unit[]) => us.reduce((n, u) => n + u.size, 0);

function eligibleUnits(files: FileDiff[], opts: { skipTests: boolean }, exclude?: Set<string>): Unit[] {
  const out: Unit[] = [];
  let order = 0;
  for (const f of [...files].sort((a, b) => a.file.localeCompare(b.file))) {
    if (f.binary || (opts.skipTests && f.isTest)) continue;
    for (const h of f.hunks) {
      const size = changed(h);
      if (size > 0 && !exclude?.has(h.id)) out.push({ file: f, hunk: h, size, order: order++ });
      else order++;
    }
  }
  return out;
}

/** Jednostki w kolejności czytania → paczka (hunki tego samego pliku razem). */
function toPieces(units: Unit[]): Piece[] {
  const byFile = new Map<string, Piece>();
  for (const u of [...units].sort((a, b) => a.order - b.order)) {
    let p = byFile.get(u.file.file);
    if (!p) {
      p = { file: u.file, hunks: [] };
      byFile.set(u.file.file, p);
    }
    p.hunks.push(u.hunk);
  }
  return [...byFile.values()];
}

/** Paczka startowa: cały mały PR albo do WARM_BATCH linii z najbardziej zmienionego katalogu. */
export function pickWarmStart(files: FileDiff[], opts: { skipTests: boolean }): { batch: Piece[]; hunkIds: Set<string> } | null {
  const units = eligibleUnits(files, opts);
  if (!units.length) return null;
  let picked: Unit[];
  if (sizeOf(units) <= SMALL_PR) {
    picked = units;
  } else {
    const byDir = new Map<string, Unit[]>();
    for (const u of units) {
      const d = path.posix.dirname(u.file.file);
      byDir.set(d, [...(byDir.get(d) ?? []), u]);
    }
    const biggest = [...byDir.values()].sort((a, b) => sizeOf(b) - sizeOf(a))[0];
    picked = [];
    let acc = 0;
    for (const u of biggest) {
      if (picked.length && acc + u.size > WARM_BATCH) break;
      picked.push(u);
      acc += u.size;
    }
  }
  return { batch: toPieces(picked), hunkIds: new Set(picked.map((u) => u.hunk.id)) };
}

/** Plan pozostałych paczek (bez hunków z paczki startowej). modules = listy plików z mapy PR. */
export function planBatches(
  files: FileDiff[],
  opts: { skipTests: boolean; modules?: string[][]; exclude?: Set<string> },
): Piece[][] {
  const units = eligibleUnits(files, opts, opts.exclude);
  if (!units.length) return [];
  const total = sizeOf(units);
  const n = Math.max(1, Math.ceil(total / IDEAL_BATCH));
  const target = Math.ceil(total / n);
  const cap = Math.min(MAX_BATCH, Math.ceil(target * 1.25));

  // grupy: moduł z mapy PR, a bez mapy — katalog
  const moduleOf = (file: string) =>
    opts.modules?.findIndex((m) => m.some((p) => p === file || file.endsWith(`/${p}`) || p.endsWith(`/${file}`))) ?? -1;
  const groups = new Map<string, Unit[]>();
  for (const u of units) {
    const mi = moduleOf(u.file.file);
    const key = mi >= 0 ? `m:${mi}` : `d:${path.posix.dirname(u.file.file)}`;
    groups.set(key, [...(groups.get(key) ?? []), u]);
  }

  // za duże grupy dzielimy na kawałki ≤ target, na granicach plików (a w dużym pliku — hunków)
  const chunks: Unit[][] = [];
  for (const g of groups.values()) {
    if (sizeOf(g) <= cap) {
      chunks.push(g);
      continue;
    }
    let cur: Unit[] = [];
    for (const u of g) {
      const fileStarts = !cur.length || cur[cur.length - 1].file.file !== u.file.file;
      if (cur.length && sizeOf(cur) + u.size > target && (fileStarts || sizeOf(cur) >= target)) {
        chunks.push(cur);
        cur = [];
      }
      cur.push(u);
    }
    if (cur.length) chunks.push(cur);
  }

  // first-fit decreasing: największe kawałki najpierw, do najmniej obciążonej paczki, która je zmieści
  const bins: Unit[][] = [];
  for (const c of [...chunks].sort((a, b) => sizeOf(b) - sizeOf(a))) {
    const fit = bins.filter((b) => sizeOf(b) + sizeOf(c) <= cap).sort((a, b) => sizeOf(a) - sizeOf(b))[0];
    if (fit) fit.push(...c);
    else bins.push([...c]);
  }
  return bins
    .map((b) => b.sort((x, y) => x.order - y.order))
    .sort((a, b) => a[0].order - b[0].order)
    .map(toPieces);
}
