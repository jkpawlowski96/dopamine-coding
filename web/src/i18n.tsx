import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { LinkKind, ReelKind, UiLang } from '@dr/shared';

const KEY = 'dr-lang';

export const LANG_OPTIONS: { id: UiLang; short: string; label: string; flag: string }[] = [
  { id: 'en', short: 'EN', label: 'English', flag: '🇬🇧' },
  { id: 'pl', short: 'PL', label: 'Polski', flag: '🇵🇱' },
  { id: 'es', short: 'ES', label: 'Español', flag: '🇪🇸' },
];

export function initialLang(): UiLang {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved === 'en' || saved === 'pl' || saved === 'es') return saved;
  } catch {
    /* ignore */
  }
  return 'en';
}

export interface Messages {
  // Common
  cancel: string;
  undo: string;
  add: string;
  remove: string;
  loading: string;
  home: string;
  round: (n: number) => string;
  switchTheme: (next: 'dark' | 'light') => string;
  langTooltip: string;

  // Home
  words: string[];
  features: [string, string][];
  eyebrow: string;
  taglinePrefix: string;
  subIntro: string;
  subTap: string;
  subOr: string;
  subTail: string;
  prUrlLabel: string;
  introReelsOn: string;
  introReelsOff: string;
  introReelsTitle: string;
  skipTestsOn: string;
  skipTestsOff: string;
  aiProviderLabel: string;
  providerUnavailable: (label: string) => string;
  providerTooltip: (label: string) => string;
  modelLabel: (provider: string) => string;
  chooseModelTitle: (provider: string) => string;
  defaultModel: (provider: string) => string;
  startFeed: string;
  summoningReels: string;
  continueWatching: string;
  fakePill: string;
  fakePillTitle: string;
  demoPill: string;
  demoPillTitle: string;
  demoBanner: string;
  tryDemoCta: string;
  resetAppData: string;
  resetAppTitle: string;
  resetAppBody: (n: number) => string;
  resetAppWipeCache: string;
  resetAppConfirm: string;
  resetAppCleaning: string;
  resetAppDone: (n: number, wiped: boolean) => string;

  // SessionView
  reelsTab: string;
  summaryTab: string;
  resetBtn: string;
  resetBtnTitle: string;
  resetDialogTitle: string;
  resetDialogBody: (reels: number, decided: number) => string;
  resetDialogConfirm: string;
  fakeBanner: string;
  preparing: string;

  // ProgressBar
  descLoading: string;
  descDone: string;
  descProgress: (read: number, total: number) => string;
  descTooltip: (read: number, total: number) => string;
  codeTooltip: (total: number, covered: number, gen: number, reviewed: number, rev: number) => string;
  codeProgress: (rev: number, done: number, total: number, round: number, working: boolean) => string;

  // ReelCard
  kindLabel: Record<ReelKind, string>;
  linkName: Record<LinkKind, string>;
  explainingSimpler: string;
  explainingSimplerSub: string;
  cookingFresh: string;
  cookingFreshSub: string;
  gotIt: string;
  gotItTitle: string;
  toCode: string;
  toCodeTitle: string;
  introHint: string;
  fromPrDesc: string;
  before: string;
  after: string;
  whatMayBeWrong: string;
  noAiDesc: string;
  ok: string;
  bad: string;
  okTitle: string;
  badTitle: string;
  notSure: string;
  notSureTitle: string;
  skip: string;
  skipTitle: string;
  undoTitle: string;
  commentsStatTitle: string;
  codeHint: string;
  unchanged: string;
  addCommentTitle: string;
  commentPlaceholder: string;
  introWhat: string;
  introWhy: string;
  introCheck: string;

  // ReelFeed
  streakToasts: Record<number, string>;
  milestones: [number, string][];
  toastAllReviewed: string;
  toastIntroRead: string;
  toastFirstReel: string;
  toastUnsure: string;
  toastFaster: string;
  trackIntroTitle: string;
  trackIntroPending: string;
  trackIntroCount: (read: number, total: number, done: boolean) => string;
  trackCodeTitle: string;
  trackCodeCount: (done: number, total: number) => string;
  fastPill: string;
  fasterBtn: string;
  fasterTitle: string;
  fasterHint: string;
  fastModePill: string;
  waitMoment: string;
  summoningYourReels: string;
  readingDesc: string;
  aiReadingPr: string;
  moreSlidesComing: string;
  prDescRead: string;
  codeReelsReady: (n: number, cooking: boolean) => string;
  onToCode: string;
  readIntroAgain: string;
  moreCodeCooking: string;
  aiGoingThroughDiff: string;
  cookingRound: (round: number) => string;
  cookingRoundSub: string;
  roundComplete: (round: number) => string;
  linesReviewedLine: (reviewed: number, total: number, pct: number) => string;
  statOk: (n: number) => string;
  statBad: (n: number) => string;
  statSkipped: (n: number) => string;
  statUnsure: (n: number) => string;
  statIntroDone: string;
  statIntroPartial: (read: number, total: number) => string;
  wantMore: string;
  unlockRound: (round: number) => string;
  summaryAndPublish: string;
  stampGotIt: string;
  stampBack: string;
  stampOk: string;
  stampBad: string;

  // Summary
  summaryTitle: string;
  summaryStats: (decided: number, total: number, ok: number, bad: number, pct: number) => string;
  summaryIncomplete: string;
  badReelsHeading: string;
  none: string;
  githubPreviewHeading: string;
  previewCounts: (inline: number, folded: number) => string;
  publishConfirmTitle: string;
  publishConfirmBody: (inline: number, folded: number) => string;
  publishConfirmBtn: string;
  publishedBanner: string;
  publishedBannerTail: string;
  exportMarkdown: string;
  publishPending: string;
  publishing: string;
  demoPublishNotice: string;
  generateCommentsBtn: string;
  generatingComments: string;
  aiDraftReady: string;
  tabInlinePaste: string;
  tabConsoleApi: string;
  overallCommentHeading: string;
  inlineCardsHeading: string;
  noInlineYet: string;
  copy: string;
  copied: string;
  openFileInPr: string;
  consoleHint: string;
  modePending: string;
  modeComment: string;
  modeRequestChanges: string;
  modeApprove: string;
  copyCommand: string;
  lineTargetBadge: (line: number, side: 'LEFT' | 'RIGHT') => string;
}

const EN: Messages = {
  cancel: 'Cancel',
  undo: 'Undo',
  add: 'Add',
  remove: 'remove',
  loading: 'Loading…',
  home: 'Home',
  round: (n) => `round ${n}`,
  switchTheme: (next) => `Switch to ${next} theme`,
  langTooltip: 'Interface & AI output language',

  words: ['TikTok 📱', 'Reels 🎬', 'Stories ✨', 'your feed 🔥', 'Shorts ⚡'],
  features: [
    ['🎯', '100% of changed lines, guaranteed'],
    ['↷', 'Skip = a fresh AI take'],
    ['🔗', 'Arrows between the exact lines'],
    ['🤖', 'Your local Claude or Antigravity'],
    ['🔒', 'Nothing hosted, runs on your machine'],
  ],
  eyebrow: 'AI code review · runs locally · built for flow',
  taglinePrefix: 'Review pull requests like you scroll',
  subIntro: "Paste a PR and get a feed of bite-sized reels: context, the exact lines, arrows between them and the AI's suspicions. Tap",
  subTap: '✓',
  subOr: 'or',
  subTail: 'Skip for a fresh take. Every changed line gets seen.',
  prUrlLabel: 'Pull request URL',
  introReelsOn: 'Intro reels',
  introReelsOff: 'No intro',
  introReelsTitle: '3–9 quick intro reels from the PR description while the code reels load',
  skipTestsOn: 'Skipping unit tests',
  skipTestsOff: 'Including unit tests',
  aiProviderLabel: 'AI provider',
  providerUnavailable: (l) => `${l} CLI not found on this machine`,
  providerTooltip: (l) => `Use local ${l} CLI`,
  modelLabel: (p) => `${p} model`,
  chooseModelTitle: (p) => `Choose ${p} model`,
  defaultModel: (p) => `Default (${p})`,
  startFeed: 'Start the feed',
  summoningReels: 'Summoning reels',
  continueWatching: 'Continue watching',
  fakePill: '⚠ fake engine',
  fakePillTitle: 'Server started with DR_ENGINE=fake — no AI. Restart with npm run dev.',
  demoPill: '🎬 interactive demo',
  demoPillTitle: 'Static demo with pre-generated AI review responses for PR #1 — no backend required.',
  demoBanner: 'Interactive demo mode — pre-generated AI review for a real PR in this repo. Switch language anytime!',
  tryDemoCta: 'Try demo PR',
  resetAppData: 'Reset app data',
  resetAppTitle: 'Reset app data',
  resetAppBody: (n) => `Deletes all ${n} session${n === 1 ? '' : 's'}: reels, answers, comments and skips. This can't be undone.`,
  resetAppWipeCache: 'Also delete cached repo clones (the next PR clones again)',
  resetAppConfirm: 'Delete everything',
  resetAppCleaning: 'Cleaning…',
  resetAppDone: (n, w) => `🧹 Clean slate — ${n} session${n === 1 ? '' : 's'} removed${w ? ', repo cache cleared' : ''}`,

  reelsTab: 'Reels',
  summaryTab: 'Summary',
  resetBtn: 'Reset',
  resetBtnTitle: 'Reset: fetch the PR again and let the AI prepare all reels from scratch',
  resetDialogTitle: '⟳ Reset this PR review?',
  resetDialogBody: (reels, decided) =>
    `${reels} reels and ${decided} answers will be discarded. The PR is fetched again (including new commits) and the AI prepares everything from scratch.`,
  resetDialogConfirm: 'Reset and start over',
  fakeBanner: '⚠ FAKE ENGINE — the server was started with DR_ENGINE=fake, so no AI is used and texts are placeholders. Restart it with npm run dev.',
  preparing: 'Preparing…',

  descLoading: '📖 Description loading…',
  descDone: '📖 Description ✓',
  descProgress: (r, t) => `📖 Description ${r}/${t}`,
  descTooltip: (r, t) => `PR description: ${r} of ${t} slides read`,
  codeTooltip: (total, cov, gen, revL, rev) => `Changed lines: ${total}\nOn reels: ${cov} (${gen}%)\nReviewed: ${revL} (${rev}%)`,
  codeProgress: (rev, done, total, round, working) =>
    `${rev}% code reviewed · ${done}/${total} reels · round ${round}${working ? ' · ✨ AI working…' : ''}`,

  kindLabel: { intro: 'intro', hunk: 'fragment', cross: 'cross', context: 'with context', decision: 'decision' },
  linkName: { calls: 'calls', data: 'data flow', depends: 'depends on', conflict: 'conflicts', relates: 'related', tests: 'tested by' },
  explainingSimpler: 'Explaining it simpler…',
  explainingSimplerSub: 'Smaller steps and the code around it. Almost ready.',
  cookingFresh: 'Cooking a fresh take…',
  cookingFreshSub: 'Same code, another angle. It lands right here in the queue.',
  gotIt: 'Got it',
  gotItTitle: 'Got it (swipe right, Enter, Space or →)',
  toCode: 'To code',
  toCodeTitle: 'Enough intro — go to the code reels (c). You can come back any time.',
  introHint: '📖 From the PR description · swipe → got it · ← back · c skip to code',
  fromPrDesc: '— from the PR description',
  before: 'Before',
  after: 'After',
  whatMayBeWrong: 'What may be wrong?',
  noAiDesc: 'no AI description',
  ok: 'OK',
  bad: 'Bad',
  okTitle: 'Looks good (o)',
  badTitle: 'Something is wrong (x)',
  notSure: 'Not sure',
  notSureTitle: 'Not sure: this code comes back a few reels later, explained simpler (n)',
  skip: 'Skip',
  skipTitle: 'Skip: a fresh AI take of this code lands in the same spot (s)',
  undoTitle: 'Undo the answer',
  commentsStatTitle: 'Your comments on this reel',
  codeHint: 'swipe → OK · ← bad · 1–3 pick · k back · click a line number to comment',
  unchanged: 'unchanged',
  addCommentTitle: 'Add a comment',
  commentPlaceholder: 'Your comment (Ctrl/Cmd+Enter saves, Esc cancels)',
  introWhat: 'What',
  introWhy: 'Why',
  introCheck: 'Check',

  streakToasts: {
    3: '🔥 3 in a row!',
    5: '⚡ 5 streak — on fire',
    10: '🧠 10 streak — reviewer mode',
    20: '👑 20 streak — legendary',
  },
  milestones: [
    [0.25, '🎯 25% of the code reviewed'],
    [0.5, '🚀 Halfway there!'],
    [0.75, '💪 75% — almost done'],
  ],
  toastAllReviewed: '🏆 Every changed line reviewed!',
  toastIntroRead: '📖 PR description read — on to the code!',
  toastFirstReel: '🎉 First reel done — keep swiping!',
  toastUnsure: '🤷 No worries — it comes back a few reels later, explained simpler',
  toastFaster: '⚡ Speeding up — 3 quick reels incoming',
  trackIntroTitle: 'PR description, told in slides (i)',
  trackIntroPending: '📖 Intro …',
  trackIntroCount: (r, t, d) => `📖 Intro ${r}/${t}${d ? ' ✓' : ''}`,
  trackCodeTitle: 'Code reels (c)',
  trackCodeCount: (d, t) => `💻 Code ${d}/${t}`,
  fastPill: '⚡ fast',
  fasterBtn: '⚡ Faster',
  fasterTitle: '3 quick code reels now (they count), a simpler AI for the rest',
  fasterHint: '3 quick reels right now (they count), a simpler AI for the rest',
  fastModePill: '⚡ fast mode — simpler reels, coming quickly',
  waitMoment: 'Wait a moment',
  summoningYourReels: 'Summoning your reels',
  readingDesc: 'Reading the PR description and preparing the intro slides.',
  aiReadingPr: 'The AI is reading the PR…',
  moreSlidesComing: 'More slides are on their way…',
  prDescRead: 'PR description read!',
  codeReelsReady: (n, c) => `${n} code reel${n === 1 ? '' : 's'} ready${c ? ', more cooking' : ''}.`,
  onToCode: '💻 On to the code →',
  readIntroAgain: '📖 Read the intro again',
  moreCodeCooking: 'More code reels are cooking…',
  aiGoingThroughDiff: 'The AI is going through the diff.',
  cookingRound: (r) => `Cooking round ${r}…`,
  cookingRoundSub: 'Cross-checks, untouched code around the change and design decisions are on their way.',
  roundComplete: (r) => `Round ${r} complete!`,
  linesReviewedLine: (r, t, p) => `${r} of ${t} changed lines reviewed (${p}%)`,
  statOk: (n) => `✓ ${n} OK`,
  statBad: (n) => `✗ ${n} bad`,
  statSkipped: (n) => `↷ ${n} skipped`,
  statUnsure: (n) => `🤷 ${n} not sure`,
  statIntroDone: 'description read',
  statIntroPartial: (r, t) => `${r}/${t} intro`,
  wantMore: 'Want more? The next round looks at it from new angles: cross-fragments, untouched code and design decisions.',
  unlockRound: (r) => `🔓 Unlock round ${r}`,
  summaryAndPublish: 'Summary & publish →',
  stampGotIt: '👍 GOT IT',
  stampBack: '◀ BACK',
  stampOk: '✓ OK',
  stampBad: '✗ BAD',

  summaryTitle: 'Summary',
  summaryStats: (d, t, ok, bad, pct) => `Reviewed reels: ${d} of ${t} · OK: ${ok} · Bad: ${bad} · Lines reviewed: ${pct}%`,
  summaryIncomplete: 'Not all changed lines have been reviewed yet — head back to the reels.',
  badReelsHeading: 'Reels flagged as bad',
  none: 'None.',
  githubPreviewHeading: 'GitHub review preview',
  previewCounts: (i, f) => `${i} inline comment${i === 1 ? '' : 's'}, ${f} folded into the review body.`,
  publishConfirmTitle: 'Create a pending review on GitHub?',
  publishConfirmBody: (i, f) =>
    `${i} inline comments + ${f} in the review body. It stays a draft until you submit it on GitHub yourself.`,
  publishConfirmBtn: 'Create pending review',
  publishedBanner: 'Created PENDING review:',
  publishedBannerTail: '— open it on GitHub to submit.',
  exportMarkdown: 'Export Markdown',
  publishPending: 'Publish as pending review',
  publishing: 'Publishing…',
  demoPublishNotice: 'Demo mode: simulated pending review link (nothing was posted to GitHub).',
  generateCommentsBtn: '✨ Generate AI comments',
  generatingComments: 'Generating comments…',
  aiDraftReady: '✨ AI comments generated — edit, copy, or send via GitHub API!',
  tabInlinePaste: '📍 Where & what to paste',
  tabConsoleApi: '💻 Console (gh api)',
  overallCommentHeading: 'Overall review comment',
  inlineCardsHeading: 'Inline comments — where to paste in code',
  noInlineYet: 'No inline comments yet — mark a reel as Bad and check suggestions, or click a line number to add your own comment.',
  copy: '📋 Copy',
  copied: '✓ Copied',
  openFileInPr: 'Open PR files ↗',
  consoleHint: 'Paste and run this command in your terminal to send the review directly through GitHub CLI (gh api):',
  modePending: 'Pending (draft)',
  modeComment: 'Comment',
  modeRequestChanges: 'Request changes',
  modeApprove: 'Approve',
  copyCommand: '📋 Copy gh api command',
  lineTargetBadge: (line, side) => `Line ${line} · ${side}`,
};

const PL: Messages = {
  cancel: 'Anuluj',
  undo: 'Cofnij',
  add: 'Dodaj',
  remove: 'usuń',
  loading: 'Ładowanie…',
  home: 'Start',
  round: (n) => `runda ${n}`,
  switchTheme: (next) => `Przełącz na motyw ${next === 'dark' ? 'ciemny' : 'jasny'}`,
  langTooltip: 'Język interfejsu i odpowiedzi AI',

  words: ['TikToka 📱', 'Reelsy 🎬', 'Stories ✨', 'swój feed 🔥', 'Shortsy ⚡'],
  features: [
    ['🎯', '100% zmienionych linii, gwarantowane'],
    ['↷', 'Pomiń = świeże spojrzenie AI'],
    ['🔗', 'Strzałki między dokładnymi liniami'],
    ['🤖', 'Twój lokalny Claude lub Antigravity'],
    ['🔒', 'Zero chmury, działa na Twoim komputerze'],
  ],
  eyebrow: 'AI code review · działa lokalnie · stworzone pod flow',
  taglinePrefix: 'Przeglądaj pull requesty jak scrollujesz',
  subIntro: 'Wklej link do PR i dostań feed krótkich rolek: kontekst, dokładne linie, strzałki powiązań i podejrzenia AI. Kliknij',
  subTap: '✓',
  subOr: 'albo',
  subTail: 'Pomiń, aby dostać nowe ujęcie. Każda zmieniona linia zostanie sprawdzona.',
  prUrlLabel: 'Adres URL pull requesta',
  introReelsOn: 'Rolki intro',
  introReelsOff: 'Bez intro',
  introReelsTitle: '3–9 szybkich slajdów z opisu PR, zanim załadują się rolki z kodem',
  skipTestsOn: 'Pomijam testy jednostkowe',
  skipTestsOff: 'Uwzględniam testy jednostkowe',
  aiProviderLabel: 'Dostawca AI',
  providerUnavailable: (l) => `Nie znaleziono CLI ${l} na tym komputerze`,
  providerTooltip: (l) => `Użyj lokalnego ${l} CLI`,
  modelLabel: (p) => `Model ${p}`,
  chooseModelTitle: (p) => `Wybierz model ${p}`,
  defaultModel: (p) => `Domyślny (${p})`,
  startFeed: 'Uruchom feed',
  summoningReels: 'Przygotowuję rolki',
  continueWatching: 'Oglądaj dalej',
  fakePill: '⚠ silnik fake',
  fakePillTitle: 'Serwer uruchomiono z DR_ENGINE=fake — bez AI. Uruchom ponownie przez npm run dev.',
  demoPill: '🎬 interaktywne demo',
  demoPillTitle: 'Statyczne demo z przygotowanymi odpowiedziami AI dla PR #1 — bez backendu.',
  demoBanner: 'Tryb interaktywnego demo — gotowe odpowiedzi AI dla prawdziwego PR w tym repo. Możesz przełączać język na żywo!',
  tryDemoCta: 'Wypróbuj demo PR',
  resetAppData: 'Wyczyść dane',
  resetAppTitle: 'Wyczyść dane aplikacji',
  resetAppBody: (n) => `Usuwa wszystkie ${n} ${n === 1 ? 'sesję' : n < 5 ? 'sesje' : 'sesji'}: rolki, odpowiedzi, komentarze i pominięcia. Tej operacji nie da się cofnąć.`,
  resetAppWipeCache: 'Usuń też sklonowane repozytoria z cache (kolejny PR sklonuje się od nowa)',
  resetAppConfirm: 'Usuń wszystko',
  resetAppCleaning: 'Czyszczenie…',
  resetAppDone: (n, w) => `🧹 Czysto — usunięto ${n} ${n === 1 ? 'sesję' : n < 5 ? 'sesje' : 'sesji'}${w ? ', wyczyszczono cache repo' : ''}`,

  reelsTab: 'Rolki',
  summaryTab: 'Podsumowanie',
  resetBtn: 'Reset',
  resetBtnTitle: 'Reset: pobierz PR ponownie i przygotuj wszystkie rolki od zera',
  resetDialogTitle: '⟳ Zresetować review tego PR?',
  resetDialogBody: (reels, decided) =>
    `${reels} rolek i ${decided} odpowiedzi przepadnie. PR zostanie pobrany ponownie (wraz z nowymi commitami), a AI wygeneruje wszystko od nowa.`,
  resetDialogConfirm: 'Zresetuj i zacznij od nowa',
  fakeBanner: '⚠ SILNIK FAKE — serwer uruchomiono z DR_ENGINE=fake, więc bez AI (same placeholdery). Uruchom ponownie przez npm run dev.',
  preparing: 'Przygotowywanie…',

  descLoading: '📖 Ładowanie opisu…',
  descDone: '📖 Opis ✓',
  descProgress: (r, t) => `📖 Opis ${r}/${t}`,
  descTooltip: (r, t) => `Opis PR: przeczytano ${r} z ${t} slajdów`,
  codeTooltip: (total, cov, gen, revL, rev) => `Zmienione linie: ${total}\nNa rolkach: ${cov} (${gen}%)\nSprawdzone: ${revL} (${rev}%)`,
  codeProgress: (rev, done, total, round, working) =>
    `${rev}% kodu sprawdzone · ${done}/${total} rolek · runda ${round}${working ? ' · ✨ AI pracuje…' : ''}`,

  kindLabel: { intro: 'intro', hunk: 'fragment', cross: 'krzyżowa', context: 'z kontekstem', decision: 'decyzja' },
  linkName: { calls: 'wywołuje', data: 'przepływ danych', depends: 'zależy od', conflict: 'konflikt', relates: 'powiązane', tests: 'testowane przez' },
  explainingSimpler: 'Tłumaczę prościej…',
  explainingSimplerSub: 'Mniejsze kroki i otaczający kod. Już prawie gotowe.',
  cookingFresh: 'Przygotowuję nowe ujęcie…',
  cookingFreshSub: 'Ten sam kod, inne spojrzenie. Zaraz pojawi się w tym miejscu kolejki.',
  gotIt: 'Rozumiem',
  gotItTitle: 'Rozumiem (przesuń w prawo, Enter, Spacja lub →)',
  toCode: 'Do kodu',
  toCodeTitle: 'Wystarczy intro — przejdź do rolek z kodem (c). Możesz wrócić w każdej chwili.',
  introHint: '📖 Z opisu PR · przesuń → dalej · ← wstecz · c przejdź do kodu',
  fromPrDesc: '— z opisu PR',
  before: 'Przed',
  after: 'Po',
  whatMayBeWrong: 'Co może być nie tak?',
  noAiDesc: 'bez opisu AI',
  ok: 'OK',
  bad: 'Źle',
  okTitle: 'Wygląda dobrze (o)',
  badTitle: 'Coś jest nie tak (x)',
  notSure: 'Nie wiem',
  notSureTitle: 'Nie wiem: ten kod wróci za kilka rolek, wyjaśniony prościej (n)',
  skip: 'Pomiń',
  skipTitle: 'Pomiń: w tym miejscu pojawi się nowe ujęcie AI tego kodu (s)',
  undoTitle: 'Cofnij odpowiedź',
  commentsStatTitle: 'Twoje komentarze do tej rolki',
  codeHint: 'przesuń → OK · ← źle · 1–3 zaznacz · k wstecz · kliknij numer linii, by skomentować',
  unchanged: 'niezmienione',
  addCommentTitle: 'Dodaj komentarz',
  commentPlaceholder: 'Twój komentarz (Ctrl/Cmd+Enter zapisuje, Esc anuluje)',
  introWhat: 'Co',
  introWhy: 'Po co',
  introCheck: 'Sprawdź',

  streakToasts: {
    3: '🔥 3 z rzędu!',
    5: '⚡ Seria 5 — jedziesz!',
    10: '🧠 Seria 10 — tryb reviewera',
    20: '👑 Seria 20 — legenda',
  },
  milestones: [
    [0.25, '🎯 25% kodu sprawdzone'],
    [0.5, '🚀 Połowa za Tobą!'],
    [0.75, '💪 75% — już prawie koniec'],
  ],
  toastAllReviewed: '🏆 Wszystkie zmienione linie sprawdzone!',
  toastIntroRead: '📖 Opis PR przeczytany — czas na kod!',
  toastFirstReel: '🎉 Pierwsza rolka zaliczona — leć dalej!',
  toastUnsure: '🤷 Spoko — wróci za kilka rolek, wyjaśnione prościej',
  toastFaster: '⚡ Przyspieszamy — nadchodzą 3 szybkie rolki',
  trackIntroTitle: 'Opis PR w formie slajdów (i)',
  trackIntroPending: '📖 Intro …',
  trackIntroCount: (r, t, d) => `📖 Intro ${r}/${t}${d ? ' ✓' : ''}`,
  trackCodeTitle: 'Rolki z kodem (c)',
  trackCodeCount: (d, t) => `💻 Kod ${d}/${t}`,
  fastPill: '⚡ szybko',
  fasterBtn: '⚡ Szybciej',
  fasterTitle: '3 szybkie rolki od razu (liczą się do review), prostsze AI dla reszty',
  fasterHint: '3 szybkie rolki od razu (liczą się), prostsze AI dla reszty',
  fastModePill: '⚡ tryb szybki — prostsze rolki już lecą',
  waitMoment: 'Chwileczkę',
  summoningYourReels: 'Przygotowuję Twoje rolki',
  readingDesc: 'Czytam opis PR i przygotowuję slajdy wprowadzające.',
  aiReadingPr: 'AI analizuje PR…',
  moreSlidesComing: 'Kolejne slajdy już lecą…',
  prDescRead: 'Opis PR przeczytany!',
  codeReelsReady: (n, c) => `${n} ${n === 1 ? 'rolka' : n < 5 ? 'rolki' : 'rolek'} z kodem gotowe${c ? ', kolejne w drodze' : ''}.`,
  onToCode: '💻 Przejdź do kodu →',
  readIntroAgain: '📖 Przeczytaj intro jeszcze raz',
  moreCodeCooking: 'Kolejne rolki z kodem w przygotowaniu…',
  aiGoingThroughDiff: 'AI przechodzi przez diff.',
  cookingRound: (r) => `Przygotowuję rundę ${r}…`,
  cookingRoundSub: 'Nadchodzą rolki krzyżowe, niezmieniony kod w otoczeniu i decyzje projektowe.',
  roundComplete: (r) => `Runda ${r} ukończona!`,
  linesReviewedLine: (r, t, p) => `Sprawdzono ${r} z ${t} zmienionych linii (${p}%)`,
  statOk: (n) => `✓ ${n} OK`,
  statBad: (n) => `✗ ${n} źle`,
  statSkipped: (n) => `↷ ${n} pominięte`,
  statUnsure: (n) => `🤷 ${n} nie wiem`,
  statIntroDone: 'opis przeczytany',
  statIntroPartial: (r, t) => `${r}/${t} intro`,
  wantMore: 'Chcesz więcej? Kolejna runda patrzy z innej strony: powiązania krzyżowe, niezmieniony kod i decyzje architektoniczne.',
  unlockRound: (r) => `🔓 Odblokuj rundę ${r}`,
  summaryAndPublish: 'Podsumowanie i publikacja →',
  stampGotIt: '👍 DALEJ',
  stampBack: '◀ WSTECZ',
  stampOk: '✓ OK',
  stampBad: '✗ ŹLE',

  summaryTitle: 'Podsumowanie',
  summaryStats: (d, t, ok, bad, pct) => `Ocenione rolki: ${d} z ${t} · OK: ${ok} · Źle: ${bad} · Sprawdzone linie: ${pct}%`,
  summaryIncomplete: 'Nie wszystkie linie zostały jeszcze zreviewowane — wróć do rolek.',
  badReelsHeading: 'Rolki oznaczone jako złe',
  none: 'Brak.',
  githubPreviewHeading: 'Podgląd review na GitHub',
  previewCounts: (i, f) => `${i} komentarzy inline, ${f} w treści review.`,
  publishConfirmTitle: 'Utworzyć szkic review (pending) na GitHubie?',
  publishConfirmBody: (i, f) =>
    `${i} komentarzy inline + ${f} w treści review. Zostanie zapisane jako szkic, dopóki sam nie wyślesz go na GitHubie.`,
  publishConfirmBtn: 'Utwórz pending review',
  publishedBanner: 'Utworzono PENDING review:',
  publishedBannerTail: '— otwórz je na GitHubie i wyślij.',
  exportMarkdown: 'Eksport Markdown',
  publishPending: 'Opublikuj jako pending review',
  publishing: 'Publikuję…',
  demoPublishNotice: 'Tryb demo: symulowany link do pending review (nic nie wysłano na GitHub).',
  generateCommentsBtn: '✨ Wygeneruj komentarze AI',
  generatingComments: 'Generuję komentarze…',
  aiDraftReady: '✨ Komentarze AI gotowe — edytuj, skopiuj ręcznie albo wyślij przez gh api!',
  tabInlinePaste: '📍 Gdzie i co wkleić ręcznie',
  tabConsoleApi: '💻 Konsola (gh api)',
  overallCommentHeading: 'Główny komentarz review',
  inlineCardsHeading: 'Komentarze inline — gdzie wkleić w kodzie',
  noInlineYet: 'Brak komentarzy inline — oznacz rolkę jako Źle i zaznacz sugestie albo kliknij numer linii, by dodać własną uwagę.',
  copy: '📋 Kopiuj',
  copied: '✓ Skopiowano',
  openFileInPr: 'Otwórz pliki PR ↗',
  consoleHint: 'Wklej i uruchom tę komendę w terminalu, aby wysłać review bezpośrednio przez GitHub CLI (gh api):',
  modePending: 'Pending (szkic)',
  modeComment: 'Komentarz',
  modeRequestChanges: 'Wymaga zmian',
  modeApprove: 'Akceptuj',
  copyCommand: '📋 Kopiuj komendę gh api',
  lineTargetBadge: (line, side) => `Linia ${line} · ${side}`,
};

const ES: Messages = {
  cancel: 'Cancelar',
  undo: 'Deshacer',
  add: 'Añadir',
  remove: 'quitar',
  loading: 'Cargando…',
  home: 'Inicio',
  round: (n) => `ronda ${n}`,
  switchTheme: (next) => `Cambiar a tema ${next === 'dark' ? 'oscuro' : 'claro'}`,
  langTooltip: 'Idioma de la interfaz y de la IA',

  words: ['TikTok 📱', 'Reels 🎬', 'Stories ✨', 'tu feed 🔥', 'Shorts ⚡'],
  features: [
    ['🎯', '100% de las líneas cambiadas, garantizado'],
    ['↷', 'Saltar = nueva perspectiva de la IA'],
    ['🔗', 'Flechas entre las líneas exactas'],
    ['🤖', 'Tu Claude o Antigravity local'],
    ['🔒', 'Sin nube, corre en tu máquina'],
  ],
  eyebrow: 'Revisión con IA · local · diseñada para mantener el ritmo',
  taglinePrefix: 'Revisa pull requests como deslizas',
  subIntro: 'Pega un PR y obtén un feed de reels cortos: contexto, líneas exactas, flechas entre ellas y sospechas de la IA. Pulsa',
  subTap: '✓',
  subOr: 'o',
  subTail: 'Salta para otro enfoque. Cada línea modificada se revisa.',
  prUrlLabel: 'URL del pull request',
  introReelsOn: 'Reels de intro',
  introReelsOff: 'Sin intro',
  introReelsTitle: '3–9 diapositivas rápidas de la descripción del PR mientras cargan los reels de código',
  skipTestsOn: 'Omitiendo tests unitarios',
  skipTestsOff: 'Incluyendo tests unitarios',
  aiProviderLabel: 'Proveedor de IA',
  providerUnavailable: (l) => `No se encontró el CLI ${l} en este equipo`,
  providerTooltip: (l) => `Usar ${l} CLI local`,
  modelLabel: (p) => `Modelo de ${p}`,
  chooseModelTitle: (p) => `Elegir modelo de ${p}`,
  defaultModel: (p) => `Predeterminado (${p})`,
  startFeed: 'Iniciar feed',
  summoningReels: 'Generando reels',
  continueWatching: 'Seguir viendo',
  fakePill: '⚠ motor fake',
  fakePillTitle: 'Servidor iniciado con DR_ENGINE=fake — sin IA. Reinicia con npm run dev.',
  demoPill: '🎬 demo interactiva',
  demoPillTitle: 'Demo estática con respuestas de IA pre-generadas para el PR #1 — sin backend.',
  demoBanner: 'Modo demo interactivo — revisión de IA pre-generada para un PR real de este repo. ¡Cambia de idioma al instante!',
  tryDemoCta: 'Probar PR de demo',
  resetAppData: 'Borrar datos',
  resetAppTitle: 'Borrar datos de la app',
  resetAppBody: (n) => `Elimina las ${n} ${n === 1 ? 'sesión' : 'sesiones'}: reels, respuestas, comentarios y saltos. No se puede deshacer.`,
  resetAppWipeCache: 'Eliminar también los clones en caché (el próximo PR se clonará de nuevo)',
  resetAppConfirm: 'Eliminar todo',
  resetAppCleaning: 'Limpiando…',
  resetAppDone: (n, w) => `🧹 Limpio — ${n} ${n === 1 ? 'sesión eliminada' : 'sesiones eliminadas'}${w ? ', caché borrada' : ''}`,

  reelsTab: 'Reels',
  summaryTab: 'Resumen',
  resetBtn: 'Reiniciar',
  resetBtnTitle: 'Reiniciar: volver a obtener el PR y generar todos los reels desde cero',
  resetDialogTitle: '⟳ ¿Reiniciar la revisión de este PR?',
  resetDialogBody: (reels, decided) =>
    `Se descartarán ${reels} reels y ${decided} respuestas. Se volverá a descargar el PR (incluidos nuevos commits) y la IA regenerará todo.`,
  resetDialogConfirm: 'Reiniciar desde cero',
  fakeBanner: '⚠ MOTOR FAKE — el servidor se inició con DR_ENGINE=fake, sin IA (textos de ejemplo). Reinicia con npm run dev.',
  preparing: 'Preparando…',

  descLoading: '📖 Cargando descripción…',
  descDone: '📖 Descripción ✓',
  descProgress: (r, t) => `📖 Descripción ${r}/${t}`,
  descTooltip: (r, t) => `Descripción del PR: ${r} de ${t} diapositivas leídas`,
  codeTooltip: (total, cov, gen, revL, rev) => `Líneas cambiadas: ${total}\nEn reels: ${cov} (${gen}%)\nRevisadas: ${revL} (${rev}%)`,
  codeProgress: (rev, done, total, round, working) =>
    `${rev}% código revisado · ${done}/${total} reels · ronda ${round}${working ? ' · ✨ IA trabajando…' : ''}`,

  kindLabel: { intro: 'intro', hunk: 'fragmento', cross: 'cruzado', context: 'con contexto', decision: 'decisión' },
  linkName: { calls: 'llama a', data: 'flujo de datos', depends: 'depende de', conflict: 'conflicto', relates: 'relacionado', tests: 'probado por' },
  explainingSimpler: 'Explicándolo más simple…',
  explainingSimplerSub: 'Pasos más pequeños y el código alrededor. Casi listo.',
  cookingFresh: 'Preparando un nuevo enfoque…',
  cookingFreshSub: 'El mismo código, otro ángulo. Aparecerá aquí mismo.',
  gotIt: 'Entendido',
  gotItTitle: 'Entendido (desliza a la derecha, Enter, Espacio o →)',
  toCode: 'Al código',
  toCodeTitle: 'Suficiente intro — ir a los reels de código (c). Puedes volver cuando quieras.',
  introHint: '📖 De la descripción del PR · desliza → entendido · ← atrás · c ir al código',
  fromPrDesc: '— de la descripción del PR',
  before: 'Antes',
  after: 'Después',
  whatMayBeWrong: '¿Qué podría estar mal?',
  noAiDesc: 'sin descripción de IA',
  ok: 'OK',
  bad: 'Mal',
  okTitle: 'Se ve bien (o)',
  badTitle: 'Hay un problema (x)',
  notSure: 'No sé',
  notSureTitle: 'No estoy seguro: vuelve unos reels más tarde explicado más simple (n)',
  skip: 'Saltar',
  skipTitle: 'Saltar: llega una nueva perspectiva de la IA en este mismo sitio (s)',
  undoTitle: 'Deshacer respuesta',
  commentsStatTitle: 'Tus comentarios en este reel',
  codeHint: 'desliza → OK · ← mal · 1–3 marcar · k atrás · haz clic en un número de línea para comentar',
  unchanged: 'sin cambios',
  addCommentTitle: 'Añadir un comentario',
  commentPlaceholder: 'Tu comentario (Ctrl/Cmd+Enter guarda, Esc cancela)',
  introWhat: 'Qué',
  introWhy: 'Por qué',
  introCheck: 'Revisar',

  streakToasts: {
    3: '🔥 ¡3 seguidos!',
    5: '⚡ Racha de 5 — ¡en llamas!',
    10: '🧠 Racha de 10 — modo revisor',
    20: '👑 Racha de 20 — legendario',
  },
  milestones: [
    [0.25, '🎯 25% del código revisado'],
    [0.5, '🚀 ¡A mitad de camino!'],
    [0.75, '💪 75% — casi listo'],
  ],
  toastAllReviewed: '🏆 ¡Todas las líneas cambiadas revisadas!',
  toastIntroRead: '📖 Descripción del PR leída — ¡vamos al código!',
  toastFirstReel: '🎉 ¡Primer reel listo — sigue deslizando!',
  toastUnsure: '🤷 Sin problema — volverá más adelante explicado más simple',
  toastFaster: '⚡ Acelerando — vienen 3 reels rápidos',
  trackIntroTitle: 'Descripción del PR en diapositivas (i)',
  trackIntroPending: '📖 Intro …',
  trackIntroCount: (r, t, d) => `📖 Intro ${r}/${t}${d ? ' ✓' : ''}`,
  trackCodeTitle: 'Reels de código (c)',
  trackCodeCount: (d, t) => `💻 Código ${d}/${t}`,
  fastPill: '⚡ rápido',
  fasterBtn: '⚡ Más rápido',
  fasterTitle: '3 reels rápidos ahora (cuentan), IA más ligera para el resto',
  fasterHint: '3 reels rápidos ahora (cuentan), IA más ligera para el resto',
  fastModePill: '⚡ modo rápido — reels más simples en camino',
  waitMoment: 'Un momento',
  summoningYourReels: 'Generando tus reels',
  readingDesc: 'Leyendo la descripción del PR y preparando la intro.',
  aiReadingPr: 'La IA está leyendo el PR…',
  moreSlidesComing: 'Vienen más diapositivas…',
  prDescRead: '¡Descripción del PR leída!',
  codeReelsReady: (n, c) => `${n} reel${n === 1 ? '' : 's'} de código listo${n === 1 ? '' : 's'}${c ? ', preparando más' : ''}.`,
  onToCode: '💻 Ir al código →',
  readIntroAgain: '📖 Leer la intro de nuevo',
  moreCodeCooking: 'Preparando más reels de código…',
  aiGoingThroughDiff: 'La IA está recorriendo el diff.',
  cookingRound: (r) => `Preparando ronda ${r}…`,
  cookingRoundSub: 'Llegan cruces, código intacto alrededor del cambio y decisiones de diseño.',
  roundComplete: (r) => `¡Ronda ${r} completada!`,
  linesReviewedLine: (r, t, p) => `${r} de ${t} líneas cambiadas revisadas (${p}%)`,
  statOk: (n) => `✓ ${n} OK`,
  statBad: (n) => `✗ ${n} mal`,
  statSkipped: (n) => `↷ ${n} saltados`,
  statUnsure: (n) => `🤷 ${n} no sé`,
  statIntroDone: 'descripción leída',
  statIntroPartial: (r, t) => `${r}/${t} intro`,
  wantMore: '¿Quieres más? La siguiente ronda analiza nuevos ángulos: fragmentos cruzados, código sin cambios y decisiones de diseño.',
  unlockRound: (r) => `🔓 Desbloquear ronda ${r}`,
  summaryAndPublish: 'Resumen y publicar →',
  stampGotIt: '👍 ENTENDIDO',
  stampBack: '◀ ATRÁS',
  stampOk: '✓ OK',
  stampBad: '✗ MAL',

  summaryTitle: 'Resumen',
  summaryStats: (d, t, ok, bad, pct) => `Reels revisados: ${d} de ${t} · OK: ${ok} · Mal: ${bad} · Líneas revisadas: ${pct}%`,
  summaryIncomplete: 'Aún quedan líneas sin revisar — vuelve a los reels.',
  badReelsHeading: 'Reels marcados con problemas',
  none: 'Ninguno.',
  githubPreviewHeading: 'Vista previa en GitHub',
  previewCounts: (i, f) => `${i} comentario${i === 1 ? '' : 's'} en línea, ${f} en el cuerpo de la revisión.`,
  publishConfirmTitle: '¿Crear una revisión pendiente en GitHub?',
  publishConfirmBody: (i, f) =>
    `${i} comentarios en línea + ${f} en el cuerpo. Quedará en borrador hasta que la envíes en GitHub.`,
  publishConfirmBtn: 'Crear revisión pendiente',
  publishedBanner: 'Revisión PENDIENTE creada:',
  publishedBannerTail: '— ábrela en GitHub para enviarla.',
  exportMarkdown: 'Exportar Markdown',
  publishPending: 'Publicar como revisión pendiente',
  publishing: 'Publicando…',
  demoPublishNotice: 'Modo demo: enlace de revisión simulado (no se publicó nada en GitHub).',
  generateCommentsBtn: '✨ Generar comentarios con IA',
  generatingComments: 'Generando comentarios…',
  aiDraftReady: '✨ ¡Comentarios de IA listos — edita, copia manualmente o envía por gh api!',
  tabInlinePaste: '📍 Dónde y qué pegar',
  tabConsoleApi: '💻 Consola (gh api)',
  overallCommentHeading: 'Comentario general de la revisión',
  inlineCardsHeading: 'Comentarios en línea — dónde pegar en el código',
  noInlineYet: 'Aún no hay comentarios en línea — marca un reel como Mal y elige sugerencias, o haz clic en un número de línea.',
  copy: '📋 Copiar',
  copied: '✓ Copiado',
  openFileInPr: 'Abrir archivos del PR ↗',
  consoleHint: 'Pega y ejecuta este comando en tu terminal para enviar la revisión mediante GitHub CLI (gh api):',
  modePending: 'Pendiente (borrador)',
  modeComment: 'Comentar',
  modeRequestChanges: 'Pedir cambios',
  modeApprove: 'Aprobar',
  copyCommand: '📋 Copiar comando gh api',
  lineTargetBadge: (line, side) => `Línea ${line} · ${side}`,
};

const DICT: Record<UiLang, Messages> = { en: EN, pl: PL, es: ES };

interface LangCtx {
  lang: UiLang;
  setLang: (l: UiLang) => void;
  t: Messages;
}

const Ctx = createContext<LangCtx>({ lang: 'en', setLang: () => undefined, t: EN });

export function LangProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<UiLang>(initialLang);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const setLang = (next: UiLang) => {
    setLangState(next);
    try {
      localStorage.setItem(KEY, next);
    } catch {
      /* ignore */
    }
  };

  return <Ctx.Provider value={{ lang, setLang, t: DICT[lang] }}>{children}</Ctx.Provider>;
}

export function useLang(): LangCtx {
  return useContext(Ctx);
}

export function LangToggle() {
  const { lang, setLang, t } = useLang();
  return (
    <div className="lang-toggle" role="radiogroup" aria-label={t.langTooltip} title={t.langTooltip}>
      {LANG_OPTIONS.map((o) => (
        <button
          key={o.id}
          type="button"
          role="radio"
          aria-checked={lang === o.id}
          className={`lang-btn ${lang === o.id ? 'on' : ''}`}
          title={o.label}
          onClick={() => setLang(o.id)}
        >
          {o.short}
        </button>
      ))}
    </div>
  );
}
