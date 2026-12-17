import type { PrMap, Reel, RewriteCommentRequest } from '@dr/shared';
import type { Piece } from '../render.js';
import type { DraftComments, IntroSlide, RawReel, RawStageReel, RewriteCommentResult } from './schemas.js';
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

  async stageDecks(ctx: EngineContext): Promise<RawStageReel[]> {
    await delay(140);
    const files = ctx.files;
    const firstChanged = (predicate?: (f: string, line: string) => boolean) => {
      for (const f of files) {
        for (const h of f.hunks) {
          for (const l of h.lines) {
            if (l.kind === 'add' && (!predicate || predicate(f.file, l.text))) {
              return { file: f.file, line: l.no, side: l.side as 'L' | 'R', text: l.text.trim() };
            }
          }
        }
      }
      const f0 = files[0];
      const l0 = f0?.hunks[0]?.lines.find((l) => l.kind !== 'ctx') ?? f0?.hunks[0]?.lines[0];
      return f0 && l0 ? { file: f0.file, line: l0.no, side: l0.side as 'L' | 'R', text: l0.text.trim() } : null;
    };

    const webFiles = files.filter((f) => f.file.startsWith('web/'));
    const serverFiles = files.filter((f) => f.file.startsWith('server/src/'));
    const sharedFiles = files.filter((f) => f.file.startsWith('shared/'));

    const nodes: NonNullable<IntroSlide['blueprint']>['nodes'] = [];
    const edges: NonNullable<IntroSlide['blueprint']>['edges'] = [];

    if (webFiles.length) {
      nodes.push({
        id: 'web',
        label: webFiles[0].file.split('/').pop() ?? 'Web UI',
        layer: 'client',
        status: webFiles.some((f) => f.status === 'added') ? 'new' : 'modified',
        role: `Frontend entry (${webFiles.length} file${webFiles.length === 1 ? '' : 's'}) triggering API calls and rendering UI state.`,
      });
    }
    if (serverFiles.length) {
      nodes.push({
        id: 'api',
        label: 'HTTP Routes',
        layer: 'api',
        status: 'modified',
        role: 'Exposes new REST endpoints and bridges HTTP payloads to domain logic.',
      });
      nodes.push({
        id: 'logic',
        label: serverFiles.find((f) => !f.file.endsWith('index.ts'))?.file.split('/').pop() ?? 'Domain Store',
        layer: 'logic',
        status: serverFiles.some((f) => f.status === 'added') ? 'new' : 'modified',
        role: 'Core business logic, filtering, and persistence boundary.',
      });
    }
    if (sharedFiles.length) {
      nodes.push({
        id: 'shared',
        label: 'Shared Contract',
        layer: 'shared',
        status: 'modified',
        role: 'TypeScript interfaces shared across web and server.',
      });
    }
    if (nodes.length < 2) {
      nodes.push(
        { id: 'entry', label: files[0]?.file.split('/').pop() ?? 'Module A', layer: 'logic', status: 'modified', role: 'Primary modified module.' },
        { id: 'target', label: files[1]?.file.split('/').pop() ?? 'Downstream', layer: 'storage', status: 'existing', role: 'Consumes the updated contract.' },
      );
      edges.push({ from: 'entry', to: 'target', label: 'updates' });
    } else {
      if (webFiles.length && serverFiles.length) edges.push({ from: 'web', to: 'api', label: 'HTTP JSON' });
      if (serverFiles.length) edges.push({ from: 'api', to: 'logic', label: 'delegates' });
      if (sharedFiles.length && serverFiles.length) edges.push({ from: 'shared', to: 'api', label: 'types' });
      if (sharedFiles.length && webFiles.length) edges.push({ from: 'shared', to: 'web', label: 'types' });
    }

    const primaryRef = firstChanged();
    const cards: RawStageReel[] = [
      {
        stage: 'blueprint',
        componentLabel: ctx.prMap?.modules[0]?.name ?? 'System Architecture',
        slide: {
          style: 'blueprint',
          emoji: '🏗️',
          headline: 'Responsibilities: Where this PR plugs into the system',
          body: 'Static module boundaries and data dependencies — click any box to trace its connections.',
          blueprint: { nodes, edges },
        },
        sourceRefs: primaryRef ? [{ file: primaryRef.file, line: primaryRef.line, side: primaryRef.side, reason: 'Primary architectural entry point' }] : [],
        suggestions: primaryRef
          ? [
              {
                title: 'Re-evaluate module boundary & persistence strategy',
                detail: 'Consider whether this feature should live in a dedicated store or inside the existing session state.',
                severity: 'major',
                anchor: { file: primaryRef.file, line: primaryRef.line, side: primaryRef.side },
              },
            ]
          : [],
      },
      {
        stage: 'blueprint',
        componentLabel: 'Runtime Scenario & Dynamics',
        slide: {
          style: 'filmstrip',
          emoji: '🎬',
          headline: 'How It Runs: End-to-End Request & State Flow',
          body: 'Step-by-step runtime dynamics showing how a user action travels from UI through API to persistence.',
          filmstrip: {
            frames: [
              {
                step: '1',
                actor: webFiles[0]?.file.split('/').pop() ?? 'Client UI',
                action: 'User triggers action & dispatches HTTP request',
                status: 'ok',
                detail: 'Calls typed helper in web/src/api.ts',
              },
              {
                step: '2',
                actor: 'Fastify API',
                action: 'Receives payload & checks session existence',
                status: 'warn',
                detail: 'Validates session ID via need(), forwards body to store',
              },
              {
                step: '3',
                actor: serverFiles.find((f) => !f.file.endsWith('index.ts'))?.file.split('/').pop() ?? 'Domain Store',
                action: 'Reads JSON, mutates collection & writes back',
                status: 'ok',
                detail: 'Persists per-session file on disk & computes summary',
              },
              {
                step: '4',
                actor: 'Client UI',
                action: 'Reloads list & updates badge counter',
                status: 'ok',
                detail: 'Re-fetches session state after mutation completes',
              },
            ],
          },
        },
        sourceRefs: primaryRef ? [{ file: primaryRef.file, line: primaryRef.line, side: primaryRef.side, reason: 'Runtime request flow anchor' }] : [],
      },
      {
        stage: 'blueprint',
        componentLabel: 'Persistence & Trade-offs',
        slide: {
          style: 'duel',
          emoji: '⚔️',
          headline: 'Architecture Duel: Dedicated Store vs Embedded State',
          body: 'Author introduced an isolated store instead of extending the core session schema.',
          duel: {
            chosen: {
              title: 'Dedicated per-session JSON files',
              pros: ['Zero risk of bloating core session payload', 'Simple CRUD lifecycle'],
              cons: ['Separate file I/O & sync surface', 'Needs explicit path sanitization'],
            },
            alternative: {
              title: 'Embedded inside Session object',
              pros: ['Atomic save with session state', 'Automatic SSE broadcast'],
              cons: ['Couples UI feature to core session schema'],
            },
            verdict: 'Clean isolation, provided file paths and concurrent writes are hardened.',
          },
        },
        sourceRefs: primaryRef ? [{ file: primaryRef.file, line: primaryRef.line, side: primaryRef.side, reason: 'Design trade-off anchor' }] : [],
      },
    ];

    // Sabotage #1: detect path.join / filesystem path interpolation
    const pathRef = firstChanged((_f, line) => /path\.join\s*\(.*sessionId|join\s*\(.*id/i.test(line));
    if (pathRef) {
      cards.push({
        stage: 'sabotage',
        componentLabel: 'Filesystem Boundary',
        slide: {
          style: 'exploit',
          emoji: '🧨',
          headline: 'Path Traversal via Unsanitized ID',
          body: 'If a caller passes "../" in sessionId, path.join resolves outside the intended directory.',
          exploit: {
            attack: 'GET /api/sessions/..%2F..%2Fsecrets/bookmarks',
            target: `${pathRef.file}:${pathRef.line}`,
            impact: 'Reads or overwrites arbitrary .json files outside the bookmarks directory.',
            severity: 'blocker',
            mitigation: 'Sanitize ID with basename/allowlist regex or verify resolved path stays inside this.dir.',
          },
        },
        sourceRefs: [{ file: pathRef.file, line: pathRef.line, side: pathRef.side, reason: 'Unsanitized ID passed directly to path.join' }],
        suggestions: [
          {
            title: 'Prevent path traversal when building file path',
            detail: 'Validate sessionId against /^[a-zA-Z0-9_-]+$/ or check path.resolve stays within this.dir.',
            severity: 'blocker',
            anchor: { file: pathRef.file, line: pathRef.line, side: pathRef.side },
          },
        ],
      });
    }

    // Sabotage #2: detect unvalidated req.body cast
    const castRef = firstChanged((_f, line) => /req\.body\s+as\s+/i.test(line));
    if (castRef) {
      cards.push({
        stage: 'sabotage',
        componentLabel: 'HTTP Input Validation',
        slide: {
          style: 'exploit',
          emoji: '🤡',
          headline: 'Unvalidated POST Body Cast',
          body: 'The route casts req.body directly instead of validating with Zod like sibling endpoints.',
          exploit: {
            attack: 'POST /bookmarks with { "file": "", "line": -999, "note": 123 }',
            target: `${castRef.file}:${castRef.line}`,
            impact: 'Throws unhandled TypeError on .trim() or persists corrupt negative line numbers.',
            severity: 'major',
            mitigation: 'Parse req.body with a strict Zod schema (non-empty file, positive int line, enum priority).',
          },
        },
        sourceRefs: [{ file: castRef.file, line: castRef.line, side: castRef.side, reason: 'Unsafe type assertion on untrusted req.body' }],
        suggestions: [
          {
            title: 'Validate POST payload with Zod schema',
            detail: 'Replace `req.body as ...` with a Zod schema checking file, positive line, note, and priority.',
            severity: 'major',
            anchor: { file: castRef.file, line: castRef.line, side: castRef.side },
          },
        ],
      });
    }

    // Sabotage #3: fallback chaos card if neither pattern matched (or for UX error handling)
    const uiErrRef = firstChanged((f, line) => f.startsWith('web/') && /await\s+(delete|toggle)/i.test(line));
    if (uiErrRef || cards.filter((c) => c.stage === 'sabotage').length === 0) {
      const ref = uiErrRef ?? primaryRef;
      cards.push({
        stage: 'sabotage',
        componentLabel: uiErrRef ? 'UI Error Handling' : 'Edge-Case Resilience',
        slide: {
          style: 'filmstrip',
          emoji: '🎬',
          headline: uiErrRef ? 'User Storyboard: What if DELETE fails?' : 'Request Storyboard: Happy Path vs Failure',
          body: uiErrRef
            ? 'Clicking Delete or Resolve fires an async call without try/catch or error feedback.'
            : 'Tracing a request end-to-end reveals an unhandled error path.',
          filmstrip: {
            frames: [
              { step: '1', actor: 'Reviewer', action: 'Clicks Delete / Resolve', status: 'ok' },
              { step: '2', actor: 'API', action: 'Returns 500 or network drop', status: 'warn', detail: 'Transient backend failure' },
              { step: '3', actor: 'UI', action: 'Unhandled promise rejection', status: 'boom', detail: 'No toast, no rollback, silent failure' },
            ],
          },
        },
        sourceRefs: ref ? [{ file: ref.file, line: ref.line, side: ref.side, reason: 'Missing try/catch and user error feedback' }] : [],
        suggestions: ref
          ? [
              {
                title: 'Handle async errors in UI action handlers',
                detail: 'Wrap toggle/delete calls in try/catch and surface an inline error or toast to the user.',
                severity: 'minor',
                anchor: { file: ref.file, line: ref.line, side: ref.side },
              },
            ]
          : [],
      });
    }

    return cards;
  }
}
