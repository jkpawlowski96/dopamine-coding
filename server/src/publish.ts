import { spawn } from 'node:child_process';
import type {
  FileDiff,
  GitHubReviewEvent,
  InlineCommentSnippetLine,
  PrQualityAssessment,
  PrQualityCategory,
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
  const reviewableReels = session.reels.filter((r) => r.kind !== 'intro');
  let badReels = 0;
  let okReels = 0;

  for (const r of reviewableReels) {
    const d = session.decisions[r.id];
    if (!d) continue;
    for (const sid of d.chosenSuggestionIds) {
      const s = r.suggestions.find((x) => x.id === sid);
      if (s) severities[s.severity] += 1;
    }
    if (d.verdict === 'bad') {
      badReels += 1;
      if (r.kind === 'stage' && d.chosenSuggestionIds.length === 0) {
        const sev: Severity = r.story?.exploit?.severity ?? 'major';
        severities[sev] += 1;
      }
    } else {
      okReels += 1;
    }
  }

  let event: GitHubReviewEvent = 'APPROVE';
  if (severities.blocker > 0 || severities.major > 0 || badReels > 0 || (session.earlyExit && session.earlyExit.mode !== 'leave_notes')) {
    event = 'REQUEST_CHANGES';
  } else if (session.earlyExit?.preventApprove || inlineCount > 0 || customCount > 0 || severities.minor > 0 || severities.info > 0) {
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

function scoreToGrade(score: number): 'A' | 'B' | 'C' | 'D' | 'F' {
  if (score >= 90) return 'A';
  if (score >= 78) return 'B';
  if (score >= 65) return 'C';
  if (score >= 50) return 'D';
  return 'F';
}

const clampScore = (n: number) => Math.max(15, Math.min(100, Math.round(n)));

export function computeQualityAssessment(session: Session, files: FileDiff[]): PrQualityAssessment {
  const stageReels = session.reels.filter((r) => r.kind === 'stage');
  const codeReels = session.reels.filter((r) => r.kind !== 'intro' && r.kind !== 'stage');

  let bpBad = 0;
  let bpOk = 0;
  let sabBlockers = 0;
  let sabMajors = 0;
  let sabOther = 0;
  let codeBad = 0;
  let minorStyleCount = 0;
  let accuracyPenalty = 0;
  let securityPenalty = 0;
  let reliabilityPenalty = 0;

  const risks: PrQualityAssessment['risks'] = [];
  const reviewerTakeaways: string[] = [];

  for (const sr of stageReels) {
    const dec = session.decisions[sr.id];
    const headline = sr.story?.headline ?? sr.title;
    if (sr.stage === 'blueprint') {
      if (dec?.verdict === 'bad') {
        bpBad += 1;
        risks.push({
          level: 'high',
          title: headline,
          detail: sr.story?.body ?? 'Architecture concern flagged in System Design.',
        });
        reviewerTakeaways.push(`🏗️ Vetoed in System Design: ${headline}`);
      } else if (dec?.verdict === 'ok') {
        bpOk += 1;
        reviewerTakeaways.push(`✅ Approved design: ${sr.componentLabel ?? headline}`);
      }
    } else if (sr.stage === 'sabotage') {
      const sev = sr.story?.exploit?.severity ?? 'major';
      if (dec?.verdict === 'bad') {
        if (sev === 'blocker') sabBlockers += 1;
        else if (sev === 'major') sabMajors += 1;
        else sabOther += 1;
        risks.push({
          level: sev === 'blocker' ? 'high' : sev === 'major' ? 'med' : 'low',
          title: headline,
          detail: sr.story?.exploit?.impact ?? sr.story?.body ?? 'Edge-case / security risk flagged in Sabotage.',
        });
        reviewerTakeaways.push(`🔥 Sabotage flag (${sev}): ${headline}`);
      }
    }
    for (const c of dec?.customComments ?? []) {
      reviewerTakeaways.push(`💬 ${c.body.trim().slice(0, 95)}`);
    }
  }

  for (const cr of codeReels) {
    const dec = session.decisions[cr.id];
    if (!dec) continue;
    if (dec.verdict === 'bad') codeBad += 1;
    for (const sid of dec.chosenSuggestionIds) {
      const sug = cr.suggestions.find((x) => x.id === sid);
      if (!sug) continue;
      const text = `${sug.title} ${sug.detail}`.toLowerCase();
      if (/security|traversal|inject|auth|xss|csrf|secret|sanitiz|validat/.test(text)) {
        securityPenalty += sug.severity === 'blocker' ? 28 : sug.severity === 'major' ? 18 : 8;
      }
      if (/race|concurrent|crash|error|exception|null|undefined|timeout|retry|leak/.test(text)) {
        reliabilityPenalty += sug.severity === 'blocker' ? 24 : sug.severity === 'major' ? 15 : 8;
      }
      if (sug.severity === 'blocker') {
        accuracyPenalty += 22;
        risks.push({ level: 'high', title: sug.title, detail: sug.detail });
      } else if (sug.severity === 'major') {
        accuracyPenalty += 14;
        risks.push({ level: 'med', title: sug.title, detail: sug.detail });
      } else {
        minorStyleCount += 1;
      }
    }
    for (const c of dec.customComments) {
      minorStyleCount += 1;
      reviewerTakeaways.push(`💬 ${c.file !== '(general)' ? `${c.file.split('/').pop()}:${c.line} — ` : ''}${c.body.trim().slice(0, 90)}`);
    }
  }

  const hasTests = files.some((f) => f.isTest || /test|spec/i.test(f.file));
  const totalFiles = files.length;

  const architectureScore = clampScore(94 - bpBad * 28 - (totalFiles > 14 ? 8 : 0) + (bpOk > 0 ? 3 : 0));
  const securityScore = clampScore(96 - sabBlockers * 34 - sabMajors * 18 - securityPenalty);
  const accuracyScore = clampScore(95 - codeBad * 12 - accuracyPenalty - sabMajors * 8);
  const reliabilityScore = clampScore(92 - sabBlockers * 18 - sabOther * 10 - reliabilityPenalty - (hasTests ? 0 : 12));
  const styleScore = clampScore(94 - minorStyleCount * 6 - (totalFiles > 18 ? 6 : 0));

  const categories: PrQualityCategory[] = [
    {
      id: 'architecture',
      label: 'Architecture',
      score: architectureScore,
      grade: scoreToGrade(architectureScore),
      note: bpBad > 0 ? `${bpBad} design concern(s) flagged` : bpOk > 0 ? 'System design approved' : `${totalFiles} file(s) touched`,
    },
    {
      id: 'security',
      label: 'Security',
      score: securityScore,
      grade: scoreToGrade(securityScore),
      note: sabBlockers > 0 ? `${sabBlockers} critical exposure(s)` : securityPenalty > 0 ? 'Validation / trust gaps found' : 'No security blockers flagged',
    },
    {
      id: 'accuracy',
      label: 'Accuracy & Logic',
      score: accuracyScore,
      grade: scoreToGrade(accuracyScore),
      note: codeBad > 0 || accuracyPenalty > 0 ? `${codeBad} flagged fragment(s)` : 'Logic looks solid so far',
    },
    {
      id: 'reliability',
      label: 'Reliability',
      score: reliabilityScore,
      grade: scoreToGrade(reliabilityScore),
      note: !hasTests ? 'No test files in diff' : reliabilityPenalty > 0 ? 'Error / edge-case handling gaps' : 'Tests included, low failure risk',
    },
    {
      id: 'style',
      label: 'Style & Clarity',
      score: styleScore,
      grade: scoreToGrade(styleScore),
      note: minorStyleCount > 0 ? `${minorStyleCount} polish note(s)` : 'Clean & readable diff',
    },
  ];

  const overallScore = clampScore(
    architectureScore * 0.22 + securityScore * 0.25 + accuracyScore * 0.23 + reliabilityScore * 0.18 + styleScore * 0.12,
  );

  // Deduplicate risks by title
  const seenRisk = new Set<string>();
  const uniqueRisks = risks.filter((r) => {
    const k = r.title.toLowerCase();
    if (seenRisk.has(k)) return false;
    seenRisk.add(k);
    return true;
  }).slice(0, 6);

  return {
    overallScore,
    overallGrade: scoreToGrade(overallScore),
    categories,
    risks: uniqueRisks,
    reviewerTakeaways: reviewerTakeaways.slice(0, 8),
  };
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

  // Wszystkie zdecydowane rolki (zarówno Bad, jak i OK jeśli reviewer zaznaczył sugestie „what may be wrong")
  const decidedReels = session.reels.filter((r) => !!session.decisions[r.id]);
  for (const r of decidedReels) {
    const d = session.decisions[r.id];
    const firstSeg = r.segments.find((s) => s.changed) ?? r.segments[0];
    const firstSourceRef = r.sourceRefs?.[0];
    const defaultAnchor: Anchor | undefined = firstSeg
      ? { file: firstSeg.file, line: firstSeg.startLine, side: firstSeg.side }
      : firstSourceRef
        ? { file: firstSourceRef.file, line: firstSourceRef.line, side: firstSourceRef.side }
        : undefined;
    for (const sid of d.chosenSuggestionIds) {
      const s = r.suggestions.find((x) => x.id === sid);
      if (!s) continue;
      const a = s.anchor ?? defaultAnchor;
      place(a, `**${s.title}** _(${s.severity})_\n\n${s.detail}`, firstSeg?.file ?? firstSourceRef?.file, s.severity);
      const loc = a ? `${a.file}:${a.line}` : firstSeg?.file ?? firstSourceRef?.file ?? r.title;
      highlights.push(`- \`${loc}\` _(${s.severity})_ — **${s.title}**`);
    }

    // Jeśli odrzucono kartę warstwową bez zaznaczonych sugestii, mapujemy jej sourceRefs na naturalne komentarze per-linia (bez żargonu narzędzia)
    if (d.verdict === 'bad' && r.kind === 'stage' && d.chosenSuggestionIds.length === 0 && d.customComments.length === 0) {
      const sev: Severity = r.story?.exploit?.severity ?? 'major';
      const title = r.story?.headline ?? r.title;
      const detail =
        (session.earlyExit?.reelId === r.id && session.earlyExit.reason) ||
        r.story?.exploit?.mitigation ||
        r.story?.exploit?.impact ||
        r.story?.body ||
        r.intro.what;
      const refs = r.sourceRefs?.length ? r.sourceRefs : defaultAnchor ? [{ ...defaultAnchor, reason: undefined }] : [];
      if (refs.length) {
        for (const ref of refs) {
          place(
            { file: ref.file, line: ref.line, side: ref.side },
            `**${title}**\n\n${detail}`,
            ref.file,
            sev,
          );
          highlights.push(`- \`${ref.file}:${ref.line}\` — **${title}**`);
        }
      } else {
        place(undefined, `**${title}** — ${detail}`, r.componentLabel ?? r.title, sev);
        highlights.push(`- **${title}**`);
      }
    }

    for (const c of d.customComments) placeCustom(c);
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
  const quality = computeQualityAssessment(session, files);
  const preview: PublishPreview = { body, inline, folded, recommendation, quality };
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
