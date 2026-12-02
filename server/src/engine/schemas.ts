import { z } from 'zod';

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

export const RawReelSchema = z.object({
  kind: z.enum(['intro', 'hunk', 'cross', 'context', 'decision']),
  title: z.string().describe('max 8 words'),
  intro: z.object({
    what: z.string().describe('1 sentence, max 20 words: what this fragment is / does'),
    why: z.string().describe('1 sentence, max 20 words: why it is in the PR / what behaviour changes'),
    watch: z.string().describe('1 sentence, max 20 words: the single most important thing to check'),
  }),
  refs: z.array(RefSchema),
  suggestions: z.array(SuggestionSchema),
  layout: LayoutSchema.optional(),
});

export const ReelsResponseSchema = z.object({ reels: z.array(RawReelSchema) });

export type RawReel = z.infer<typeof RawReelSchema>;
export type RawRef = z.infer<typeof RefSchema>;
export type RawLayout = z.infer<typeof LayoutSchema>;

export const IntroSlidesSchema = z.object({
  slides: z.array(
    z.object({
      style: z.enum(['statement', 'quote', 'list', 'stat', 'compare', 'flow', 'question']),
      emoji: z.string().describe('one fitting emoji'),
      headline: z.string().describe('max 8 words, catchy but factual'),
      body: z.string().describe('statement/quote/question: 2-4 short sentences, max 60 words; other styles: one short caption sentence'),
      highlight: z.string().optional().describe('1-3 words taken from body to emphasise'),
      points: z.array(z.string()).optional().describe('list: 2-5 points, max 12 words each'),
      stats: z.array(z.object({ value: z.string(), label: z.string() })).optional().describe('stat: 1-3 numbers from the description, label max 6 words'),
      before: z.string().optional().describe('compare: how it was, one sentence'),
      after: z.string().optional().describe('compare: how it is with this PR, one sentence'),
      steps: z.array(z.object({ emoji: z.string().optional(), label: z.string() })).optional().describe('flow: 2-6 steps, label max 5 words'),
    }),
  ),
});
export type IntroSlide = z.infer<typeof IntroSlidesSchema>['slides'][number];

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
