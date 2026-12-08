import type { ChangelogEntry, ChangelogFile, UiLang } from './types';

/** Porównuje dwie wersje semver (`"0.4.0"` vs `"0.5.0"`). Zwraca >0 gdy a > b, <0 gdy a < b, 0 gdy równe. */
export function compareSemver(a: string, b: string): number {
  const parse = (v: string) =>
    v
      .trim()
      .replace(/^v/i, '')
      .split('-')[0]
      .split('.')
      .map((n) => Number.parseInt(n, 10) || 0);
  const pa = parse(a);
  const pb = parse(b);
  const len = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < len; i++) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

function normalizeLocalizedText(raw: unknown): Record<UiLang, string> | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const en = typeof obj.en === 'string' ? obj.en.trim() : '';
  const pl = typeof obj.pl === 'string' ? obj.pl.trim() : en;
  const es = typeof obj.es === 'string' ? obj.es.trim() : en;
  if (!en && !pl && !es) return null;
  return { en: en || pl || es, pl: pl || en || es, es: es || en || pl };
}

function normalizeLocalizedList(raw: unknown): Record<UiLang, string[]> {
  if (!raw || typeof raw !== 'object') return { en: [], pl: [], es: [] };
  const obj = raw as Record<string, unknown>;
  const clean = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x.trim().length > 0) : []);
  const en = clean(obj.en);
  const pl = clean(obj.pl);
  const es = clean(obj.es);
  return {
    en: en.length ? en : pl.length ? pl : es,
    pl: pl.length ? pl : en.length ? en : es,
    es: es.length ? es : en.length ? en : pl,
  };
}

/** Bezpiecznie parsuje i sortuje malejąco wpisy z pliku `changelog.json`. */
export function parseChangelogFile(raw: unknown): ChangelogFile | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (!Array.isArray(obj.entries)) return null;
  const entries: ChangelogEntry[] = [];
  for (const item of obj.entries) {
    if (!item || typeof item !== 'object') continue;
    const e = item as Record<string, unknown>;
    const version = typeof e.version === 'string' ? e.version.trim().replace(/^v/i, '') : '';
    const date = typeof e.date === 'string' ? e.date.trim() : '';
    const title = normalizeLocalizedText(e.title);
    const summary = normalizeLocalizedText(e.summary);
    if (!version || !title) continue;
    entries.push({
      version,
      date,
      title,
      summary: summary ?? title,
      highlights: normalizeLocalizedList(e.highlights),
    });
  }
  entries.sort((a, b) => compareSemver(b.version, a.version));
  const latest =
    (typeof obj.latest === 'string' && obj.latest.trim().replace(/^v/i, '')) || entries[0]?.version || '0.1.0';
  return {
    latest,
    repo: typeof obj.repo === 'string' ? obj.repo.trim() : undefined,
    entries,
  };
}

/** Zwraca wpisy changelogu od wskazanej obecnej wersji w dół (czyli historia zainstalowanej apki). */
export function entriesFromCurrentVersion(entries: ChangelogEntry[], currentVersion: string): ChangelogEntry[] {
  return entries.filter((e) => compareSemver(e.version, currentVersion) <= 0);
}

/** Zwraca wpisy nowsze niż obecna zainstalowana wersja. */
export function newerEntriesThan(entries: ChangelogEntry[], currentVersion: string): ChangelogEntry[] {
  return entries.filter((e) => compareSemver(e.version, currentVersion) > 0);
}
