import { spawn } from 'node:child_process';
import type {
  FileDiff,
  GitHubReviewEvent,
  InlineCommentSnippetLine,
  PublishPreview,
  ReviewRecommendation,
  Session,
  Severity,
  UiLang,
} from '@dr/shared';

type Anchor = { file: string; line: number; side: 'L' | 'R'; startLine?: number; startSide?: 'L' | 'R' };

const PUB_TEXT: Record<
  UiLang,
  {
    general: string;
    approveLead: (title: string) => string;
    commentLead: (count: number) => string;
    requestChangesLead: (importantCount: number, totalCount: number) => string;
    closingInline: string;
    foldedHeading: string;
    inlineHeading: string;
  }
> = {
  en: {
    general: '(general)',
    approveLead: (title) => `Looks great! I reviewed **${title}** end-to-end and everything looks clean and ready to merge. 🚀`,
    commentLead: (count) =>
      `Thanks for the PR! Overall the changes look solid — I left **${count} ${count === 1 ? 'note' : 'notes'}** below for consideration (no blockers).`,
    requestChangesLead: (importantCount, totalCount) =>
      `Thanks for putting this PR together! I went through the changes and flagged **${importantCount} key ${importantCount === 1 ? 'item' : 'items'}** (${totalCount} total comment${totalCount === 1 ? '' : 's'}) to address before merge:`,
    closingInline: 'See the inline comments below for full context and suggested fixes.',
    foldedHeading: '### Additional notes',
    inlineHeading: '## Inline comments',
  },
  pl: {
    general: '(ogólny)',
    approveLead: (title) => `Wygląda super! Przejrzałem **${title}** od początku do końca — kod jest czysty i gotowy do merge'a. 🚀`,
    commentLead: (count) =>
      `Dzięki za PR! Całość wygląda bardzo dobrze — zostawiłem **${count} ${count === 1 ? 'drobną uwagę' : 'drobne uwagi'}** poniżej (bez blokerów).`,
    requestChangesLead: (importantCount, totalCount) =>
      `Dzięki za PR! Przejrzałem zmiany i zaznaczyłem **${importantCount} ${importantCount === 1 ? 'ważną rzecz' : 'ważne rzeczy'}** (łącznie ${totalCount} komentarzy) do poprawy przed mergem:`,
    closingInline: 'Szczegóły i propozycje poprawek znajdziesz w komentarzach inline poniżej.',
    foldedHeading: '### Dodatkowe uwagi',
    inlineHeading: '## Komentarze inline',
  },
  es: {
    general: '(general)',
    approveLead: (title) => `¡Se ve genial! Revisé **${title}** de principio a fin y todo está limpio y listo para merge. 🚀`,
    commentLead: (count) =>
      `¡Gracias por el PR! En general los cambios se ven sólidos — dejé **${count} ${count === 1 ? 'nota' : 'notas'}** abajo (sin bloqueadores).`,
    requestChangesLead: (importantCount, totalCount) =>
      `¡Gracias por el PR! Revisé los cambios y marqué **${importantCount} ${importantCount === 1 ? 'punto clave' : 'puntos clave'}** (${totalCount} comentarios en total) para resolver antes del merge:`,
    closingInline: 'Revisa los comentarios en línea abajo para ver el contexto y las sugerencias.',
    foldedHeading: '### Notas adicionales',
    inlineHeading: '## Comentarios en línea',
  },
};

export function computeReviewRecommendation(session: Session, inlineCount: number, customCount: number): ReviewRecommendation {
  const severities: Record<Severity, number> = { blocker: 0, major: 0, minor: 0, info: 0 };
  const codeReels = session.reels.filter((r) => r.kind !== 'intro');
  let badReels = 0;
  let okReels = 0;

  for (const r of codeReels) {
    const d = session.decisions[r.id];
    if (!d) continue;
    if (d.verdict === 'bad') {
      badReels += 1;
      for (const sid of d.chosenSuggestionIds) {
        const s = r.suggestions.find((x) => x.id === sid);
        if (s) severities[s.severity] += 1;
      }
    } else {
      okReels += 1;
    }
  }

  let event: GitHubReviewEvent = 'APPROVE';
  if (severities.blocker > 0 || severities.major > 0 || badReels > 0) {
    event = 'REQUEST_CHANGES';
  } else if (inlineCount > 0 || customCount > 0 || severities.minor > 0 || severities.info > 0) {
    event = 'COMMENT';
  }

  return {
    event,
    severities,
    badReels,
    okReels,
    inlineCount,
    customCount,
    coveragePct: Math.round((session.coverage?.reviewed ?? 0) * 100),
  };
}

/** GitHub przyjmie komentarz inline tylko do linii widocznych w diffie (add/ctx → RIGHT, del → LEFT). */
function diffLineSet(files: FileDiff[]): Set<string> {
  const set = new Set<string>();
  for (const f of files) for (const h of f.hunks) for (const l of h.lines) set.add(`${f.file}:${l.side}:${l.no}`);
  return set;
}

/** Wyciąga 3-5 linii kodu wokół wskazanej linii (lub cały zaznaczony zakres wieloliniowy) z diffu. */
export function snippetAt(
  files: FileDiff[],
  file: string,
  line: number,
  side: 'L' | 'R',
  startLine?: number,
  startSide?: 'L' | 'R',
): InlineCommentSnippetLine[] | undefined {
  const f = files.find((x) => x.file === file);
  if (!f) return undefined;
  for (const h of f.hunks) {
    const endIdx = h.lines.findIndex((l) => l.no === line && l.side === side);
    if (endIdx === -1) continue;
    let startIdx = endIdx;
    if (startLine !== undefined && startLine < line) {
      const sSide = startSide ?? side;
      const foundStart = h.lines.findIndex((l) => l.no === startLine && l.side === sSide);
      if (foundStart !== -1 && foundStart <= endIdx) startIdx = foundStart;
    }
    const from = Math.max(0, startIdx - 1);
    const to = Math.min(h.lines.length, endIdx + 2);
    return h.lines.slice(from, to).map((l) => ({ no: l.no, kind: l.kind, text: l.text }));
  }
  return undefined;
}

function toGitHubReviewComment(c: PublishPreview['inline'][number]): Record<string, unknown> {
  const base: Record<string, unknown> = { path: c.path, line: c.line, side: c.side, body: c.body };
  if (c.startLine !== undefined && c.startLine < c.line) {
    base.start_line = c.startLine;
    base.start_side = c.startSide ?? c.side;
  }
  return base;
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
    comments: preview.inline.map(toGitHubReviewComment),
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

  const place = (a: Anchor | undefined, body: string, fallbackFile?: string, severity?: Severity) => {
    if (a && valid.has(`${a.file}:${a.side}:${a.line}`)) {
      const hasValidRange =
        a.startLine !== undefined &&
        a.startLine < a.line &&
        valid.has(`${a.file}:${a.startSide ?? a.side}:${a.startLine}`);
      inline.push({
        path: a.file,
        line: a.line,
        side: a.side === 'L' ? 'LEFT' : 'RIGHT',
        ...(hasValidRange
          ? { startLine: a.startLine, startSide: (a.startSide ?? a.side) === 'L' ? 'LEFT' : 'RIGHT' }
          : {}),
        ...(severity ? { severity } : {}),
        body,
        snippet: snippetAt(files, a.file, a.line, a.side, hasValidRange ? a.startLine : undefined, hasValidRange ? a.startSide : undefined),
      });
    } else {
      folded.push({ file: a?.file ?? fallbackFile ?? t.general, line: a?.line ?? 0, body });
    }
  };

  const seenCommentIds = new Set<string>();
  let customCount = 0;
  const highlights: string[] = [];
  const placeCustom = (c: { id: string; file: string; line: number; side: 'L' | 'R'; startLine?: number; startSide?: 'L' | 'R'; body: string }) => {
    if (seenCommentIds.has(c.id)) return;
    seenCommentIds.add(c.id);
    customCount += 1;
    place(
      { file: c.file, line: c.line, side: c.side, startLine: c.startLine, startSide: c.startSide },
      c.body,
    );
    const loc = c.line > 0 ? `${c.file}:${c.startLine && c.startLine < c.line ? `${c.startLine}-${c.line}` : c.line}` : c.file;
    const firstLine = c.body.trim().split('\n')[0].slice(0, 110);
    highlights.push(`- \`${loc}\` — ${firstLine}`);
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
      place(a, `**${s.title}** _(${s.severity})_\n\n${s.detail}`, firstSeg?.file, s.severity);
      const loc = a ? `${a.file}:${a.line}` : firstSeg?.file ?? r.title;
      highlights.push(`- \`${loc}\` _(${s.severity})_ — **${s.title}**`);
    }
    for (const c of d.customComments) placeCustom(c);
  }
  // własne komentarze przy rolkach oznaczonych OK też mają trafić do review
  for (const r of session.reels) {
    const d = session.decisions[r.id];
    if (d?.verdict === 'ok') for (const c of d.customComments) placeCustom(c);
  }
  // robocze uwagi własne dodane podczas review jeszcze przed kliknięciem OK/Bad również trafiają do podglądu
  for (const list of Object.values(session.draftComments ?? {})) {
    for (const c of list) placeCustom(c);
  }

  const recommendation = computeReviewRecommendation(session, inline.length, customCount);
  const totalItems = inline.length + folded.length;
  const importantCount = recommendation.severities.blocker + recommendation.severities.major || recommendation.badReels || totalItems;

  const lines: string[] = [];
  if (recommendation.event === 'APPROVE') {
    lines.push(t.approveLead(session.pr.title));
  } else if (recommendation.event === 'COMMENT') {
    lines.push(t.commentLead(totalItems));
    if (highlights.length) {
      lines.push('', ...highlights.slice(0, 5));
    }
  } else {
    lines.push(t.requestChangesLead(importantCount, totalItems));
    if (highlights.length) {
      lines.push('', ...highlights.slice(0, 6));
    }
    if (inline.length > 0) {
      lines.push('', t.closingInline);
    }
  }
  if (folded.length) {
    lines.push('', t.foldedHeading);
    for (const f of folded) lines.push(`- \`${f.file}${f.line ? `:${f.line}` : ''}\` — ${f.body.replace(/\n+/g, ' ')}`);
  }
  const body = lines.join('\n');
  const preview: PublishPreview = { body, inline, folded, recommendation };
  preview.ghCommand = buildGhApiCommand(session, preview, recommendation.event);
  return preview;
}

export function toMarkdown(session: Session, preview: PublishPreview): string {
  const t = PUB_TEXT[session.options.lang ?? 'en'] ?? PUB_TEXT.en;
  const out = [`# Review: ${session.pr.title}`, '', session.pr.url, '', preview.body, ''];
  if (preview.inline.length) {
    out.push(t.inlineHeading, '');
    for (const c of preview.inline) {
      const loc = c.startLine && c.startLine < c.line ? `${c.path}:${c.startLine}-${c.line}` : `${c.path}:${c.line}`;
      out.push(`- \`${loc}\` (${c.side}) — ${c.body.replace(/\n+/g, ' ')}`);
    }
  }
  return out.join('\n');
}

/** Tworzy review na GitHubie — bez `event` jako prywatny PENDING draft, lub z `event` (APPROVE / COMMENT / REQUEST_CHANGES) od razu opublikowany. */
export async function publishPending(
  session: Session,
  preview: Pick<PublishPreview, 'body' | 'inline'>,
  event?: GitHubReviewEvent,
): Promise<string> {
  const payloadObj: Record<string, unknown> = {
    commit_id: session.pr.headSha,
    body: preview.body,
    comments: preview.inline.map(toGitHubReviewComment),
  };
  if (event) payloadObj.event = event;
  const payload = JSON.stringify(payloadObj);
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
