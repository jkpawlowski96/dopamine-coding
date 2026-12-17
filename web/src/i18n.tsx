import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type {
  LinkKind,
  MyReviewState,
  PrBoardStatus,
  PrReviewDecision,
  ReelKind,
  ReelStyle,
  ReviewPrReason,
  ReviewRadarStatus,
  ReviewTone,
  UiLang,
} from '@dr/shared';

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
  vibeTooltip: string;
  vibeDopamine: string;
  vibeHacker: string;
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
  continueToAi: string;
  continueToTone: string;
  summoningReels: string;
  setupBack: string;
  setupTitle: string;
  setupSubtitle: string;
  setupLastUsed: (provider: string, model: string) => string;
  setupEnterHint: string;
  setupProviderClaudeDesc: string;
  setupProviderAgyDesc: string;
  setupNotInstalled: string;
  setupModelHeading: (provider: string) => string;
  setupAllModels: string;
  setupDefaultDesc: string;
  toneBack: string;
  toneTitle: string;
  toneSubtitle: string;
  toneRemembered: (tone: string) => string;
  corporateName: string;
  corporateTag: string;
  corporateDesc: string;
  corporateSample: string;
  sarcasticName: string;
  sarcasticTag: string;
  sarcasticDesc: string;
  sarcasticSample: string;
  sarcasticBadge: string;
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
  reelStyleLabel: Record<ReelStyle, string>;
  linkName: Record<LinkKind, string>;
  slideInScope: string;
  slideOutOfScope: string;
  widgetRiskLabel: Record<'low' | 'med' | 'high' | 'critical', string>;
  widgetTrigger: string;
  widgetContractTitle: string;
  widgetBlastTitle: string;
  widgetEdgeCasesTitle: string;
  widgetSecurityTitle: string;
  widgetPros: string;
  widgetCons: string;
  widgetAlternative: string;
  explainingSimpler: string;
  explainingSimplerSub: string;
  cookingFresh: string;
  cookingFreshSub: string;
  gotIt: string;
  gotItTitle: string;
  explainBetter: string;
  explainBetterTitle: string;
  explainBetterDone: string;
  explainingTopic: string;
  explainingTopicSub: string;
  cookingMoreIntro: string;
  cookingMoreIntroSub: string;
  explainMoreBtn: string;
  explainMoreTitle: string;
  introLimitReached: string;
  deepDiveBadge: string;
  introSlideCounter: (used: number, max: number) => string;
  introFeedbackClear: (n: number) => string;
  introFeedbackComplicated: (n: number) => string;
  toastExplainBetter: string;
  toastExplainMore: string;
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

  // My PRs Board
  codeReviewNav: string;
  codeReviewNewSub: string;
  myPrsNav: string;
  reviewRadarNav: string;
  prsNav: string;
  prsBothSub: string;
  prsWatchSub: string;
  watchTitle: string;
  watchSubtitle: string;
  watchUrlPh: string;
  watchNotePh: string;
  watchAddBtn: string;
  watchAdding: string;
  watchRemoveBtn: string;
  watchEmpty: string;
  watchAddedToast: string;
  watchRemovedToast: string;
  dashWidgetWatchTitle: string;
  automationsNav: string;
  backToMainMenu: string;

  // General Home Hub (Dopamine Coding)
  hubEyebrow: string;
  hubTaglinePrefix: string;
  hubWords: string[];
  hubSubtitle: string;
  hubCtaReview: string;
  hubCtaBoard: string;
  hubPillars: [string, string, string][];
  hubShowcaseHeading: string;
  hubShowcaseSub: string;
  hubCardReviewBadge: string;
  hubCardReviewTitle: string;
  hubCardReviewDesc: string;
  hubCardReviewPoints: string[];
  hubCardReviewCta: string;
  hubCardBoardBadge: string;
  hubCardBoardTitle: string;
  hubCardBoardDesc: string;
  hubCardBoardPoints: string[];
  hubCardBoardCta: string;
  hubDummyTerminalHint: string;
  hubDummyRunAi: string;
  hubDummyOpenTerm: string;
  hubLoopHeading: string;
  hubLoopSteps: { emoji: string; title: string; desc: string; target: 'prs' | 'review' }[];
  hubGithubRepo: string;
  hubFooterBuiltBy: string;
  hubFooterAbout: string;
  hubFooterProfile: string;
  hubFooterStarRepo: string;
  verCheckTitle: string;
  verUpToDate: string;
  verUpdateBtn: (behind: number) => string;
  verUpdateTitle: (sha: string, subject: string) => string;
  verBlockedDirty: string;
  verBlockedDiverged: string;
  verPulling: string;
  verInstalling: string;
  verBuilding: string;
  verRestarting: string;
  verUpdatedToast: (sha: string) => string;
  verUpToDateToast: string;
  verErrorToast: (msg: string) => string;
  myPrsTitle: string;
  myPrsSubtitle: string;
  myPrsRefresh: string;
  myPrsRefreshing: string;
  myPrsFocus: string;
  myPrsExitFocus: string;
  myPrsStateOpen: string;
  myPrsStateMerged: string;
  myPrsStateClosed: string;
  myPrsStateAll: string;
  myPrsSearchPlaceholder: string;
  myPrsAllRepos: (n: number) => string;
  myPrsSelectedRepos: (n: number, total: number) => string;
  myPrsReposSearch: string;
  myPrsReposSelectAll: string;
  myPrsReposClearAll: string;
  myPrsAllLabels: (n: number) => string;
  myPrsSelectedLabels: (n: number, total: number) => string;
  myPrsLabelsSearch: string;
  myPrsLabelsEmpty: string;
  myPrsDraftAll: string;
  myPrsDraftOpenOnly: string;
  myPrsDraftOnly: string;
  myPrsSortLabel: string;
  myPrsSortStatus: string;
  myPrsSortUpdated: string;
  myPrsSortCreated: string;
  myPrsSortRepo: string;
  myPrsSortChecks: string;
  myPrsSortReview: string;
  myPrsSortThreads: string;
  myPrsSortSize: string;
  myPrsSortTitle: string;
  myPrsSortAsc: string;
  myPrsSortDesc: string;
  myPrsKpiTotal: string;
  myPrsKpiReady: string;
  myPrsKpiAttention: string;
  myPrsKpiWaiting: string;
  myPrsKpiDraft: string;
  myPrsColStatus: string;
  myPrsColPr: string;
  myPrsColChecks: string;
  myPrsColReview: string;
  myPrsColThreads: string;
  myPrsColUpdated: string;
  myPrsStatus: Record<PrBoardStatus, string>;
  myPrsReviewDecision: Record<PrReviewDecision, string>;
  myPrsChecksNone: string;
  myPrsUnresolved: (n: number) => string;
  myPrsAllResolved: string;
  myPrsCommentsCount: (n: number) => string;
  myPrsOpenGithub: string;
  myPrsUseInReview: string;
  myPrsEmpty: string;
  myPrsEmptyFiltered: string;
  myPrsClearFilters: string;
  myPrsErrorHint: string;
  myPrsRetry: string;
  myPrsShowingOf: (shown: number, total: number) => string;
  myPrsPrivateRepo: string;

  // PR Fix / Terminal / AI modal
  fixBtnUrgent: string;
  fixBtnDefault: string;
  fixOpenTitle: string;
  fixRepoDirLabel: string;
  fixDetected: string;
  fixCustomPath: string;
  fixNotFoundLocally: string;
  fixCheckoutFirst: (n: number) => string;
  fixTabAi: string;
  fixTabTerminal: string;
  fixPresetConflicts: string;
  fixPresetComments: string;
  fixPresetCi: string;
  fixPresetPolish: string;
  fixPromptLabel: string;
  fixShellRebase: string;
  fixShellComments: string;
  fixShellChecks: string;
  fixShellCheckout: string;
  fixShellMerge: string;
  fixShellStatus: string;
  fixCommandLabel: string;
  fixPreviewLabel: string;
  fixTerminalAppLabel: string;
  fixLaunching: string;
  fixLaunchAi: (providerLabel: string) => string;
  fixLaunchTerminal: string;
  fixCopiedToast: string;
  fixLaunchedToast: (term: string, prRef: string) => string;
  fixDemoNotice: string;

  // Review Radar (PRs where I'm a reviewer / was a reviewer)
  hubCtaReviewRadar: string;
  rrTitle: string;
  rrSubtitle: string;
  rrSearchPlaceholder: string;
  rrKpiTotal: string;
  rrKpiAttention: string;
  rrKpiTeam: string;
  rrKpiTeamNone: string;
  rrKpiWaiting: string;
  rrKpiDone: string;
  rrTeamsTitle: string;
  rrTeamsOnlyMe: (n: number) => string;
  rrSelectedTeams: (n: number, total: number) => string;
  rrTeamsSearch: string;
  rrTeamsResetOnlyMe: string;
  rrTeamsPopoverHint: string;
  rrTeamsPickHint: string;
  rrTeamsEmpty: string;
  rrColStatus: string;
  rrColMyReview: string;
  rrStatus: Record<ReviewRadarStatus, string>;
  rrMyReviewState: Record<MyReviewState, string>;
  rrReason: (reason: ReviewPrReason) => string;
  rrReplyWaiting: (n: number) => string;
  rrYourThreads: (n: number) => string;
  rrReviewBtn: string;
  rrResumeBtn: string;
  rrSnoozeBtn: string;
  rrSnoozeTitle: string;
  rrUnsnoozeBtn: string;
  rrUnsnoozeTitle: string;
  rrSnoozedToggle: (n: number) => string;
  rrSnoozedToast: (prRef: string) => string;
  rrUnsnoozedToast: (prRef: string) => string;
  rrEmpty: string;
  rrQuickHeading: string;
  rrQuickSeeAll: string;

  // Dopamine Airflow (background tasks + voice announcements)
  afTitle: string;
  afSubtitle: string;
  afPillTitle: string;
  afStateOn: string;
  afStateOff: string;
  afVoiceLabel: string;
  afVoiceLangLabel: string;
  afSystemVoiceLabel: string;
  afVoiceAuto: string;
  afVoicesDetected: (n: number) => string;
  afVoicesMatchingGroup: string;
  afVoicesOtherGroup: string;
  afVoiceMacHint: string;
  afVoiceBrowser: string;
  afVoiceBrowserHint: string;
  afVoiceSilent: string;
  afTestVoice: string;
  afMeetingLabel: string;
  afMeetingHint: string;
  afMeetingAllow: string;
  afMeetingChimeOnly: string;
  afMeetingMute: string;
  afMeetingStatusIdle: string;
  afMeetingStatusActive: (sources: string) => string;
  afMeetingManualOn: string;
  afMeetingManualOff: string;
  afMeetingRecheck: string;
  afMeetingMutedToast: string;
  afMeetingChimeToast: string;
  afTestVoiceTitle: string;
  afIntroSoundLabel: string;
  afIntroSoundNone: string;
  afIntroSoundAirport: string;
  afIntroSoundBell: string;
  afIntroSoundAlarm: string;
  afIntroSoundSonar: string;
  afIntroSoundRetro: string;
  afIntroSoundRadio: string;
  afIntroSoundCustom: string;
  afIntroSoundPreview: string;
  afIntroSoundUpload: string;
  afIntroSoundRemove: string;
  afIntroSoundUploadedToast: (name: string) => string;
  afJobsHeading: string;
  afBaselineNote: string;
  afJobMyPrs: string;
  afJobMyPrsDesc: string;
  afJobReviewRadar: string;
  afJobReviewRadarDesc: string;
  afJobAiToggle: string;
  afJobAiHint: string;
  afJobVoiceToggle: string;
  afJobVoiceHint: string;
  afJobAiPromptLabel: string;
  afJobAiPromptPh: string;
  afIntervalLabel: string;
  afRunNow: string;
  afStatusRunning: string;
  afLastRun: string;
  afNextRun: string;
  afEventsHeading: string;
  afClearEvents: string;
  afEventsEmpty: string;
  afReplayVoice: string;
  // Automations: AI Summary & Recurring Custom AI Tasks
  afAiSummaryTitle: string;
  afAiSummarySub: string;
  afAiProviderLabel: string;
  afAiModelLabel: string;
  afAiPresetLabel: string;
  afAiCustomPromptLabel: string;
  afAiCustomPromptPh: string;
  afAiTestSummary: string;
  afAiTesting: string;
  afSummaryPresetVoiceBrief: string;
  afSummaryPresetActionPlan: string;
  afSummaryPresetRiskTriage: string;
  afSummaryPresetStandupNote: string;
  afSummaryPresetSarcasticRadio: string;
  afSummaryPresetCustom: string;
  afCustomTasksHeading: string;
  afCustomTasksSub: string;
  afAddAiTask: string;
  afCustomTasksEmpty: string;
  afTaskNameLabel: string;
  afTaskNamePh: string;
  afTaskPresetLabel: string;
  afTaskPresetCustom: string;
  afTaskPresetPrDigest: string;
  afTaskPresetReviewQueue: string;
  afTaskPresetRepoHealth: string;
  afTaskPresetStandupPrep: string;
  afTaskPromptLabel: string;
  afTaskPromptPh: string;
  afTaskCwdLabel: string;
  afTaskCwdPh: string;
  afTaskRepoAccess: string;
  afTaskSpeakResult: string;
  afTaskAutoCloseNote: string;
  afTaskSave: string;
  afTaskCreate: string;
  afTaskEdit: string;
  afTaskDelete: string;
  afTaskLastOutput: string;
  // Default Start Dashboard (Command Panel with live widgets)
  dashNav: string;
  startingPageNav: string;
  hubCtaPanel: string;
  dashTitle: string;
  dashSubtitle: string;
  dashRefresh: string;
  dashRefreshing: string;
  dashKpiMyPrs: string;
  dashKpiReady: (n: number) => string;
  dashKpiBlockers: (n: number) => string;
  dashKpiToReview: string;
  dashKpiNeedsYou: (n: number) => string;
  dashKpiAllClear: string;
  dashKpiAutomations: string;
  dashKpiJobsActive: (n: number) => string;
  dashKpiAiTasks: (n: number) => string;
  dashKpiSessions: string;
  dashKpiAvgProgress: (pct: number) => string;
  dashKpiNoSessions: string;
  dashEventsTitle: string;
  dashEventsSub: string;
  dashFilterAll: string;
  dashFilterMyPrs: string;
  dashFilterToReview: string;
  dashFilterAi: string;
  dashLiveSignalsBanner: string;
  dashEventsEmpty: string;
  dashJumpLabel: string;
  dashWidgetAutoTitle: string;
  dashWidgetMyPrsTitle: string;
  dashWidgetReviewTitle: string;
  dashWidgetQuickReviewTitle: string;
  dashQuickUrlPh: string;
  dashQuickGo: string;
  dashOpenTab: string;
  dashNoMyPrs: string;
  dashNoReviewPrs: string;
  // AI Tab (Widgets + Live GitHub Voice Status Briefing)
  aiNav: string;
  aiHubTitle: string;
  aiHubSub: string;
  aiBriefingTitle: string;
  aiBriefingDesc: string;
  aiBriefingBtn: string;
  aiBriefingRunning: string;
  aiBriefingScopeAll: string;
  aiBriefingScopeMy: string;
  aiBriefingScopeReview: string;
  aiBriefingFocusPh: string;
  aiBriefingSpokenLabel: string;
  aiBriefingSyncedNote: string;
  aiProfileWidgetTitle: string;
  aiHistoryWidgetTitle: string;
  aiHistoryEmpty: string;
  aiMoreWidgetsTitle: string;
  aiMoreWidgetsDesc: string;
  // Single PR AI Status button & AI tab personalization widget
  aiPrStatusBtn: string;
  aiPrStatusBusy: string;
  aiPrStatusTitle: string;
  aiPrStatusWidgetTitle: string;
  aiPrStatusWidgetDesc: string;
  aiPrStatusUrlPh: string;
  aiPrStatusRunBtn: string;
  aiPrStatusFocusLabel: string;
  aiPrStatusFocusAuto: string;
  aiPrStatusFocusAction: string;
  aiPrStatusFocusDiscussion: string;
  aiPrStatusFocusCi: string;
  aiPrStatusFocusTldr: string;
  aiPrStatusOptComments: string;
  aiPrStatusOptChecks: string;
  aiPrStatusOptCommits: string;
  aiPrStatusOptSpeak: string;
  aiPrStatusCustomPromptLabel: string;
  aiPrStatusCustomPromptPh: string;
  aiPrStatusActionNeeded: string;
  aiPrStatusNoAction: string;
  aiPrStatusClose: string;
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
  vibeTooltip: 'Visual theme: Dopamine (candy) vs Hacker (010101 terminal)',
  vibeDopamine: 'Dopamine',
  vibeHacker: 'Hacker',
  langTooltip: 'Interface & AI output language',

  words: ['TikTok 📱', 'Reels 🎬', 'Stories ✨', 'your feed 🔥', 'Shorts ⚡'],
  features: [
    ['🎯', '100% of changed lines, guaranteed'],
    ['↷', 'Skip = a fresh AI take'],
    ['🔗', 'Arrows between the exact lines'],
    ['🤖', 'Your local Claude or Antigravity'],
    ['🔒', 'Nothing hosted, runs on your machine'],
  ],
  eyebrow: 'AI code review & PR cockpit · runs locally · built for flow',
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
  continueToAi: 'Choose AI',
  continueToTone: 'Choose vibe',
  summoningReels: 'Summoning reels',
  setupBack: 'Change PR link',
  setupTitle: 'Choose your AI & model',
  setupSubtitle: 'Pick which local CLI should slice and review this pull request.',
  setupLastUsed: (p, m) => `Remembered from last PR: ${p} · ${m}`,
  setupEnterHint: 'Press Enter or click to keep going',
  setupProviderClaudeDesc: 'Local Claude Code CLI · Haiku, Sonnet & Opus',
  setupProviderAgyDesc: 'Local Google Antigravity CLI · Gemini 4 & Claude',
  setupNotInstalled: 'CLI not found',
  setupModelHeading: (p) => `Model for ${p}`,
  setupAllModels: 'All',
  setupDefaultDesc: 'CLI default',
  toneBack: 'Change AI & model',
  toneTitle: 'Pick your review vibe',
  toneSubtitle: 'Same razor-sharp bug hunting — two wildly different personalities.',
  toneRemembered: (label) => `Remembered from last PR: ${label}`,
  corporateName: 'Corporate Mode',
  corporateTag: 'HR-approved · calm & clean',
  corporateDesc: 'Classic senior-engineer tone: polite, direct, and crystal clear. Pure facts, calm phrasing, zero drama — safe even while screen-sharing with leadership.',
  corporateSample: '"Consider adding jitter to exponential backoff to avoid synchronized retries."',
  sarcasticName: 'Sarcastic Mode',
  sarcasticTag: '🌶️ cheeky · witty · edge of decency',
  sarcasticDesc: 'Brutally witty, cheeky, metaphor-packed roasts dancing right on the edge of decency — yet dead-accurate on every bug. Gives you dopamine micro-rewards just by reading.',
  sarcasticSample: '"Zero jitter on backoff? Bold — nothing says teamwork like 4 workers DDoSing GitHub in unison."',
  sarcasticBadge: '🌶️ Sarcastic',
  continueWatching: 'Continue watching',
  fakePill: '⚠ fake engine',
  fakePillTitle: 'Server started with DC_ENGINE=fake — no AI. Restart with npm run dev.',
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
  fakeBanner: '⚠ FAKE ENGINE — the server was started with DC_ENGINE=fake, so no AI is used and texts are placeholders. Restart it with npm run dev.',
  preparing: 'Preparing…',

  descLoading: '📖 Description loading…',
  descDone: '📖 Description ✓',
  descProgress: (r, t) => `📖 Description ${r}/${t}`,
  descTooltip: (r, t) => `PR description: ${r} of ${t} slides read`,
  codeTooltip: (total, cov, gen, revL, rev) => `Changed lines: ${total}\nOn reels: ${cov} (${gen}%)\nReviewed: ${revL} (${rev}%)`,
  codeProgress: (rev, done, total, round, working) =>
    `${rev}% code reviewed · ${done}/${total} reels · round ${round}${working ? ' · ✨ AI working…' : ''}`,

  kindLabel: { intro: 'intro', stage: 'chapter', hunk: 'fragment', cross: 'cross', context: 'with context', decision: 'decision' },
  reelStyleLabel: {
    spotlight: 'Spotlight',
    bug_hunt: 'Bug Hunt',
    before_after: 'Before / After',
    flow_trace: 'Flow Trace',
    contract_check: 'Contract & API',
    blast_radius: 'Blast Radius',
    edge_cases: 'Edge Cases',
    security_guard: 'Security',
    perf_cost: 'Perf & Cost',
    tradeoff: 'Trade-off',
  },
  linkName: { calls: 'calls', data: 'data flow', depends: 'depends on', conflict: 'conflicts', relates: 'related', tests: 'tested by' },
  slideInScope: 'In scope',
  slideOutOfScope: 'Out of scope',
  widgetRiskLabel: { low: 'Low risk', med: 'Medium risk', high: 'High risk', critical: 'Critical risk' },
  widgetTrigger: 'When it breaks',
  widgetContractTitle: 'Contract & invariants',
  widgetBlastTitle: 'Blast radius',
  widgetEdgeCasesTitle: 'Edge cases',
  widgetSecurityTitle: 'Security audit',
  widgetPros: 'Pros',
  widgetCons: 'Cons',
  widgetAlternative: 'Alternative',
  explainingSimpler: 'Explaining it simpler…',
  explainingSimplerSub: 'Smaller steps and the code around it. Almost ready.',
  cookingFresh: 'Cooking a fresh take…',
  cookingFreshSub: 'Same code, another angle. It lands right here in the queue.',
  gotIt: 'Got it',
  gotItTitle: 'Got it — clear, next slide (swipe right, Enter, Space or →)',
  explainBetter: 'Explain better',
  explainBetterTitle: 'This topic feels tricky — queue 1–3 deeper slides for it and remember it (e)',
  explainBetterDone: 'Expanded',
  explainingTopic: 'Explaining this topic deeper…',
  explainingTopicSub: 'Breaking this area down into 1–3 clearer slides grounded in the PR diff.',
  cookingMoreIntro: 'Cooking more context slides…',
  cookingMoreIntroSub: 'Preparing 2–4 new slides focusing on unexplained details and trickier topics.',
  explainMoreBtn: '✨ Explain more',
  explainMoreTitle: 'Generate 2–4 more intro slides covering deeper PR context',
  introLimitReached: 'Full intro context covered — ready for the code!',
  deepDiveBadge: '🔍 Deeper dive',
  introSlideCounter: (used, max) => `📖 ${used}/${max} slides`,
  introFeedbackClear: (n) => `✓ ${n} clear`,
  introFeedbackComplicated: (n) => `🔍 ${n} needed deeper look`,
  toastExplainBetter: '🔍 Noted as trickier — queueing deeper slides right next',
  toastExplainMore: '✨ Cooking more PR context slides…',
  toCode: 'To code',
  toCodeTitle: 'Skip intro and jump straight to the code reels (c). You can come back any time.',
  introHint: '📖 From the PR description · → got it · e explain better · ← back · c to code',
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
  codeHint: 'swipe → OK · ← bad · 1–3 pick · k back · click or drag lines to comment (@mentions)',
  unchanged: 'unchanged',
  addCommentTitle: 'Click or drag lines to comment',
  commentPlaceholder: 'Write a comment… type @ to mention someone on GitHub (Ctrl/Cmd+Enter saves, Esc cancels)',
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

  codeReviewNav: 'Code Review',
  codeReviewNewSub: 'New review',
  myPrsNav: 'My PRs',
  reviewRadarNav: 'To Review',
  prsNav: 'PRs',
  prsBothSub: 'Both',
  prsWatchSub: 'Watch',
  watchTitle: 'Watched PRs',
  watchSubtitle: 'Paste any GitHub PR link to keep an eye on its status, CI, reviews & AI Status — even if you are not the author or reviewer.',
  watchUrlPh: 'Paste GitHub PR link (https://github.com/owner/repo/pull/123)…',
  watchNotePh: 'Optional note (e.g. release blocker)',
  watchAddBtn: '+ Watch PR',
  watchAdding: 'Adding…',
  watchRemoveBtn: 'Stop watching',
  watchEmpty: 'No watched PRs yet — paste any GitHub PR URL above to track it here.',
  watchAddedToast: '👁️ Added PR to Watchlist',
  watchRemovedToast: 'Removed from Watchlist',
  dashWidgetWatchTitle: 'Watched PRs',
  automationsNav: 'Automations',
  backToMainMenu: 'Main menu',

  hubEyebrow: 'Dev productivity cockpit · 100% local · pure dopamine hype',
  hubTaglinePrefix: 'Supercharge your daily dev workflow with',
  hubWords: ['dopamine hype 🍬', 'zero friction ⚡', 'pure flow 🔥', 'local AI 🤖', 'instant action 🚀'],
  hubSubtitle:
    'One local-first macOS & Linux developer cockpit for your entire GitHub day: live Command Panel, spoken Voice Alerts & AI Briefings, PR Boards + Teams Radar, and desktop 12×8 Code Review Reels with multi-line @mentions.',
  hubCtaReview: 'Open Code Review',
  hubCtaBoard: 'Open My PRs Board',
  hubPillars: [
    ['🎙️', 'Voice & AI Automations', 'Background watchers + spoken alerts, 6 intro chimes & live PR voice briefings'],
    ['🔒', '100% Local-First', 'Runs on your machine via gh, Claude & Antigravity CLIs — zero cloud'],
    ['💻', 'Desktop 12×8 Reels', 'Multi-line drag comments, GitHub @mentions & smart AI Report & Send'],
    ['⚡', '1-Click Fix & Radar', 'My PRs, Teams Review Radar, Watchlist & instant Terminal / AI CLI launch'],
  ],
  hubShowcaseHeading: 'Everything inside the cockpit',
  hubShowcaseSub: 'Live desktop previews — click any module to jump straight into the real tool.',
  hubCardReviewBadge: 'Module 01 · Desktop Code Review',
  hubCardReviewTitle: '4-Chapter Layered Code Review, SVG System Design & Quality Scorecard',
  hubCardReviewDesc:
    'Review PRs the way humans actually think: cinematic Pitch slides, collision-free SVG System Design & runtime scenario diagrams, Red-Team Sabotage with Flip-for-Proof, anchored Code Verdict, live AI cost counter, and a PR Quality Scorecard.',
  hubCardReviewPoints: [
    '4 Chapters (Pitch → System Design SVG → Sabotage → Code) with optional Veto reasons & Leave & Post (no Approve)',
    'Comment anywhere — general or per-element on diagrams/flows — AI synthesizes rough notes into clean GitHub comments',
    'Full-width Summary with sticky PR Quality Scorecard (A–F across 5 categories), Key Risks & live AI usage badge',
  ],
  hubCardReviewCta: 'Launch Code Review',
  hubCardBoardBadge: 'Module 03 · GitHub PR Boards',
  hubCardBoardTitle: 'My PRs, Review Radar (Teams) & Watchlist + 1-Click Local Fix',
  hubCardBoardDesc:
    'Automatically tracks every PR you authored, direct & GitHub Team review requests, and watched PR URLs across all repos — highlighting conflicts, failing CI, and unresolved threads with 1-click Terminal/AI fixes.',
  hubCardBoardPoints: [
    'My PRs, Review Radar (direct + GitHub Teams) & Watchlist with priority sorting',
    'Auto-detects local repo folders & launches Terminal, iTerm2, Claude, or Antigravity in 1 click',
    'Instant Single-PR AI Status checks + live background polling',
  ],
  hubCardBoardCta: 'Open My PRs Board',
  hubDummyTerminalHint: '1-click local launch preview',
  hubDummyRunAi: '🚀 Run in Claude',
  hubDummyOpenTerm: '🖥️ Open Terminal',
  hubLoopHeading: 'The daily dopamine loop',
  hubLoopSteps: [
    { emoji: '📋', title: '1. Scan your PR Board', desc: 'Spot conflicts, failing CI, and ready-to-merge PRs across all repos in 2 seconds.', target: 'prs' },
    { emoji: '🛠️', title: '2. Fix in 1 click (AI / Terminal)', desc: 'Auto-checkout the branch in your local folder and hand the exact task to Claude or Antigravity.', target: 'prs' },
    { emoji: '🎬', title: '3. Swipe through team reviews', desc: 'Review teammates’ huge diffs as fast, high-signal reels instead of losing focus.', target: 'review' },
  ],
  hubGithubRepo: 'GitHub Repo',
  hubFooterBuiltBy: 'Built with 🍬 & local AI by',
  hubFooterAbout: "Code is cheap, people aren't yet — let's respect our time and streamline how we work.",
  hubFooterProfile: 'GitHub Profile',
  hubFooterStarRepo: 'Source on GitHub',
  verCheckTitle: 'Check GitHub for updates',
  verUpToDate: 'Up to date',
  verUpdateBtn: (n) => (n > 1 ? `Update (+${n})` : 'Update'),
  verUpdateTitle: (sha, subject) => `New version on GitHub (${sha})${subject ? `: ${subject}` : ''} — click to pull, rebuild & restart`,
  verBlockedDirty: 'Update available, but auto-update is blocked by uncommitted local changes.',
  verBlockedDiverged: 'Update available, but your local branch has unpushed commits ahead of origin.',
  verPulling: 'Pulling…',
  verInstalling: 'Installing…',
  verBuilding: 'Building…',
  verRestarting: 'Restarting…',
  verUpdatedToast: (sha) => `Updated to ${sha}! Reloading…`,
  verUpToDateToast: 'Already on the latest version',
  verErrorToast: (msg) => `Update failed: ${msg}`,
  myPrsTitle: 'My Pull Requests',
  myPrsSubtitle: 'Status board of pull requests authored by you across every repository you can access — outside the review flow.',
  myPrsRefresh: 'Refresh',
  myPrsRefreshing: 'Refreshing…',
  myPrsFocus: 'Focus board',
  myPrsExitFocus: 'Show review hero',
  myPrsStateOpen: 'Open',
  myPrsStateMerged: 'Merged',
  myPrsStateClosed: 'Closed',
  myPrsStateAll: 'All',
  myPrsSearchPlaceholder: 'Filter by title, #number, repo, branch or label…',
  myPrsAllRepos: (n) => `All repos (${n})`,
  myPrsSelectedRepos: (n, total) => `Repos: ${n}/${total}`,
  myPrsReposSearch: 'Filter repositories…',
  myPrsReposSelectAll: 'All',
  myPrsReposClearAll: 'Clear',
  myPrsAllLabels: (n) => `All labels (${n})`,
  myPrsSelectedLabels: (n, total) => `Labels: ${n}/${total}`,
  myPrsLabelsSearch: 'Filter labels…',
  myPrsLabelsEmpty: 'No labels on these PRs',
  myPrsDraftAll: 'Open + Draft',
  myPrsDraftOpenOnly: 'Open only',
  myPrsDraftOnly: 'Draft only',
  myPrsSortLabel: 'Sort by',
  myPrsSortStatus: 'Status (priority)',
  myPrsSortUpdated: 'Last updated',
  myPrsSortCreated: 'Created date',
  myPrsSortRepo: 'Repository',
  myPrsSortChecks: 'CI / Checks',
  myPrsSortReview: 'Review status',
  myPrsSortThreads: 'Unresolved threads',
  myPrsSortSize: 'Diff size (+/−)',
  myPrsSortTitle: 'Title (A–Z)',
  myPrsSortAsc: 'Ascending',
  myPrsSortDesc: 'Descending',
  myPrsKpiTotal: 'Total',
  myPrsKpiReady: 'Ready to merge',
  myPrsKpiAttention: 'Needs attention',
  myPrsKpiWaiting: 'Waiting',
  myPrsKpiDraft: 'Drafts',
  myPrsColStatus: 'Status',
  myPrsColPr: 'Repository & PR',
  myPrsColChecks: 'CI / Checks',
  myPrsColReview: 'Review',
  myPrsColThreads: 'Threads',
  myPrsColUpdated: 'Updated',
  myPrsStatus: {
    ready_to_merge: 'Ready to merge',
    changes_requested: 'Changes requested',
    conflicts: 'Conflicts',
    ci_failing: 'CI failing',
    ci_running: 'CI running',
    awaiting_review: 'Waiting for review',
    draft: 'Draft',
    merged: 'Merged',
    closed: 'Closed',
  },
  myPrsReviewDecision: {
    APPROVED: 'Approved',
    CHANGES_REQUESTED: 'Changes requested',
    REVIEW_REQUIRED: 'Review required',
    NONE: 'No reviews',
  },
  myPrsChecksNone: 'No checks',
  myPrsUnresolved: (n) => `${n} unresolved`,
  myPrsAllResolved: 'All resolved',
  myPrsCommentsCount: (n) => `${n} comment${n === 1 ? '' : 's'}`,
  myPrsOpenGithub: 'Open on GitHub',
  myPrsUseInReview: 'Load URL into review input',
  myPrsEmpty: 'No pull requests found in this state — inbox zero!',
  myPrsEmptyFiltered: 'No pull requests match your current filters.',
  myPrsClearFilters: 'Clear filters',
  myPrsErrorHint: 'Make sure GitHub CLI (gh) is installed and signed in via "gh auth login".',
  myPrsRetry: 'Try again',
  myPrsShowingOf: (shown, total) => `Showing ${shown} of ${total}`,
  myPrsPrivateRepo: 'Private repository',

  fixBtnUrgent: 'Fix',
  fixBtnDefault: 'Act',
  fixOpenTitle: 'Open Terminal or run an AI command to fix / work on this PR',
  fixRepoDirLabel: 'Local repository folder',
  fixDetected: 'Auto-detected',
  fixCustomPath: 'Saved path',
  fixNotFoundLocally: 'Not found locally — enter path or leave blank for ~',
  fixCheckoutFirst: (n) => `Checkout PR branch first (gh pr checkout ${n})`,
  fixTabAi: 'Run in AI (Claude / Antigravity)',
  fixTabTerminal: 'Run in Terminal',
  fixPresetConflicts: 'Resolve conflicts',
  fixPresetComments: 'Address review comments',
  fixPresetCi: 'Fix failing CI',
  fixPresetPolish: 'Polish & test PR',
  fixPromptLabel: 'Prompt sent to AI CLI (editable)',
  fixShellRebase: 'Rebase onto base',
  fixShellComments: 'View comments',
  fixShellChecks: 'Inspect CI checks',
  fixShellCheckout: 'Checkout branch',
  fixShellMerge: 'Squash & merge',
  fixShellStatus: 'Open shell (git status)',
  fixCommandLabel: 'Shell command (editable)',
  fixPreviewLabel: 'Command to execute',
  fixTerminalAppLabel: 'Terminal app',
  fixLaunching: 'Opening terminal…',
  fixLaunchAi: (p) => `🚀 Run in ${p} (Terminal)`,
  fixLaunchTerminal: '🖥️ Open in Terminal',
  fixCopiedToast: '📋 Command copied to clipboard',
  fixLaunchedToast: (term, prRef) => `🖥️ Opened ${term} for ${prRef}`,
  fixDemoNotice: 'Demo mode: command copied to clipboard (cannot open local terminal from static demo).',

  hubCtaReviewRadar: 'Review Radar',
  rrTitle: 'Review Radar',
  rrSubtitle: 'PRs where your user is specifically requested or already reviewed — plus optional GitHub teams you choose to track.',
  rrSearchPlaceholder: 'Filter by title, #number, repo, @author, branch or label…',
  rrKpiTotal: 'Total',
  rrKpiAttention: 'Needs you',
  rrKpiTeam: 'Selected teams',
  rrKpiTeamNone: 'Teams (pick…)',
  rrKpiWaiting: 'Waiting on author',
  rrKpiDone: 'Done / Not needed',
  rrTeamsTitle: 'GitHub teams',
  rrTeamsOnlyMe: (n) => (n > 0 ? `Teams: only me (${n})` : 'Teams: only me'),
  rrSelectedTeams: (n, total) => `Teams: ${n}/${total}`,
  rrTeamsSearch: 'Filter your GitHub teams…',
  rrTeamsResetOnlyMe: 'Only me',
  rrTeamsPopoverHint: 'By default only your user is tracked. Check specific teams to include their review requests too.',
  rrTeamsPickHint: 'Click to pick GitHub teams whose review requests you want to track',
  rrTeamsEmpty: 'No GitHub teams found for your account',
  rrColStatus: 'Your turn?',
  rrColMyReview: 'Your review',
  rrStatus: {
    re_review_needed: 'Re-review needed',
    review_requested: 'To review',
    reply_needed: 'Reply needed',
    team_review: 'Team review',
    waiting_author: 'Waiting on author',
    done: 'Not needed',
    draft: 'Draft',
    merged: 'Merged',
    closed: 'Closed',
  },
  rrMyReviewState: {
    NONE: 'Not reviewed yet',
    APPROVED: 'Approved',
    CHANGES_REQUESTED: 'Changes req.',
    COMMENTED: 'Commented',
    DISMISSED: 'Dismissed',
  },
  rrReason: (r) => {
    switch (r.kind) {
      case 're_requested':
        return r.count ? `Re-requested (+${r.count} commit${r.count === 1 ? '' : 's'})` : 'Re-requested by author';
      case 'new_commits':
        return `+${r.count ?? 1} commit${r.count === 1 ? '' : 's'} since your review`;
      case 'author_replied':
        return `New reply in ${r.count ?? 1} thread${r.count === 1 ? '' : 's'}`;
      case 'direct_request':
        return 'Directly requested';
      case 'team_request':
        return r.teamName ? `Team @${r.teamName}` : 'Team requested';
      case 'waiting_changes':
        return 'No new commits or replies yet';
      case 'ci_failing':
        return 'CI failing — author still fixing';
      case 'draft':
        return 'PR is a draft';
      case 'approved_by_you':
        return 'Approved by you';
      case 'already_approved':
        return 'Already approved';
      case 'merged':
        return 'Merged';
      case 'closed':
        return 'Closed';
    }
  },
  rrReplyWaiting: (n) => `${n} awaiting your reply`,
  rrYourThreads: (n) => `${n} yours open`,
  rrReviewBtn: 'Review',
  rrResumeBtn: 'Resume',
  rrSnoozeBtn: 'Mute',
  rrSnoozeTitle: 'Hide until this PR gets a new commit or update',
  rrUnsnoozeBtn: 'Unmute',
  rrUnsnoozeTitle: 'Restore this PR to your active radar',
  rrSnoozedToggle: (n) => `Muted (${n})`,
  rrSnoozedToast: (ref) => `🙈 Muted ${ref} until new activity`,
  rrUnsnoozedToast: (ref) => `🔔 Restored ${ref} to Review Radar`,
  rrEmpty: 'No review requests or reviewed PRs here — you are completely free!',
  rrQuickHeading: 'Needs your review right now',
  rrQuickSeeAll: 'Open Review Radar',

  afTitle: 'Automations',
  afSubtitle: 'Lightweight background tasks that refresh your PRs and announce real changes aloud using system voices.',
  afPillTitle: 'Background PR automations & voice announcements',
  afStateOn: 'ON',
  afStateOff: 'OFF',
  afVoiceLabel: 'Voice engine',
  afVoiceLangLabel: 'Voice language',
  afSystemVoiceLabel: 'System voice',
  afVoiceAuto: 'Auto (best for language)',
  afVoicesDetected: (n) => `${n} detected`,
  afVoicesMatchingGroup: 'Matching language',
  afVoicesOtherGroup: 'Other system voices',
  afVoiceMacHint: 'Uses native macOS say — speaks even if the browser tab is hidden or closed',
  afVoiceBrowser: 'Browser',
  afVoiceBrowserHint: 'Speaks via Web Speech API inside this browser tab',
  afVoiceSilent: 'Silent',
  afTestVoice: 'Test voice',
  afMeetingLabel: 'During meetings (Zoom / Meet / Teams / mic)',
  afMeetingHint: 'Automatically detects active Zoom, Meet, Teams, Slack, FaceTime calls or live microphone on macOS.',
  afMeetingAllow: 'Speak normally',
  afMeetingChimeOnly: 'Short chime only',
  afMeetingMute: 'Mute completely',
  afMeetingStatusIdle: 'No active meeting detected',
  afMeetingStatusActive: (sources: string) => `In a meeting (${sources})`,
  afMeetingManualOn: 'In a meeting (manual)',
  afMeetingManualOff: 'Mark as in a meeting',
  afMeetingRecheck: 'Check now',
  afMeetingMutedToast: '🎧 Meeting active — voice alert muted',
  afMeetingChimeToast: '🔔 Meeting active — short chime only (no speech)',
  afTestVoiceTitle: 'Play a sample voice announcement right now',
  afIntroSoundLabel: 'Intro sound',
  afIntroSoundNone: '🔇 None (voice only)',
  afIntroSoundAirport: '✈️ Airport PA chime',
  afIntroSoundBell: '🔔 Desk bell (Ding)',
  afIntroSoundAlarm: '🚨 Alert / Alarm',
  afIntroSoundSonar: '📡 Radar / Sonar ping',
  afIntroSoundRetro: '🕹️ Retro arcade chime',
  afIntroSoundRadio: '📻 Radio / Cockpit beep',
  afIntroSoundCustom: '🎵 Custom audio',
  afIntroSoundPreview: 'Play intro sound preview',
  afIntroSoundUpload: 'Upload custom',
  afIntroSoundRemove: 'Remove custom sound',
  afIntroSoundUploadedToast: (name) => `🎵 Uploaded intro sound: ${name}`,
  afJobsHeading: 'Background jobs',
  afBaselineNote: '1st run captures baseline silently',
  afJobMyPrs: '📋 My PRs Watcher',
  afJobMyPrsDesc: 'Refreshes your authored PRs and announces status changes, CI pass/fail, approvals & new comments.',
  afJobReviewRadar: '👀 Review Radar Watcher',
  afJobReviewRadarDesc: 'Refreshes PRs where you (or selected teams) are a reviewer — announces new requests, re-reviews & replies.',
  afJobAiToggle: 'AI summary',
  afJobAiHint: 'Process new events from this job using your configured AI provider, model & prompt',
  afJobVoiceToggle: 'Voice alert',
  afJobVoiceHint: 'Speak aloud when this job detects a new event (uses AI summary when AI is ON)',
  afJobAiPromptLabel: 'Extra AI prompt for this task (optional)',
  afJobAiPromptPh: 'e.g. Focus only on CI failures and blockers for my PRs…',
  afIntervalLabel: 'Run interval',
  afRunNow: 'Run job now',
  afStatusRunning: 'Running…',
  afLastRun: 'Last',
  afNextRun: 'Next',
  afEventsHeading: 'Detected changes',
  afClearEvents: 'Clear',
  afEventsEmpty: 'No PR changes detected yet — turn Automations ON and I will announce updates as they happen.',
  afReplayVoice: 'Speak aloud again',
  afAiSummaryTitle: 'Global AI & Speaking Style',
  afAiSummarySub: 'Shared AI engine, model & speaking style used globally by every task with AI enabled (ephemeral one-shot run).',
  afAiProviderLabel: 'AI Provider',
  afAiModelLabel: 'Model',
  afAiPresetLabel: 'Global speaking style',
  afAiCustomPromptLabel: 'Global AI style notes (optional)',
  afAiCustomPromptPh: 'e.g. Mention only blockers and tell me which PR to merge first in 1 short sentence…',
  afAiTestSummary: 'Test AI Summary',
  afAiTesting: 'Running AI…',
  afSummaryPresetVoiceBrief: '🎙️ Voice brief (1–2 crisp sentences)',
  afSummaryPresetActionPlan: '🧭 Action plan (what to do next)',
  afSummaryPresetRiskTriage: '🚨 Risk & blocker triage',
  afSummaryPresetStandupNote: '☕ Standup / Slack status note',
  afSummaryPresetSarcasticRadio: '📻 Sarcastic dopamine radio',
  afSummaryPresetCustom: '✍️ Custom prompt only',
  afCustomTasksHeading: 'Scheduled AI Tasks',
  afCustomTasksSub: 'Run your own AI instructions periodically in the background — each run is one-shot and closes the AI process automatically when done.',
  afAddAiTask: '+ New AI task',
  afCustomTasksEmpty: 'No custom AI tasks yet. Add one to run Claude or Antigravity on a schedule with your own prompt.',
  afTaskNameLabel: 'Task name',
  afTaskNamePh: 'e.g. Hourly PR & blocker digest',
  afTaskPresetLabel: 'Operation template',
  afTaskPresetCustom: '✍️ Custom prompt',
  afTaskPresetPrDigest: '📊 Open PRs digest (live GitHub context)',
  afTaskPresetReviewQueue: '👀 Review queue prioritizer',
  afTaskPresetRepoHealth: '🔍 Local repo audit (read-only)',
  afTaskPresetStandupPrep: '☕ Daily standup note',
  afTaskPromptLabel: 'Your instruction / prompt',
  afTaskPromptPh: 'Tell AI exactly what to check, summarize, or prepare on each cycle…',
  afTaskCwdLabel: 'Working directory (optional)',
  afTaskCwdPh: 'e.g. ~/workspace/my-repo',
  afTaskRepoAccess: 'Allow read-only repo tools (Read / Grep / Glob)',
  afTaskSpeakResult: 'Announce result aloud',
  afTaskAutoCloseNote: 'One-shot process · closes automatically on finish',
  afTaskSave: 'Save changes',
  afTaskCreate: 'Create task',
  afTaskEdit: 'Edit',
  afTaskDelete: 'Delete',
  afTaskLastOutput: 'Latest AI output',
  dashNav: 'Panel',
  startingPageNav: 'Starting page',
  hubCtaPanel: 'Open Panel',
  dashTitle: 'Command Dashboard',
  dashSubtitle: 'Live PR statuses, review queue, automation events & AI insights — jump from any event straight into the right workspace.',
  dashRefresh: 'Refresh all',
  dashRefreshing: 'Syncing…',
  dashKpiMyPrs: 'My Open PRs',
  dashKpiReady: (n) => `${n} ready`,
  dashKpiBlockers: (n) => `${n} blockers`,
  dashKpiToReview: 'To Review',
  dashKpiNeedsYou: (n) => `${n} need you`,
  dashKpiAllClear: 'Inbox clear',
  dashKpiAutomations: 'Automations',
  dashKpiJobsActive: (n) => `${n} watchers`,
  dashKpiAiTasks: (n) => `${n} AI tasks`,
  dashKpiSessions: 'Code Reviews',
  dashKpiAvgProgress: (pct) => `${pct}% avg done`,
  dashKpiNoSessions: 'Start a PR review',
  dashEventsTitle: 'Events, Statuses & Automation Feed',
  dashEventsSub: 'Live changes detected by Automations + active PR signals. Switch per event directly to My PRs, To Review, or Code Review.',
  dashFilterAll: 'All',
  dashFilterMyPrs: 'My PRs',
  dashFilterToReview: 'To Review',
  dashFilterAi: 'AI & Auto',
  dashLiveSignalsBanner: 'Live PR snapshot signals (turn Automations ON to stream real-time changes & voice alerts)',
  dashEventsEmpty: 'Everything is quiet right now — refresh or turn Automations ON to catch live changes.',
  dashJumpLabel: 'Open in',
  dashWidgetAutoTitle: 'Automations & AI Watchers',
  dashWidgetMyPrsTitle: 'My PRs Breakdown',
  dashWidgetReviewTitle: 'Urgent To Review',
  dashWidgetQuickReviewTitle: 'Quick Code Review & Continue',
  dashQuickUrlPh: 'Paste GitHub PR URL to review…',
  dashQuickGo: 'Review →',
  dashOpenTab: 'Open tab →',
  dashNoMyPrs: 'No open authored PRs right now.',
  dashNoReviewPrs: 'No PRs waiting for your review — clean radar!',
  aiNav: 'AI',
  aiHubTitle: 'AI Command Hub',
  aiHubSub: 'On-demand AI widgets sharing your global voice, language, model & speaking style from Automations.',
  aiBriefingTitle: 'Live GitHub PR Voice Briefing',
  aiBriefingDesc: 'Refreshes fresh data from GitHub, reviews your open PRs & Review Radar, and speaks a unified status summary aloud.',
  aiBriefingBtn: 'Sync GitHub & Speak Status',
  aiBriefingRunning: 'Syncing GitHub & analyzing with AI…',
  aiBriefingScopeAll: 'All PRs',
  aiBriefingScopeMy: 'My PRs only',
  aiBriefingScopeReview: 'To Review only',
  aiBriefingFocusPh: 'Optional extra focus (e.g. tell me only what is blocking merge today)…',
  aiBriefingSpokenLabel: 'Voice script',
  aiBriefingSyncedNote: 'Uses your global Automations voice, language & AI speaking style',
  aiProfileWidgetTitle: 'Shared Voice & AI Settings',
  aiHistoryWidgetTitle: 'Recent AI Briefings & Runs',
  aiHistoryEmpty: 'No AI briefings yet — press the button on the left to sync GitHub and hear your live PR status.',
  aiMoreWidgetsTitle: 'Scheduled AI Automations',
  aiMoreWidgetsDesc: 'Want this briefing or custom prompts to run on a schedule? Configure recurring one-shot AI tasks in Automations.',
  aiPrStatusBtn: 'AI Status',
  aiPrStatusBusy: 'Checking…',
  aiPrStatusTitle: 'Ask AI to inspect this PR on GitHub and tell you where it stands & if you need to act',
  aiPrStatusWidgetTitle: 'Single PR AI Status Inspector',
  aiPrStatusWidgetDesc: 'Paste any GitHub PR link (yours or someone else’s) — AI inspects comments, CI & reviews and tells you what to do next. Options below also apply to every "AI Status" button.',
  aiPrStatusUrlPh: 'https://github.com/owner/repo/pull/123',
  aiPrStatusRunBtn: 'Inspect PR & Speak Status',
  aiPrStatusFocusLabel: 'Inspection focus',
  aiPrStatusFocusAuto: '🧭 Auto (where it stands + do I need to act?)',
  aiPrStatusFocusAction: '⚡ Action needed from me only',
  aiPrStatusFocusDiscussion: '💬 Summarize discussion & open threads',
  aiPrStatusFocusCi: '🧪 Focus on CI checks, tests & conflicts',
  aiPrStatusFocusTldr: '🚀 Ultra-short 1-sentence TL;DR',
  aiPrStatusOptComments: 'Read comments & open threads',
  aiPrStatusOptChecks: 'Inspect CI checks & mergeability',
  aiPrStatusOptCommits: 'Check latest commits',
  aiPrStatusOptSpeak: 'Speak status aloud',
  aiPrStatusCustomPromptLabel: 'Custom instructions for PR AI Status (saved globally)',
  aiPrStatusCustomPromptPh: 'e.g. Always tell me who is blocking merge and whether I should ping them…',
  aiPrStatusActionNeeded: 'Action needed',
  aiPrStatusNoAction: 'No action needed',
  aiPrStatusClose: 'Close',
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
  vibeTooltip: 'Motyw wizualny: Dopamine (cukierki) lub Hacker (010101 terminal)',
  vibeDopamine: 'Dopamine',
  vibeHacker: 'Hacker',
  langTooltip: 'Język interfejsu i odpowiedzi AI',

  words: ['TikToka 📱', 'Reelsy 🎬', 'Stories ✨', 'swój feed 🔥', 'Shortsy ⚡'],
  features: [
    ['🎯', '100% zmienionych linii, gwarantowane'],
    ['↷', 'Pomiń = świeże spojrzenie AI'],
    ['🔗', 'Strzałki między dokładnymi liniami'],
    ['🤖', 'Twój lokalny Claude lub Antigravity'],
    ['🔒', 'Zero chmury, działa na Twoim komputerze'],
  ],
  eyebrow: 'AI code review i kokpit PR · działa lokalnie · stworzone pod flow',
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
  continueToAi: 'Wybierz AI',
  continueToTone: 'Wybierz styl',
  summoningReels: 'Przygotowuję rolki',
  setupBack: 'Zmień link do PR',
  setupTitle: 'Wybierz AI i model',
  setupSubtitle: 'Wskaż lokalne CLI, które przygotuje rolki i review tego pull requesta.',
  setupLastUsed: (p, m) => `Zapamiętano z poprzedniego PR: ${p} · ${m}`,
  setupEnterHint: 'Wciśnij Enter albo kliknij, żeby lecieć dalej',
  setupProviderClaudeDesc: 'Lokalne Claude Code CLI · Haiku, Sonnet i Opus',
  setupProviderAgyDesc: 'Lokalne Google Antigravity CLI · Gemini 4 i Claude',
  setupNotInstalled: 'Brak CLI',
  setupModelHeading: (p) => `Model dla ${p}`,
  setupAllModels: 'Wszystkie',
  setupDefaultDesc: 'Domyślny w CLI',
  toneBack: 'Zmień AI i model',
  toneTitle: 'Wybierz klimat review',
  toneSubtitle: 'Ta sama celna analiza kodu — dwa zupełnie różne charaktery.',
  toneRemembered: (label) => `Zapamiętano z poprzedniego PR: ${label}`,
  corporateName: 'Corporate Mode',
  corporateTag: 'HR-approved · spokojnie i konkretnie',
  corporateDesc: 'Klasyczny ton senior engineera: rzeczowo, kulturalnie i prosto w punkt. Czyste fakty, zero dramy — bezpieczne nawet na screen-share z zarządem.',
  corporateSample: '„Warto dodać jitter do backoffu, aby uniknąć zsynchronizowanych powtórek.”',
  sarcasticName: 'Sarcastic Mode',
  sarcasticTag: '🌶️ chamski · błyskotliwy · na granicy przyzwoitości',
  sarcasticDesc: 'Dowcipny, złośliwy i napakowany inteligentnymi metaforami balansującymi na granicy przyzwoitości — ale zawsze trafny w kod. Daje mikro-nagrody dopaminowe z samego czytania.',
  sarcasticSample: '„Zero jittera w backoffie? Odważnie — nic tak nie jednoczy zespołu jak 4 workery DDoS-ujące GitHuba w jednym rytmie.”',
  sarcasticBadge: '🌶️ Sarcastic',
  continueWatching: 'Oglądaj dalej',
  fakePill: '⚠ silnik fake',
  fakePillTitle: 'Serwer uruchomiono z DC_ENGINE=fake — bez AI. Uruchom ponownie przez npm run dev.',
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
  fakeBanner: '⚠ SILNIK FAKE — serwer uruchomiono z DC_ENGINE=fake, więc bez AI (same placeholdery). Uruchom ponownie przez npm run dev.',
  preparing: 'Przygotowywanie…',

  descLoading: '📖 Ładowanie opisu…',
  descDone: '📖 Opis ✓',
  descProgress: (r, t) => `📖 Opis ${r}/${t}`,
  descTooltip: (r, t) => `Opis PR: przeczytano ${r} z ${t} slajdów`,
  codeTooltip: (total, cov, gen, revL, rev) => `Zmienione linie: ${total}\nNa rolkach: ${cov} (${gen}%)\nSprawdzone: ${revL} (${rev}%)`,
  codeProgress: (rev, done, total, round, working) =>
    `${rev}% kodu sprawdzone · ${done}/${total} rolek · runda ${round}${working ? ' · ✨ AI pracuje…' : ''}`,

  kindLabel: { intro: 'intro', stage: 'warstwa', hunk: 'fragment', cross: 'krzyżowa', context: 'z kontekstem', decision: 'decyzja' },
  reelStyleLabel: {
    spotlight: 'Spotlight',
    bug_hunt: 'Polowanie na buga',
    before_after: 'Przed / Po',
    flow_trace: 'Przepływ',
    contract_check: 'Kontrakt i API',
    blast_radius: 'Zasięg zmian',
    edge_cases: 'Edge case’y',
    security_guard: 'Bezpieczeństwo',
    perf_cost: 'Wydajność',
    tradeoff: 'Kompromis',
  },
  linkName: { calls: 'wywołuje', data: 'przepływ danych', depends: 'zależy od', conflict: 'konflikt', relates: 'powiązane', tests: 'testowane przez' },
  slideInScope: 'W zakresie PR',
  slideOutOfScope: 'Poza zakresem',
  widgetRiskLabel: { low: 'Niskie ryzyko', med: 'Średnie ryzyko', high: 'Wysokie ryzyko', critical: 'Krytyczne ryzyko' },
  widgetTrigger: 'Kiedy się wywali',
  widgetContractTitle: 'Kontrakt i niezmienniki',
  widgetBlastTitle: 'Zasięg wpływu',
  widgetEdgeCasesTitle: 'Przypadki brzegowe',
  widgetSecurityTitle: 'Audyt bezpieczeństwa',
  widgetPros: 'Plusy',
  widgetCons: 'Minusy',
  widgetAlternative: 'Alternatywa',
  explainingSimpler: 'Tłumaczę prościej…',
  explainingSimplerSub: 'Mniejsze kroki i otaczający kod. Już prawie gotowe.',
  cookingFresh: 'Przygotowuję nowe ujęcie…',
  cookingFreshSub: 'Ten sam kod, inne spojrzenie. Zaraz pojawi się w tym miejscu kolejki.',
  gotIt: 'Rozumiem',
  gotItTitle: 'Rozumiem — ten slajd jest jasny, dalej (przesuń w prawo, Enter, Spacja lub →)',
  explainBetter: 'Wyjaśnij lepiej',
  explainBetterTitle: 'Ten obszar jest bardziej skomplikowany — dodaj 1–3 dokładniejsze slajdy w kolejkę (e)',
  explainBetterDone: 'Rozwinięte',
  explainingTopic: 'Rozwijam ten temat dokładniej…',
  explainingTopicSub: 'Rozbijam ten obszar na 1–3 prostsze, konkretne slajdy na bazie diffu.',
  cookingMoreIntro: 'Przygotowuję kolejne slajdy…',
  cookingMoreIntroSub: 'Dorenderowuję 2–4 nowe slajdy z dodatkowym kontekstem i trudniejszymi obszarami.',
  explainMoreBtn: '✨ Wyjaśnij więcej',
  explainMoreTitle: 'Wygeneruj 2–4 kolejne slajdy z głębszym kontekstem tego PR',
  introLimitReached: 'Omówiono pełny kontekst intro — pora na kod!',
  deepDiveBadge: '🔍 Pogłębienie',
  introSlideCounter: (used, max) => `📖 ${used}/${max} slajdów`,
  introFeedbackClear: (n) => `✓ ${n} jasne`,
  introFeedbackComplicated: (n) => `🔍 ${n} wymagało pogłębienia`,
  toastExplainBetter: '🔍 Zapamiętane jako trudniejsze — dodaję głębsze slajdy w kolejkę',
  toastExplainMore: '✨ Przygotowuję kolejne slajdy kontekstu…',
  toCode: 'Do kodu',
  toCodeTitle: 'Przejdź bezpośrednio do rolek z kodem (c). Możesz wrócić do intro w każdej chwili.',
  introHint: '📖 Z opisu PR · → rozumiem · e wyjaśnij lepiej · ← wstecz · c do kodu',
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
  codeHint: 'przesuń → OK · ← źle · 1–3 zaznacz · k wstecz · kliknij lub przeciągnij linie, by skomentować (@wzmianki)',
  unchanged: 'niezmienione',
  addCommentTitle: 'Kliknij lub przeciągnij linie, by dodać komentarz',
  commentPlaceholder: 'Twoja uwaga… wpisz @, aby oznaczyć osobę z GitHuba (Ctrl/Cmd+Enter zapisuje, Esc anuluje)',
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

  codeReviewNav: 'Code Review',
  codeReviewNewSub: 'Nowe review',
  myPrsNav: 'Moje PR',
  reviewRadarNav: 'Do review',
  prsNav: 'PRs',
  prsBothSub: 'Oba naraz',
  prsWatchSub: 'Watch',
  watchTitle: 'Obserwowane PR-y (Watch)',
  watchSubtitle: 'Wklej dowolny link do PR-a na GitHubie, żeby śledzić jego status, CI, review i AI Status — nawet jeśli nie jesteś autorem ani reviewerem.',
  watchUrlPh: 'Wklej link do PR na GitHubie (https://github.com/owner/repo/pull/123)…',
  watchNotePh: 'Opcjonalna notatka (np. bloker release’u)',
  watchAddBtn: '+ Obserwuj PR',
  watchAdding: 'Dodaję…',
  watchRemoveBtn: 'Przestań obserwować',
  watchEmpty: 'Brak obserwowanych PR-ów — wklej powyżej dowolny link do PR-a z GitHuba.',
  watchAddedToast: '👁️ Dodano PR do listy Watch',
  watchRemovedToast: 'Usunięto z listy Watch',
  dashWidgetWatchTitle: 'Obserwowane PR-y (Watch)',
  automationsNav: 'Automations',
  backToMainMenu: 'Główne menu',

  hubEyebrow: 'Kokpit produktywności dla devów · 100% lokalnie · dopaminowy hype',
  hubTaglinePrefix: 'Podkręć codzienną pracę programisty z',
  hubWords: ['dopaminowym hypem 🍬', 'zerem tarcia ⚡', 'czystym flow 🔥', 'lokalnym AI 🤖', 'szybką akcją 🚀'],
  hubSubtitle:
    'Jeden lokalny kokpit na macOS i Linux na cały dzień z GitHubem: Command Panel, alerty głosowe i AI Briefingi, boardy PR z Review Radar (Teams) oraz desktopowe rolki Code Review 12×8 z komentarzami wieloliniowymi i @wzmiankami.',
  hubCtaReview: 'Wejdź w Code Review',
  hubCtaBoard: 'Otwórz Board Moich PR',
  hubPillars: [
    ['🎙️', 'Głos i AI Automations', 'Watchery w tle, alerty głosowe, 6 gongów intro i briefingi PR na żywo'],
    ['🔒', '100% lokalnie', 'Działa na Twoim komputerze przez gh, Claude i Antigravity — zero chmury'],
    ['💻', 'Desktopowe rolki 12×8', 'Komentarze wieloliniowe, @wzmianki GitHub i mądry Report & Send z AI'],
    ['⚡', 'Naprawa w 1 klik i Radar', 'Moje PR-y, Review Radar (Teams), Watchlist i start Terminala / AI CLI'],
  ],
  hubShowcaseHeading: 'Wszystko, co masz w kokpicie',
  hubShowcaseSub: 'Realne podglądy desktopowe — kliknij wybrany moduł, żeby od razu przejść do prawdziwego narzędzia.',
  hubCardReviewBadge: 'Moduł 01 · Desktopowe Code Review',
  hubCardReviewTitle: '4-rozdziałowe Warstwowe Review, Diagramy SVG i PR Quality Scorecard',
  hubCardReviewDesc:
    'Przeglądaj PR-y tak, jak działa ludzki mózg: kinowe slajdy Pitch, diagramy System Design SVG i scenariusze dynamiki, Sabotage z Flip-for-Proof, kod zakotwiczony w zatwierdzonej architekturze, licznik kosztu AI i PR Quality Scorecard.',
  hubCardReviewPoints: [
    '4 rozdziały (Pitch → System Design SVG → Sabotage → Code) z opcjonalnym powodem Veto i Leave & Post (bez Approve)',
    'Komentarze ogólne i per kliknięty element diagramu — AI inspiruje się notatkami i pisze czyste komentarze na GitHuba',
    'Pełnoszerokościowe Summary z bocznym panelem jakości PR (oceny A–F w 5 kategoriach), ryzykami i kosztem AI',
  ],
  hubCardReviewCta: 'Przejdź do Code Review',
  hubCardBoardBadge: 'Moduł 03 · Boardy GitHub PR',
  hubCardBoardTitle: 'Moje PR-y, Review Radar (Teams) i Watchlist + Naprawa w 1 klik',
  hubCardBoardDesc:
    'Zbiera wszystkie Twoje PR-y, prośby o review (bezpośrednie i dla GitHub Teams) oraz obserwowane linki ze wszystkich repo — podświetla konflikty, CI i wątki z naprawą w Terminalu lub AI CLI jednym kliknięciem.',
  hubCardBoardPoints: [
    'Moje PR-y, Review Radar (user + GitHub Teams) i Watchlist z sortowaniem po pilności',
    'Auto-wykrywanie lokalnego repo i uruchamianie Terminala, iTerm2, Claude lub Antigravity w 1 klik',
    'Błyskawiczny podgląd AI Status pojedynczego PR-a + automatyczne odświeżanie w tle',
  ],
  hubCardBoardCta: 'Otwórz Board Moich PR',
  hubDummyTerminalHint: 'Podgląd akcji 1-klik lokalnie',
  hubDummyRunAi: '🚀 Odpal w Claude',
  hubDummyOpenTerm: '🖥️ Otwórz Terminal',
  hubLoopHeading: 'Codzienna pętla dopaminowego flow',
  hubLoopSteps: [
    { emoji: '📋', title: '1. Rzut oka na Board PR', desc: 'W 2 sekundy widzisz konflikty, padające CI i PR-y gotowe do merge ze wszystkich repo.', target: 'prs' },
    { emoji: '🛠️', title: '2. Naprawa w 1 klik (AI / Terminal)', desc: 'Checkout brancha w lokalnym katalogu i przekazanie konkretnego zadania do Claude lub Antigravity.', target: 'prs' },
    { emoji: '🎬', title: '3. Szybkie review zespołu jak rolki', desc: 'Przechodzisz przez duże diffy kolegów w krótkich kartach bez utraty koncentracji.', target: 'review' },
  ],
  hubGithubRepo: 'Repo na GitHubie',
  hubFooterBuiltBy: 'Stworzone z 🍬 i lokalnym AI przez',
  hubFooterAbout: 'Kod jest tani, ludzie jeszcze nie — szanujmy swój czas i usprawniajmy pracę.',
  hubFooterProfile: 'Profil GitHub',
  hubFooterStarRepo: 'Kod na GitHubie',
  verCheckTitle: 'Sprawdź aktualizacje na GitHubie',
  verUpToDate: 'Aktualna wersja',
  verUpdateBtn: (n) => (n > 1 ? `Update (+${n})` : 'Update'),
  verUpdateTitle: (sha, subject) => `Nowa wersja na GitHubie (${sha})${subject ? `: ${subject}` : ''} — kliknij, aby pobrać, przebudować i odświeżyć`,
  verBlockedDirty: 'Jest nowa wersja, ale auto-update jest zablokowany przez niecommitowane zmiany w repo.',
  verBlockedDiverged: 'Jest nowa wersja, ale lokalny branch ma własne niepushowane commity.',
  verPulling: 'Pobieram…',
  verInstalling: 'Instaluję…',
  verBuilding: 'Buduję…',
  verRestarting: 'Restartuję…',
  verUpdatedToast: (sha) => `Zaktualizowano do ${sha}! Przeładowuję…`,
  verUpToDateToast: 'Masz już najnowszą wersję',
  verErrorToast: (msg) => `Błąd aktualizacji: ${msg}`,
  myPrsTitle: 'Moje Pull Requesty',
  myPrsSubtitle: 'Tablica statusów PR-ów, których jesteś autorem, ze wszystkich dostępnych repozytoriów — niezależnie od review.',
  myPrsRefresh: 'Odśwież',
  myPrsRefreshing: 'Odświeżam…',
  myPrsFocus: 'Pełny widok',
  myPrsExitFocus: 'Pokaż ekran review',
  myPrsStateOpen: 'Otwarte',
  myPrsStateMerged: 'Zmergowane',
  myPrsStateClosed: 'Zamknięte',
  myPrsStateAll: 'Wszystkie',
  myPrsSearchPlaceholder: 'Szukaj po tytule, #numerze, repo, branchu lub etykiecie…',
  myPrsAllRepos: (n) => `Wszystkie repo (${n})`,
  myPrsSelectedRepos: (n, total) => `Repo: ${n}/${total}`,
  myPrsReposSearch: 'Szukaj repozytorium…',
  myPrsReposSelectAll: 'Wszystkie',
  myPrsReposClearAll: 'Wyczyść',
  myPrsAllLabels: (n) => `Wszystkie labelki (${n})`,
  myPrsSelectedLabels: (n, total) => `Labelki: ${n}/${total}`,
  myPrsLabelsSearch: 'Szukaj labelki…',
  myPrsLabelsEmpty: 'Brak labelek na tych PR-ach',
  myPrsDraftAll: 'Open + Draft',
  myPrsDraftOpenOnly: 'Tylko Open',
  myPrsDraftOnly: 'Tylko Draft',
  myPrsSortLabel: 'Sortuj',
  myPrsSortStatus: 'Status (pilność)',
  myPrsSortUpdated: 'Ostatnia aktualizacja',
  myPrsSortCreated: 'Data utworzenia',
  myPrsSortRepo: 'Repozytorium',
  myPrsSortChecks: 'CI / Testy',
  myPrsSortReview: 'Status review',
  myPrsSortThreads: 'Nierozwiązane wątki',
  myPrsSortSize: 'Rozmiar zmian (+/−)',
  myPrsSortTitle: 'Tytuł (A–Z)',
  myPrsSortAsc: 'Rosnąco',
  myPrsSortDesc: 'Malejąco',
  myPrsKpiTotal: 'Wszystkie',
  myPrsKpiReady: 'Gotowe do merge',
  myPrsKpiAttention: 'Wymagają uwagi',
  myPrsKpiWaiting: 'Oczekujące',
  myPrsKpiDraft: 'Szkice',
  myPrsColStatus: 'Status',
  myPrsColPr: 'Repozytorium i PR',
  myPrsColChecks: 'CI / Testy',
  myPrsColReview: 'Review',
  myPrsColThreads: 'Wątki',
  myPrsColUpdated: 'Zaktualizowano',
  myPrsStatus: {
    ready_to_merge: 'Gotowy do merge',
    changes_requested: 'Wymaga zmian',
    conflicts: 'Konflikty',
    ci_failing: 'CI nie przechodzi',
    ci_running: 'CI w toku',
    awaiting_review: 'Czeka na review',
    draft: 'Szkic',
    merged: 'Zmergowany',
    closed: 'Zamknięty',
  },
  myPrsReviewDecision: {
    APPROVED: 'Zaakceptowany',
    CHANGES_REQUESTED: 'Wymaga zmian',
    REVIEW_REQUIRED: 'Wymaga review',
    NONE: 'Brak ocen',
  },
  myPrsChecksNone: 'Brak',
  myPrsUnresolved: (n) => `${n} nierozw.`,
  myPrsAllResolved: 'Rozwiązane',
  myPrsCommentsCount: (n) => `${n} kom.`,
  myPrsOpenGithub: 'Otwórz na GitHubie',
  myPrsUseInReview: 'Wklej link do review',
  myPrsEmpty: 'Brak pull requestów w tym stanie — czysto!',
  myPrsEmptyFiltered: 'Żaden PR nie pasuje do obecnych filtrów.',
  myPrsClearFilters: 'Wyczyść filtry',
  myPrsErrorHint: 'Upewnij się, że masz zainstalowane GitHub CLI (gh) i zalogowane przez „gh auth login”.',
  myPrsRetry: 'Spróbuj ponownie',
  myPrsShowingOf: (shown, total) => `Pokazano ${shown} z ${total}`,
  myPrsPrivateRepo: 'Prywatne repozytorium',

  fixBtnUrgent: 'Napraw',
  fixBtnDefault: 'Akcje',
  fixOpenTitle: 'Otwórz terminal lub odpal komendę w AI, aby poprawić ten PR',
  fixRepoDirLabel: 'Lokalny katalog repozytorium',
  fixDetected: 'Wykryto automatycznie',
  fixCustomPath: 'Zapisana ścieżka',
  fixNotFoundLocally: 'Nie znaleziono lokalnie — wpisz ścieżkę lub zostaw puste (~)',
  fixCheckoutFirst: (n) => `Najpierw przełącz na branch PR (gh pr checkout ${n})`,
  fixTabAi: 'Odpal w AI (Claude / Antigravity)',
  fixTabTerminal: 'Otwórz w Terminalu',
  fixPresetConflicts: 'Rozwiąż konflikty',
  fixPresetComments: 'Popraw uwagi z review',
  fixPresetCi: 'Napraw padające CI',
  fixPresetPolish: 'Sprawdź i dopieść PR',
  fixPromptLabel: 'Prompt wysyłany do AI CLI (możesz edytować)',
  fixShellRebase: 'Rebase na base',
  fixShellComments: 'Pokaż komentarze',
  fixShellChecks: 'Sprawdź testy CI',
  fixShellCheckout: 'Przełącz na branch',
  fixShellMerge: 'Squash & merge',
  fixShellStatus: 'Otwórz shell (git status)',
  fixCommandLabel: 'Komenda w terminalu (możesz edytować)',
  fixPreviewLabel: 'Komenda do wykonania',
  fixTerminalAppLabel: 'Aplikacja terminala',
  fixLaunching: 'Otwieram terminal…',
  fixLaunchAi: (p) => `🚀 Odpal w ${p} (Terminal)`,
  fixLaunchTerminal: '🖥️ Otwórz w Terminalu',
  fixCopiedToast: '📋 Skopiowano komendę do schowka',
  fixLaunchedToast: (term, prRef) => `🖥️ Otwarto ${term} dla ${prRef}`,
  fixDemoNotice: 'Tryb demo: komenda skopiowana do schowka (statyczne demo nie otwiera lokalnego terminala).',

  hubCtaReviewRadar: 'Do review',
  rrTitle: 'Review Radar',
  rrSubtitle: 'PR-y, w których konkretnie Twój user jest wymagany lub już robił review — z opcjonalnym wyborem Twoich teamów z GitHuba.',
  rrSearchPlaceholder: 'Filtruj po tytule, #numerze, repo, @autorze, branchu lub labelce…',
  rrKpiTotal: 'Wszystkie',
  rrKpiAttention: 'Wymagają Ciebie',
  rrKpiTeam: 'Wybrane teamy',
  rrKpiTeamNone: 'Teamy (wybierz…)',
  rrKpiWaiting: 'Piłka u autora',
  rrKpiDone: 'Z głowy',
  rrTeamsTitle: 'Twoje teamy na GitHubie',
  rrTeamsOnlyMe: (n) => (n > 0 ? `Teamy: tylko ja (${n})` : 'Teamy: tylko ja'),
  rrSelectedTeams: (n, total) => `Teamy: ${n}/${total}`,
  rrTeamsSearch: 'Szukaj wśród Twoich teamów…',
  rrTeamsResetOnlyMe: 'Tylko ja',
  rrTeamsPopoverHint: 'Domyślnie śledzimy tylko Twój user. Zaznacz konkretne teamy, aby doliczyć też PR-y przypisane do nich.',
  rrTeamsPickHint: 'Kliknij, aby wybrać teamy z GitHuba, które chcesz śledzić',
  rrTeamsEmpty: 'Nie znaleziono żadnych teamów GitHuba dla tego konta',
  rrColStatus: 'Twoja kolej?',
  rrColMyReview: 'Twoje review',
  rrStatus: {
    re_review_needed: 'Potrzebny re-review',
    review_requested: 'Do review',
    reply_needed: 'Odpowiedz',
    team_review: 'Team review',
    waiting_author: 'Piłka u autora',
    done: 'Niepotrzebny',
    draft: 'Szkic',
    merged: 'Zmergowany',
    closed: 'Zamknięty',
  },
  rrMyReviewState: {
    NONE: 'Jeszcze bez review',
    APPROVED: 'Zatwierdzone',
    CHANGES_REQUESTED: 'Wymagano zmian',
    COMMENTED: 'Skomentowane',
    DISMISSED: 'Odrzucone',
  },
  rrReason: (r) => {
    switch (r.kind) {
      case 're_requested':
        return r.count ? `Ponowna prośba (+${r.count} ${r.count === 1 ? 'commit' : 'commity'})` : 'Autor poprosił o re-review';
      case 'new_commits':
        return `+${r.count ?? 1} ${r.count === 1 ? 'nowy commit' : 'nowe commity'} po review`;
      case 'author_replied':
        return `Nowa odpowiedź w ${r.count ?? 1} ${r.count === 1 ? 'wątku' : 'wątkach'}`;
      case 'direct_request':
        return 'Bezpośrednia prośba';
      case 'team_request':
        return r.teamName ? `Team @${r.teamName}` : 'Prośba dla zespołu';
      case 'waiting_changes':
        return 'Brak nowych commitów i odpowiedzi';
      case 'ci_failing':
        return 'CI nie przechodzi — autor poprawia';
      case 'draft':
        return 'PR jest w trybie Draft';
      case 'approved_by_you':
        return 'Zatwierdzone przez Ciebie';
      case 'already_approved':
        return 'Ma już wymagane approve';
      case 'merged':
        return 'Zmergowany';
      case 'closed':
        return 'Zamknięty';
    }
  },
  rrReplyWaiting: (n) => `${n} czeka na odp.`,
  rrYourThreads: (n) => `${n} Twoje otwarte`,
  rrReviewBtn: 'Review',
  rrResumeBtn: 'Wznów',
  rrSnoozeBtn: 'Wycisz',
  rrSnoozeTitle: 'Ukryj ten PR, dopóki nie pojawi się nowy commit lub aktywność',
  rrUnsnoozeBtn: 'Przywróć',
  rrUnsnoozeTitle: 'Przywróć ten PR na aktywną listę',
  rrSnoozedToggle: (n) => `Wyciszone (${n})`,
  rrSnoozedToast: (ref) => `🙈 Wyciszono ${ref} do nowej aktywności`,
  rrUnsnoozedToast: (ref) => `🔔 Przywrócono ${ref} na Review Radar`,
  rrEmpty: 'Brak PR-ów czekających na Twoje review — czysto!',
  rrQuickHeading: 'Czekają teraz na Twoje review',
  rrQuickSeeAll: 'Otwórz Review Radar',

  afTitle: 'Automations',
  afSubtitle: 'Lekkie zadania działające w tle — odświeżają PR-y i na bieżąco ogłaszają zmiany głosowo (z wykrytych głosów systemowych).',
  afPillTitle: 'Automatyzacje w tle i komunikaty głosowe PR',
  afStateOn: 'WŁĄCZONE',
  afStateOff: 'WYŁĄCZONE',
  afVoiceLabel: 'Silnik mowy',
  afVoiceLangLabel: 'Język komunikatów',
  afSystemVoiceLabel: 'Głos systemowy',
  afVoiceAuto: 'Automatyczny (dla języka)',
  afVoicesDetected: (n) => `wykryto ${n}`,
  afVoicesMatchingGroup: 'Pasujące do języka',
  afVoicesOtherGroup: 'Pozostałe głosy systemowe',
  afVoiceMacHint: 'Natywne macOS say — mówi nawet gdy karta przeglądarki jest w tle lub zamknięta',
  afVoiceBrowser: 'Przeglądarka',
  afVoiceBrowserHint: 'Czyta przez Web Speech API w tej karcie przeglądarki',
  afVoiceSilent: 'Cicho',
  afTestVoice: 'Test głosu',
  afMeetingLabel: 'Podczas spotkania (Zoom / Meet / Teams / mikrofon)',
  afMeetingHint: 'Automatycznie wykrywa aktywne spotkanie na Zoom, Meet, Teams, Slack, FaceTime lub używany mikrofon w macOS.',
  afMeetingAllow: 'Czytaj normalnie',
  afMeetingChimeOnly: 'Tylko krótki dźwięk',
  afMeetingMute: 'Wycisz całkiem',
  afMeetingStatusIdle: 'Brak aktywnego spotkania',
  afMeetingStatusActive: (sources: string) => `W spotkaniu (${sources})`,
  afMeetingManualOn: 'W spotkaniu (ręcznie)',
  afMeetingManualOff: 'Oznacz jako w spotkaniu',
  afMeetingRecheck: 'Sprawdź teraz',
  afMeetingMutedToast: '🎧 Wykryto spotkanie — komunikat głosowy wyciszony',
  afMeetingChimeToast: '🔔 Wykryto spotkanie — tylko krótki dźwięk (bez czytania)',
  afTestVoiceTitle: 'Odtwórz przykładowy komunikat głosowy teraz',
  afIntroSoundLabel: 'Dźwięk intro',
  afIntroSoundNone: '🔇 Brak (sam głos)',
  afIntroSoundAirport: '✈️ Gong lotniskowy (Ding-Dong)',
  afIntroSoundBell: '🔔 Dzwonek (Bell)',
  afIntroSoundAlarm: '🚨 Alarm',
  afIntroSoundSonar: '📡 Sonar / Radar',
  afIntroSoundRetro: '🕹️ Retro Arcade (Level-up)',
  afIntroSoundRadio: '📻 Sygnał radiowy (Beep)',
  afIntroSoundCustom: '🎵 Własny dźwięk',
  afIntroSoundPreview: 'Odsłuchaj dźwięk intro',
  afIntroSoundUpload: 'Wgraj własny',
  afIntroSoundRemove: 'Usuń własny dźwięk',
  afIntroSoundUploadedToast: (name) => `🎵 Wgrano dźwięk intro: ${name}`,
  afJobsHeading: 'Zadania w tle',
  afBaselineNote: '1. przebieg cicho zbiera stan bazowy',
  afJobMyPrs: '📋 Moje PR-y (Watcher)',
  afJobMyPrsDesc: 'Odświeża Twoje PR-y i ogłasza zmiany statusu, CI, approve’y, konflikty oraz nowe komentarze.',
  afJobReviewRadar: '👀 Review Radar (Watcher)',
  afJobReviewRadarDesc: 'Śledzi PR-y dla Ciebie (i wybranych teamów) — ogłasza nowe review, re-review i odpowiedzi autora.',
  afJobAiToggle: 'Przetwarzaj AI',
  afJobAiHint: 'Używaj wybranego AI, modelu i promptu do przetwarzania zdarzeń z tego joba',
  afJobVoiceToggle: 'Komunikat głosowy',
  afJobVoiceHint: 'Czytaj głosem nowe eventy wykryte przez tego joba (używa AI, jeśli suwak AI jest włączony)',
  afJobAiPromptLabel: 'Dodatkowy prompt AI dla tego zadania (opcjonalnie)',
  afJobAiPromptPh: 'np. Skup się tylko na padającym CI i konfliktach, pomiń drobne komentarze…',
  afIntervalLabel: 'Interwał odświeżania',
  afRunNow: 'Uruchom teraz',
  afStatusRunning: 'Sprawdzam…',
  afLastRun: 'Ostatnio',
  afNextRun: 'Następny',
  afEventsHeading: 'Wykryte zmiany',
  afClearEvents: 'Wyczyść',
  afEventsEmpty: 'Brak wykrytych zmian — włącz Automations, a powiadomię Cię głosem, gdy coś się wydarzy na PR-ach.',
  afReplayVoice: 'Przeczytaj ponownie',
  afAiSummaryTitle: 'Globalny styl wypowiadania i silnik AI',
  afAiSummarySub: 'Wspólny provider, model i styl wypowiedzi używany globalnie przez wszystkie zadania z włączonym AI (proces one-shot zamyka się po pracy).',
  afAiProviderLabel: 'Silnik AI',
  afAiModelLabel: 'Model',
  afAiPresetLabel: 'Globalny styl wypowiadania',
  afAiCustomPromptLabel: 'Globalne wskazówki stylu AI (opcjonalnie)',
  afAiCustomPromptPh: 'np. Podaj tylko blokery i powiedz w 1 krótkim zdaniu, od którego PR-a zacząć…',
  afAiTestSummary: 'Testuj AI Summary',
  afAiTesting: 'AI pracuje…',
  afSummaryPresetVoiceBrief: '🎙️ Krótki briefing głosowy (1–2 zdania)',
  afSummaryPresetActionPlan: '🧭 Plan działania (co zrobić najpierw)',
  afSummaryPresetRiskTriage: '🚨 Triage ryzyk, CI i blokerów',
  afSummaryPresetStandupNote: '☕ Notatka na standup / Slacka',
  afSummaryPresetSarcasticRadio: '📻 Sarkastyczne radio dopaminowe',
  afSummaryPresetCustom: '✍️ Tylko własny prompt',
  afCustomTasksHeading: 'Cykliczne zadania AI',
  afCustomTasksSub: 'Automatycznie uruchamiaj AI cyklicznie z własnym poleceniem — po zakończeniu pracy proces AI zamyka się automatycznie.',
  afAddAiTask: '+ Nowe zadanie AI',
  afCustomTasksEmpty: 'Brak własnych zadań AI. Dodaj zadanie, aby cyklicznie odpalać Claude lub Antigravity z własnym promptem.',
  afTaskNameLabel: 'Nazwa zadania',
  afTaskNamePh: 'np. Co godzinę podsumuj moje PR-y i blokery',
  afTaskPresetLabel: 'Tryb operacji (z listy)',
  afTaskPresetCustom: '✍️ Własne polecenie',
  afTaskPresetPrDigest: '📊 Raport otwartych PR-ów (kontekst z GitHuba)',
  afTaskPresetReviewQueue: '👀 Priorytetyzacja kolejki Review Radar',
  afTaskPresetRepoHealth: '🔍 Szybki audyt lokalnego repo (read-only)',
  afTaskPresetStandupPrep: '☕ Przygotowanie notatki na standup',
  afTaskPromptLabel: 'Własne polecenie / prompt dla AI',
  afTaskPromptPh: 'Opisz dokładnie, co AI ma sprawdzać, analizować lub podsumować w każdym cyklu…',
  afTaskCwdLabel: 'Katalog roboczy (opcjonalnie)',
  afTaskCwdPh: 'np. ~/workspace/moje-repo',
  afTaskRepoAccess: 'Pozwól AI czytać pliki w repo (Read / Grep / Glob)',
  afTaskSpeakResult: 'Ogłoś wynik głosem',
  afTaskAutoCloseNote: 'Tryb one-shot · proces AI zamyka się po wykonaniu',
  afTaskSave: 'Zapisz zmiany',
  afTaskCreate: 'Dodaj zadanie',
  afTaskEdit: 'Edytuj',
  afTaskDelete: 'Usuń',
  afTaskLastOutput: 'Ostatni wynik AI',
  dashNav: 'Panel',
  startingPageNav: 'Starting page',
  hubCtaPanel: 'Otwórz Panel',
  dashTitle: 'Panel startowy',
  dashSubtitle: 'Statusy PR-ów na żywo, kolejka review, eventy z automatyzacji i wyniki AI — przełączaj się z każdego eventu prosto do właściwej zakładki.',
  dashRefresh: 'Odśwież wszystko',
  dashRefreshing: 'Odświeżam…',
  dashKpiMyPrs: 'Moje otwarte PR',
  dashKpiReady: (n) => `${n} gotowe`,
  dashKpiBlockers: (n) => `${n} blokery`,
  dashKpiToReview: 'Do review',
  dashKpiNeedsYou: (n) => `${n} czekają`,
  dashKpiAllClear: 'Czysto',
  dashKpiAutomations: 'Automations',
  dashKpiJobsActive: (n) => `${n} watchery`,
  dashKpiAiTasks: (n) => `${n} zadania AI`,
  dashKpiSessions: 'Code Review',
  dashKpiAvgProgress: (pct) => `śr. ${pct}% ukończ.`,
  dashKpiNoSessions: 'Rozpocznij review PR',
  dashEventsTitle: 'Eventy, zmiany i log automatyzacji',
  dashEventsSub: 'Zmiany wykryte przez Automations + aktywne sygnały z PR-ów. Z każdego eventu przejdziesz 1 kliknięciem do Moje PR, Do review lub Code Review.',
  dashFilterAll: 'Wszystkie',
  dashFilterMyPrs: 'Moje PR',
  dashFilterToReview: 'Do review',
  dashFilterAi: 'AI i Auto',
  dashLiveSignalsBanner: 'Aktywne sygnały z Twoich PR-ów (włącz Automations, aby dostawać zdarzenia na żywo i komunikaty głosowe)',
  dashEventsEmpty: 'Na razie cisza — kliknij Odśwież lub włącz Automations, żeby łapać zmiany w czasie rzeczywistym.',
  dashJumpLabel: 'Przejdź do',
  dashWidgetAutoTitle: 'Automations i zadania w tle',
  dashWidgetMyPrsTitle: 'Statusy Moich PR-ów',
  dashWidgetReviewTitle: 'Pilne do review',
  dashWidgetQuickReviewTitle: 'Szybkie Code Review i wznowienie',
  dashQuickUrlPh: 'Wklej link do PR na GitHubie…',
  dashQuickGo: 'Review →',
  dashOpenTab: 'Otwórz zakładkę →',
  dashNoMyPrs: 'Brak otwartych własnych PR-ów.',
  dashNoReviewPrs: 'Brak PR-ów czekających na Twoje review — czysto!',
  aiNav: 'AI',
  aiHubTitle: 'Centrum AI',
  aiHubSub: 'Widgety AI na żądanie korzystające ze wspólnych globalnych ustawień głosu, języka, modelu i stylu z Automations.',
  aiBriefingTitle: 'Zbiorczy status PR z GitHuba (Głos + AI)',
  aiBriefingDesc: 'Odświeża świeże dane z GitHuba, przegląda Twoje otwarte PR-y i Review Radar, a następnie podaje zbiorczy status głosem.',
  aiBriefingBtn: 'Odśwież GH i powiedz status',
  aiBriefingRunning: 'Odświeżam GitHuba i analizuję przez AI…',
  aiBriefingScopeAll: 'Wszystkie PR',
  aiBriefingScopeMy: 'Tylko Moje PR',
  aiBriefingScopeReview: 'Tylko Do review',
  aiBriefingFocusPh: 'Opcjonalny dodatkowy fokus (np. wymień tylko to, co blokuje merge dziś)…',
  aiBriefingSpokenLabel: 'Komunikat głosowy',
  aiBriefingSyncedNote: 'Korzysta z globalnych ustawień głosu, języka i stylu wypowiadania z Automations',
  aiProfileWidgetTitle: 'Wspólne ustawienia głosu i AI',
  aiHistoryWidgetTitle: 'Ostatnie briefingi i wyniki AI',
  aiHistoryEmpty: 'Brak briefingów AI — wciśnij przycisk obok, żeby odświeżyć GitHuba i usłyszeć zbiorczy status PR-ów.',
  aiMoreWidgetsTitle: 'Cykliczne zadania AI',
  aiMoreWidgetsDesc: 'Chcesz odpalać takie raporty lub własne polecenia cyklicznie? Zarządzaj nimi w zakładce Automations.',
  aiPrStatusBtn: 'AI Status',
  aiPrStatusBusy: 'Sprawdzam…',
  aiPrStatusTitle: 'AI zajrzy do tego PR-a na GitHubie i powie na czym stanęło oraz czy musisz coś zrobić',
  aiPrStatusWidgetTitle: 'AI Status konkretnego PR (Link + Personalizacja)',
  aiPrStatusWidgetDesc: 'Wklej dowolny link do PR-a (Twojego lub cudzego) — AI sprawdzi komentarze, CI i review oraz powie, czy musisz coś zrobić. Te ustawienia działają też pod każdym przyciskiem „AI Status”.',
  aiPrStatusUrlPh: 'https://github.com/owner/repo/pull/123',
  aiPrStatusRunBtn: 'Sprawdź PR i powiedz status',
  aiPrStatusFocusLabel: 'Na czym ma się skupić AI',
  aiPrStatusFocusAuto: '🧭 Auto (na czym stanęło + czy muszę coś zrobić)',
  aiPrStatusFocusAction: '⚡ Tylko akcje wymagane ode mnie',
  aiPrStatusFocusDiscussion: '💬 Podsumowanie dyskusji i otwartych wątków',
  aiPrStatusFocusCi: '🧪 Skup się na CI, testach i konfliktach',
  aiPrStatusFocusTldr: '🚀 Ultra-krótkie 1 zdanie TL;DR',
  aiPrStatusOptComments: 'Czytaj komentarze i otwarte wątki',
  aiPrStatusOptChecks: 'Sprawdzaj CI i konflikty',
  aiPrStatusOptCommits: 'Sprawdzaj ostatnie commity',
  aiPrStatusOptSpeak: 'Czytaj wynik głosem',
  aiPrStatusCustomPromptLabel: 'Własna personalizacja promptu dla AI Status (zapisana globalnie)',
  aiPrStatusCustomPromptPh: 'np. Zawsze powiedz, kto teraz blokuje PR i czy powinienem mu odpowiedzieć…',
  aiPrStatusActionNeeded: 'Wymaga Twojej akcji',
  aiPrStatusNoAction: 'Bez akcji z Twojej strony',
  aiPrStatusClose: 'Zamknij',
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
  vibeTooltip: 'Estilo visual: Dopamine (caramelo) o Hacker (010101 terminal)',
  vibeDopamine: 'Dopamine',
  vibeHacker: 'Hacker',
  langTooltip: 'Idioma de la interfaz y de la IA',

  words: ['TikTok 📱', 'Reels 🎬', 'Stories ✨', 'tu feed 🔥', 'Shorts ⚡'],
  features: [
    ['🎯', '100% de las líneas cambiadas, garantizado'],
    ['↷', 'Saltar = nueva perspectiva de la IA'],
    ['🔗', 'Flechas entre las líneas exactas'],
    ['🤖', 'Tu Claude o Antigravity local'],
    ['🔒', 'Sin nube, corre en tu máquina'],
  ],
  eyebrow: 'Revisión con IA y panel de PRs · local · diseñado para tu flujo',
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
  continueToAi: 'Elegir IA',
  continueToTone: 'Elegir estilo',
  summoningReels: 'Generando reels',
  setupBack: 'Cambiar enlace del PR',
  setupTitle: 'Elige tu IA y modelo',
  setupSubtitle: 'Selecciona el CLI local que analizará y dividirá este pull request.',
  setupLastUsed: (p, m) => `Recordado del último PR: ${p} · ${m}`,
  setupEnterHint: 'Pulsa Enter o haz clic para seguir',
  setupProviderClaudeDesc: 'Claude Code CLI local · Haiku, Sonnet y Opus',
  setupProviderAgyDesc: 'Google Antigravity CLI local · Gemini 4 y Claude',
  setupNotInstalled: 'CLI no encontrado',
  setupModelHeading: (p) => `Modelo para ${p}`,
  setupAllModels: 'Todos',
  setupDefaultDesc: 'Predeterminado',
  toneBack: 'Cambiar IA y modelo',
  toneTitle: 'Elige el estilo del review',
  toneSubtitle: 'El mismo ojo quirúrgico para bugs — dos personalidades opuestas.',
  toneRemembered: (label) => `Recordado del último PR: ${label}`,
  corporateName: 'Corporate Mode',
  corporateTag: 'Apto para RRHH · claro y sereno',
  corporateDesc: 'Tono clásico de ingeniero senior: educado, directo y cristalino. Hechos puros, cero drama — seguro incluso compartiendo pantalla en una reunión general.',
  corporateSample: '«Conviene añadir jitter al backoff exponencial para evitar reintentos sincronizados.»',
  sarcasticName: 'Sarcastic Mode',
  sarcasticTag: '🌶️ mordaz · brillante · al límite',
  sarcasticDesc: 'Descarado, ingenioso y lleno de metáforas afiladas al filo de lo políticamente correcto — pero siempre certero con el código. Micro-dosis de dopamina en cada tarjeta.',
  sarcasticSample: '«¿Cero jitter en el backoff? Valiente — nada une tanto como 4 workers haciendo DDoS sincronizado a GitHub.»',
  sarcasticBadge: '🌶️ Sarcastic',
  continueWatching: 'Seguir viendo',
  fakePill: '⚠ motor fake',
  fakePillTitle: 'Servidor iniciado con DC_ENGINE=fake — sin IA. Reinicia con npm run dev.',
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
  fakeBanner: '⚠ MOTOR FAKE — el servidor se inició con DC_ENGINE=fake, sin IA (textos de ejemplo). Reinicia con npm run dev.',
  preparing: 'Preparando…',

  descLoading: '📖 Cargando descripción…',
  descDone: '📖 Descripción ✓',
  descProgress: (r, t) => `📖 Descripción ${r}/${t}`,
  descTooltip: (r, t) => `Descripción del PR: ${r} de ${t} diapositivas leídas`,
  codeTooltip: (total, cov, gen, revL, rev) => `Líneas cambiadas: ${total}\nEn reels: ${cov} (${gen}%)\nRevisadas: ${revL} (${rev}%)`,
  codeProgress: (rev, done, total, round, working) =>
    `${rev}% código revisado · ${done}/${total} reels · ronda ${round}${working ? ' · ✨ IA trabajando…' : ''}`,

  kindLabel: { intro: 'intro', stage: 'capa', hunk: 'fragmento', cross: 'cruzado', context: 'con contexto', decision: 'decisión' },
  reelStyleLabel: {
    spotlight: 'Enfoque',
    bug_hunt: 'Caza de bugs',
    before_after: 'Antes / Después',
    flow_trace: 'Flujo',
    contract_check: 'Contrato y API',
    blast_radius: 'Radio de impacto',
    edge_cases: 'Casos límite',
    security_guard: 'Seguridad',
    perf_cost: 'Rendimiento',
    tradeoff: 'Trade-off',
  },
  linkName: { calls: 'llama a', data: 'flujo de datos', depends: 'depende de', conflict: 'conflicto', relates: 'relacionado', tests: 'probado por' },
  slideInScope: 'En alcance',
  slideOutOfScope: 'Fuera de alcance',
  widgetRiskLabel: { low: 'Riesgo bajo', med: 'Riesgo medio', high: 'Riesgo alto', critical: 'Riesgo crítico' },
  widgetTrigger: 'Cuándo falla',
  widgetContractTitle: 'Contrato e invariantes',
  widgetBlastTitle: 'Radio de impacto',
  widgetEdgeCasesTitle: 'Casos límite',
  widgetSecurityTitle: 'Auditoría de seguridad',
  widgetPros: 'Pros',
  widgetCons: 'Contras',
  widgetAlternative: 'Alternativa',
  explainingSimpler: 'Explicándolo más simple…',
  explainingSimplerSub: 'Pasos más pequeños y el código alrededor. Casi listo.',
  cookingFresh: 'Preparando un nuevo enfoque…',
  cookingFreshSub: 'El mismo código, otro ángulo. Aparecerá aquí mismo.',
  gotIt: 'Entendido',
  gotItTitle: 'Entendido — está claro, siguiente (desliza →, Enter, Espacio)',
  explainBetter: 'Explicar mejor',
  explainBetterTitle: 'Este tema parece complejo — añade 1–3 diapositivas más claras en la cola (e)',
  explainBetterDone: 'Ampliado',
  explainingTopic: 'Explicando este tema más a fondo…',
  explainingTopicSub: 'Dividiendo esta parte en 1–3 diapositivas claras basadas en el diff.',
  cookingMoreIntro: 'Preparando más diapositivas…',
  cookingMoreIntroSub: 'Generando 2–4 diapositivas extra sobre detalles pendientes y temas complejos.',
  explainMoreBtn: '✨ Explicar más',
  explainMoreTitle: 'Generar 2–4 diapositivas adicionales de contexto del PR',
  introLimitReached: 'Todo el contexto de intro cubierto — ¡vamos al código!',
  deepDiveBadge: '🔍 En detalle',
  introSlideCounter: (used, max) => `📖 ${used}/${max} diapositivas`,
  introFeedbackClear: (n) => `✓ ${n} claras`,
  introFeedbackComplicated: (n) => `🔍 ${n} profundizadas`,
  toastExplainBetter: '🔍 Anotado como complejo — añadiendo diapositivas más claras',
  toastExplainMore: '✨ Preparando más diapositivas de contexto…',
  toCode: 'Al código',
  toCodeTitle: 'Saltar la intro e ir directo a los reels de código (c). Puedes volver cuando quieras.',
  introHint: '📖 De la descripción · → entendido · e explicar mejor · ← atrás · c al código',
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
  codeHint: 'desliza → OK · ← mal · 1–3 marcar · k atrás · clic o arrastra líneas para comentar (@menciones)',
  unchanged: 'sin cambios',
  addCommentTitle: 'Clic o arrastra líneas para comentar',
  commentPlaceholder: 'Tu comentario… escribe @ para mencionar a alguien en GitHub (Ctrl/Cmd+Enter guarda, Esc cancela)',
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

  codeReviewNav: 'Code Review',
  codeReviewNewSub: 'Nueva revisión',
  myPrsNav: 'Mis PRs',
  reviewRadarNav: 'Para revisar',
  prsNav: 'PRs',
  prsBothSub: 'Ambos',
  prsWatchSub: 'Watch',
  watchTitle: 'PRs en seguimiento (Watch)',
  watchSubtitle: 'Pega cualquier enlace de PR de GitHub para seguir su estado, CI, revisiones y AI Status — aunque no seas autor ni revisor.',
  watchUrlPh: 'Pega URL de PR de GitHub (https://github.com/owner/repo/pull/123)…',
  watchNotePh: 'Nota opcional (ej. bloqueo de release)',
  watchAddBtn: '+ Seguir PR',
  watchAdding: 'Añadiendo…',
  watchRemoveBtn: 'Dejar de seguir',
  watchEmpty: 'Sin PRs en seguimiento aún — pega arriba cualquier enlace de PR de GitHub.',
  watchAddedToast: '👁️ PR añadido a Watchlist',
  watchRemovedToast: 'Eliminado de Watchlist',
  dashWidgetWatchTitle: 'PRs en seguimiento',
  automationsNav: 'Automations',
  backToMainMenu: 'Menú principal',

  hubEyebrow: 'Cabina de productividad dev · 100% local · puro hype dopamínico',
  hubTaglinePrefix: 'Impulsa tu flujo diario de código con',
  hubWords: ['hype dopamínico 🍬', 'cero fricción ⚡', 'flow total 🔥', 'IA local 🤖', 'acción al instante 🚀'],
  hubSubtitle:
    'Una cabina local para macOS y Linux para todo tu día en GitHub: Command Panel, alertas por voz y Briefings IA, tableros PR con Review Radar (Teams) y Reels de escritorio 12×8 con comentarios multilínea y @menciones.',
  hubCtaReview: 'Abrir Code Review',
  hubCtaBoard: 'Abrir Tablero de Mis PRs',
  hubPillars: [
    ['🎙️', 'Voz y Automatizaciones IA', 'Watchers en segundo plano, alertas por voz, 6 tonos intro y briefings en vivo'],
    ['🔒', '100% Local', 'Corre en tu equipo con gh, Claude y Antigravity — cero nube'],
    ['💻', 'Reels 12×8 de Escritorio', 'Comentarios multilínea, @menciones de GitHub y Report & Send inteligente'],
    ['⚡', 'Arreglo 1-Clic y Radar', 'Mis PRs, Review Radar de Equipos, Watchlist y lanzamiento de Terminal / IA CLI'],
  ],
  hubShowcaseHeading: 'Todo lo que incluye la cabina',
  hubShowcaseSub: 'Vistas previas de escritorio — haz clic en cualquier módulo para entrar al instante.',
  hubCardReviewBadge: 'Módulo 01 · Code Review de Escritorio',
  hubCardReviewTitle: 'Code Review en 4 Capítulos, Diagramas SVG y PR Quality Scorecard',
  hubCardReviewDesc:
    'Revisa PRs por capas: diapositivas Pitch cinematográficas, diagramas SVG de System Design y flujos en vivo, Sabotage con Flip-for-Proof, código anclado a la arquitectura aprobada, contador de coste IA y PR Quality Scorecard.',
  hubCardReviewPoints: [
    '4 capítulos (Pitch → System Design SVG → Sabotage → Code) con motivo opcional en Veto y Leave & Post (sin Approve)',
    'Comenta en general o por elemento del diagrama — la IA sintetiza tus notas en comentarios limpios para GitHub',
    'Summary a pantalla completa con panel lateral de calidad PR (notas A–F en 5 categorías), riesgos y uso de IA',
  ],
  hubCardReviewCta: 'Abrir Code Review',
  hubCardBoardBadge: 'Módulo 03 · Tableros GitHub PR',
  hubCardBoardTitle: 'Mis PRs, Review Radar (Teams) y Watchlist + Arreglo en 1 Clic',
  hubCardBoardDesc:
    'Reúne tus PRs, peticiones de review (directas y de GitHub Teams) y PRs observados en todos tus repos — resaltando conflictos, CI fallido y hilos pendientes con arreglo en 1 clic.',
  hubCardBoardPoints: [
    'Mis PRs, Review Radar (directo + GitHub Teams) y Watchlist ordenados por urgencia',
    'Detecta la carpeta local del repo y abre Terminal, iTerm2, Claude o Antigravity en 1 clic',
    'Chequeo instantáneo de estado con IA + actualización automática en segundo plano',
  ],
  hubCardBoardCta: 'Abrir Tablero de Mis PRs',
  hubDummyTerminalHint: 'Vista previa de acción local en 1 clic',
  hubDummyRunAi: '🚀 Ejecutar en Claude',
  hubDummyOpenTerm: '🖥️ Abrir Terminal',
  hubLoopHeading: 'El bucle diario de dopamina',
  hubLoopSteps: [
    { emoji: '📋', title: '1. Escanea tu tablero de PRs', desc: 'Detecta conflictos, CI fallido y PRs listos para merge en todos tus repos en 2 segundos.', target: 'prs' },
    { emoji: '🛠️', title: '2. Arregla en 1 clic (IA / Terminal)', desc: 'Haz checkout de la rama en tu carpeta local y lanza la tarea exacta en Claude o Antigravity.', target: 'prs' },
    { emoji: '🎬', title: '3. Revisa al equipo tipo Reels', desc: 'Recorre diffs gigantes en tarjetas breves y claras sin perder el foco.', target: 'review' },
  ],
  hubGithubRepo: 'Repo en GitHub',
  hubFooterBuiltBy: 'Creado con 🍬 e IA local por',
  hubFooterAbout: 'El código es barato, las personas todavía no — respetemos nuestro tiempo y agilicemos nuestro trabajo.',
  hubFooterProfile: 'Perfil GitHub',
  hubFooterStarRepo: 'Código en GitHub',
  verCheckTitle: 'Buscar actualizaciones en GitHub',
  verUpToDate: 'Actualizado',
  verUpdateBtn: (n) => (n > 1 ? `Actualizar (+${n})` : 'Actualizar'),
  verUpdateTitle: (sha, subject) => `Nueva versión en GitHub (${sha})${subject ? `: ${subject}` : ''} — haz clic para actualizar y reconstruir`,
  verBlockedDirty: 'Hay una actualización disponible, pero tienes cambios locales sin commit.',
  verBlockedDiverged: 'Hay una actualización disponible, pero tu rama local tiene commits sin subir.',
  verPulling: 'Descargando…',
  verInstalling: 'Instalando…',
  verBuilding: 'Compilando…',
  verRestarting: 'Reiniciando…',
  verUpdatedToast: (sha) => `¡Actualizado a ${sha}! Recargando…`,
  verUpToDateToast: 'Ya tienes la última versión',
  verErrorToast: (msg) => `Error al actualizar: ${msg}`,
  myPrsTitle: 'Mis Pull Requests',
  myPrsSubtitle: 'Tablero de estado de los PR creados por ti en todos los repositorios accesibles — fuera del flujo de review.',
  myPrsRefresh: 'Actualizar',
  myPrsRefreshing: 'Actualizando…',
  myPrsFocus: 'Vista enfocada',
  myPrsExitFocus: 'Mostrar inicio',
  myPrsStateOpen: 'Abiertos',
  myPrsStateMerged: 'Fusionados',
  myPrsStateClosed: 'Cerrados',
  myPrsStateAll: 'Todos',
  myPrsSearchPlaceholder: 'Filtrar por título, #número, repo, rama o etiqueta…',
  myPrsAllRepos: (n) => `Todos los repos (${n})`,
  myPrsSelectedRepos: (n, total) => `Repos: ${n}/${total}`,
  myPrsReposSearch: 'Filtrar repositorios…',
  myPrsReposSelectAll: 'Todos',
  myPrsReposClearAll: 'Limpiar',
  myPrsAllLabels: (n) => `Todas las etiquetas (${n})`,
  myPrsSelectedLabels: (n, total) => `Etiquetas: ${n}/${total}`,
  myPrsLabelsSearch: 'Filtrar etiquetas…',
  myPrsLabelsEmpty: 'Sin etiquetas en estos PRs',
  myPrsDraftAll: 'Open + Draft',
  myPrsDraftOpenOnly: 'Solo Open',
  myPrsDraftOnly: 'Solo Draft',
  myPrsSortLabel: 'Ordenar',
  myPrsSortStatus: 'Estado (prioridad)',
  myPrsSortUpdated: 'Última actualización',
  myPrsSortCreated: 'Fecha de creación',
  myPrsSortRepo: 'Repositorio',
  myPrsSortChecks: 'CI / Checks',
  myPrsSortReview: 'Estado de revisión',
  myPrsSortThreads: 'Hilos sin resolver',
  myPrsSortSize: 'Tamaño (+/−)',
  myPrsSortTitle: 'Título (A–Z)',
  myPrsSortAsc: 'Ascendente',
  myPrsSortDesc: 'Descendente',
  myPrsKpiTotal: 'Total',
  myPrsKpiReady: 'Listos para merge',
  myPrsKpiAttention: 'Requieren atención',
  myPrsKpiWaiting: 'En espera',
  myPrsKpiDraft: 'Borradores',
  myPrsColStatus: 'Estado',
  myPrsColPr: 'Repositorio y PR',
  myPrsColChecks: 'CI / Checks',
  myPrsColReview: 'Revisión',
  myPrsColThreads: 'Hilos',
  myPrsColUpdated: 'Actualizado',
  myPrsStatus: {
    ready_to_merge: 'Listo para merge',
    changes_requested: 'Cambios pedidos',
    conflicts: 'Conflictos',
    ci_failing: 'CI fallando',
    ci_running: 'CI en curso',
    awaiting_review: 'Esperando review',
    draft: 'Borrador',
    merged: 'Fusionado',
    closed: 'Cerrado',
  },
  myPrsReviewDecision: {
    APPROVED: 'Aprobado',
    CHANGES_REQUESTED: 'Cambios pedidos',
    REVIEW_REQUIRED: 'Requiere review',
    NONE: 'Sin revisiones',
  },
  myPrsChecksNone: 'Sin checks',
  myPrsUnresolved: (n) => `${n} sin resolver`,
  myPrsAllResolved: 'Resueltos',
  myPrsCommentsCount: (n) => `${n} com.`,
  myPrsOpenGithub: 'Abrir en GitHub',
  myPrsUseInReview: 'Cargar enlace para review',
  myPrsEmpty: 'No hay pull requests en este estado — ¡bandeja limpia!',
  myPrsEmptyFiltered: 'Ningún PR coincide con los filtros actuales.',
  myPrsClearFilters: 'Limpiar filtros',
  myPrsErrorHint: 'Asegúrate de tener GitHub CLI (gh) instalado y autenticado con «gh auth login».',
  myPrsRetry: 'Reintentar',
  myPrsShowingOf: (shown, total) => `Mostrando ${shown} de ${total}`,
  myPrsPrivateRepo: 'Repositorio privado',

  fixBtnUrgent: 'Arreglar',
  fixBtnDefault: 'Acción',
  fixOpenTitle: 'Abrir terminal o ejecutar un comando en IA para arreglar este PR',
  fixRepoDirLabel: 'Carpeta local del repositorio',
  fixDetected: 'Detectado automáticamente',
  fixCustomPath: 'Ruta guardada',
  fixNotFoundLocally: 'No encontrado localmente — indica la ruta o déjalo vacío (~)',
  fixCheckoutFirst: (n) => `Cambiar primero a la rama del PR (gh pr checkout ${n})`,
  fixTabAi: 'Ejecutar en IA (Claude / Antigravity)',
  fixTabTerminal: 'Abrir en Terminal',
  fixPresetConflicts: 'Resolver conflictos',
  fixPresetComments: 'Atender comentarios',
  fixPresetCi: 'Arreglar CI fallido',
  fixPresetPolish: 'Pulir y probar PR',
  fixPromptLabel: 'Prompt para el CLI de IA (editable)',
  fixShellRebase: 'Rebase sobre base',
  fixShellComments: 'Ver comentarios',
  fixShellChecks: 'Ver checks de CI',
  fixShellCheckout: 'Checkout rama',
  fixShellMerge: 'Squash y merge',
  fixShellStatus: 'Abrir shell (git status)',
  fixCommandLabel: 'Comando de terminal (editable)',
  fixPreviewLabel: 'Comando a ejecutar',
  fixTerminalAppLabel: 'Aplicación de terminal',
  fixLaunching: 'Abriendo terminal…',
  fixLaunchAi: (p) => `🚀 Ejecutar en ${p} (Terminal)`,
  fixLaunchTerminal: '🖥️ Abrir en Terminal',
  fixCopiedToast: '📋 Comando copiado al portapapeles',
  fixLaunchedToast: (term, prRef) => `🖥️ Abierto ${term} para ${prRef}`,
  fixDemoNotice: 'Modo demo: comando copiado al portapapeles (la demo estática no abre el terminal local).',

  hubCtaReviewRadar: 'Para revisar',
  rrTitle: 'Review Radar',
  rrSubtitle: 'PRs donde se solicita directamente a tu usuario o ya revisaste — más equipos de GitHub opcionales que elijas seguir.',
  rrSearchPlaceholder: 'Filtrar por título, #número, repo, @autor, rama o etiqueta…',
  rrKpiTotal: 'Todos',
  rrKpiAttention: 'Te necesitan',
  rrKpiTeam: 'Equipos elegidos',
  rrKpiTeamNone: 'Equipos (elegir…)',
  rrKpiWaiting: 'Esperando autor',
  rrKpiDone: 'Listo / No hace falta',
  rrTeamsTitle: 'Tus equipos de GitHub',
  rrTeamsOnlyMe: (n) => (n > 0 ? `Equipos: solo yo (${n})` : 'Equipos: solo yo'),
  rrSelectedTeams: (n, total) => `Equipos: ${n}/${total}`,
  rrTeamsSearch: 'Filtrar tus equipos…',
  rrTeamsResetOnlyMe: 'Solo yo',
  rrTeamsPopoverHint: 'Por defecto solo seguimos a tu usuario. Marca equipos concretos para incluir también sus solicitudes de revisión.',
  rrTeamsPickHint: 'Haz clic para elegir qué equipos de GitHub quieres seguir',
  rrTeamsEmpty: 'No se encontraron equipos de GitHub para tu cuenta',
  rrColStatus: '¿Tu turno?',
  rrColMyReview: 'Tu revisión',
  rrStatus: {
    re_review_needed: 'Re-review',
    review_requested: 'Para revisar',
    reply_needed: 'Responder',
    team_review: 'Equipo',
    waiting_author: 'Esperando autor',
    done: 'No hace falta',
    draft: 'Borrador',
    merged: 'Fusionado',
    closed: 'Cerrado',
  },
  rrMyReviewState: {
    NONE: 'Sin revisar aún',
    APPROVED: 'Aprobado',
    CHANGES_REQUESTED: 'Cambios ped.',
    COMMENTED: 'Comentado',
    DISMISSED: 'Descartado',
  },
  rrReason: (r) => {
    switch (r.kind) {
      case 're_requested':
        return r.count ? `Re-solicitado (+${r.count} commit${r.count === 1 ? '' : 's'})` : 'Autor pidió re-review';
      case 'new_commits':
        return `+${r.count ?? 1} commit${r.count === 1 ? '' : 's'} tras tu review`;
      case 'author_replied':
        return `Nueva respuesta en ${r.count ?? 1} hilo${r.count === 1 ? '' : 's'}`;
      case 'direct_request':
        return 'Solicitud directa';
      case 'team_request':
        return r.teamName ? `Equipo @${r.teamName}` : 'Solicitud de equipo';
      case 'waiting_changes':
        return 'Sin nuevos commits ni respuestas';
      case 'ci_failing':
        return 'CI fallando — autor corrigiendo';
      case 'draft':
        return 'El PR es un borrador';
      case 'approved_by_you':
        return 'Aprobado por ti';
      case 'already_approved':
        return 'Ya está aprobado';
      case 'merged':
        return 'Fusionado';
      case 'closed':
        return 'Cerrado';
    }
  },
  rrReplyWaiting: (n) => `${n} esperan tu resp.`,
  rrYourThreads: (n) => `${n} tuyos abiertos`,
  rrReviewBtn: 'Revisar',
  rrResumeBtn: 'Seguir',
  rrSnoozeBtn: 'Silenciar',
  rrSnoozeTitle: 'Ocultar hasta que haya un nuevo commit o actualización',
  rrUnsnoozeBtn: 'Restaurar',
  rrUnsnoozeTitle: 'Volver a mostrar este PR en tu radar',
  rrSnoozedToggle: (n) => `Silenciados (${n})`,
  rrSnoozedToast: (ref) => `🙈 Silenciado ${ref} hasta nueva actividad`,
  rrUnsnoozedToast: (ref) => `🔔 Restaurado ${ref} en Review Radar`,
  rrEmpty: 'No hay PRs esperando tu revisión — ¡bandeja limpia!',
  rrQuickHeading: 'Esperan tu revisión ahora',
  rrQuickSeeAll: 'Abrir Review Radar',

  afTitle: 'Automations',
  afSubtitle: 'Tareas ligeras en segundo plano — refrescan tus PRs y anuncian cambios reales con voces del sistema.',
  afPillTitle: 'Automatizaciones en segundo plano y avisos de voz',
  afStateOn: 'ACTIVO',
  afStateOff: 'APAGADO',
  afVoiceLabel: 'Motor de voz',
  afVoiceLangLabel: 'Idioma de voz',
  afSystemVoiceLabel: 'Voz del sistema',
  afVoiceAuto: 'Automática (mejor para el idioma)',
  afVoicesDetected: (n) => `${n} detectadas`,
  afVoicesMatchingGroup: 'Del idioma elegido',
  afVoicesOtherGroup: 'Otras voces del sistema',
  afVoiceMacHint: 'Usa macOS say nativo — habla incluso si la pestaña está oculta o cerrada',
  afVoiceBrowser: 'Navegador',
  afVoiceBrowserHint: 'Habla mediante Web Speech API en esta pestaña',
  afVoiceSilent: 'Silencio',
  afTestVoice: 'Probar voz',
  afMeetingLabel: 'Durante reuniones (Zoom / Meet / Teams / mic)',
  afMeetingHint: 'Detecta automáticamente llamadas activas en Zoom, Meet, Teams, Slack, FaceTime o micrófono activo en macOS.',
  afMeetingAllow: 'Leer normal',
  afMeetingChimeOnly: 'Solo sonido corto',
  afMeetingMute: 'Silenciar todo',
  afMeetingStatusIdle: 'Sin reunión activa detectada',
  afMeetingStatusActive: (sources: string) => `En reunión (${sources})`,
  afMeetingManualOn: 'En reunión (manual)',
  afMeetingManualOff: 'Marcar en reunión',
  afMeetingRecheck: 'Comprobar ahora',
  afMeetingMutedToast: '🎧 Reunión activa — aviso de voz silenciado',
  afMeetingChimeToast: '🔔 Reunión activa — solo sonido corto (sin lectura)',
  afTestVoiceTitle: 'Reproducir un aviso de voz de prueba ahora',
  afIntroSoundLabel: 'Sonido intro',
  afIntroSoundNone: '🔇 Ninguno (solo voz)',
  afIntroSoundAirport: '✈️ Gong de aeropuerto',
  afIntroSoundBell: '🔔 Campana (Ding)',
  afIntroSoundAlarm: '🚨 Alarma',
  afIntroSoundSonar: '📡 Radar / Sonar',
  afIntroSoundRetro: '🕹️ Retro arcade',
  afIntroSoundRadio: '📻 Pitido de radio',
  afIntroSoundCustom: '🎵 Audio personalizado',
  afIntroSoundPreview: 'Escuchar sonido intro',
  afIntroSoundUpload: 'Subir propio',
  afIntroSoundRemove: 'Eliminar sonido propio',
  afIntroSoundUploadedToast: (name) => `🎵 Sonido intro subido: ${name}`,
  afJobsHeading: 'Tareas en segundo plano',
  afBaselineNote: 'La 1.ª ejecución toma la base en silencio',
  afJobMyPrs: '📋 Vigilante de Mis PRs',
  afJobMyPrsDesc: 'Refresca tus PRs y anuncia cambios de estado, CI, aprobaciones, conflictos y nuevos comentarios.',
  afJobReviewRadar: '👀 Vigilante de Review Radar',
  afJobReviewRadarDesc: 'Vigila PRs asignados a ti (o tus equipos) — anuncia nuevas revisiones, re-reviews y respuestas.',
  afJobAiToggle: 'Procesar con IA',
  afJobAiHint: 'Procesa los nuevos eventos de esta tarea con la IA, modelo y prompt configurados',
  afJobVoiceToggle: 'Aviso de voz',
  afJobVoiceHint: 'Anuncia en voz alta cada nuevo evento de esta tarea (usa IA si el interruptor IA está activo)',
  afJobAiPromptLabel: 'Prompt extra de IA para esta tarea (opcional)',
  afJobAiPromptPh: 'ej. Enfócate solo en fallos de CI y conflictos de mis PRs…',
  afIntervalLabel: 'Intervalo',
  afRunNow: 'Ejecutar ahora',
  afStatusRunning: 'Revisando…',
  afLastRun: 'Última',
  afNextRun: 'Próxima',
  afEventsHeading: 'Cambios detectados',
  afClearEvents: 'Limpiar',
  afEventsEmpty: 'Sin cambios detectados aún — activa Automations y te avisaré por voz cuando pase algo en tus PRs.',
  afReplayVoice: 'Volver a leer',
  afAiSummaryTitle: 'Estilo global de voz y motor de IA',
  afAiSummarySub: 'Proveedor, modelo y estilo de locución compartidos globalmente por todas las tareas con IA activa (proceso one-shot que se cierra al terminar).',
  afAiProviderLabel: 'Proveedor de IA',
  afAiModelLabel: 'Modelo',
  afAiPresetLabel: 'Estilo global de locución',
  afAiCustomPromptLabel: 'Notas globales de estilo IA (opcional)',
  afAiCustomPromptPh: 'ej. Menciona solo bloqueos y dime qué PR revisar primero en 1 frase corta…',
  afAiTestSummary: 'Probar AI Summary',
  afAiTesting: 'Ejecutando IA…',
  afSummaryPresetVoiceBrief: '🎙️ Resumen de voz (1–2 frases)',
  afSummaryPresetActionPlan: '🧭 Plan de acción (próximos pasos)',
  afSummaryPresetRiskTriage: '🚨 Triaje de riesgos y bloqueos',
  afSummaryPresetStandupNote: '☕ Nota para standup / Slack',
  afSummaryPresetSarcasticRadio: '📻 Radio dopamina sarcástica',
  afSummaryPresetCustom: '✍️ Solo prompt personalizado',
  afCustomTasksHeading: 'Tareas periódicas de IA',
  afCustomTasksSub: 'Ejecuta tus propias instrucciones de IA de forma periódica — cada ejecución es one-shot y cierra el proceso al terminar.',
  afAddAiTask: '+ Nueva tarea IA',
  afCustomTasksEmpty: 'Aún no hay tareas de IA. Añade una para ejecutar Claude o Antigravity periódicamente con tu propio prompt.',
  afTaskNameLabel: 'Nombre de la tarea',
  afTaskNamePh: 'ej. Resumen horario de PRs y bloqueos',
  afTaskPresetLabel: 'Plantilla de operación',
  afTaskPresetCustom: '✍️ Prompt personalizado',
  afTaskPresetPrDigest: '📊 Resumen de PRs abiertos (contexto GitHub)',
  afTaskPresetReviewQueue: '👀 Priorizador de cola de Review Radar',
  afTaskPresetRepoHealth: '🔍 Auditoría local de repo (solo lectura)',
  afTaskPresetStandupPrep: '☕ Nota diaria de standup',
  afTaskPromptLabel: 'Tu instrucción / prompt',
  afTaskPromptPh: 'Indica a la IA exactamente qué comprobar, analizar o resumir en cada ciclo…',
  afTaskCwdLabel: 'Directorio de trabajo (opcional)',
  afTaskCwdPh: 'ej. ~/workspace/mi-repo',
  afTaskRepoAccess: 'Permitir lectura de archivos del repo (Read / Grep / Glob)',
  afTaskSpeakResult: 'Anunciar resultado por voz',
  afTaskAutoCloseNote: 'Proceso one-shot · se cierra automáticamente al terminar',
  afTaskSave: 'Guardar cambios',
  afTaskCreate: 'Crear tarea',
  afTaskEdit: 'Editar',
  afTaskDelete: 'Eliminar',
  afTaskLastOutput: 'Último resultado de IA',
  dashNav: 'Panel',
  startingPageNav: 'Starting page',
  hubCtaPanel: 'Abrir Panel',
  dashTitle: 'Panel principal',
  dashSubtitle: 'Estados de PRs en vivo, cola de revisión, eventos de automatización y resúmenes de IA — salta desde cualquier evento a su pestaña.',
  dashRefresh: 'Actualizar todo',
  dashRefreshing: 'Sincronizando…',
  dashKpiMyPrs: 'Mis PRs abiertos',
  dashKpiReady: (n) => `${n} listos`,
  dashKpiBlockers: (n) => `${n} bloqueos`,
  dashKpiToReview: 'Para revisar',
  dashKpiNeedsYou: (n) => `${n} te esperan`,
  dashKpiAllClear: 'Bandeja limpia',
  dashKpiAutomations: 'Automations',
  dashKpiJobsActive: (n) => `${n} vigilantes`,
  dashKpiAiTasks: (n) => `${n} tareas IA`,
  dashKpiSessions: 'Code Review',
  dashKpiAvgProgress: (pct) => `${pct}% prom.`,
  dashKpiNoSessions: 'Inicia una revisión',
  dashEventsTitle: 'Eventos, cambios y flujo de automatización',
  dashEventsSub: 'Cambios detectados por Automations + señales activas de PR. Salta por evento a Mis PRs, Para revisar o Code Review.',
  dashFilterAll: 'Todos',
  dashFilterMyPrs: 'Mis PRs',
  dashFilterToReview: 'Para revisar',
  dashFilterAi: 'IA y Auto',
  dashLiveSignalsBanner: 'Señales actuales de tus PRs (activa Automations para recibir cambios en vivo y voz)',
  dashEventsEmpty: 'Todo tranquilo por ahora — actualiza o activa Automations para detectar cambios en vivo.',
  dashJumpLabel: 'Abrir en',
  dashWidgetAutoTitle: 'Automations y tareas IA',
  dashWidgetMyPrsTitle: 'Desglose de Mis PRs',
  dashWidgetReviewTitle: 'Urgentes para revisar',
  dashWidgetQuickReviewTitle: 'Code Review rápido y continuar',
  dashQuickUrlPh: 'Pega una URL de PR de GitHub…',
  dashQuickGo: 'Revisar →',
  dashOpenTab: 'Abrir pestaña →',
  dashNoMyPrs: 'No tienes PRs abiertos ahora mismo.',
  dashNoReviewPrs: 'Sin PRs esperando tu revisión — ¡radar limpio!',
  aiNav: 'AI',
  aiHubTitle: 'Centro de IA',
  aiHubSub: 'Widgets de IA bajo demanda que comparten tu configuración global de voz, idioma, modelo y estilo desde Automations.',
  aiBriefingTitle: 'Resumen global de PRs desde GitHub (Voz + IA)',
  aiBriefingDesc: 'Refresca datos en vivo de GitHub, revisa tus PRs abiertos y Review Radar, y anuncia el estado general por voz.',
  aiBriefingBtn: 'Refrescar GH y decir estado',
  aiBriefingRunning: 'Sincronizando GitHub y analizando con IA…',
  aiBriefingScopeAll: 'Todos los PRs',
  aiBriefingScopeMy: 'Solo Mis PRs',
  aiBriefingScopeReview: 'Solo Para revisar',
  aiBriefingFocusPh: 'Enfoque extra opcional (ej. dime solo lo que bloquea el merge hoy)…',
  aiBriefingSpokenLabel: 'Guion de voz',
  aiBriefingSyncedNote: 'Usa la configuración global de voz, idioma y estilo de Automations',
  aiProfileWidgetTitle: 'Ajustes compartidos de Voz e IA',
  aiHistoryWidgetTitle: 'Últimos resúmenes y ejecuciones IA',
  aiHistoryEmpty: 'Aún no hay resúmenes IA — pulsa el botón para sincronizar GitHub y escuchar el estado de tus PRs.',
  aiMoreWidgetsTitle: 'Tareas periódicas de IA',
  aiMoreWidgetsDesc: '¿Quieres ejecutar informes o prompts personalizados periódicamente? Configúralos en Automations.',
  aiPrStatusBtn: 'AI Status',
  aiPrStatusBusy: 'Revisando…',
  aiPrStatusTitle: 'La IA inspecciona este PR en GitHub y te dice cómo está y si necesitas actuar',
  aiPrStatusWidgetTitle: 'Estado IA de un PR específico (Enlace + Personalización)',
  aiPrStatusWidgetDesc: 'Pega cualquier enlace de PR de GitHub (tuyo o ajeno) — la IA revisa comentarios, CI y revisiones y te dice qué hacer. Estos ajustes aplican también a cada botón "AI Status".',
  aiPrStatusUrlPh: 'https://github.com/owner/repo/pull/123',
  aiPrStatusRunBtn: 'Analizar PR y decir estado',
  aiPrStatusFocusLabel: 'Enfoque del análisis',
  aiPrStatusFocusAuto: '🧭 Auto (estado actual + ¿debo actuar?)',
  aiPrStatusFocusAction: '⚡ Solo acciones requeridas de mí',
  aiPrStatusFocusDiscussion: '💬 Resumir discusión e hilos abiertos',
  aiPrStatusFocusCi: '🧪 Enfocarse en CI, tests y conflictos',
  aiPrStatusFocusTldr: '🚀 TL;DR ultra corto en 1 frase',
  aiPrStatusOptComments: 'Leer comentarios e hilos abiertos',
  aiPrStatusOptChecks: 'Revisar CI y conflictos',
  aiPrStatusOptCommits: 'Revisar últimos commits',
  aiPrStatusOptSpeak: 'Leer resultado en voz alta',
  aiPrStatusCustomPromptLabel: 'Instrucciones personalizadas para AI Status (globales)',
  aiPrStatusCustomPromptPh: 'ej. Dime siempre quién bloquea el merge y si debo responder…',
  aiPrStatusActionNeeded: 'Acción requerida',
  aiPrStatusNoAction: 'Sin acción requerida',
  aiPrStatusClose: 'Cerrar',
};

const DICT: Record<UiLang, Messages> = { en: EN, pl: PL, es: ES };

/** Sarkastyczne, złośliwe i lekko niepoprawne teksty całego interfejsu dla Sarcastic Mode (EN / PL / ES). */
const SARCASTIC_UI: Record<UiLang, Partial<Messages>> = {
  en: {
    reelsTab: 'Crime Scene',
    summaryTab: 'Damage Report',
    resetBtn: 'Nuke & Redo',
    resetBtnTitle: 'Pretend this never happened and let the AI roast it again from scratch',
    resetDialogTitle: '💣 Nuke this entire review?',
    resetDialogBody: (reels, decided) =>
      `${reels} reels and ${decided} hard-earned verdicts go straight into the shredder. Fresh diff, fresh roasts.`,
    resetDialogConfirm: 'Burn it down',
    preparing: 'Sharpening the knives…',
    descLoading: '📖 Decoding PR fairy tale…',
    descDone: '📖 Lore absorbed ✓',
    descProgress: (r, t) => `📖 PR lore ${r}/${t}`,
    codeProgress: (rev, done, total, round, working) =>
      `${rev}% roasted · ${done}/${total} reels · round ${round}${working ? ' · 😈 cooking venom…' : ''}`,
    kindLabel: { intro: 'lore', stage: 'boss stage', hunk: 'suspect', cross: 'plot twist', context: 'receipts', decision: 'life choice' },
    linkName: { calls: 'drags into', data: 'leaks to', depends: 'prays on', conflict: 'fights with', relates: 'suspiciously close', tests: 'allegedly tested' },
    explainingSimpler: 'Dumbing it down nicely…',
    explainingSimplerSub: 'Grabbing crayons and surrounding code so it actually makes sense.',
    cookingFresh: 'Finding a nastier angle…',
    cookingFreshSub: 'Same code, sharper sarcasm. Dropping right here.',
    gotIt: 'Cool story',
    gotItTitle: 'Cool story, next slide (swipe →, Enter, Space)',
    toCode: 'Show code',
    toCodeTitle: 'Enough corporate poetry — show me the actual code (c)',
    introHint: '📖 PR propaganda · swipe → yeah sure · ← back · c skip straight to the crimes',
    fromPrDesc: '— straight from the PR sales pitch',
    before: 'Old disaster',
    after: 'New experiment',
    whatMayBeWrong: 'Pick your poison',
    noAiDesc: 'raw & unroasted',
    ok: 'Ships*',
    bad: 'Roast it',
    okTitle: 'LGTM, pray for prod (o)',
    badTitle: 'Oh no you didn’t — flag this (x)',
    notSure: 'Huh?!',
    notSureTitle: 'Brain.exe stopped — explain this like I had 2 hours of sleep (n)',
    skip: 'Skip',
    skipTitle: 'Boring — give me a spicier take (s)',
    undo: 'Take back',
    undoTitle: 'Second thoughts? Undo verdict',
    commentsStatTitle: 'Your spicy notes on this reel',
    codeHint: 'swipe → ship it · ← roast · 1–3 pick sins · k back · click line # to heckle',
    unchanged: 'innocent bystander',
    addCommentTitle: 'Leave a spicy note on this line',
    commentPlaceholder: 'Drop your wisdom (Ctrl/Cmd+Enter saves, Esc retreats)',
    streakToasts: {
      3: '🔥 3 in a row — HR is sweating',
      5: '⚡ 5 streak — absolute menace',
      10: '👑 10 streak — principal-level petty',
      20: '💀 20 streak — nobody is merging today',
    },
    milestones: [
      [0.25, '🎯 25% done — caffeine just kicked in'],
      [0.5, '🚀 Halfway — no turning back now'],
      [0.75, '🌶️ 75% — smell that? Victory and burnt prod'],
    ],
    toastAllReviewed: '🏆 100% reviewed — certify yourself a legend!',
    toastIntroRead: '🍿 Lore finished — now let’s see what they actually broke!',
    toastFirstReel: '😈 First blood! Keep swiping!',
    toastUnsure: '🧠 Fair — coming back later in crayon-level simplicity',
    toastFaster: '⚡ Turbo mode — cutting straight to the juicy bits',
    trackIntroPending: '📖 Lore …',
    trackIntroCount: (r, t, d) => `📖 Lore ${r}/${t}${d ? ' ✓' : ''}`,
    trackCodeCount: (d, t) => `🔥 Code ${d}/${t}`,
    fasterBtn: '⚡ Hurry up',
    waitMoment: 'Hold your horses',
    summoningYourReels: 'Brewing fresh sarcasm',
    readingDesc: 'Translating the PR description from corporate buzzwords to reality.',
    aiReadingPr: 'AI is judging every semicolon…',
    prDescRead: 'PR sales pitch survived!',
    onToCode: '🔥 On to the crime scene →',
    readIntroAgain: '📖 Re-read the PR propaganda',
    moreCodeCooking: 'More questionable code incoming…',
    cookingRound: (r) => `Digging deeper for round ${r}…`,
    cookingRoundSub: 'Pulling receipts from untouched files and questioning life decisions.',
    roundComplete: (r) => `Round ${r} survived!`,
    linesReviewedLine: (r, t, p) => `Judged ${r} of ${t} changed lines (${p}%)`,
    statOk: (n) => `💅 ${n} spared`,
    statBad: (n) => `🔥 ${n} roasted`,
    statSkipped: (n) => `↷ ${n} dodged`,
    statUnsure: (n) => `🤔 ${n} mysterious`,
    statIntroDone: 'lore survived',
    wantMore: 'Still hungry for chaos? Next round connects distant files and questions architectural life choices.',
    unlockRound: (r) => `🌶️ Unleash round ${r}`,
    summaryAndPublish: 'Damage report & send →',
    stampGotIt: '💅 COOL STORY',
    stampBack: '◀ WAIT',
    stampOk: '💅 SHIP IT',
    stampBad: '🔥 ROAST IT',
    summaryTitle: 'Damage Report',
    summaryStats: (d, t, ok, bad, pct) => `Verdicts dropped: ${d}/${t} · Spared: ${ok} · Roasted: ${bad} · Diff judged: ${pct}%`,
    summaryIncomplete: 'Hey, some lines escaped judgement — head back and finish the job.',
    badReelsHeading: 'Hall of Shame (flagged reels)',
    none: 'Shockingly clean. Are you sure you read it?',
    githubPreviewHeading: 'Delivery weapons (GitHub)',
    generateCommentsBtn: '🌶️ Forge spicy-but-useful comments',
    generatingComments: 'Polishing the venom…',
    aiDraftReady: '🌶️ Comments forged — polite enough for GitHub, sharp enough to sting!',
    tabInlinePaste: '📍 Copy-paste receipts',
    tabConsoleApi: '💻 Terminal nuke (gh api)',
    publishPending: 'Drop pending review on GitHub',
    exportMarkdown: 'Export receipts (.md)',
  },
  pl: {
    reelsTab: 'Miejsce zbrodni',
    summaryTab: 'Raport zniszczeń',
    resetBtn: 'Zaoraj od zera',
    resetBtnTitle: 'Udajemy, że tego nie było — pobieramy PR jeszcze raz i jedziemy od nowa',
    resetDialogTitle: '💣 Zaorać całe to review?',
    resetDialogBody: (reels, decided) =>
      `${reels} rolek i ${decided} Twoich bezcennych werdyktów leci do niszczarki. Świeży diff, świeże szpile.`,
    resetDialogConfirm: 'Palimy mosty',
    preparing: 'Ostrzę noże…',
    descLoading: '📖 Tłumaczę bajkę z opisu PR…',
    descDone: '📖 Propaganda przeczytana ✓',
    descProgress: (r, t) => `📖 Bajka PR ${r}/${t}`,
    codeProgress: (rev, done, total, round, working) =>
      `${rev}% zgrillowane · ${done}/${total} rolek · runda ${round}${working ? ' · 😈 gotuję jad…' : ''}`,
    kindLabel: { intro: 'bajka', stage: 'etap bossa', hunk: 'podejrzany', cross: 'zwrot akcji', context: 'kwity', decision: 'życiówka' },
    linkName: { calls: 'wciąga w to', data: 'cieknie do', depends: 'modli się do', conflict: 'gryzie się z', relates: 'podejrzanie blisko', tests: 'niby testowane' },
    explainingSimpler: 'Tłumaczę jak pięciolatkowi…',
    explainingSimplerSub: 'Wyciągam kredki i okoliczny kod, żeby to wreszcie miało sens.',
    cookingFresh: 'Szukam bardziej złośliwego kąta…',
    cookingFreshSub: 'Ten sam kod, ostrzejszy sarkazm. Zaraz tu wyląduje.',
    gotIt: 'Aha, spoko',
    gotItTitle: 'Fajna historia, dalej (przesuń →, Enter, Spacja)',
    toCode: 'Pokaż kod',
    toCodeTitle: 'Dość korpo-poezji — pokaż co zepsuli w kodzie (c)',
    introHint: '📖 Propaganda z opisu PR · przesuń → jasne, jasne · ← wstecz · c od razu do mięsa',
    fromPrDesc: '— prosto z folderu reklamowego PR',
    before: 'Stary bajzel',
    after: 'Nowy eksperyment',
    whatMayBeWrong: 'Wybierz truciznę',
    noAiDesc: 'surowe, bez litości AI',
    ok: 'Ujdzie*',
    bad: 'Do pieca',
    okTitle: 'LGTM, pomodlimy się na prodzie (o)',
    badTitle: 'O nie, tak to nie — flagujemy (x)',
    notSure: 'Że co?!',
    notSureTitle: 'Mózg.exe przestał odpowiadać — wytłumacz mi to prościej (n)',
    skip: 'Pomiń',
    skipTitle: 'Nuda — daj inne, ostrzejsze ujęcie (s)',
    undo: 'Cofnij',
    undoTitle: 'Zmiana zdania? Cofnij wyrok',
    commentsStatTitle: 'Twoje złośliwe notatki do tej rolki',
    codeHint: 'przesuń → ujdzie · ← do pieca · 1–3 zaznacz grzechy · k wstecz · kliknij numer linii, by wbić szpilę',
    unchanged: 'niewinny świadek',
    addCommentTitle: 'Wbij szpilę w tę linię',
    commentPlaceholder: 'Wpisz swoją mądrość (Ctrl/Cmd+Enter zapisuje, Esc ucieka)',
    streakToasts: {
      3: '🔥 3 z rzędu — HR już pisze maila',
      5: '⚡ Seria 5 — absolutny postrach repo',
      10: '👑 Seria 10 — poziom Principal Złośliwiec',
      20: '💀 Seria 20 — dzisiaj nikt nic nie merguje',
    },
    milestones: [
      [0.25, '🎯 25% — kawa właśnie weszła na obroty'],
      [0.5, '🚀 Połowa — za późno, żeby udawać, że Cię nie ma'],
      [0.75, '🌶️ 75% — czujesz ten zapach spalonego proda?'],
    ],
    toastAllReviewed: '🏆 100% zgrillowane — możesz sobie przyznać order!',
    toastIntroRead: '🍿 Bajka skończona — teraz zobaczmy, co naprawdę popsuli!',
    toastFirstReel: '😈 Pierwsza krew! Jedziesz dalej!',
    toastUnsure: '🧠 Uczciwie — wróci później rozpisane jak na tablicy',
    toastFaster: '⚡ Tryb turbo — lecimy od razu po największych hitach',
    trackIntroPending: '📖 Bajka …',
    trackIntroCount: (r, t, d) => `📖 Bajka ${r}/${t}${d ? ' ✓' : ''}`,
    trackCodeCount: (d, t) => `🔥 Kod ${d}/${t}`,
    fasterBtn: '⚡ Dawaj szybciej',
    waitMoment: 'Spokojnie, nie pali się',
    summoningYourReels: 'Warzę świeży sarkazm',
    readingDesc: 'Tłumaczę opis PR z korpo-bełkotu na język ludzi.',
    aiReadingPr: 'AI ocenia każdy średnik bez litości…',
    prDescRead: 'Przeżyłeś opis PR!',
    onToCode: '🔥 Na miejsce zbrodni →',
    readIntroAgain: '📖 Przeczytaj tę bajkę jeszcze raz',
    moreCodeCooking: 'Więcej podejrzanego kodu już leci…',
    cookingRound: (r) => `Kopię głębiej przed rundą ${r}…`,
    cookingRoundSub: 'Wyciągam kwity z niezmienionych plików i kwestionuję życiowe wybory.',
    roundComplete: (r) => `Runda ${r} przetrwana!`,
    linesReviewedLine: (r, t, p) => `Osądzono ${r} z ${t} zmienionych linii (${p}%)`,
    statOk: (n) => `💅 ${n} ocalone`,
    statBad: (n) => `🔥 ${n} do pieca`,
    statSkipped: (n) => `↷ ${n} ominięte`,
    statUnsure: (n) => `🤔 ${n} zagadka`,
    statIntroDone: 'bajka zaliczona',
    wantMore: 'Mało Ci wrażeń? Kolejna runda wywleka powiązania z resztą repo i rozlicza decyzje architektoniczne.',
    unlockRound: (r) => `🌶️ Odpal rundę ${r}`,
    summaryAndPublish: 'Raport zniszczeń i wysyłka →',
    stampGotIt: '💅 FAJNA BAJKA',
    stampBack: '◀ STOP',
    stampOk: '💅 NA PRODA',
    stampBad: '🔥 DO PIECA',
    summaryTitle: 'Raport zniszczeń',
    summaryStats: (d, t, ok, bad, pct) => `Wyroki: ${d}/${t} · Ocalone: ${ok} · Do pieca: ${bad} · Osądzone linie: ${pct}%`,
    summaryIncomplete: 'Halo, kilka linii uciekło spod topora — wróć i dokończ dzieło.',
    badReelsHeading: 'Ściana wstydu (oznaczone rolki)',
    none: 'Podejrzanie czysto. Na pewno to przeczytałeś?',
    githubPreviewHeading: 'Arsenał wysyłki (GitHub)',
    generateCommentsBtn: '🌶️ Wykuj ostre, ale celne komentarze AI',
    generatingComments: 'Szlifuję szpile…',
    aiDraftReady: '🌶️ Komentarze wykute — wystarczająco kulturalne na GitHuba, wystarczająco ostre, żeby zapiekło!',
    tabInlinePaste: '📍 Kwity do wklejenia ręcznie',
    tabConsoleApi: '💻 Armata w konsoli (gh api)',
    publishPending: 'Zrzuć pending review na GitHuba',
    exportMarkdown: 'Eksportuj kwity (.md)',
  },
  es: {
    reelsTab: 'Escena del crimen',
    summaryTab: 'Reporte de daños',
    resetBtn: 'Arrasar y repetir',
    resetBtnTitle: 'Fingir que esto nunca pasó y volver a asar el PR desde cero',
    resetDialogTitle: '💣 ¿Arrasar toda esta revisión?',
    resetDialogBody: (reels, decided) =>
      `${reels} reels y ${decided} veredictos directos a la trituradora. Diff fresco, pullas frescas.`,
    resetDialogConfirm: 'Quemarlo todo',
    preparing: 'Afilando los cuchillos…',
    descLoading: '📖 Descifrando el cuento del PR…',
    descDone: '📖 Propaganda leída ✓',
    descProgress: (r, t) => `📖 Cuento ${r}/${t}`,
    codeProgress: (rev, done, total, round, working) =>
      `${rev}% asado · ${done}/${total} reels · ronda ${round}${working ? ' · 😈 cocinando veneno…' : ''}`,
    kindLabel: { intro: 'cuento', stage: 'jefe', hunk: 'sospechoso', cross: 'giro', context: 'pruebas', decision: 'dilema' },
    linkName: { calls: 'arrastra a', data: 'filtra a', depends: 'reza a', conflict: 'pelea con', relates: 'sospechoso', tests: 'supuesto test' },
    explainingSimpler: 'Explicando con manzanas…',
    explainingSimplerSub: 'Sacando crayones y código cercano para que tenga sentido.',
    cookingFresh: 'Buscando un ángulo más picante…',
    cookingFreshSub: 'Mismo código, sarcasmo más afilado. Cae aquí mismo.',
    gotIt: 'Ajá, claro',
    gotItTitle: 'Buena historia, siguiente (desliza →, Enter, Espacio)',
    toCode: 'Ver código',
    toCodeTitle: 'Basta de poesía corporativa — enséñame qué rompieron (c)',
    introHint: '📖 Propaganda del PR · desliza → ajá · ← atrás · c directo al código',
    fromPrDesc: '— directo del folleto del PR',
    before: 'Desastre viejo',
    after: 'Experimento nuevo',
    whatMayBeWrong: 'Elige tu veneno',
    noAiDesc: 'crudo sin asar',
    ok: 'Pasa*',
    bad: 'Al fuego',
    okTitle: 'LGTM y a rezar por producción (o)',
    badTitle: 'Ni hablar — marcar este crimen (x)',
    notSure: '¿Qué?!',
    notSureTitle: 'Cerebro.exe dejó de responder — explícame esto más simple (n)',
    skip: 'Saltar',
    skipTitle: 'Aburrido — dame un enfoque más afilado (s)',
    undo: 'Retirar',
    undoTitle: '¿Arrepentido? Deshacer veredicto',
    commentsStatTitle: 'Tus notas picantes en este reel',
    codeHint: 'desliza → a prod · ← al fuego · 1–3 pecados · k atrás · clic en línea para comentar',
    unchanged: 'testigo inocente',
    addCommentTitle: 'Dejar una pulla en esta línea',
    commentPlaceholder: 'Suelta tu sabiduría (Ctrl/Cmd+Enter guarda, Esc huye)',
    streakToasts: {
      3: '🔥 3 seguidos — RRHH empieza a sudar',
      5: '⚡ Racha de 5 — amenaza absoluta',
      10: '👑 Racha de 10 — nivel Principal sarcástico',
      20: '💀 Racha de 20 — hoy no mergea nadie',
    },
    milestones: [
      [0.25, '🎯 25% — acaba de hacer efecto el café'],
      [0.5, '🚀 Mitad — ya no hay vuelta atrás'],
      [0.75, '🌶️ 75% — ¿hueles eso? Victoria y prod quemada'],
    ],
    toastAllReviewed: '🏆 ¡100% juzgado — date una medalla!',
    toastIntroRead: '🍿 Se acabó el cuento — ¡vamos a ver qué rompieron!',
    toastFirstReel: '😈 ¡Primera sangre! ¡Sigue deslizando!',
    toastUnsure: '🧠 Justo — volverá más tarde explicado con peras y manzanas',
    toastFaster: '⚡ Modo turbo — directo al drama jugoso',
    trackIntroPending: '📖 Cuento …',
    trackIntroCount: (r, t, d) => `📖 Cuento ${r}/${t}${d ? ' ✓' : ''}`,
    trackCodeCount: (d, t) => `🔥 Código ${d}/${t}`,
    fasterBtn: '⚡ Más rápido',
    waitMoment: 'Calma, fiera',
    summoningYourReels: 'Destilando sarcasmo fresco',
    readingDesc: 'Traduciendo el PR de humo corporativo a realidad.',
    aiReadingPr: 'La IA está juzgando cada punto y coma…',
    prDescRead: '¡Sobreviviste a la descripción!',
    onToCode: '🔥 A la escena del crimen →',
    readIntroAgain: '📖 Releer la propaganda',
    moreCodeCooking: 'Viene más código cuestionable…',
    cookingRound: (r) => `Escarbando más para la ronda ${r}…`,
    cookingRoundSub: 'Sacando pruebas de archivos intactos y cuestionando decisiones de vida.',
    roundComplete: (r) => `¡Ronda ${r} superada!`,
    linesReviewedLine: (r, t, p) => `Juzgadas ${r} de ${t} líneas cambiadas (${p}%)`,
    statOk: (n) => `💅 ${n} salvados`,
    statBad: (n) => `🔥 ${n} asados`,
    statSkipped: (n) => `↷ ${n} esquivados`,
    statUnsure: (n) => `🤔 ${n} misterio`,
    statIntroDone: 'cuento superado',
    wantMore: '¿Con ganas de más caos? La siguiente ronda conecta archivos lejanos y cuestiona la arquitectura.',
    unlockRound: (r) => `🌶️ Desatar ronda ${r}`,
    summaryAndPublish: 'Reporte de daños y envío →',
    stampGotIt: '💅 AJÁ CLARO',
    stampBack: '◀ ESPERA',
    stampOk: '💅 A PROD',
    stampBad: '🔥 AL FUEGO',
    summaryTitle: 'Reporte de daños',
    summaryStats: (d, t, ok, bad, pct) => `Veredictos: ${d}/${t} · Salvados: ${ok} · Asados: ${bad} · Líneas juzgadas: ${pct}%`,
    summaryIncomplete: 'Oye, varias líneas escaparon del juicio — vuelve y termina.',
    badReelsHeading: 'Muro de la vergüenza (reels marcados)',
    none: 'Sospechosamente limpio. ¿Seguro que lo leíste?',
    githubPreviewHeading: 'Armas de entrega (GitHub)',
    generateCommentsBtn: '🌶️ Forjar comentarios afilados con IA',
    generatingComments: 'Puliendo el veneno…',
    aiDraftReady: '🌶️ ¡Comentarios forjados — constructivos para GitHub pero con chispa!',
    tabInlinePaste: '📍 Pruebas para pegar a mano',
    tabConsoleApi: '💻 Cañón en consola (gh api)',
    publishPending: 'Soltar borrador en GitHub',
    exportMarkdown: 'Exportar pruebas (.md)',
  },
};

interface LangCtx {
  lang: UiLang;
  setLang: (l: UiLang) => void;
  tone: ReviewTone;
  setUiTone: (tone: ReviewTone) => void;
  isSarcastic: boolean;
  t: Messages;
}

const Ctx = createContext<LangCtx>({
  lang: 'en',
  setLang: () => undefined,
  tone: 'corporate',
  setUiTone: () => undefined,
  isSarcastic: false,
  t: EN,
});

export function LangProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<UiLang>(initialLang);
  const [tone, setUiTone] = useState<ReviewTone>('corporate');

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

  // Keep UI buttons, tabs, and badges clean & readable even in sarcastic mode (sarcastic tone applies to AI commentary, not cringy UI chrome).
  const t = useMemo<Messages>(() => DICT[lang], [lang]);

  return <Ctx.Provider value={{ lang, setLang, tone, setUiTone, isSarcastic: tone === 'sarcastic', t }}>{children}</Ctx.Provider>;
}

export function useLang(): LangCtx {
  return useContext(Ctx);
}

/** Small inline SVG flags (emoji flags don't render on every OS). */
export function LangFlag({ lang, size = 16 }: { lang: UiLang; size?: number }) {
  const w = Math.round(size * 1.4);
  const h = size;
  return (
    <svg className="lang-flag" viewBox="0 0 21 15" width={w} height={h} aria-hidden>
      {lang === 'pl' && (
        <>
          <rect width="21" height="7.5" fill="#ffffff" />
          <rect y="7.5" width="21" height="7.5" fill="#dc143c" />
        </>
      )}
      {lang === 'es' && (
        <>
          <rect width="21" height="15" fill="#c60b1e" />
          <rect y="3.75" width="21" height="7.5" fill="#ffc400" />
        </>
      )}
      {lang === 'en' && (
        <>
          <rect width="21" height="15" fill="#012169" />
          <path d="M0 0 L21 15 M21 0 L0 15" stroke="#ffffff" strokeWidth="3" />
          <path d="M0 0 L21 15 M21 0 L0 15" stroke="#c8102e" strokeWidth="1.2" />
          <path d="M10.5 0 V15 M0 7.5 H21" stroke="#ffffff" strokeWidth="4.6" />
          <path d="M10.5 0 V15 M0 7.5 H21" stroke="#c8102e" strokeWidth="2.6" />
        </>
      )}
    </svg>
  );
}

/** Language dropdown (same look & behaviour as the theme / vibe dropdown). */
export function LangToggle() {
  const { lang, setLang, t } = useLang();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointer);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointer);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const active = LANG_OPTIONS.find((o) => o.id === lang) ?? LANG_OPTIONS[0];

  return (
    <div className={`vibe-dropdown lang-dropdown ${open ? 'open' : ''}`} ref={wrapRef}>
      <button
        type="button"
        className="vibe-trigger lang-trigger"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={t.langTooltip}
        title={t.langTooltip}
        onClick={() => setOpen((v) => !v)}
      >
        <LangFlag lang={active.id} size={13} />
        <span className="vibe-trigger-label">{active.short}</span>
        <span className="vibe-caret" aria-hidden>
          ▾
        </span>
      </button>

      {open && (
        <div className="vibe-menu lang-menu" role="listbox" aria-label={t.langTooltip}>
          {LANG_OPTIONS.map((o) => {
            const selected = o.id === lang;
            return (
              <button
                key={o.id}
                type="button"
                role="option"
                aria-selected={selected}
                className={`vibe-option lang-option ${selected ? 'on' : ''}`}
                onClick={() => {
                  setLang(o.id);
                  setOpen(false);
                }}
              >
                <LangFlag lang={o.id} size={15} />
                <span className="vibe-opt-copy">
                  <strong>{o.label}</strong>
                </span>
                <span className="lang-opt-code">{o.short}</span>
                {selected && (
                  <span className="vibe-opt-check" aria-hidden>
                    ✓
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
