import path from 'node:path';
import type { FileDiff, PrInfo, Reel, UiLang } from '@dr/shared';

const GLANCE_TEXT: Record<
  UiLang,
  {
    title: string;
    files: (n: number) => string;
    tests: (n: number) => string;
    noTests: string;
    thinDesc: string;
    largePr: string;
    noDesc: string;
  }
> = {
  en: {
    title: '📦 PR at a glance',
    files: (n) => `📄 ${n} file${n === 1 ? '' : 's'}`,
    tests: (n) => `🧪 ${n} test file${n === 1 ? '' : 's'}`,
    noTests: '⚠️ no test files changed',
    thinDesc: '⚠️ thin description',
    largePr: '🐘 large PR — consider splitting',
    noDesc: 'No description in this PR — the code will have to speak for itself.',
  },
  pl: {
    title: '📦 PR w skrócie',
    files: (n) => `📄 ${n} ${n === 1 ? 'plik' : n < 5 ? 'pliki' : 'plików'}`,
    tests: (n) => `🧪 ${n} ${n === 1 ? 'plik testowy' : n < 5 ? 'pliki testowe' : 'plików testowych'}`,
    noTests: '⚠️ brak zmian w testach',
    thinDesc: '⚠️ krótki opis',
    largePr: '🐘 duży PR — warto rozważyć podział',
    noDesc: 'Ten PR nie ma opisu — kod musi mówić sam za siebie.',
  },
  es: {
    title: '📦 PR de un vistazo',
    files: (n) => `📄 ${n} archivo${n === 1 ? '' : 's'}`,
    tests: (n) => `🧪 ${n} archivo${n === 1 ? '' : 's'} de prueba`,
    noTests: '⚠️ sin cambios en pruebas',
    thinDesc: '⚠️ descripción breve',
    largePr: '🐘 PR grande — considera dividirlo',
    noDesc: 'Este PR no tiene descripción — el código tendrá que hablar por sí mismo.',
  },
};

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
export function glanceReel(pr: PrInfo, files: FileDiff[], id: string, lang: UiLang = 'en'): Reel {
  const t = GLANCE_TEXT[lang] ?? GLANCE_TEXT.en;
  const rows = files.map((f) => ({ f, ...stats(f) }));
  const add = rows.reduce((n, r) => n + r.add, 0);
  const del = rows.reduce((n, r) => n + r.del, 0);
  const tests = files.filter((f) => f.isTest).length;
  const biggest = [...rows].sort((a, b) => b.add + b.del - (a.add + a.del)).slice(0, 3);
  const lead = leadSentences(pr.body, pr.title);

  const facts = [
    t.files(files.length),
    `➕ ${add}  ➖ ${del}`,
    tests ? t.tests(tests) : t.noTests,
    ...biggest.map((r) => `✏️ ${path.posix.basename(r.f.file)} +${r.add}/−${r.del}`),
  ];
  if (lead.length < 40) facts.push(t.thinDesc);
  if (files.length > 30 || add + del > 1500) facts.push(t.largePr);

  const headline = clip(pr.title, 90);
  return {
    id,
    round: 1,
    kind: 'intro',
    title: t.title,
    intro: { what: headline },
    segments: [],
    suggestions: [],
    coversLineIds: [],
    story: {
      style: 'glance',
      emoji: '📦',
      headline,
      body: lead || t.noDesc,
      facts,
    },
  };
}
