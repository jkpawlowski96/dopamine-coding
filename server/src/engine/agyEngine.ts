import { tmpdir } from 'node:os';
import type { PrMap, Reel, RewriteCommentRequest } from '@dr/shared';
import type { z } from 'zod';
import { callAgy } from './agyCli.js';
import {
  batchPrompt,
  draftCommentsPrompt,
  expandIntroSlidePrompt,
  fastBatchPrompt,
  introPrompt,
  mapPrPrompt,
  moreIntroSlidesPrompt,
  nextRoundPrompt,
  quickPrompt,
  regeneratePrompt,
  rewriteCommentPrompt,
  stageDecksPrompt,
} from './prompts.js';
import { DraftCommentsSchema, IntroSlidesSchema, PrMapSchema, ReelsResponseSchema, RewriteCommentSchema, StageDeckSchema, type DraftComments, type IntroSlide, type RawReel, type RawStageReel, type RewriteCommentResult } from './schemas.js';
import type { CommentSeed, DecisionNote, EngineContext, RegenerateMode, ReviewEngine } from './types.js';
import type { Piece } from '../render.js';
import { dcEnv } from '../env.js';

/** Model do szybkich wywołań (intro, ⚡ Faster) w AGY. */
const AGY_FAST_MODEL = dcEnv('AGY_FAST_MODEL') ?? 'gemini-4-carbon-low';

type Mode = 'deep' | 'fast';

export class AgyCliEngine implements ReviewEngine {
  totalCostUsd = 0;

  /**
   * deep = model sesji, czytanie repo, pełny prompt.
   * fast = szybki model, --effort low, bez narzędzi — dla rolek intro i trybu ⚡ Faster.
   */
  private async call<T>(ctx: EngineContext, prompt: string, schema: z.ZodType<T>, mode: Mode = 'deep'): Promise<T> {
    let lastErr: unknown;
    for (let attempt = 0; attempt < 2; attempt++) {
      const t0 = Date.now();
      try {
        const r = await callAgy({
          prompt,
          schema,
          cwd: ctx.worktree ?? tmpdir(),
          model: mode === 'fast' ? AGY_FAST_MODEL : ctx.model,
          repoAccess: mode === 'deep' && !!ctx.worktree,
          effort: mode === 'fast' ? 'low' : undefined,
        });
        this.totalCostUsd += r.costUsd;
        ctx.onUsage?.({
          costUsd: r.costUsd,
          inputTokens: r.inputTokens,
          outputTokens: r.outputTokens,
          cacheReadTokens: r.cacheReadTokens,
        });
        if (dcEnv('DEBUG')) console.warn(`[agy ${mode}] ok in ${Date.now() - t0}ms`);
        return r.data;
      } catch (e) {
        if (dcEnv('DEBUG')) console.warn(`[agy ${mode}] attempt ${attempt + 1} failed after ${Date.now() - t0}ms: ${e instanceof Error ? e.message : e}`);
        lastErr = e;
      }
    }
    throw lastErr;
  }

  async mapPr(ctx: EngineContext): Promise<PrMap> {
    return this.call(ctx, mapPrPrompt(ctx.pr, ctx.files, ctx.lang, ctx.tone), PrMapSchema);
  }

  async reelsForBatch(ctx: EngineContext, batch: Piece[], opts: { fast?: boolean } = {}): Promise<RawReel[]> {
    const prompt = opts.fast
      ? fastBatchPrompt(ctx.pr, batch, ctx.lang, ctx.tone)
      : batchPrompt(ctx.pr, ctx.prMap, batch, ctx.lang, ctx.tone, ctx.introFeedback);
    return (await this.call(ctx, prompt, ReelsResponseSchema, opts.fast ? 'fast' : 'deep')).reels;
  }

  async introSlides(ctx: EngineContext): Promise<IntroSlide[]> {
    return (await this.call(ctx, introPrompt(ctx.pr, ctx.files, ctx.lang, ctx.tone), IntroSlidesSchema, 'fast')).slides;
  }

  async stageDecks(ctx: EngineContext): Promise<RawStageReel[]> {
    return (await this.call(ctx, stageDecksPrompt(ctx.pr, ctx.files, ctx.prMap, ctx.lang, ctx.tone), StageDeckSchema, 'fast')).cards;
  }

  async expandIntroSlide(ctx: EngineContext, target: Reel, existingHeadlines: string[], maxSlides: number): Promise<IntroSlide[]> {
    return (
      await this.call(
        ctx,
        expandIntroSlidePrompt(ctx.pr, ctx.files, target, existingHeadlines, maxSlides, ctx.prMap, ctx.introFeedback, ctx.lang, ctx.tone),
        IntroSlidesSchema,
        'fast',
      )
    ).slides;
  }

  async moreIntroSlides(ctx: EngineContext, existingHeadlines: string[], maxSlides: number): Promise<IntroSlide[]> {
    return (
      await this.call(
        ctx,
        moreIntroSlidesPrompt(ctx.pr, ctx.files, existingHeadlines, maxSlides, ctx.prMap, ctx.introFeedback, ctx.lang, ctx.tone),
        IntroSlidesSchema,
        'fast',
      )
    ).slides;
  }

  async quickReels(ctx: EngineContext): Promise<RawReel[]> {
    return (await this.call(ctx, quickPrompt(ctx.pr, ctx.files, ctx.lang, ctx.tone), ReelsResponseSchema, 'fast')).reels;
  }

  async regenerate(ctx: EngineContext, old: Reel, skippedTitles: string[], mode: RegenerateMode = 'skip'): Promise<RawReel[]> {
    return (await this.call(ctx, regeneratePrompt(ctx.pr, ctx.prMap, old, skippedTitles, mode, ctx.lang, ctx.tone), ReelsResponseSchema)).reels;
  }

  async nextRound(ctx: EngineContext, round: number, history: DecisionNote[], existingTitles: string[]): Promise<RawReel[]> {
    return (await this.call(ctx, nextRoundPrompt(ctx.pr, ctx.prMap, ctx.files, round, history, existingTitles, ctx.lang, ctx.tone), ReelsResponseSchema)).reels;
  }

  async draftComments(ctx: EngineContext, seeds: CommentSeed[], foldedNotes: string[]): Promise<DraftComments> {
    return this.call(ctx, draftCommentsPrompt(ctx.pr, seeds, foldedNotes, ctx.lang), DraftCommentsSchema, 'fast');
  }

  async rewriteComment(ctx: EngineContext, req: RewriteCommentRequest): Promise<RewriteCommentResult> {
    return this.call(ctx, rewriteCommentPrompt(ctx.pr, req, ctx.lang, ctx.tone), RewriteCommentSchema, 'fast');
  }
}
