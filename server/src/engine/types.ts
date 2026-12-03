import type { AiProvider, FileDiff, InlineCommentSnippetLine, PrInfo, PrMap, Reel, ReviewTone, UiLang } from '@dr/shared';
import type { Piece } from '../render.js';
import type { DraftComments, IntroSlide, RawReel } from './schemas.js';

export interface EngineContext {
  pr: PrInfo;
  files: FileDiff[];
  /** checkout PR; może jeszcze nie istnieć (rolki intro startują przed klonowaniem) */
  worktree?: string;
  provider?: AiProvider;
  model?: string;
  lang?: UiLang;
  tone?: ReviewTone;
  prMap?: PrMap;
}

export interface DecisionNote {
  title: string;
  kind: string;
  verdict: 'ok' | 'bad';
  chosen: string[];
  comments: string[];
}

export interface CommentSeed {
  path: string;
  line: number;
  side: 'LEFT' | 'RIGHT';
  note: string;
  snippet?: InlineCommentSnippetLine[];
}

/** skip = nowe ujęcie w tym samym miejscu; unsure = reviewer nie zrozumiał — prościej, z kontekstem, dalej w kolejce */
export type RegenerateMode = 'skip' | 'unsure';

/** Warstwa AI za interfejsem — można podmienić na Anthropic SDK bez zmian w reszcie. */
export interface ReviewEngine {
  mapPr(ctx: EngineContext): Promise<PrMap>;
  /** Runda 1: rolki dla jednej paczki diffu. Pokrycie i tak wymusza kod, nie AI. */
  reelsForBatch(ctx: EngineContext, batch: Piece[], opts?: { fast?: boolean }): Promise<RawReel[]>;
  /** 3–9 slajdów-czytanek z samego opisu PR i listy plików — szybko, bez kodu i bez oceniania */
  introSlides(ctx: EngineContext): Promise<IntroSlide[]>;
  /** ⚡ Faster: dokładnie 3 proste rolki z najważniejszych zmian w diffie — szybko */
  quickReels(ctx: EngineContext): Promise<RawReel[]>;
  /** Skip: nowe ujęcie tego samego kodu (inny podział/kontekst/kąt), 1–3 rolki. */
  regenerate(ctx: EngineContext, old: Reel, skippedTitles: string[], mode?: RegenerateMode): Promise<RawReel[]>;
  /** Runda 2+: rolki krzyżowe / kontekstowe / decyzyjne na bazie historii decyzji. */
  nextRound(ctx: EngineContext, round: number, history: DecisionNote[], existingTitles: string[]): Promise<RawReel[]>;
  /** Po review: zamienia zaznaczone uwagi i notatki w dopracowane komentarze gotowe na GitHuba. */
  draftComments(ctx: EngineContext, seeds: CommentSeed[], foldedNotes: string[]): Promise<DraftComments>;
}
