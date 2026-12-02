import path from 'node:path';
import type { FileDiff, PrInfo, Reel } from '@dr/shared';

const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);

function stats(f: FileDiff) {
  let add = 0;
  let del = 0;
  for (const h of f.hunks) for (const l of h.lines) l.kind === 'add' ? add++ : l.kind === 'del' ? del++ : 0;
  return { add, del };
}

/** Pierwsze 1–2 zdania opisu PR (do ~50 słów): bez nagłówków, linii powtarzających tytuł i markdownu. */
export function leadSentences(body: string, title: string): string {
  const norm = (x: string) => x.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const t = norm(title);
  const para: string[] = [];
  const lines = body
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/!\[[^\]]*]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)]\([^)]*\)/g, '$1')
    .replace(/[*_`]+/g, '')
    .split('\n');
  for (const raw of lines) {
    const heading = /^\s*#/.test(raw);
    const l = raw.replace(/^\s*(#+|[-*>]|\d+\.)\s*/, '').trim();
    if (!l || /^[-=|:]+$/.test(l)) {
      if (para.length) break; // koniec pierwszego akapitu
      continue;
    }
    if (heading || norm(l) === t || (t && norm(l).startsWith(t))) continue;
    para.push(l);
  }
  const sentences = para.join(' ').match(/[^.!?]+[.!?]+(\s|$)|[^.!?]+$/g) ?? [];
  let out = '';
  for (const s of sentences.slice(0, 2)) {
    if (out && (out + s).split(/\s+/).length > 50) break;
    out += s;
  }
  return clip(out.trim(), 320);
}

/**
 * Slajd „PR at a glance" — natychmiast, bez AI: tytuł, początek opisu i chipy z faktami
 * (pliki, linie, testy, największe zmiany, ostrzeżenia). Czyta się go, zanim AI przygotuje resztę slajdów.
 */
export function glanceReel(pr: PrInfo, files: FileDiff[], id: string): Reel {
  const rows = files.map((f) => ({ f, ...stats(f) }));
  const add = rows.reduce((n, r) => n + r.add, 0);
  const del = rows.reduce((n, r) => n + r.del, 0);
  const tests = files.filter((f) => f.isTest).length;
  const biggest = [...rows].sort((a, b) => b.add + b.del - (a.add + a.del)).slice(0, 3);
  const lead = leadSentences(pr.body, pr.title);

  const facts = [
    `📄 ${files.length} file${files.length === 1 ? '' : 's'}`,
    `➕ ${add}  ➖ ${del}`,
    tests ? `🧪 ${tests} test file${tests === 1 ? '' : 's'}` : '⚠️ no test files changed',
    ...biggest.map((r) => `✏️ ${path.posix.basename(r.f.file)} +${r.add}/−${r.del}`),
  ];
  if (lead.length < 40) facts.push('⚠️ thin description');
  if (files.length > 30 || add + del > 1500) facts.push('🐘 large PR — consider splitting');

  const headline = clip(pr.title, 90);
  return {
    id,
    round: 1,
    kind: 'intro',
    title: '📦 PR at a glance',
    intro: { what: headline },
    segments: [],
    suggestions: [],
    coversLineIds: [],
    story: {
      style: 'glance',
      emoji: '📦',
      headline,
      body: lead || 'No description in this PR — the code will have to speak for itself.',
      facts,
    },
  };
}
