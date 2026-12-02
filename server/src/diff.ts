import type { DiffLine, FileDiff, Hunk, LineId } from '@dr/shared';

const TEST_PATTERNS: RegExp[] = [
  /(^|\/)__tests__\//,
  /(^|\/)tests?\//,
  /(^|\/)test_[^/]+\.py$/,
  /_test\.(py|go|rb|kt|java|ts|js)$/,
  /\.(test|spec)\.[cm]?[jt]sx?$/,
  /(Test|Tests|Spec)\.(kt|java|scala|swift)$/,
  /(^|\/)src\/test\//,
  /(^|\/)conftest\.py$/,
];

export function isTestFile(path: string, extra: RegExp[] = []): boolean {
  return [...TEST_PATTERNS, ...extra].some((re) => re.test(path));
}

function stripPrefix(p: string): string {
  return p.replace(/^"?[ab]\//, '').replace(/"$/, '');
}

const HUNK_RE = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@ ?(.*)$/;

export function parseDiff(raw: string): FileDiff[] {
  const files: FileDiff[] = [];
  const chunks = raw.split(/^diff --git /m).slice(1);

  for (const chunk of chunks) {
    const rows = chunk.split('\n');
    const head = rows[0];
    let oldFile: string | undefined;
    let file: string | undefined;
    let status: FileDiff['status'] = 'modified';
    let binary = false;
    let renameFrom: string | undefined;
    let renameTo: string | undefined;

    // "a/x b/y" — przy równych połówkach da się rozdzielić nawet ze spacjami
    const m = head.match(/^(.+) (.+)$/);
    if (m) {
      const half = (head.length - 1) / 2;
      if (Number.isInteger(half) && head.slice(0, half).replace(/^a\//, '') === head.slice(half + 1).replace(/^b\//, '')) {
        oldFile = stripPrefix(head.slice(0, half));
        file = stripPrefix(head.slice(half + 1));
      } else {
        oldFile = stripPrefix(m[1]);
        file = stripPrefix(m[2]);
      }
    }

    const hunks: Hunk[] = [];
    let cur: Hunk | undefined;
    let oldNo = 0;
    let newNo = 0;

    for (let i = 1; i < rows.length; i++) {
      const row = rows[i];
      if (!cur) {
        if (row.startsWith('new file mode')) status = 'added';
        else if (row.startsWith('deleted file mode')) status = 'deleted';
        else if (row.startsWith('rename from ')) renameFrom = row.slice(12);
        else if (row.startsWith('rename to ')) renameTo = row.slice(10);
        else if (row.startsWith('Binary files') || row.startsWith('GIT binary patch')) binary = true;
        else if (row.startsWith('--- ') && row !== '--- /dev/null') oldFile = stripPrefix(row.slice(4));
        else if (row.startsWith('+++ ') && row !== '+++ /dev/null') file = stripPrefix(row.slice(4));
      }
      const hm = row.match(HUNK_RE);
      if (hm) {
        oldNo = Number(hm[1]);
        newNo = Number(hm[3]);
        cur = { id: '', file: file ?? '', oldFile, header: row, lines: [] };
        hunks.push(cur);
        continue;
      }
      if (!cur) continue;
      const tag = row[0];
      if (tag === '\\') continue;
      if (tag !== '+' && tag !== '-' && tag !== ' ') continue;
      const text = row.slice(1);
      let line: DiffLine;
      if (tag === '+') {
        line = { id: '', side: 'R', no: newNo++, kind: 'add', text };
      } else if (tag === '-') {
        line = { id: '', side: 'L', no: oldNo++, kind: 'del', text };
      } else {
        line = { id: '', side: 'R', no: newNo, kind: 'ctx', text };
        oldNo++;
        newNo++;
      }
      cur.lines.push(line);
    }

    if (renameFrom && renameTo) {
      status = 'renamed';
      oldFile = renameFrom;
      file = renameTo;
    }
    // usunięty plik: ścieżka tylko po stronie "---"
    if (status === 'deleted' && oldFile) file = oldFile;
    if (!file) continue;
    if (status !== 'renamed') oldFile = undefined;

    hunks.forEach((h, idx) => {
      h.file = file!;
      h.oldFile = oldFile;
      h.id = `${file}#${idx}`;
      for (const l of h.lines) l.id = lineId(file!, l.side, l.no);
    });

    files.push({ file, oldFile, status, binary, isTest: isTestFile(file), hunks });
  }
  return files;
}

export function lineId(file: string, side: 'L' | 'R', no: number): LineId {
  return `${file}:${side}:${no}`;
}

/** Linie realnie zmienione w PR (add/del) — to je trzeba „oddać” do review. */
export function changedLineIds(files: FileDiff[], opts: { skipTests: boolean }): Set<LineId> {
  const out = new Set<LineId>();
  for (const f of files) {
    if (f.binary) continue;
    if (opts.skipTests && f.isTest) continue;
    for (const h of f.hunks) for (const l of h.lines) if (l.kind !== 'ctx') out.add(l.id);
  }
  return out;
}

/** Skraca fragment: zostawia zmiany + co najwyżej `keep` linii kontekstu z każdej strony. */
export function trimContext<T extends { kind: 'add' | 'del' | 'ctx' }>(lines: T[], keep = 2): T[] {
  const first = lines.findIndex((l) => l.kind !== 'ctx');
  if (first === -1) return lines.slice(0, keep);
  let last = lines.length - 1;
  while (last > first && lines[last].kind === 'ctx') last--;
  return lines.slice(Math.max(0, first - keep), Math.min(lines.length, last + 1 + keep));
}
