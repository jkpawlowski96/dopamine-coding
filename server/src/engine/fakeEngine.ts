import type { PrMap, Reel, RewriteCommentRequest } from '@dr/shared';
import type { Piece } from '../render.js';
import type { DraftComments, IntroSlide, RawReel, RewriteCommentResult } from './schemas.js';
import type { CommentSeed, DecisionNote, EngineContext, ReviewEngine } from './types.js';

const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Deterministyczny silnik bez AI: do rozwoju UI i testów end-to-end (DC_ENGINE=fake). */
export class FakeEngine implements ReviewEngine {
  async mapPr(ctx: EngineContext): Promise<PrMap> {
    await delay(200);
    return {
      summary: `[fake] ${ctx.pr.title}`,
      modules: [{ name: 'all', files: ctx.files.map((f) => f.file), role: 'wszystko' }],
      designDecisions: ['[fake] decyzja przykładowa'],
      dependencies: [],
    };
  }

  async reelsForBatch(_ctx: EngineContext, batch: Piece[], _opts: { fast?: boolean } = {}): Promise<RawReel[]> {
    await delay(300);
    const out: RawReel[] = [];
    for (const p of batch) {
      // celowo pomijamy ostatni hunk każdego pliku z >1 hunkiem, żeby przećwiczyć rolki awaryjne
      const hunks = p.hunks.length > 1 ? p.hunks.slice(0, -1) : p.hunks;
      for (const h of hunks) {
        const nos = h.lines.map((l) => l.no);
        const first = h.lines.find((l) => l.kind !== 'ctx') ?? h.lines[0];
        const idx = out.length;
        const styleCycle = ['bug_hunt', 'before_after', 'edge_cases', 'perf_cost', 'contract_check', 'spotlight'] as const;
        const style = styleCycle[idx % styleCycle.length];
        const widget =
          style === 'bug_hunt'
            ? { risk: 'high' as const, trigger: '[fake] Fails silently when upstream times out.' }
            : style === 'before_after'
              ? { before: '[fake] Fails on first blip.', after: '[fake] Retries 3 times with backoff.' }
              : style === 'edge_cases'
                ? { cases: [{ scenario: 'Null input', status: 'warn' as const, note: 'Check guard' }, { scenario: 'Happy path', status: 'ok' as const }] }
                : style === 'perf_cost'
                  ? { metrics: [{ value: '60s', label: 'Cache TTL' }, { value: '3x', label: 'Max attempts' }] }
                  : style === 'contract_check'
                    ? { contract: [{ kind: 'in' as const, text: 'Accepts optional retry config' }, { kind: 'invariant' as const, text: 'Throws original error on last try' }] }
                    : undefined;
        out.push({
          kind: 'hunk',
          style,
          widget,
          title: `${p.file.file}: ${h.header.replace(/^@@.*?@@ ?/, '') || 'zmiana'}`,
          intro: { what: '[fake] Sample fragment.', why: '[fake] Changes behaviour.', watch: '[fake] Error handling.' },
          refs: [{ file: p.file.file, side: 'R', start: Math.min(...nos), end: Math.max(...nos) }],
          suggestions: [
            { title: 'Brak obsługi błędu', detail: 'Wynik wywołania nie jest sprawdzany.', severity: 'major' },
            { title: 'Niejasna nazwa', detail: 'Nazwa nie oddaje intencji.', severity: 'minor' },
          ],
          notes: [{ title: 'Context', body: '[fake] What the unchanged caller expects from this line.', tone: 'info', ref: 0, line: first.no, side: first.side }],
        });
      }
    }
    return out;
  }

  async regenerate(_ctx: EngineContext, old: Reel, _skipped: string[] = [], mode: 'skip' | 'unsure' = 'skip'): Promise<RawReel[]> {
    await delay(300);
    return [
      {
        kind: old.segments.length ? 'hunk' : 'decision',
        title: `${old.title} (${mode === 'unsure' ? 'explained simpler' : 'another view'})`,
        intro: { what: '[fake] Fresh take.', why: '[fake] Same code, different angle.', watch: '[fake] Edge cases.' },
        refs: old.segments.map((s) => ({ file: s.file, side: s.side, start: s.startLine, end: s.endLine })),
        suggestions: [{ title: 'Alternative angle', detail: 'Looks fine from this side.', severity: 'info' }],
      },
    ];
  }

  async introSlides(ctx: EngineContext): Promise<IntroSlide[]> {
    await delay(50);
    return [
      { style: 'statement', emoji: '🎯', headline: '[fake] What this PR does', body: `[fake] ${ctx.pr.title}. It changes how things work.`, highlight: 'changes' },
      { style: 'flow', emoji: '🔀', headline: '[fake] How it flows', body: '[fake] From request to status.', steps: [{ emoji: '📨', label: 'Request' }, { emoji: '⏳', label: 'Wait' }, { emoji: '✅', label: 'Status' }] },
      { style: 'compare', emoji: '⚖️', headline: '[fake] Before vs after', body: '[fake] One rule changes.', before: '[fake] Stays open forever.', after: '[fake] Moves to no response.' },
      { style: 'stat', emoji: '📊', headline: '[fake] By the numbers', body: '[fake] Expected impact.', stats: [{ value: '54', label: 'SSRs move' }] },
      { style: 'risks', emoji: '🚨', headline: '[fake] Watch-outs', body: '[fake] Things mentioned in PR description.', risks: [{ level: 'high', label: 'Backwards compat', detail: 'Old payloads still arrive during deploy.' }] },
      { style: 'flow', emoji: '❌', headline: '[fake] Broken flow', body: '[fake] No steps → statement.', steps: [] },
    ];
  }

  async expandIntroSlide(_ctx: EngineContext, target: Reel, _existingHeadlines: string[], maxSlides: number): Promise<IntroSlide[]> {
    await delay(80);
    const topic = target.story?.headline ?? target.title;
    const slides: IntroSlide[] = [
      {
        style: 'list',
        emoji: '🔍',
        headline: `[fake] Closer look: ${topic}`,
        body: '[fake] Broken down step by step so it is easier to follow.',
        points: ['First piece explained plainly', 'Second piece and how it connects'],
      },
      {
        style: 'compare',
        emoji: '⚖️',
        headline: `[fake] Concrete example for ${topic}`,
        body: '[fake] Side-by-side mental model.',
        before: '[fake] Previously handled implicitly.',
        after: '[fake] Now handled explicitly with clear guards.',
      },
    ];
    return slides.slice(0, Math.max(1, maxSlides));
  }

  async moreIntroSlides(ctx: EngineContext, _existingHeadlines: string[], maxSlides: number): Promise<IntroSlide[]> {
    await delay(80);
    const complicated = (ctx.introFeedback ?? []).filter((f) => f.status === 'complicated').map((f) => f.headline);
    const slides: IntroSlide[] = [
      {
        style: 'scope',
        emoji: '🧭',
        headline: complicated.length ? `[fake] Deep context: ${complicated[0]}` : '[fake] Scope boundaries',
        body: '[fake] What is included vs left for follow-up.',
        inScope: ['Core logic update', 'Focused error guards'],
        outOfScope: ['Unrelated refactors', 'Schema migrations'],
      },
      {
        style: 'timeline',
        emoji: '🗺️',
        headline: '[fake] Rollout & verification',
        body: '[fake] How this change lands safely.',
        milestones: [
          { tag: 'Step 1', label: 'Merge & run CI checks' },
          { tag: 'Step 2', label: 'Verify behavior in staging' },
        ],
      },
    ];
    return slides.slice(0, Math.max(1, maxSlides));
  }

  async quickReels(ctx: EngineContext): Promise<RawReel[]> {
    await delay(50);
    return ctx.files
      .filter((f) => !f.binary && f.hunks.length)
      .slice(0, 3)
      .map((f) => {
        const h = f.hunks[0];
        const nos = h.lines.filter((l) => l.side === 'R').map((l) => l.no);
        return {
          kind: 'hunk' as const,
          title: `[fake] quick: ${f.file}`,
          intro: { what: '[fake] Quick reel.', why: '[fake] Fast mode.', watch: '[fake] One thing.' },
          refs: nos.length ? [{ file: f.file, side: 'R' as const, start: Math.min(...nos), end: Math.max(...nos) }] : [],
          suggestions: [{ title: 'Quick check', detail: '[fake] Looks simple.', severity: 'info' as const }],
        };
      });
  }

  async nextRound(ctx: EngineContext, round: number, history: DecisionNote[]): Promise<RawReel[]> {
    await delay(300);
    const f = ctx.files.find((x) => !x.binary && x.hunks.length);
    return [
      {
        kind: 'decision',
        title: `Runda ${round}: czy podejście jest słuszne?`,
        intro: { what: `[fake] Round ${round} decision.`, why: `${history.filter((h) => h.verdict === 'bad').length} reels were marked bad.`, watch: 'Is the chosen approach right?' },
        refs: f ? [{ file: f.file, side: 'R', start: f.hunks[0].lines[0].no, end: f.hunks[0].lines[0].no + 3 }] : [],
        suggestions: [{ title: 'Alternatywa byłaby prostsza', detail: 'Rozważ użycie istniejącego helpera.', severity: 'info' }],
      },
    ];
  }

  async draftComments(ctx: EngineContext, seeds: CommentSeed[], foldedNotes: string[]): Promise<DraftComments> {
    await delay(100);
    return {
      summary: `[fake] Thanks for the PR (${ctx.pr.title})! Left ${seeds.length} inline note(s)${foldedNotes.length ? ` and ${foldedNotes.length} general note(s)` : ''}.`,
      comments: seeds.map((s) => ({
        path: s.path,
        line: s.line,
        side: s.side,
        body: `[fake polished] ${s.note}`,
      })),
    };
  }

  async rewriteComment(_ctx: EngineContext, req: RewriteCommentRequest): Promise<RewriteCommentResult> {
    await delay(120);
    const hint = req.userPrompt?.trim() ? ` (prompt: "${req.userPrompt.trim()}")` : '';
    return {
      body: `[fake rewritten${hint}] ${req.currentBody}`,
    };
  }
}
