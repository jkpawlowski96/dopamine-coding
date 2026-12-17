import type { AiStoryStyle, ReelStyle } from './types';

/**
 * Deklaratywny katalog slajdów intro (10 wariantów) oraz stylów rolek z kodem (10 wariantów).
 * Jedno źródło prawdy dla:
 *  - krótkiej ściągawki wysyłanej do AI (tani, szybki wybór bez tłumaczenia całej aplikacji),
 *  - walidacji/normalizacji po stronie serwera,
 *  - renderowania wyspecjalizowanych komponentów i układów w UI.
 */

export interface StorySlideSpec {
  id: AiStoryStyle;
  emoji: string;
  /** Krótki opis dla AI: kiedy wybrać ten wariant slajdu */
  aiWhen: string;
  /** Krótka specyfikacja wymaganych pól JSON */
  aiFields: string;
}

export const STORY_SLIDE_CATALOG: readonly StorySlideSpec[] = [
  {
    id: 'statement',
    emoji: '🎯',
    aiWhen: 'plain context, motivation, or summary',
    aiFields: 'body (2-4 short sentences, max 60 words) + optional highlight (1-3 words)',
  },
  {
    id: 'quote',
    emoji: '💬',
    aiWhen: 'key rationale or quote straight from the PR description (max 1 per PR)',
    aiFields: 'body (verbatim/key sentence) + optional highlight',
  },
  {
    id: 'list',
    emoji: '📋',
    aiWhen: '2-5 discrete parts of the change or takeaways',
    aiFields: 'points (2-5 items, max 12 words each) + 1-sentence caption body',
  },
  {
    id: 'stat',
    emoji: '📊',
    aiWhen: 'concrete numbers/metrics/limits explicitly present in the description',
    aiFields: 'stats (1-3 items: { value, label max 6 words }) + 1-sentence caption body',
  },
  {
    id: 'compare',
    emoji: '⚖️',
    aiWhen: 'clear before vs after behavior shift',
    aiFields: 'before (1 sentence) + after (1 sentence) + 1-sentence caption body',
  },
  {
    id: 'flow',
    emoji: '🔀',
    aiWhen: 'process, request lifecycle, or data pipeline',
    aiFields: 'steps (2-6 items: { emoji?, label max 5 words }) + 1-sentence caption body',
  },
  {
    id: 'question',
    emoji: '❓',
    aiWhen: 'open question or design trade-off raised by the author',
    aiFields: 'headline (the question) + body (1-2 context sentences)',
  },
  {
    id: 'risks',
    emoji: '🚨',
    aiWhen: 'caveats, migrations, feature flags, or rollout watch-outs mentioned in PR',
    aiFields: 'risks (2-4 items: { level: "high"|"med"|"low", label max 8 words, detail? max 14 words }) + caption body',
  },
  {
    id: 'scope',
    emoji: '🧭',
    aiWhen: 'what this PR includes vs what is explicitly out of scope / follow-up',
    aiFields: 'inScope (1-4 short items) + outOfScope (1-4 short items) + caption body',
  },
  {
    id: 'timeline',
    emoji: '🗺️',
    aiWhen: 'rollout sequence, migration order, or test/verification steps',
    aiFields: 'milestones (2-4 items: { tag e.g. "Step 1", label max 8 words, detail? max 14 words }) + caption body',
  },
  {
    id: 'blueprint',
    emoji: '🏗️',
    aiWhen: 'system architecture map showing layers, modules, and how data/dependencies flow',
    aiFields: 'blueprint: { nodes (3-6: { id, label, layer: "client"|"api"|"logic"|"storage"|"shared", status: "new"|"modified"|"existing", role }), edges (2-6: { from, to, label? }) } + caption body',
  },
  {
    id: 'duel',
    emoji: '⚔️',
    aiWhen: 'architectural trade-off 1v1: chosen approach vs realistic alternative',
    aiFields: 'duel: { chosen: { title, pros (1-3), cons (1-3) }, alternative: { title, pros (1-3), cons (1-3) }, verdict? } + caption body',
  },
  {
    id: 'exploit',
    emoji: '🧨',
    aiWhen: 'sabotage / red-team / edge-case failure scenario showing bad input -> impact',
    aiFields: 'exploit: { attack, target, impact, severity: "blocker"|"major"|"minor", mitigation? } + caption body',
  },
  {
    id: 'filmstrip',
    emoji: '🎬',
    aiWhen: 'step-by-step request lifecycle or user interaction storyboard highlighting gaps',
    aiFields: 'filmstrip: { frames (3-5: { step, actor, action, status: "ok"|"warn"|"boom", detail? }) } + caption body',
  },
  {
    id: 'blast_radius',
    emoji: '📡',
    aiWhen: 'concentric blast radius showing core change, direct dependents, and ripple effects',
    aiFields: 'blastRadius: { center, direct (1-4: { name, note }), ripple (1-4: { name, note }) } + caption body',
  },
] as const;

export const AI_STORY_STYLES = STORY_SLIDE_CATALOG.map((s) => s.id) as [AiStoryStyle, ...AiStoryStyle[]];

export const STORY_SLIDE_BY_ID: Record<AiStoryStyle, StorySlideSpec> = Object.fromEntries(
  STORY_SLIDE_CATALOG.map((s) => [s.id, s]),
) as Record<AiStoryStyle, StorySlideSpec>;

export interface ReelStyleSpec {
  id: ReelStyle;
  emoji: string;
  /** Układ geometryczny karty w UI */
  layoutMode: 'balanced' | 'alert-top' | 'delta-top' | 'flow-top' | 'contract-side' | 'impact-top' | 'matrix-split' | 'shield-top' | 'metrics-top' | 'tradeoff-split';
  /** Krótki opis dla AI: kiedy dobrać ten styl rolki do fragmentu kodu */
  aiWhen: string;
  /** Krótka specyfikacja opcjonalnych pól w `widget` */
  aiWidget: string;
}

export const REEL_STYLE_CATALOG: readonly ReelStyleSpec[] = [
  {
    id: 'spotlight',
    emoji: '🎯',
    layoutMode: 'balanced',
    aiWhen: 'clean, straightforward single-hunk change (balanced default)',
    aiWidget: 'no widget needed',
  },
  {
    id: 'bug_hunt',
    emoji: '🐛',
    layoutMode: 'alert-top',
    aiWhen: 'suspicious branch, race condition, null/error bug, or high-risk logic',
    aiWidget: 'widget: { risk: "low"|"med"|"high"|"critical", trigger: "1 sentence: when it breaks" }',
  },
  {
    id: 'before_after',
    emoji: '⚖️',
    layoutMode: 'delta-top',
    aiWhen: 'refactor, behavior swap, condition flip, or algorithm replacement',
    aiWidget: 'widget: { before: "old behavior, 1 sentence", after: "new behavior, 1 sentence" }',
  },
  {
    id: 'flow_trace',
    emoji: '🔀',
    layoutMode: 'flow-top',
    aiWhen: 'multi-step pipeline, async chain, state transition, or caller -> callee flow',
    aiWidget: 'widget: { steps: [{ emoji?, label }] (2-5 short steps) }',
  },
  {
    id: 'contract_check',
    emoji: '📜',
    layoutMode: 'contract-side',
    aiWhen: 'function signature, API endpoint, type/schema, or DB contract change',
    aiWidget: 'widget: { contract: [{ kind: "in"|"out"|"invariant"|"breaking", text }] (2-4 items) }',
  },
  {
    id: 'blast_radius',
    emoji: '💥',
    layoutMode: 'impact-top',
    aiWhen: 'shared helper, config, or core change impacting other callers/modules',
    aiWidget: 'widget: { impacts: [{ target, note, level?: "low"|"med"|"high" }] (2-4 items) }',
  },
  {
    id: 'edge_cases',
    emoji: '🧪',
    layoutMode: 'matrix-split',
    aiWhen: 'validation, parsing, retries, boundaries, loops, or timeout logic',
    aiWidget: 'widget: { cases: [{ scenario, status: "ok"|"warn"|"missing", note? }] (2-4 items) }',
  },
  {
    id: 'security_guard',
    emoji: '🛡️',
    layoutMode: 'shield-top',
    aiWhen: 'auth, permissions, shell/SQL/path handling, secrets, or untrusted input',
    aiWidget: 'widget: { checks: [{ label, status: "pass"|"check"|"risk", note? }] (2-4 items) }',
  },
  {
    id: 'perf_cost',
    emoji: '⚡',
    layoutMode: 'metrics-top',
    aiWhen: 'caching, loops, DB queries, concurrency, memory, or network retry cost',
    aiWidget: 'widget: { metrics: [{ value, label }] (1-3 compact numbers/costs) }',
  },
  {
    id: 'tradeoff',
    emoji: '🏛️',
    layoutMode: 'tradeoff-split',
    aiWhen: 'architectural choice, design decision, abstraction, or policy trade-off',
    aiWidget: 'widget: { pros: [1-3], cons: [1-3], alternative?: "1 short sentence" }',
  },
] as const;

export const REEL_STYLES = REEL_STYLE_CATALOG.map((r) => r.id) as [ReelStyle, ...ReelStyle[]];

export const REEL_STYLE_BY_ID: Record<ReelStyle, ReelStyleSpec> = Object.fromEntries(
  REEL_STYLE_CATALOG.map((r) => [r.id, r]),
) as Record<ReelStyle, ReelStyleSpec>;

/** Kompaktowa 10-liniowa ściągawka slajdów intro dla promptu AI (szybki i tani wybór). */
export function formatStoryCatalogForAi(): string {
  return STORY_SLIDE_CATALOG.map((s) => `- "${s.id}": ${s.aiWhen} -> ${s.aiFields}`).join('\n');
}

/** Kompaktowa 10-liniowa ściągawka stylów rolek dla promptu AI (bez liczenia siatki 12x8!). */
export function formatReelCatalogForAi(): string {
  return REEL_STYLE_CATALOG.map((r) => `- "${r.id}": ${r.aiWhen} -> ${r.aiWidget}`).join('\n');
}
