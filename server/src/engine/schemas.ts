import { z } from 'zod';
import { AI_STORY_STYLES, REEL_STYLES } from '@dr/shared';

export const PrMapSchema = z.object({
  summary: z.string().describe('2-5 zdań: co PR robi i po co'),
  modules: z
    .array(z.object({ name: z.string(), files: z.array(z.string()), role: z.string() }))
    .describe('logiczne grupy zmian'),
  designDecisions: z.array(z.string()).describe('kluczowe decyzje projektowe widoczne w PR'),
  dependencies: z
    .array(z.object({ from: z.string(), to: z.string(), note: z.string() }))
    .describe('zależności między plikami/modułami istotne dla review'),
});

const RefSchema = z.object({
  file: z.string(),
  side: z.enum(['L', 'R']).describe('R = numeracja nowego pliku (add/ctx), L = numeracja starego (del)'),
  start: z.number().int(),
  end: z.number().int(),
  label: z.string().optional().describe('krótki opis roli fragmentu, np. "wywołujący"'),
});

const SuggestionSchema = z.object({
  title: z.string().describe('max 10 words: what may be wrong'),
  detail: z.string().describe('ONE sentence, max 18 words, pointing at the concrete code'),
  severity: z.enum(['info', 'minor', 'major', 'blocker']),
  anchor: z.object({ file: z.string(), line: z.number().int(), side: z.enum(['L', 'R']) }).optional(),
});

const EndpointSchema = z.object({
  block: z.string().describe('id of a block'),
  line: z.number().int().optional().describe('line number inside a code block to anchor the arrow to'),
  side: z.enum(['L', 'R']).optional(),
});

const LayoutSchema = z.object({
  blocks: z.array(
    z.object({
      id: z.string(),
      type: z.enum(['intro', 'code', 'note', 'suggestions']),
      ref: z.number().int().optional().describe('code blocks: index into refs'),
      title: z.string().optional().describe('note blocks: max 5 words'),
      body: z.string().optional().describe('note blocks: ONE sentence, max 22 words'),
      tone: z.enum(['info', 'warn', 'question']).optional(),
      col: z.number().int().describe('1-12'),
      row: z.number().int().describe('1-8'),
      w: z.number().int(),
      h: z.number().int(),
    }),
  ),
  links: z.array(
    z.object({
      from: EndpointSchema,
      to: EndpointSchema,
      kind: z.enum(['calls', 'data', 'depends', 'conflict', 'relates', 'tests']),
      label: z.string().optional().describe('max 3 words'),
    }),
  ),
});

const LightNoteSchema = z.object({
  title: z.string().optional().describe('max 5 words'),
  body: z.string().describe('ONE short sentence, max 22 words: hidden context/invariant/caller expectation'),
  tone: z.enum(['info', 'warn', 'question']).optional(),
  ref: z.number().int().optional().describe('optional index into refs that this note attaches to'),
  line: z.number().int().optional().describe('optional line number inside that ref'),
  side: z.enum(['L', 'R']).optional(),
});

const LightLinkSchema = z.object({
  fromRef: z.number().int().describe('index into refs'),
  fromLine: z.number().int().optional(),
  fromSide: z.enum(['L', 'R']).optional(),
  toRef: z.number().int().describe('index into refs'),
  toLine: z.number().int().optional(),
  toSide: z.enum(['L', 'R']).optional(),
  kind: z.enum(['calls', 'data', 'depends', 'conflict', 'relates', 'tests']),
  label: z.string().optional().describe('max 3 words'),
});

const ReelWidgetSchema = z.object({
  risk: z.enum(['low', 'med', 'high', 'critical']).optional().describe('bug_hunt: risk severity'),
  trigger: z.string().optional().describe('bug_hunt: 1 sentence when/how it fails'),
  before: z.string().optional().describe('before_after: old behavior in 1 short sentence'),
  after: z.string().optional().describe('before_after: new behavior in 1 short sentence'),
  steps: z
    .array(z.object({ emoji: z.string().optional(), label: z.string() }))
    .optional()
    .describe('flow_trace: 2-5 short steps'),
  contract: z
    .array(z.object({ kind: z.enum(['in', 'out', 'invariant', 'breaking']), text: z.string() }))
    .optional()
    .describe('contract_check: 2-4 contract facts'),
  impacts: z
    .array(z.object({ target: z.string(), note: z.string(), level: z.enum(['low', 'med', 'high']).optional() }))
    .optional()
    .describe('blast_radius: 2-4 impacted callers/modules'),
  cases: z
    .array(z.object({ scenario: z.string(), status: z.enum(['ok', 'warn', 'missing']), note: z.string().optional() }))
    .optional()
    .describe('edge_cases: 2-4 boundary scenarios'),
  checks: z
    .array(z.object({ label: z.string(), status: z.enum(['pass', 'check', 'risk']), note: z.string().optional() }))
    .optional()
    .describe('security_guard: 2-4 security/trust checks'),
  metrics: z
    .array(z.object({ value: z.string(), label: z.string() }))
    .optional()
    .describe('perf_cost: 1-3 compact numbers/costs'),
  pros: z.array(z.string()).optional().describe('tradeoff: 1-3 pros'),
  cons: z.array(z.string()).optional().describe('tradeoff: 1-3 cons'),
  alternative: z.string().optional().describe('tradeoff: 1 short sentence describing the alternative'),
});

export const RawReelSchema = z.object({
  kind: z.enum(['intro', 'hunk', 'cross', 'context', 'decision']),
  style: z.enum(REEL_STYLES).optional().describe('pick 1 of 10 reel styles from the catalog to match this change'),
  widget: ReelWidgetSchema.optional().describe('only the fields matching the chosen style'),
  title: z.string().describe('max 8 words'),
  intro: z.object({
    what: z.string().describe('1 sentence, max 20 words: what this fragment is / does'),
    why: z.string().describe('1 sentence, max 20 words: why it is in the PR / what behaviour changes'),
    watch: z.string().describe('1 sentence, max 20 words: the single most important thing to check'),
  }),
  refs: z.array(RefSchema),
  suggestions: z.array(SuggestionSchema),
  notes: z.array(LightNoteSchema).optional().describe('0-2 short context notes (no coordinates needed)'),
  links: z.array(LightLinkSchema).optional().describe('0-4 code-to-code links between refs (no coordinates needed)'),
  layout: LayoutSchema.optional(),
});

export const ReelsResponseSchema = z.object({ reels: z.array(RawReelSchema) });

export type RawReel = z.infer<typeof RawReelSchema>;
export type RawRef = z.infer<typeof RefSchema>;
export type RawLayout = z.infer<typeof LayoutSchema>;
export type RawLightNote = z.infer<typeof LightNoteSchema>;
export type RawLightLink = z.infer<typeof LightLinkSchema>;
export type RawReelWidget = z.infer<typeof ReelWidgetSchema>;

const BlueprintNodeSchema = z.object({
  id: z.string(),
  label: z.string(),
  layer: z.enum(['client', 'api', 'logic', 'storage', 'shared']),
  status: z.enum(['new', 'modified', 'existing']),
  role: z.string(),
});

const BlueprintDiagramSchema = z.object({
  nodes: z.array(BlueprintNodeSchema),
  edges: z.array(z.object({ from: z.string(), to: z.string(), label: z.string().optional() })),
});

const DuelSideSchema = z.object({
  title: z.string(),
  pros: z.array(z.string()),
  cons: z.array(z.string()),
});

const DuelSchema = z.object({
  chosen: DuelSideSchema,
  alternative: DuelSideSchema,
  verdict: z.string().optional(),
});

const ExploitSchema = z.object({
  attack: z.string(),
  target: z.string(),
  impact: z.string(),
  severity: z.enum(['blocker', 'major', 'minor']),
  mitigation: z.string().optional(),
});

const FilmstripSchema = z.object({
  frames: z.array(
    z.object({
      step: z.string(),
      actor: z.string(),
      action: z.string(),
      status: z.enum(['ok', 'warn', 'boom']),
      detail: z.string().optional(),
    }),
  ),
});

const BlastRadiusSchema = z.object({
  center: z.string(),
  direct: z.array(z.object({ name: z.string(), note: z.string() })),
  ripple: z.array(z.object({ name: z.string(), note: z.string() })),
});

const IntroSlideObjectSchema = z.object({
  style: z.enum(AI_STORY_STYLES),
  emoji: z.string().describe('one fitting emoji'),
  headline: z.string().describe('max 8 words, catchy but factual'),
  body: z.string().describe('statement/quote/question: 2-4 short sentences, max 60 words; other styles: one short caption sentence'),
  highlight: z.string().optional().describe('1-3 words taken from body to emphasise'),
  points: z.array(z.string()).optional().describe('list: 2-5 points, max 12 words each'),
  stats: z.array(z.object({ value: z.string(), label: z.string() })).optional().describe('stat: 1-3 numbers from the description, label max 6 words'),
  before: z.string().optional().describe('compare: how it was, one sentence'),
  after: z.string().optional().describe('compare: how it is with this PR, one sentence'),
  steps: z.array(z.object({ emoji: z.string().optional(), label: z.string() })).optional().describe('flow: 2-6 steps, label max 5 words'),
  risks: z
    .array(z.object({ level: z.enum(['high', 'med', 'low']), label: z.string(), detail: z.string().optional() }))
    .optional()
    .describe('risks: 2-4 caveats/flags/migrations from PR description'),
  inScope: z.array(z.string()).optional().describe('scope: 1-4 short items included in this PR'),
  outOfScope: z.array(z.string()).optional().describe('scope: 1-4 short items explicitly out of scope'),
  milestones: z
    .array(z.object({ tag: z.string(), label: z.string(), detail: z.string().optional() }))
    .optional()
    .describe('timeline: 2-4 rollout/migration/test phases'),
  blueprint: BlueprintDiagramSchema.optional().describe('blueprint: 3-6 layered architecture nodes and edges'),
  duel: DuelSchema.optional().describe('duel: 1v1 architectural trade-off comparison'),
  exploit: ExploitSchema.optional().describe('exploit: sabotage / red-team / edge-case scenario'),
  filmstrip: FilmstripSchema.optional().describe('filmstrip: 3-5 request/UX storyboard frames'),
  blastRadius: BlastRadiusSchema.optional().describe('blast_radius: center change + direct + ripple modules'),
});

export const IntroSlidesSchema = z.object({
  suggestedCount: z
    .number()
    .int()
    .optional()
    .describe('how many slides you decided fit best for this request within the given min..max range'),
  slides: z.array(IntroSlideObjectSchema),
});
export type IntroSlide = z.infer<typeof IntroSlideObjectSchema>;

export const StageSourceRefSchema = z.object({
  file: z.string(),
  line: z.number().int(),
  side: z.enum(['L', 'R']).optional(),
  reason: z.string().optional(),
});

export const RawStageReelSchema = z.object({
  stage: z.enum(['blueprint', 'sabotage']),
  componentLabel: z.string().optional().describe('system component / module name anchored by this card'),
  slide: IntroSlideObjectSchema,
  suggestions: z.array(SuggestionSchema).optional().describe('0-3 actionable review findings for this stage card'),
  sourceRefs: z.array(StageSourceRefSchema).optional().describe('1-3 exact diff anchors backing this card for Flip-for-Proof and Early Exit'),
});

export const StageDeckSchema = z.object({
  cards: z.array(RawStageReelSchema),
});
export type RawStageReel = z.infer<typeof RawStageReelSchema>;

export const DraftCommentsSchema = z.object({
  summary: z.string().describe('concise overall PR review body (2-4 sentences, polite and clear)'),
  comments: z.array(
    z.object({
      path: z.string(),
      line: z.number().int(),
      side: z.enum(['LEFT', 'RIGHT']),
      body: z.string().describe('ready-to-post GitHub inline review comment in Markdown; include a ```suggestion block when a small concrete code fix applies'),
    }),
  ),
});
export type DraftComments = z.infer<typeof DraftCommentsSchema>;

export const RewriteCommentSchema = z.object({
  body: z.string().min(1).describe('rewritten, ready-to-post GitHub review comment in Markdown'),
});
export type RewriteCommentResult = z.infer<typeof RewriteCommentSchema>;
