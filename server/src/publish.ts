import { spawn } from 'node:child_process';
import type { FileDiff, InlineCommentSnippetLine, PublishPreview, Session, UiLang } from '@dr/shared';

type Anchor = { file: string; line: number; side: 'L' | 'R' };

const PUB_TEXT: Record<
  UiLang,
  {
    general: string;
    summaryLine: (reviewed: number, bad: number, rounds: number) => string;
    foldedHeading: string;
    inlineHeading: string;
  }
> = {
  en: {
    general: '(general)',
    summaryLine: (reviewed, bad, rounds) =>
      `Review prepared with dopamine-review: ${reviewed} reel${reviewed === 1 ? '' : 's'} reviewed, ${bad} flagged with issues (rounds: ${rounds}).`,
    foldedHeading: '### Notes outside the visible diff / general',
    inlineHeading: '## Inline comments',
  },
  pl: {
    general: '(ogólny)',
    summaryLine: (reviewed, bad, rounds) =>
      `Review przygotowany w dopamine-review: ${reviewed} rolek ocenionych, ${bad} oznaczonych jako problematyczne (rundy: ${rounds}).`,
    foldedHeading: '### Uwagi spoza widocznego diffu / ogólne',
    inlineHeading: '## Komentarze inline',
  },
  es: {
    general: '(general)',
    summaryLine: (reviewed, bad, rounds) =>
      `Revisión preparada con dopamine-review: ${reviewed} reels evaluados, ${bad} marcados con problemas (rondas: ${rounds}).`,
    foldedHeading: '### Notas fuera del diff visible / generales',
    inlineHeading: '## Comentarios en línea',
  },
};

/** GitHub przyjmie komentarz inline tylko do linii widocznych w diffie (add/ctx → RIGHT, del → LEFT). */
function diffLineSet(files: FileDiff[]): Set<string> {
  const set = new Set<string>();
  for (const f of files) for (const h of f.hunks) for (const l of h.lines) set.add(`${f.file}:${l.side}:${l.no}`);
  return set;
}

/** Wyciąga 3-5 linii kodu wokół wskazanej linii z diffu, żeby reviewer widział dokładnie gdzie wkleić komentarz. */
export function snippetAt(files: FileDiff[], file: string, line: number, side: 'L' | 'R'): InlineCommentSnippetLine[] | undefined {
  const f = files.find((x) => x.file === file);
  if (!f) return undefined;
  for (const h of f.hunks) {
    const idx = h.lines.findIndex((l) => l.no === line && l.side === side);
    if (idx === -1) continue;
    const from = Math.max(0, idx - 1);
    const to = Math.min(h.lines.length, idx + 2);
    return h.lines.slice(from, to).map((l) => ({ no: l.no, kind: l.kind, text: l.text }));
  }
  return undefined;
}

/** Generuje gotową do wklejenia w terminalu komendę `gh api` tworzącą review na GitHubie. */
export function buildGhApiCommand(
  session: Session,
  preview: Pick<PublishPreview, 'body' | 'inline'>,
  event?: 'COMMENT' | 'REQUEST_CHANGES' | 'APPROVE',
): string {
  const { owner, repo, number, headSha } = session.pr;
  const payloadObj: Record<string, unknown> = {
    commit_id: headSha,
    body: preview.body,
    comments: preview.inline.map((c) => ({ path: c.path, line: c.line, side: c.side, body: c.body })),
  };
  if (event) payloadObj.event = event;
  const json = JSON.stringify(payloadObj, null, 2);
  let marker = 'DR_REVIEW_EOF';
  while (json.includes(marker)) marker += '_END';
  return `gh api -X POST repos/${owner}/${repo}/pulls/${number}/reviews --input - <<'${marker}'\n${json}\n${marker}`;
}

export function buildPreview(session: Session, files: FileDiff[]): PublishPreview {
  const t = PUB_TEXT[session.options.lang ?? 'en'] ?? PUB_TEXT.en;
  const valid = diffLineSet(files);
  const inline: PublishPreview['inline'] = [];
  const folded: PublishPreview['folded'] = [];

  const place = (a: Anchor | undefined, body: string, fallbackFile?: string) => {
    if (a && valid.has(`${a.file}:${a.side}:${a.line}`)) {
      inline.push({
        path: a.file,
        line: a.line,
        side: a.side === 'L' ? 'LEFT' : 'RIGHT',
        body,
        snippet: snippetAt(files, a.file, a.line, a.side),
      });
    } else {
      folded.push({ file: a?.file ?? fallbackFile ?? t.general, line: a?.line ?? 0, body });
    }
  };

  const bad = session.reels.filter((r) => session.decisions[r.id]?.verdict === 'bad');
  for (const r of bad) {
    const d = session.decisions[r.id];
    const firstSeg = r.segments.find((s) => s.changed) ?? r.segments[0];
    const defaultAnchor: Anchor | undefined = firstSeg
      ? { file: firstSeg.file, line: firstSeg.startLine, side: firstSeg.side }
      : undefined;
    for (const sid of d.chosenSuggestionIds) {
      const s = r.suggestions.find((x) => x.id === sid);
      if (!s) continue;
      const a = s.anchor ?? defaultAnchor;
      place(a, `**${s.title}** _(${s.severity})_\n\n${s.detail}`, firstSeg?.file);
    }
    for (const c of d.customComments) place({ file: c.file, line: c.line, side: c.side }, c.body);
  }
  // własne komentarze przy rolkach oznaczonych OK też mają trafić do review
  for (const r of session.reels) {
    const d = session.decisions[r.id];
    if (d?.verdict === 'ok') for (const c of d.customComments) place({ file: c.file, line: c.line, side: c.side }, c.body);
  }

  const reviewed = Object.keys(session.decisions).length;
  const lines = [t.summaryLine(reviewed, bad.length, session.currentRound)];
  if (folded.length) {
    lines.push('', t.foldedHeading);
    for (const f of folded) lines.push(`- \`${f.file}${f.line ? `:${f.line}` : ''}\` — ${f.body.replace(/\n+/g, ' ')}`);
  }
  const body = lines.join('\n');
  const preview: PublishPreview = { body, inline, folded };
  preview.ghCommand = buildGhApiCommand(session, preview);
  return preview;
}

export function toMarkdown(session: Session, preview: PublishPreview): string {
  const t = PUB_TEXT[session.options.lang ?? 'en'] ?? PUB_TEXT.en;
  const out = [`# Review: ${session.pr.title}`, '', session.pr.url, '', preview.body, ''];
  if (preview.inline.length) {
    out.push(t.inlineHeading, '');
    for (const c of preview.inline) out.push(`- \`${c.path}:${c.line}\` (${c.side}) — ${c.body.replace(/\n+/g, ' ')}`);
  }
  return out.join('\n');
}

/** Tworzy review w stanie PENDING (bez pola `event`) — widoczne tylko dla autora, dopóki sam go nie wyśle. */
export async function publishPending(session: Session, preview: Pick<PublishPreview, 'body' | 'inline'>): Promise<string> {
  const payload = JSON.stringify({
    commit_id: session.pr.headSha,
    body: preview.body,
    comments: preview.inline.map((c) => ({ path: c.path, line: c.line, side: c.side, body: c.body })),
  });
  const { owner, repo, number } = session.pr;
  const out = await new Promise<string>((resolve, reject) => {
    const child = spawn('gh', ['api', '-X', 'POST', `repos/${owner}/${repo}/pulls/${number}/reviews`, '--input', '-']);
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => (stdout += d));
    child.stderr.on('data', (d) => (stderr += d));
    child.on('error', reject);
    child.on('close', (code) => (code === 0 ? resolve(stdout) : reject(new Error(`gh api: ${stderr.slice(0, 400)}`))));
    child.stdin.end(payload);
  });
  const j = JSON.parse(out);
  return j.html_url ?? session.pr.url;
}
