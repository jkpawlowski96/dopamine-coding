import { EventEmitter } from 'node:events';
import { randomUUID } from 'node:crypto';
import { rmSync } from 'node:fs';
import path from 'node:path';
import type { Decision, FileDiff, PublishPreview, Reel, RewriteCommentRequest, Session, SessionOptions, SessionSummary, UiLang } from '@dr/shared';
import { buildFallbackReels, computeCoverage, uncoveredLineIds } from './coverage.js';
import { parseDiff } from './diff.js';
import type { RawReel } from './engine/schemas.js';
import type { CommentSeed, DecisionNote, EngineContext, RegenerateMode, ReviewEngine } from './engine/types.js';
import { DATA_DIR, ensureWorktree, fetchDiff, fetchPrInfo } from './github.js';
import { glanceReel } from './glance.js';
import { INTRO_CAPS, introReel, stageReel } from './intro.js';
import { pickWarmStart, planBatches } from './planner.js';
import { buildGhApiCommand, buildPreview, snippetAt } from './publish.js';
import { buildReels } from './reels.js';
import { piecesFor, type Piece } from './render.js';
import type { Store, StoredSession } from './store.js';

/** Ile wywołań AI na paczki naraz. */
const CONCURRENCY = 4;
/** „Not sure": ten sam kod wraca w nowych rolkach tyle pozycji dalej w kolejce. */
const UNSURE_GAP = 3;
const QUICK_COUNT = 3;

interface State {
  stored: StoredSession;
  files: FileDiff[];
  worktree?: string;
  /** budzi przygotowanie czekające na mapę PR, gdy ktoś wciśnie ⚡ Faster albo przerwie generowanie */
  onFast?: () => void;
  /** token anulowania zadań w tle (inkrementowany przez reset i stopGenerating bez resetowania UI sesji) */
  bgToken: number;
}

interface RunToken {
  gen: number;
  bg: number;
}

export class SessionManager {
  private states = new Map<string, State>();
  readonly events = new EventEmitter();

  constructor(
    private store: Store,
    private engine: ReviewEngine,
    private deps = { fetchPrInfo, fetchDiff, ensureWorktree },
  ) {
    for (const s of store.loadAll()) {
      const sess = s.session;
      if (sess.status === 'preparing' || sess.generatingRound !== null) {
        if (sess.status === 'preparing') {
          sess.status = 'error';
          sess.statusDetail = 'Interrupted by a server restart — press Reset to start again.';
        } else {
          sess.statusDetail = 'Round generation was interrupted by a server restart.';
        }
        sess.generatingRound = null;
      }
      sess.skipped ??= [];
      sess.introFeedback ??= [];
      sess.introPending = false; // praca AI nie przetrwała restartu
      sess.introExpanding = false;
      sess.introMaxSlides = INTRO_CAPS.MAX_TOTAL;
      sess.generation ??= 0;
      sess.reelSeq ??= sess.reels.length + 1000;
      const files = parseDiff(s.rawDiff);
      // restart w trakcie Skip / Not sure / Explain better: placeholder zamieniamy na rolki awaryjne (lub usuwamy dla intro)
      for (const pend of sess.reels.filter((r) => r.pending)) {
        const i = sess.reels.indexOf(pend);
        if (pend.kind === 'intro') {
          if (i >= 0) sess.reels.splice(i, 1);
          continue;
        }
        const fb = buildFallbackReels(files, new Set(pend.coversLineIds), pend.round, sess.reelSeq);
        sess.reelSeq += fb.length;
        sess.reels.splice(i, 1, ...fb);
      }
      this.states.set(sess.id, { stored: s, files, bgToken: 0 });
    }
  }

  list(): SessionSummary[] {
    return [...this.states.values()]
      .map(({ stored: { session: s } }) => ({
        id: s.id,
        title: `${s.pr.owner}/${s.pr.repo}#${s.pr.number} ${s.pr.title}`,
        url: s.pr.url,
        currentRound: s.currentRound,
        reviewed: s.coverage.reviewed,
        createdAt: s.createdAt,
      }))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  get(id: string): Session | undefined {
    return this.states.get(id)?.stored.session;
  }

  private mustGet(id: string): State {
    const st = this.states.get(id);
    if (!st) throw new HttpError(404, 'No such session');
    return st;
  }

  private syncApprovedRefs(s: Session): void {
    const stageReels = s.reels.filter((r) => r.kind === 'stage');
    const codeReels = s.reels.filter((r) => r.kind !== 'intro' && r.kind !== 'stage');
    if (!codeReels.length) return;

    const flaggedByFile = new Map<string, { label: string; note?: string }>();
    const approvedByFile = new Map<string, { label: string; note?: string }>();

    for (const sr of stageReels) {
      const dec = s.decisions[sr.id];
      const files = new Set<string>();
      for (const ref of sr.sourceRefs ?? []) files.add(ref.file);
      for (const sug of sr.suggestions) if (sug.anchor?.file) files.add(sug.anchor.file);
      const label = sr.componentLabel || sr.story?.headline || sr.title;
      const note = sr.story?.headline;

      if (sr.stage === 'sabotage' && dec?.verdict === 'bad') {
        for (const f of files) flaggedByFile.set(f, { label, note });
      } else if (sr.stage === 'blueprint' && dec?.verdict === 'ok') {
        for (const f of files) approvedByFile.set(f, { label, note });
      }
    }

    const blueprintAnyApproved = stageReels.some((r) => r.stage === 'blueprint' && s.decisions[r.id]?.verdict === 'ok');

    for (const cr of codeReels) {
      cr.stage = 'code';
      const files = [...new Set(cr.segments.map((seg) => seg.file))];
      const flagged = files.map((f) => flaggedByFile.get(f)).find(Boolean);
      if (flagged) {
        cr.approvedRef = { label: flagged.label, stage: 'sabotage', status: 'flagged', note: flagged.note };
        continue;
      }
      const explicitApproved = files.map((f) => approvedByFile.get(f)).find(Boolean);
      if (explicitApproved) {
        cr.approvedRef = { label: explicitApproved.label, stage: 'blueprint', status: 'approved', note: explicitApproved.note };
        continue;
      }
      const mod = s.prMap?.modules.find((m) => m.files.some((mf) => files.includes(mf)));
      if (mod && blueprintAnyApproved) {
        cr.approvedRef = { label: mod.name, stage: 'blueprint', status: 'approved', note: mod.role };
      } else if (mod && !cr.approvedRef) {
        cr.approvedRef = { label: mod.name, stage: 'blueprint', status: 'approved', note: mod.role };
      }
    }
  }

  private touch(st: State): void {
    const s = st.stored.session;
    this.syncApprovedRefs(s);
    s.coverage = computeCoverage(st.files, s.reels, s.decisions, s.options);
    // intro oraz karty warstwowe to osobne tory: nie blokują kolejnej rundy kodu
    const cur = s.reels.filter((r) => r.round === s.currentRound && r.kind !== 'intro' && r.kind !== 'stage');
    const intro = s.reels.filter((r) => r.kind === 'intro');
    s.introExpanding = intro.some((r) => r.pending);
    s.introMaxSlides = INTRO_CAPS.MAX_TOTAL;
    s.introDone = intro.length > 0 && !s.introExpanding && intro.every((r) => s.decisions[r.id]);
    s.canUnlockNext =
      s.status === 'ready' &&
      s.generatingRound === null &&
      cur.length > 0 &&
      cur.every((r) => s.decisions[r.id]) &&
      s.coverage.generated >= 1;
    this.store.save(st.stored);
    this.events.emit(s.id);
  }

  async create(url: string, options: SessionOptions): Promise<Session> {
    const pr = await this.deps.fetchPrInfo(url);
    const id = randomUUID();
    const session: Session = {
      id,
      pr,
      options,
      status: 'preparing',
      statusDetail: 'Fetching the diff…',
      currentRound: 1,
      canUnlockNext: false,
      generatingRound: 1,
      reels: [],
      skipped: [],
      introFeedback: [],
      introMaxSlides: INTRO_CAPS.MAX_TOTAL,
      generation: 0,
      reelSeq: 0,
      decisions: {},
      coverage: { totalLines: 0, coveredLines: 0, reviewedLines: 0, generated: 0, reviewed: 0 },
      createdAt: new Date().toISOString(),
    };
    const st: State = { stored: { session, rawDiff: '' }, files: [], bgToken: 0 };
    this.states.set(id, st);
    this.touch(st);
    const tok = this.token(st);
    void this.prepare(st, tok).catch((e) => this.fail(st, e, tok));
    return session;
  }

  private token(st: State): RunToken {
    return { gen: st.stored.session.generation, bg: st.bgToken };
  }

  /** false = w międzyczasie był reset albo zatrzymano generowanie; wynik tej pracy AI trzeba wyrzucić */
  private alive(st: State, tok: RunToken): boolean {
    return st.stored.session.generation === tok.gen && st.bgToken === tok.bg;
  }

  private fail(st: State, e: unknown, tok: RunToken): void {
    if (!this.alive(st, tok)) return;
    const s = st.stored.session;
    s.generatingRound = null;
    s.statusDetail = `Error: ${e instanceof Error ? e.message : String(e)}`;
    if (!s.reels.length) s.status = 'error';
    this.touch(st);
  }

  private ctx(st: State): EngineContext {
    const s = st.stored.session;
    return {
      pr: s.pr,
      files: st.files,
      worktree: st.worktree,
      provider: s.options.provider,
      model: s.options.model,
      lang: s.options.lang,
      tone: s.options.tone,
      prMap: s.prMap,
      introFeedback: s.introFeedback,
      onUsage: (delta) => {
        s.aiUsage ??= { costUsd: 0, calls: 0, inputTokens: 0, outputTokens: 0, cacheReadTokens: 0 };
        s.aiUsage.calls += 1;
        s.aiUsage.costUsd += Number.isFinite(delta.costUsd) ? delta.costUsd : 0;
        s.aiUsage.inputTokens += delta.inputTokens ?? 0;
        s.aiUsage.outputTokens += delta.outputTokens ?? 0;
        s.aiUsage.cacheReadTokens += delta.cacheReadTokens ?? 0;
        this.store.save(st.stored);
        this.events.emit(s.id);
      },
    };
  }

  /**
   * Nowe rolki zaraz za bieżącą (pierwszą bez odpowiedzi) w swoim torze — intro albo kod — żeby nie
   * zasłonić tej, którą ktoś właśnie ogląda, i nie przestawić kolejności w drugim torze.
   */
  private insertNext(s: Session, reels: Reel[], track: 'intro' | 'code'): void {
    const inTrack = (r: Reel) => (track === 'intro') === (r.kind === 'intro');
    const frontier = s.reels.findIndex((r) => inTrack(r) && !s.decisions[r.id]);
    if (frontier !== -1) {
      s.reels.splice(frontier + 1, 0, ...reels);
      return;
    }
    let last = -1;
    s.reels.forEach((r, i) => inTrack(r) && (last = i));
    s.reels.splice(last === -1 ? (track === 'intro' ? 0 : s.reels.length) : last + 1, 0, ...reels);
  }

  private build(st: State, raws: RawReel[], round: number): Reel[] {
    const s = st.stored.session;
    const built = buildReels(raws, st.files, st.worktree, round, s.reelSeq);
    s.reelSeq += built.length;
    return built;
  }

  private async prepare(st: State, tok: RunToken): Promise<void> {
    const s = st.stored.session;
    const rawDiff = await this.deps.fetchDiff(s.pr);
    if (!this.alive(st, tok)) return;
    st.stored.rawDiff = rawDiff;
    st.files = parseDiff(rawDiff);

    // od razu, bez checkoutu: „PR at a glance" (bez AI), rolki intro z opisu PR i ⚡ Faster wciśnięte zanim był diff
    const side: Promise<void>[] = [];
    if (s.options.intro) {
      s.reels.push(glanceReel(s.pr, st.files, `r1-g${s.reelSeq++}`, s.options.lang));
      s.status = 'ready';
      s.introPending = true;
      side.push(this.introPass(st, tok));
    }
    if (s.options.intro && this.engine.stageDecks) {
      s.stagesPending = true;
      side.push(this.stagePass(st, tok));
    }
    if (s.fast) side.push(this.quickPass(st, tok));

    s.statusDetail = 'Checking out the PR…';
    this.touch(st);
    const worktree = await this.deps.ensureWorktree(s.pr, st.files);
    if (!this.alive(st, tok)) return;
    st.worktree = worktree;

    const errors: string[] = [];
    let done = 0;
    let total = 1;
    const runBatch = async (batch: Piece[]) => {
      if (!this.alive(st, tok)) return;
      try {
        const raws = await this.engine.reelsForBatch(this.ctx(st), batch, { fast: !!s.fast });
        if (!this.alive(st, tok)) return;
        s.reels.push(...this.build(st, raws, 1));
      } catch (e) {
        if (!this.alive(st, tok)) return;
        errors.push(e instanceof Error ? e.message : String(e));
      }
      done++;
      s.status = 'ready'; // pierwsze rolki można już przeglądać
      s.statusDetail = `AI: batch ${done}/${total}`;
      this.touch(st);
    };

    // mapa PR i paczka startowa równolegle — pierwsze rolki z kodu nie czekają na mapę
    s.statusDetail = 'AI: mapping the PR and the first code reels…';
    this.touch(st);
    const mapP = (async () => {
      try {
        const prMap = await this.engine.mapPr(this.ctx(st));
        if (this.alive(st, tok)) s.prMap = prMap;
      } catch (e) {
        if (this.alive(st, tok)) errors.push(`PR map: ${e instanceof Error ? e.message : e}`);
      }
    })();
    const warm = pickWarmStart(st.files, s.options);
    const warmP = warm ? runBatch(warm.batch) : Promise.resolve();

    // reszta czeka na mapę (kontekst + grupowanie po modułach), chyba że ⚡ Faster
    const restLeft = planBatches(st.files, { skipTests: s.options.skipTests, exclude: warm?.hunkIds }).length > 0;
    if (restLeft) {
      if (!s.fast) await Promise.race([mapP, new Promise<void>((resolve) => (st.onFast = resolve))]);
      if (!this.alive(st, tok)) return;
      const batches = planBatches(st.files, {
        skipTests: s.options.skipTests,
        modules: s.prMap?.modules.map((m) => m.files),
        exclude: warm?.hunkIds,
      });
      total = batches.length + (warm ? 1 : 0);
      const queue = [...batches];
      const worker = async () => {
        for (let b = queue.shift(); b; b = queue.shift()) {
          if (!this.alive(st, tok)) return;
          await runBatch(b);
        }
      };
      await Promise.all(Array.from({ length: Math.min(CONCURRENCY, batches.length) }, worker));
    }
    await Promise.all([warmP, ...side]);
    if (!this.alive(st, tok)) return;

    // luki: jedno dodatkowe wywołanie AI tylko na hunkach z niepokrytymi liniami
    let missing = uncoveredLineIds(st.files, s.reels, s.options);
    if (missing.size) {
      s.statusDetail = `AI: filling ${missing.size} uncovered line${missing.size === 1 ? '' : 's'}…`;
      this.touch(st);
      try {
        const raws = await this.engine.reelsForBatch(this.ctx(st), piecesFor(st.files, missing), { fast: !!s.fast });
        if (!this.alive(st, tok)) return;
        s.reels.push(...this.build(st, raws, 1));
      } catch (e) {
        if (!this.alive(st, tok)) return;
        errors.push(e instanceof Error ? e.message : String(e));
      }
      missing = uncoveredLineIds(st.files, s.reels, s.options);
    }
    // gwarancja pokrycia: to, czego AI nadal nie objęło, dostaje rolkę awaryjną
    if (missing.size) {
      const fb = buildFallbackReels(st.files, missing, 1, s.reelSeq);
      s.reelSeq += fb.length;
      s.reels.push(...fb);
    }
    // mapa PR przyda się w kolejnych rundach, Skip i Not sure — dokończ ją, jeśli ⚡ Faster jej nie czekał
    void mapP.then(() => this.alive(st, tok) && this.touch(st));
    st.onFast = undefined;
    s.status = 'ready';
    s.generatingRound = null;
    s.statusDetail = errors.length ? `${errors.length} AI call${errors.length === 1 ? '' : 's'} failed — the gaps got raw reels.` : undefined;
    this.touch(st);
  }

  /** Slajdy intro z samego opisu PR — szybki model, bez kodu, bez oceniania (AI dobiera 2–6 na start). */
  private async introPass(st: State, tok: RunToken): Promise<void> {
    try {
      const slides = await this.engine.introSlides(this.ctx(st));
      if (!this.alive(st, tok)) return;
      const s = st.stored.session;
      const reels: Reel[] = slides.slice(0, INTRO_CAPS.INITIAL_MAX).map((sl) => introReel(sl, `r1-i${s.reelSeq++}`));
      this.insertNext(s, reels, 'intro');
      s.status = 'ready';
    } catch {
      // intro to dodatek — rolki z kodu i tak przyjdą
    }
    if (this.alive(st, tok)) {
      st.stored.session.introPending = false;
      this.touch(st);
    }
  }

  /** Generuje karty warstwowe wysokiego poziomu: Blueprint (system design) i Sabotaż (red-team / edge cases). */
  private async stagePass(st: State, tok: RunToken): Promise<void> {
    if (!this.engine.stageDecks) return;
    try {
      const rawCards = await this.engine.stageDecks(this.ctx(st));
      if (!this.alive(st, tok)) return;
      const s = st.stored.session;
      const built = rawCards.slice(0, 8).map((card) => stageReel(card, `r1-st${s.reelSeq++}`, st.files));
      if (built.length) {
        s.reels.push(...built);
        s.status = 'ready';
      }
    } catch {
      // karty warstwowe są dodatkiem — rolki z kodu i tak się wygenerują
    }
    if (this.alive(st, tok)) {
      st.stored.session.stagesPending = false;
      this.touch(st);
    }
  }

  private recordIntroFeedback(s: Session, reel: Reel, status: 'clear' | 'complicated'): void {
    s.introFeedback ??= [];
    const headline = reel.story?.headline ?? reel.title;
    const existing = s.introFeedback.find((f) => f.reelId === reel.id);
    if (existing) {
      // Jeśli raz oznaczono jako skomplikowane (Explain better), nie nadpisujemy tego na clear przez późniejsze Got it
      if (existing.status === 'complicated' && status === 'clear') return;
      existing.status = status;
      existing.headline = headline;
      existing.decidedAt = new Date().toISOString();
    } else {
      s.introFeedback.push({ reelId: reel.id, headline, status, decidedAt: new Date().toISOString() });
    }
  }

  /**
   * Explain better: zapamiętuje, że ten obszar intro był bardziej skomplikowany, i wstawia w kolejkę
   * 1–3 pogłębiające slajdy AI zaraz za bieżącym slajdem (z poszanowaniem sufitu INTRO_CAPS.MAX_TOTAL).
   */
  explainIntroBetter(id: string, reelId: string): Session {
    const st = this.mustGet(id);
    const s = st.stored.session;
    const idx = s.reels.findIndex((r) => r.id === reelId);
    if (idx < 0) throw new HttpError(404, 'No such reel');
    const target = s.reels[idx];
    if (target.kind !== 'intro' || target.pending) throw new HttpError(409, 'Only active intro slides can be expanded');
    if (target.expanded) return s;

    const introCount = s.reels.filter((r) => r.kind === 'intro' && !r.pending).length;
    const remaining = INTRO_CAPS.MAX_TOTAL - introCount;
    if (remaining <= 0) throw new HttpError(409, `Intro slide limit (${INTRO_CAPS.MAX_TOTAL}) reached`);

    target.expanded = true;
    this.recordIntroFeedback(s, target, 'complicated');
    // Oznaczamy bieżący slajd jako zaliczony, żeby kolejka od razu przeszła do wyrenderowanego pogłębienia
    if (!s.decisions[target.id]) {
      s.decisions[target.id] = {
        reelId: target.id,
        verdict: 'ok',
        chosenSuggestionIds: [],
        customComments: [],
        decidedAt: new Date().toISOString(),
      };
    }

    const placeholder: Reel = {
      id: `r1-ip${s.reelSeq++}`,
      round: 1,
      kind: 'intro',
      title: 'Explaining this topic deeper…',
      intro: { what: target.story?.headline ?? target.title },
      segments: [],
      suggestions: [],
      coversLineIds: [],
      pending: true,
      parentIntroId: target.id,
    };
    s.reels.splice(idx + 1, 0, placeholder);
    s.introExpanding = true;
    this.touch(st);

    const maxSlides = Math.min(INTRO_CAPS.EXPLAIN_BETTER_MAX, remaining);
    void this.runExpandIntroBetter(st, placeholder.id, target, maxSlides).catch(() => undefined);
    return s;
  }

  private async runExpandIntroBetter(st: State, placeholderId: string, target: Reel, maxSlides: number): Promise<void> {
    const s = st.stored.session;
    const tok = this.token(st);
    const existingHeadlines = s.reels
      .filter((r) => r.kind === 'intro' && !r.pending)
      .map((r) => r.story?.headline ?? r.title);
    let fresh: Reel[] = [];
    try {
      const slides = await this.engine.expandIntroSlide(this.ctx(st), target, existingHeadlines, maxSlides);
      if (!this.alive(st, tok)) return;
      fresh = slides.slice(0, maxSlides).map((sl) => introReel(sl, `r1-ie${s.reelSeq++}`, { parentIntroId: target.id }));
    } catch (e) {
      if (!this.alive(st, tok)) return;
      s.statusDetail = `Explain better: ${e instanceof Error ? e.message : String(e)}`;
    }
    const idx = s.reels.findIndex((r) => r.id === placeholderId);
    if (idx >= 0) s.reels.splice(idx, 1, ...fresh);
    this.touch(st);
  }

  /**
   * Explain more (na końcu intro): dogenerowuje 2–4 kolejne slajdy kontekstu z nieomówionych obszarów
   * (z priorytetem na tematy oznaczone jako skomplikowane).
   */
  explainIntroMore(id: string): Session {
    const st = this.mustGet(id);
    const s = st.stored.session;
    if (s.introPending || s.introExpanding) throw new HttpError(409, 'More intro slides are already loading');

    const introCount = s.reels.filter((r) => r.kind === 'intro' && !r.pending).length;
    const remaining = INTRO_CAPS.MAX_TOTAL - introCount;
    if (remaining <= 0) throw new HttpError(409, `Intro slide limit (${INTRO_CAPS.MAX_TOTAL}) reached`);

    const placeholder: Reel = {
      id: `r1-im${s.reelSeq++}`,
      round: 1,
      kind: 'intro',
      title: 'Preparing more context slides…',
      intro: { what: 'Cooking deeper PR context slides.' },
      segments: [],
      suggestions: [],
      coversLineIds: [],
      pending: true,
    };
    let lastIntro = -1;
    s.reels.forEach((r, i) => r.kind === 'intro' && (lastIntro = i));
    s.reels.splice(lastIntro === -1 ? 0 : lastIntro + 1, 0, placeholder);
    s.introExpanding = true;
    this.touch(st);

    const maxSlides = Math.min(INTRO_CAPS.EXPLAIN_MORE_MAX, remaining);
    void this.runExplainIntroMore(st, placeholder.id, maxSlides).catch(() => undefined);
    return s;
  }

  private async runExplainIntroMore(st: State, placeholderId: string, maxSlides: number): Promise<void> {
    const s = st.stored.session;
    const tok = this.token(st);
    const existingHeadlines = s.reels
      .filter((r) => r.kind === 'intro' && !r.pending)
      .map((r) => r.story?.headline ?? r.title);
    let fresh: Reel[] = [];
    try {
      const slides = await this.engine.moreIntroSlides(this.ctx(st), existingHeadlines, maxSlides);
      if (!this.alive(st, tok)) return;
      fresh = slides.slice(0, maxSlides).map((sl) => introReel(sl, `r1-im${s.reelSeq++}`));
    } catch (e) {
      if (!this.alive(st, tok)) return;
      s.statusDetail = `Explain more: ${e instanceof Error ? e.message : String(e)}`;
    }
    const idx = s.reels.findIndex((r) => r.id === placeholderId);
    if (idx >= 0) s.reels.splice(idx, 1, ...fresh);
    this.touch(st);
  }

  /** ⚡ Faster: 3 proste rolki z najważniejszych zmian — liczą się do review jak każde inne. */
  private async quickPass(st: State, tok: RunToken): Promise<void> {
    try {
      const raws = await this.engine.quickReels(this.ctx(st));
      if (!this.alive(st, tok)) return;
      const s = st.stored.session;
      this.insertNext(s, this.build(st, raws.slice(0, QUICK_COUNT), 1), 'code');
      s.status = 'ready';
      this.touch(st);
    } catch {
      // zwykłe paczki i tak dokończą pokrycie
    }
  }

  /** ⚡ Faster podczas ładowania rundy 1: 3 szybkie rolki teraz, uproszczone AI dla reszty. */
  faster(id: string): Session {
    const st = this.mustGet(id);
    const s = st.stored.session;
    if (s.generatingRound !== 1) throw new HttpError(409, 'Faster works while the first code reels are loading');
    if (s.fast) return s;
    s.fast = true;
    this.touch(st);
    st.onFast?.();
    if (st.files.length) void this.quickPass(st, this.token(st)); // bez diffu: prepare odpali to sam
    return s;
  }

  /**
   * Zatrzymuje dalsze generowanie rolek w tle (np. gdy reviewer świadomie przechodzi do publikacji
   * i nie chce już dogenerowywać pozostałych paczek PR). Nie resetuje istniejących rolek ani decyzji.
   */
  stopGenerating(id: string): Session {
    const st = this.mustGet(id);
    const s = st.stored.session;
    if (s.generatingRound === null && !s.introPending) return s;
    st.bgToken += 1;
    st.onFast?.();
    st.onFast = undefined;
    s.generatingRound = null;
    s.introPending = false;
    s.stagesPending = false;
    if (s.status === 'preparing' && s.reels.length > 0) s.status = 'ready';
    s.statusDetail = undefined;
    this.touch(st);
    return s;
  }

  /**
   * Early Exit:
   * - mode 'veto' (default): reviewer rejects PR on a high-level stage (Pitch / Blueprint / Sabotage)
   *   and maps findings to per-line comments.
   * - mode 'leave_notes': reviewer leaves at ANY moment during review to post current notes so far
   *   without approving (blocks APPROVE verdict, preserves any ticked suggestions/comments on current reel).
   */
  earlyExit(
    id: string,
    reelId: string,
    opts?: {
      reason?: string;
      mode?: 'veto' | 'leave_notes';
      chosenSuggestionIds?: string[];
      customComments?: Decision['customComments'];
    },
  ): Session {
    const st = this.mustGet(id);
    const s = st.stored.session;
    const reel = s.reels.find((r) => r.id === reelId);
    if (!reel) throw new HttpError(404, 'No such reel');

    const mode = opts?.mode ?? 'veto';
    const existing = s.decisions[reelId];
    const draftComments = opts?.customComments ?? existing?.customComments ?? s.draftComments?.[reelId] ?? [];

    if (mode === 'veto') {
      const chosenSuggestionIds = opts?.chosenSuggestionIds?.length
        ? opts.chosenSuggestionIds
        : existing?.chosenSuggestionIds?.length
          ? existing.chosenSuggestionIds
          : reel.suggestions.map((sug) => sug.id);
      s.decisions[reelId] = {
        reelId,
        verdict: 'bad',
        chosenSuggestionIds,
        customComments: draftComments,
        decidedAt: new Date().toISOString(),
      };
      if (s.draftComments?.[reelId]) delete s.draftComments[reelId];
    } else {
      // leave_notes: preserve any ticked suggestions or custom comments on current reel without forcing 'bad'
      const ticked = opts?.chosenSuggestionIds ?? existing?.chosenSuggestionIds ?? [];
      if (existing || ticked.length > 0 || draftComments.length > 0) {
        s.decisions[reelId] = {
          reelId,
          verdict: existing?.verdict ?? 'ok',
          chosenSuggestionIds: ticked,
          customComments: draftComments,
          decidedAt: existing?.decidedAt ?? new Date().toISOString(),
        };
        if (s.draftComments?.[reelId]) delete s.draftComments[reelId];
      }
    }

    s.earlyExit = {
      stage: reel.stage ?? (reel.kind === 'intro' ? 'pitch' : 'code'),
      reelId,
      headline: reel.story?.headline ?? reel.title,
      ...(opts?.reason?.trim() ? { reason: opts.reason.trim() } : {}),
      mode,
      preventApprove: true,
      exitedAt: new Date().toISOString(),
    };

    st.bgToken += 1;
    st.onFast?.();
    st.onFast = undefined;
    s.generatingRound = null;
    s.introPending = false;
    s.stagesPending = false;
    s.status = 'ready';
    s.statusDetail = undefined;
    this.touch(st);
    return s;
  }

  decide(id: string, reelId: string, d: Omit<Decision, 'reelId' | 'decidedAt'>): Session {
    const st = this.mustGet(id);
    const s = st.stored.session;
    const reel = s.reels.find((r) => r.id === reelId);
    if (!reel) throw new HttpError(404, 'No such reel');
    s.decisions[reelId] = { ...d, reelId, decidedAt: new Date().toISOString() };
    if (s.draftComments?.[reelId]) {
      delete s.draftComments[reelId];
    }
    if (reel.kind === 'intro' && d.verdict === 'ok') {
      this.recordIntroFeedback(s, reel, 'clear');
    }
    this.touch(st);
    return s;
  }

  /** Natychmiastowy zapis uwag własnych dla rolki (zarówno przed decyzją OK/Bad, jak i po niej). */
  setComments(id: string, reelId: string, customComments: Decision['customComments']): Session {
    const st = this.mustGet(id);
    const s = st.stored.session;
    const reel = s.reels.find((r) => r.id === reelId);
    if (!reel) throw new HttpError(404, 'No such reel');
    const existing = s.decisions[reelId];
    if (existing) {
      s.decisions[reelId] = { ...existing, customComments };
      if (s.draftComments?.[reelId]) delete s.draftComments[reelId];
    } else {
      s.draftComments ??= {};
      if (customComments.length > 0) s.draftComments[reelId] = customComments;
      else delete s.draftComments[reelId];
    }
    this.touch(st);
    return s;
  }

  undo(id: string, reelId: string): Session {
    const st = this.mustGet(id);
    const s = st.stored.session;
    const prev = s.decisions[reelId];
    if (prev?.customComments?.length) {
      s.draftComments ??= {};
      s.draftComments[reelId] = prev.customComments;
    }
    delete s.decisions[reelId];
    if (s.introFeedback) {
      s.introFeedback = s.introFeedback.filter((f) => !(f.reelId === reelId && f.status === 'clear'));
    }
    this.touch(st);
    return s;
  }

  async unlockNext(id: string): Promise<Session> {
    const st = this.mustGet(id);
    const s = st.stored.session;
    if (!s.canUnlockNext) throw new HttpError(409, 'Review every reel of this round first');
    const round = s.currentRound + 1;
    s.generatingRound = round;
    s.statusDetail = `AI: cooking round ${round}…`;
    this.touch(st);
    const tok = this.token(st);
    void this.generateNext(st, round, tok).catch((e) => this.fail(st, e, tok));
    return s;
  }

  private async generateNext(st: State, round: number, tok: RunToken): Promise<void> {
    const s = st.stored.session;
    const history: DecisionNote[] = s.reels
      .filter((r) => s.decisions[r.id])
      .map((r) => {
        const d = s.decisions[r.id];
        return {
          title: r.title,
          kind: r.kind,
          verdict: d.verdict,
          chosen: r.suggestions.filter((x) => d.chosenSuggestionIds.includes(x.id)).map((x) => x.title),
          comments: d.customComments.map((c) => `${c.file}:${c.line} ${c.body}`),
        };
      });
    const raws = await this.engine.nextRound(this.ctx(st), round, history, s.reels.map((r) => r.title));
    if (!this.alive(st, tok)) return;
    const fresh = this.build(st, raws, round);
    s.generatingRound = null;
    if (fresh.length) {
      s.reels.push(...fresh);
      s.currentRound = round;
      s.statusDetail = undefined;
    } else {
      s.statusDetail = 'The AI found nothing new to show.';
    }
    this.touch(st);
  }

  /**
   * Reset całego PR-a: wszystkie rolki, decyzje i pominięcia idą do kosza, PR (także nowe commity)
   * pobierany jest od nowa i całe AI startuje od zera: intro, mapa PR, runda 1, pokrycie.
   */
  reset(id: string, overrides: Partial<SessionOptions> = {}): Session {
    const st = this.mustGet(id);
    const s = st.stored.session;
    s.generation += 1;
    st.bgToken += 1;
    const tok = this.token(st);
    s.options = { ...s.options, ...overrides };
    s.status = 'preparing';
    s.statusDetail = 'Reset: fetching the PR again…';
    s.prMap = undefined;
    s.fast = false;
    s.introPending = false;
    s.introExpanding = false;
    s.introDone = false;
    s.introFeedback = [];
    s.introMaxSlides = INTRO_CAPS.MAX_TOTAL;
    s.currentRound = 1;
    s.canUnlockNext = false;
    s.generatingRound = 1;
    s.reels = [];
    s.skipped = [];
    s.decisions = {};
    s.draftComments = {};
    st.files = [];
    st.worktree = undefined;
    st.onFast?.(); // obudź i porzuć stare przygotowanie
    this.touch(st);
    void (async () => {
      const pr = await this.deps.fetchPrInfo(s.pr.url);
      if (!this.alive(st, tok)) return;
      s.pr = pr;
      await this.prepare(st, tok);
    })().catch((e) => this.fail(st, e, tok));
    return s;
  }

  /** Skip: rolka znika, w jej miejscu pojawia się placeholder, a AI robi nowe ujęcie tego samego kodu. */
  skip(id: string, reelId: string): Session {
    return this.requeue(id, reelId, 'skip');
  }

  /** Not sure: ten sam kod wraca kilka rolek dalej, wytłumaczony prościej i z kontekstem. */
  unsure(id: string, reelId: string): Session {
    return this.requeue(id, reelId, 'unsure');
  }

  private requeue(id: string, reelId: string, mode: RegenerateMode): Session {
    const st = this.mustGet(id);
    const s = st.stored.session;
    const idx = s.reels.findIndex((r) => r.id === reelId);
    if (idx < 0) throw new HttpError(404, 'No such reel');
    const old = s.reels[idx];
    if (s.decisions[reelId]) throw new HttpError(409, 'This reel already has an answer and cannot be skipped');
    if (old.pending) throw new HttpError(409, 'A fresh take is already on its way');
    s.skipped.push(mode === 'unsure' ? { title: old.title, unsure: true } : { title: old.title });
    const placeholder: Reel = {
      id: `r${old.round}-p${s.reelSeq++}`,
      round: old.round,
      kind: old.kind,
      title: mode === 'unsure' ? 'Explaining it simpler…' : 'Preparing a fresh take…',
      intro: { what: 'The AI is preparing another view of this code.' },
      segments: [],
      suggestions: [],
      coversLineIds: old.coversLineIds, // pokrycie nie spada na czas generowania
      pending: true,
    };
    if (mode === 'unsure') {
      s.reels.splice(idx, 1);
      s.reels.splice(Math.min(idx + UNSURE_GAP, s.reels.length), 0, placeholder);
    } else {
      s.reels[idx] = placeholder;
    }
    this.touch(st);
    void this.regenerate(st, placeholder.id, old, mode).catch(() => undefined);
    return s;
  }

  private async regenerate(st: State, placeholderId: string, old: Reel, mode: RegenerateMode): Promise<void> {
    const s = st.stored.session;
    const tok = this.token(st);
    let fresh: Reel[] = [];
    try {
      const raws = await this.engine.regenerate(this.ctx(st), old, s.skipped.map((x) => x.title), mode);
      if (!this.alive(st, tok)) return;
      fresh = this.build(st, raws, old.round);
    } catch (e) {
      if (!this.alive(st, tok)) return;
      s.statusDetail = `${mode === 'unsure' ? 'Not sure' : 'Skip'}: the AI gave no new take (${e instanceof Error ? e.message : e}) — showing the raw fragment.`;
    }
    // gwarancja pokrycia: linie, których nie obejmuje żadna inna rolka ani nowe ujęcie → rolka awaryjna
    const covered = new Set<string>(fresh.flatMap((r) => r.coversLineIds));
    for (const r of s.reels) if (r.id !== placeholderId) r.coversLineIds.forEach((l) => covered.add(l));
    const missing = new Set(old.coversLineIds.filter((l) => !covered.has(l)));
    if (missing.size) {
      const fb = buildFallbackReels(st.files, missing, old.round, s.reelSeq);
      s.reelSeq += fb.length;
      fresh.push(...fb);
    }
    const idx = s.reels.findIndex((r) => r.id === placeholderId);
    if (idx >= 0) s.reels.splice(idx, 1, ...fresh);
    this.touch(st);
  }

  filesOf(id: string): FileDiff[] {
    return this.mustGet(id).files;
  }

  /** Generuje dopracowane przez AI komentarze PR (podsumowanie + inline) na bazie zaznaczeń reviewera. */
  async generateComments(id: string, lang?: UiLang): Promise<PublishPreview> {
    const st = this.mustGet(id);
    const s = st.stored.session;
    const base = buildPreview(s, st.files);
    if (!base.inline.length && !base.folded.length) return base;
    const seeds: CommentSeed[] = base.inline.map((c) => ({
      path: c.path,
      line: c.line,
      side: c.side,
      note: c.body,
      snippet: c.snippet,
    }));
    const foldedNotes = base.folded.map((f) => `${f.file}${f.line ? `:${f.line}` : ''} — ${f.body}`);
    const ctx = lang ? { ...this.ctx(st), lang } : this.ctx(st);
    const drafted = await this.engine.draftComments(ctx, seeds, foldedNotes);
    const inline = drafted.comments.map((c, idx) => {
      const matchedBase =
        base.inline.find((b) => b.path === c.path && b.line === c.line && b.side === c.side) ?? base.inline[idx];
      const startLine = matchedBase?.startLine;
      const startSide = matchedBase?.startSide;
      return {
        path: c.path,
        line: c.line,
        side: c.side,
        ...(startLine !== undefined && startLine < c.line ? { startLine, startSide } : {}),
        body: c.body,
        snippet: snippetAt(
          st.files,
          c.path,
          c.line,
          c.side === 'LEFT' ? 'L' : 'R',
          startLine,
          startSide === 'LEFT' ? 'L' : startSide === 'RIGHT' ? 'R' : undefined,
        ),
      };
    });
    const preview: PublishPreview = {
      body: drafted.summary,
      inline: inline.length ? inline : base.inline,
      folded: base.folded,
      recommendation: base.recommendation,
      quality: base.quality,
    };
    preview.ghCommand = buildGhApiCommand(s, preview, base.recommendation?.event);
    return preview;
  }

  /** Odświeża lub przebudowuje pojedynczy komentarz inline albo wiadomość przewodnią wg opcjonalnego promptu usera. */
  async rewriteComment(id: string, req: RewriteCommentRequest): Promise<{ body: string }> {
    const st = this.mustGet(id);
    const ctx = req.lang ? { ...this.ctx(st), lang: req.lang } : this.ctx(st);
    const enriched: RewriteCommentRequest = { ...req };
    if (req.kind === 'inline' && !req.snippet && req.path && req.line) {
      enriched.snippet = snippetAt(
        st.files,
        req.path,
        req.line,
        req.side === 'LEFT' ? 'L' : 'R',
        req.startLine,
      );
    }
    return this.engine.rewriteComment(ctx, enriched);
  }

  /**
   * Reset danych aplikacji: wszystkie sesje (rolki, odpowiedzi) znikają. Praca AI w tle jest porzucana
   * (zmiana generacji). includeCache usuwa też klony repo i worktree — następny PR sklonuje się od nowa.
   */
  resetAll(includeCache: boolean): { sessions: number } {
    const n = this.states.size;
    for (const st of this.states.values()) {
      st.stored.session.generation += 1;
      st.bgToken += 1;
      st.onFast?.();
    }
    this.states.clear();
    this.store.clear();
    if (includeCache) {
      for (const dir of ['repos', 'worktrees']) rmSync(path.join(DATA_DIR, dir), { recursive: true, force: true });
    }
    return { sessions: n };
  }

  remove(id: string): void {
    this.states.delete(id);
    this.store.delete(id);
  }
}

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}
