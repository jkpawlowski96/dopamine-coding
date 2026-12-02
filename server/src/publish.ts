import { spawn } from 'node:child_process';
import type { FileDiff, PublishPreview, Session } from '@dr/shared';

type Anchor = { file: string; line: number; side: 'L' | 'R' };

/** GitHub przyjmie komentarz inline tylko do linii widocznych w diffie (add/ctx → RIGHT, del → LEFT). */
function diffLineSet(files: FileDiff[]): Set<string> {
  const set = new Set<string>();
  for (const f of files) for (const h of f.hunks) for (const l of h.lines) set.add(`${f.file}:${l.side}:${l.no}`);
  return set;
}

export function buildPreview(session: Session, files: FileDiff[]): PublishPreview {
  const valid = diffLineSet(files);
  const inline: PublishPreview['inline'] = [];
  const folded: PublishPreview['folded'] = [];

  const place = (a: Anchor | undefined, body: string, fallbackFile?: string) => {
    if (a && valid.has(`${a.file}:${a.side}:${a.line}`)) {
      inline.push({ path: a.file, line: a.line, side: a.side === 'L' ? 'LEFT' : 'RIGHT', body });
    } else {
      folded.push({ file: a?.file ?? fallbackFile ?? '(ogólny)', line: a?.line ?? 0, body });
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
  const lines = [
    `Review przygotowany w dopamine-review: ${reviewed} rolek ocenionych, ${bad.length} oznaczonych jako problematyczne (rundy: ${session.currentRound}).`,
  ];
  if (folded.length) {
    lines.push('', '### Uwagi spoza widocznego diffu / ogólne');
    for (const f of folded) lines.push(`- \`${f.file}${f.line ? `:${f.line}` : ''}\` — ${f.body.replace(/\n+/g, ' ')}`);
  }
  return { body: lines.join('\n'), inline, folded };
}

export function toMarkdown(session: Session, preview: PublishPreview): string {
  const out = [`# Review: ${session.pr.title}`, '', session.pr.url, '', preview.body, ''];
  if (preview.inline.length) {
    out.push('## Komentarze inline', '');
    for (const c of preview.inline) out.push(`- \`${c.path}:${c.line}\` (${c.side}) — ${c.body.replace(/\n+/g, ' ')}`);
  }
  return out.join('\n');
}

/** Tworzy review w stanie PENDING (bez pola `event`) — widoczne tylko dla autora, dopóki sam go nie wyśle. */
export async function publishPending(session: Session, preview: PublishPreview): Promise<string> {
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
