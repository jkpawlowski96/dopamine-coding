import { existsSync } from 'node:fs';
import path from 'node:path';
import type { AiModelOption, AiProvider, AiProviderInfo, PrMap, ProvidersResponse, Reel, RewriteCommentRequest } from '@dr/shared';
import type { Piece } from '../render.js';
import { dcEnv } from '../env.js';
import { agyBin, listAgyModels } from './agyCli.js';
import { claudeBin } from './claudeCli.js';
import type { DraftComments, IntroSlide, RawReel, RawStageReel, RewriteCommentResult } from './schemas.js';
import type { CommentSeed, DecisionNote, EngineContext, RegenerateMode, ReviewEngine } from './types.js';

export const CLAUDE_MODELS: AiModelOption[] = [
  { id: '', label: 'Default', emoji: '✨' },
  { id: 'claude-haiku-5-5', label: 'Haiku 5.5', emoji: '⚡' },
  { id: 'claude-sonnet-5-5', label: 'Sonnet 5.5', emoji: '🎯' },
  { id: 'claude-opus-5-5', label: 'Opus 5.5', emoji: '🧠' },
];

export const AGY_FALLBACK_MODELS: AiModelOption[] = [
  { id: 'gemini-4-carbon-low', label: 'Gemini 4 Carbon (Low)', emoji: '⚡', group: 'Gemini 4 Carbon' },
  { id: 'gemini-4-carbon-medium', label: 'Gemini 4 Carbon (Medium)', emoji: '🎯', group: 'Gemini 4 Carbon' },
  { id: 'gemini-4-carbon-high', label: 'Gemini 4 Carbon (High)', emoji: '🧠', group: 'Gemini 4 Carbon' },
  { id: 'gemini-4-neon-low', label: 'Gemini 4 Neon (Low)', emoji: '⚡', group: 'Gemini 4 Neon' },
  { id: 'gemini-4-neon-medium', label: 'Gemini 4 Neon (Medium)', emoji: '🎯', group: 'Gemini 4 Neon' },
  { id: 'gemini-4-neon-high', label: 'Gemini 4 Neon (High)', emoji: '🧠', group: 'Gemini 4 Neon' },
  { id: 'gemini-4-neon-xhigh', label: 'Gemini 4 Neon (XHigh)', emoji: '🧠', group: 'Gemini 4 Neon' },
  { id: 'gemini-4-hydrogen-low', label: 'Gemini 4 Hydrogen (Low)', emoji: '⚡', group: 'Gemini 4 Hydrogen' },
  { id: 'gemini-4-hydrogen-medium', label: 'Gemini 4 Hydrogen (Medium)', emoji: '🎯', group: 'Gemini 4 Hydrogen' },
  { id: 'gemini-4-hydrogen-high', label: 'Gemini 4 Hydrogen (High)', emoji: '🧠', group: 'Gemini 4 Hydrogen' },
  { id: 'claude-sonnet-5-5-medium', label: 'Claude Sonnet 5.5 (Medium)', emoji: '🎯', group: 'Claude (via Antigravity)' },
  { id: 'claude-sonnet-5-5-high', label: 'Claude Sonnet 5.5 (High)', emoji: '🧠', group: 'Claude (via Antigravity)' },
  { id: 'claude-opus-5-5-high', label: 'Claude Opus 5.5 (High)', emoji: '🧠', group: 'Claude (via Antigravity)' },
];

export function isBinaryAvailable(bin: string): boolean {
  if (!bin) return false;
  if (bin.includes('/') || bin.includes('\\')) return existsSync(bin);
  const dirs = (process.env.PATH ?? '').split(path.delimiter).filter(Boolean);
  return dirs.some((dir) => existsSync(path.join(dir, bin)));
}

export function resolveDefaultProvider(): AiProvider {
  const env = dcEnv('ENGINE');
  if (env === 'agy' || env === 'agy-cli') return 'agy';
  if (env === 'claude' || env === 'claude-cli') return 'claude';
  if (isBinaryAvailable(claudeBin())) return 'claude';
  if (isBinaryAvailable(agyBin())) return 'agy';
  return 'claude';
}

export async function getProvidersInfo(): Promise<ProvidersResponse> {
  const fakeMode = dcEnv('ENGINE') === 'fake';
  const claudeAvail = isBinaryAvailable(claudeBin());
  const agyAvail = isBinaryAvailable(agyBin());

  let agyModels: AiModelOption[] = AGY_FALLBACK_MODELS;
  if (agyAvail && !fakeMode) {
    try {
      const live = await listAgyModels();
      if (live.length) agyModels = live;
    } catch {
      /* fallback lista */
    }
  }

  const providers: AiProviderInfo[] = [
    {
      id: 'claude',
      label: 'Claude',
      emoji: '🟠',
      available: claudeAvail,
      models: CLAUDE_MODELS,
    },
    {
      id: 'agy',
      label: 'Antigravity',
      emoji: '🚀',
      available: agyAvail,
      models: [{ id: '', label: 'Default', emoji: '✨' }, ...agyModels],
    },
  ];

  return {
    fakeMode,
    defaultProvider: resolveDefaultProvider(),
    providers,
  };
}

/** Kieruje wywołania AI do silnika wybranego w opcjach sesji (Claude lub AGY). */
export class RouterEngine implements ReviewEngine {
  constructor(
    private engines: Record<AiProvider, ReviewEngine>,
    private fallback: AiProvider = 'claude',
  ) {}

  private pick(ctx: EngineContext): ReviewEngine {
    const provider = ctx.provider ?? this.fallback;
    return this.engines[provider] ?? this.engines[this.fallback];
  }

  mapPr(ctx: EngineContext): Promise<PrMap> {
    return this.pick(ctx).mapPr(ctx);
  }

  reelsForBatch(ctx: EngineContext, batch: Piece[], opts?: { fast?: boolean }): Promise<RawReel[]> {
    return this.pick(ctx).reelsForBatch(ctx, batch, opts);
  }

  introSlides(ctx: EngineContext): Promise<IntroSlide[]> {
    return this.pick(ctx).introSlides(ctx);
  }

  async stageDecks(ctx: EngineContext): Promise<RawStageReel[]> {
    const eng = this.pick(ctx);
    return eng.stageDecks ? eng.stageDecks(ctx) : [];
  }

  expandIntroSlide(ctx: EngineContext, target: Reel, existingHeadlines: string[], maxSlides: number): Promise<IntroSlide[]> {
    return this.pick(ctx).expandIntroSlide(ctx, target, existingHeadlines, maxSlides);
  }

  moreIntroSlides(ctx: EngineContext, existingHeadlines: string[], maxSlides: number): Promise<IntroSlide[]> {
    return this.pick(ctx).moreIntroSlides(ctx, existingHeadlines, maxSlides);
  }

  quickReels(ctx: EngineContext): Promise<RawReel[]> {
    return this.pick(ctx).quickReels(ctx);
  }

  regenerate(ctx: EngineContext, old: Reel, skippedTitles: string[], mode?: RegenerateMode): Promise<RawReel[]> {
    return this.pick(ctx).regenerate(ctx, old, skippedTitles, mode);
  }

  nextRound(ctx: EngineContext, round: number, history: DecisionNote[], existingTitles: string[]): Promise<RawReel[]> {
    return this.pick(ctx).nextRound(ctx, round, history, existingTitles);
  }

  draftComments(ctx: EngineContext, seeds: CommentSeed[], foldedNotes: string[]): Promise<DraftComments> {
    return this.pick(ctx).draftComments(ctx, seeds, foldedNotes);
  }

  rewriteComment(ctx: EngineContext, req: RewriteCommentRequest): Promise<RewriteCommentResult> {
    return this.pick(ctx).rewriteComment(ctx, req);
  }
}
