import { describe, expect, it } from 'vitest';
import {
  AI_STORY_STYLES,
  REEL_STYLES,
  REEL_STYLE_CATALOG,
  STORY_SLIDE_CATALOG,
  formatReelCatalogForAi,
  formatStoryCatalogForAi,
} from '@dr/shared';
import { normalizeSlide } from '../src/intro.js';
import { buildReels, normalizeReelStyleAndWidget, synthesizeLayoutFromLight } from '../src/reels.js';
import { parseDiff } from '../src/diff.js';

describe('15 intro/stage slide variants & 10 code review reel styles catalog', () => {
  it('defines exactly 15 AI story slide styles and 10 code review reel styles with compact AI prompt specs', () => {
    expect(STORY_SLIDE_CATALOG).toHaveLength(15);
    expect(AI_STORY_STYLES).toHaveLength(15);
    expect(new Set(AI_STORY_STYLES).size).toBe(15);

    expect(REEL_STYLE_CATALOG).toHaveLength(10);
    expect(REEL_STYLES).toHaveLength(10);
    expect(new Set(REEL_STYLES).size).toBe(10);

    const storyPrompt = formatStoryCatalogForAi();
    for (const s of AI_STORY_STYLES) {
      expect(storyPrompt).toContain(`"${s}"`);
    }

    const reelPrompt = formatReelCatalogForAi();
    for (const r of REEL_STYLES) {
      expect(reelPrompt).toContain(`"${r}"`);
    }
  });

  it('normalizes the new intro slide variants (risks, scope, timeline) and degrades empty data to statement', () => {
    const risks = normalizeSlide({
      style: 'risks',
      emoji: '🚨',
      headline: 'Rollout caveats',
      body: 'Watch these during deploy.',
      risks: [{ level: 'high', label: 'DB migration', detail: 'Run before app rollout' }],
    });
    expect(risks.style).toBe('risks');
    expect(risks.risks).toHaveLength(1);

    const scope = normalizeSlide({
      style: 'scope',
      emoji: '🧭',
      headline: 'PR scope',
      body: 'Kept intentionally small.',
      inScope: ['Retry helper'],
      outOfScope: ['Persistent cache'],
    });
    expect(scope.style).toBe('scope');
    expect(scope.inScope).toEqual(['Retry helper']);
    expect(scope.outOfScope).toEqual(['Persistent cache']);

    const timeline = normalizeSlide({
      style: 'timeline',
      emoji: '🗺️',
      headline: 'Rollout steps',
      body: 'Two-phase deploy.',
      milestones: [
        { tag: 'Phase 1', label: 'Ship behind flag' },
        { tag: 'Phase 2', label: 'Flip to 100%' },
      ],
    });
    expect(timeline.style).toBe('timeline');
    expect(timeline.milestones).toHaveLength(2);

    // Missing required fields -> falls back safely to statement
    expect(
      normalizeSlide({
        style: 'scope',
        emoji: '🧭',
        headline: 'Missing outOfScope',
        body: 'Should degrade cleanly.',
        inScope: ['Only in'],
      }).style,
    ).toBe('statement');
  });

  it('normalizes all 10 reel styles & widgets and degrades incomplete widgets to spotlight', () => {
    expect(normalizeReelStyleAndWidget('spotlight', undefined)).toEqual({ style: 'spotlight' });
    expect(
      normalizeReelStyleAndWidget('bug_hunt', { risk: 'critical', trigger: 'Deadlocks under concurrent refresh.' }),
    ).toEqual({
      style: 'bug_hunt',
      widget: { risk: 'critical', trigger: 'Deadlocks under concurrent refresh.' },
    });
    expect(
      normalizeReelStyleAndWidget('before_after', { before: 'Crashes on 503', after: 'Retries 3x' }),
    ).toEqual({
      style: 'before_after',
      widget: { before: 'Crashes on 503', after: 'Retries 3x' },
    });
    expect(
      normalizeReelStyleAndWidget('flow_trace', { steps: [{ emoji: '1️⃣', label: 'Parse' }, { emoji: '2️⃣', label: 'Cache' }] }),
    ).toEqual({
      style: 'flow_trace',
      widget: { steps: [{ emoji: '1️⃣', label: 'Parse' }, { emoji: '2️⃣', label: 'Cache' }] },
    });
    expect(
      normalizeReelStyleAndWidget('contract_check', { contract: [{ kind: 'breaking', text: 'Requires non-empty token' }] }),
    ).toEqual({
      style: 'contract_check',
      widget: { contract: [{ kind: 'breaking', text: 'Requires non-empty token' }] },
    });
    expect(
      normalizeReelStyleAndWidget('blast_radius', { impacts: [{ target: 'sessions.ts', note: 'Stale headSha', level: 'high' }] }),
    ).toEqual({
      style: 'blast_radius',
      widget: { impacts: [{ target: 'sessions.ts', note: 'Stale headSha', level: 'high' }] },
    });
    expect(
      normalizeReelStyleAndWidget('edge_cases', { cases: [{ scenario: 'Empty list', status: 'missing', note: 'Throws' }] }),
    ).toEqual({
      style: 'edge_cases',
      widget: { cases: [{ scenario: 'Empty list', status: 'missing', note: 'Throws' }] },
    });
    expect(
      normalizeReelStyleAndWidget('security_guard', { checks: [{ label: 'Shell escaping', status: 'risk', note: 'Raw arg' }] }),
    ).toEqual({
      style: 'security_guard',
      widget: { checks: [{ label: 'Shell escaping', status: 'risk', note: 'Raw arg' }] },
    });
    expect(
      normalizeReelStyleAndWidget('perf_cost', { metrics: [{ value: '60s', label: 'Cache TTL' }] }),
    ).toEqual({
      style: 'perf_cost',
      widget: { metrics: [{ value: '60s', label: 'Cache TTL' }] },
    });
    expect(
      normalizeReelStyleAndWidget('tradeoff', { pros: ['Simple'], cons: ['No cross-process sync'], alternative: 'Redis' }),
    ).toEqual({
      style: 'tradeoff',
      widget: { pros: ['Simple'], cons: ['No cross-process sync'], alternative: 'Redis' },
    });

    // Incomplete widget -> safely falls back to spotlight
    expect(normalizeReelStyleAndWidget('before_after', { before: 'Only before' })).toEqual({ style: 'spotlight' });
    expect(normalizeReelStyleAndWidget('flow_trace', { steps: [{ label: 'Only 1 step' }] })).toEqual({ style: 'spotlight' });
  });

  it('synthesizes ReelLayout from lightweight notes & links without requiring 12x8 grid coordinates', () => {
    const refToSeg = new Map([
      [0, 0],
      [1, 1],
    ]);
    const layout = synthesizeLayoutFromLight(
      [{ title: 'Invariant', body: 'Caller assumes sorted array.', tone: 'warn', ref: 0, line: 12, side: 'R' }],
      [{ fromRef: 0, fromLine: 14, toRef: 1, toLine: 3, kind: 'calls', label: 'invokes' }],
      refToSeg,
      2,
      true,
    );

    expect(layout.blocks.some((b) => b.type === 'note' && b.title === 'Invariant')).toBe(true);
    expect(layout.links).toHaveLength(2);
    expect(layout.links[0]).toMatchObject({ from: { block: 'code0', line: 12, side: 'R' }, to: { block: 'note0' }, kind: 'conflict' });
    expect(layout.links[1]).toMatchObject({ from: { block: 'code0', line: 14 }, to: { block: 'code1', line: 3 }, kind: 'calls', label: 'invokes' });
  });

  it('builds reels carrying style, widget, and synthesized lightweight notes/links', () => {
    const diff = [
      'diff --git a/a.ts b/a.ts',
      '--- a/a.ts',
      '+++ b/a.ts',
      '@@ -1,2 +1,3 @@',
      ' export function add(a: number, b: number) {',
      '+  if (!Number.isFinite(a)) throw new Error("NaN");',
      '   return a + b;',
      ' }',
    ].join('\n');
    const files = parseDiff(diff);
    const reels = buildReels(
      [
        {
          kind: 'hunk',
          style: 'edge_cases',
          widget: { cases: [{ scenario: 'NaN input', status: 'ok' }, { scenario: 'NaN on b', status: 'missing' }] },
          title: 'Guard against NaN',
          intro: { what: 'Checks a.', why: 'Avoid NaN.', watch: 'b is unchecked.' },
          refs: [{ file: 'a.ts', side: 'R', start: 2, end: 2 }],
          suggestions: [{ title: 'Check b too', detail: 'Only a is validated.', severity: 'major' }],
          notes: [{ title: 'Caller', body: 'Receives user-parsed floats.', tone: 'info', ref: 0, line: 2 }],
        },
      ],
      files,
      undefined,
      1,
      0,
    );

    expect(reels).toHaveLength(1);
    expect(reels[0].style).toBe('edge_cases');
    expect(reels[0].widget?.cases).toHaveLength(2);
    expect(reels[0].layout?.blocks.some((b) => b.type === 'note' && b.title === 'Caller')).toBe(true);
  });
});
