// Kontrakt FE <-> BE. Bez zależności runtime, żeby web mógł go importować bez zod.

/** Identyfikator linii diffu: "<plik>:<L|R>:<numer>" (L = stara wersja, R = nowa). */
export type LineId = string;

export type Side = 'L' | 'R';

export interface DiffLine {
  id: LineId;
  side: Side;
  /** numer w pliku po danej stronie */
  no: number;
  kind: 'add' | 'del' | 'ctx';
  text: string;
}

export interface Hunk {
  id: string;
  file: string;
  oldFile?: string;
  header: string;
  lines: DiffLine[];
}

export interface FileDiff {
  file: string;
  oldFile?: string;
  status: 'added' | 'deleted' | 'modified' | 'renamed';
  binary: boolean;
  isTest: boolean;
  hunks: Hunk[];
}

export type ReelKind = 'intro' | 'hunk' | 'cross' | 'context' | 'decision';
export type Severity = 'info' | 'minor' | 'major' | 'blocker';

export interface Segment {
  file: string;
  side: Side;
  startLine: number;
  endLine: number;
  /** true = zmieniony w PR, false = istniejący kod pokazany dla kontekstu */
  changed: boolean;
  lines: { no: number; kind: 'add' | 'del' | 'ctx'; text: string }[];
  /** krótka etykieta, np. "wywołujący: checkout.ts" */
  label?: string;
}

export interface Suggestion {
  id: string;
  title: string;
  detail: string;
  severity: Severity;
  anchor?: { file: string; line: number; side: Side };
}

export type BlockType = 'intro' | 'code' | 'note' | 'suggestions';
/** Rodzaje połączeń: każdy ma własny kolor, styl linii i grot. */
export type LinkKind = 'calls' | 'data' | 'depends' | 'conflict' | 'relates' | 'tests';

export interface LayoutBlock {
  id: string;
  type: BlockType;
  /** indeks segmentu w Reel.segments (bloki code) */
  seg?: number;
  /** treść notatki (bloki note) */
  title?: string;
  body?: string;
  tone?: 'info' | 'warn' | 'question';
  /** pozycja na siatce 12x8 (od 1) */
  col: number;
  row: number;
  w: number;
  h: number;
}

export interface LinkEndpoint {
  block: string;
  /** numer linii w bloku code — strzałka wychodzi z/do tej linii */
  line?: number;
  side?: Side;
}

export interface LayoutLink {
  from: LinkEndpoint;
  to: LinkEndpoint;
  kind: LinkKind;
  label?: string;
}

export interface ReelLayout {
  blocks: LayoutBlock[];
  links: LayoutLink[];
}

export type StoryStyle =
  | 'glance'
  | 'statement'
  | 'quote'
  | 'list'
  | 'stat'
  | 'compare'
  | 'flow'
  | 'question'
  | 'risks'
  | 'scope'
  | 'timeline';

export type AiStoryStyle = Exclude<StoryStyle, 'glance'>;

/** 10 wariantów rolki z kodem: każdy ma inny układ, akcent kolorystyczny i dedykowany komponent pomocniczy. */
export type ReelStyle =
  | 'spotlight'
  | 'bug_hunt'
  | 'before_after'
  | 'flow_trace'
  | 'contract_check'
  | 'blast_radius'
  | 'edge_cases'
  | 'security_guard'
  | 'perf_cost'
  | 'tradeoff';

export interface ReelWidget {
  /** bug_hunt: poziom ryzyka i kiedy wybucha */
  risk?: 'low' | 'med' | 'high' | 'critical';
  trigger?: string;
  /** before_after: kontrast zachowania przed vs po */
  before?: string;
  after?: string;
  /** flow_trace: 2–5 kroków przepływu danych / wywołań */
  steps?: { emoji?: string; label: string }[];
  /** contract_check: wejścia, wyjścia, niezmienniki, breaking changes */
  contract?: { kind: 'in' | 'out' | 'invariant' | 'breaking'; text: string }[];
  /** blast_radius: na jakie miejsca / moduły wpływa ta zmiana */
  impacts?: { target: string; note: string; level?: 'low' | 'med' | 'high' }[];
  /** edge_cases: macierz przypadków brzegowych */
  cases?: { scenario: string; status: 'ok' | 'warn' | 'missing'; note?: string }[];
  /** security_guard: lista kontrolna bezpieczeństwa / granic zaufania */
  checks?: { label: string; status: 'pass' | 'check' | 'risk'; note?: string }[];
  /** perf_cost: 1–3 metryki wydajności / zasobów / złożoności */
  metrics?: { value: string; label: string }[];
  /** tradeoff: plusy, minusy i opcjonalna alternatywa */
  pros?: string[];
  cons?: string[];
  alternative?: string;
}

/** Slajd-czytanka (rolki intro): porcja kontekstu z opisu PR, bez oceniania. Styl decyduje o wyglądzie. */
export interface StorySlide {
  style?: StoryStyle;
  emoji: string;
  headline: string;
  body: string;
  /** list: 2–5 krótkich punktów */
  points?: string[];
  /** stat: 1–3 duże liczby z opisu */
  stats?: { value: string; label: string }[];
  /** compare: stan przed i po */
  before?: string;
  after?: string;
  /** flow: 2–6 kroków diagramu (emoji jako rysunek) */
  steps?: { emoji?: string; label: string }[];
  /** risks: 2–4 ostrzeżenia / flagi wdrożenia z opisu PR */
  risks?: { level: 'high' | 'med' | 'low'; label: string; detail?: string }[];
  /** scope: co wchodzi w PR vs co jest celowo poza zakresem */
  inScope?: string[];
  outOfScope?: string[];
  /** timeline: 2–4 kroki wdrożenia / migracji / planu testów */
  milestones?: { tag: string; label: string; detail?: string }[];
  /** 1–3 słowa z treści do wyróżnienia */
  highlight?: string;
  /** krótkie chipy z faktami (np. statystyki zmian) */
  facts?: string[];
}

/** Krótkie, ustrukturyzowane wprowadzenie dla reviewera (każde pole to 1 zdanie). */
export interface ReelIntro {
  what: string;
  why?: string;
  watch?: string;
}

export interface Reel {
  id: string;
  round: number;
  kind: ReelKind;
  /** Wybrany przez AI styl wizualny i układ rolki (1 z 10 w katalogu). */
  style?: ReelStyle;
  /** Dane dla dedykowanego komponentu wybranego stylu (opcjonalne). */
  widget?: ReelWidget;
  title: string;
  intro: ReelIntro;
  segments: Segment[];
  suggestions: Suggestion[];
  /** zmienione linie PR, które ta rolka „oddaje” do review */
  coversLineIds: LineId[];
  /** true dla kart wygenerowanych deterministycznie, gdy AI czegoś nie pokryło */
  fallback?: boolean;
  /** rolka intro jako slajd do przeczytania (zamiast kodu i oceniania) */
  story?: StorySlide;
  /** układ komponentów na ekranie (deterministycznie złożony lub legacy od AI); brak = domyślny */
  layout?: ReelLayout;
  /** placeholder po Skip / Explain better / Explain more: AI przygotowuje nowe karty w tym miejscu */
  pending?: boolean;
  /** true, gdy dla tego slajdu intro kliknięto już „Explain better” */
  expanded?: boolean;
  /** opcjonalne ID slajdu intro, który wywołał to pogłębienie */
  parentIntroId?: string;
}

export interface CustomComment {
  id: string;
  file: string;
  line: number;
  side: Side;
  body: string;
}

export interface Decision {
  reelId: string;
  verdict: 'ok' | 'bad';
  chosenSuggestionIds: string[];
  customComments: CustomComment[];
  decidedAt: string;
}

export interface PrMap {
  summary: string;
  modules: { name: string; files: string[]; role: string }[];
  designDecisions: string[];
  dependencies: { from: string; to: string; note: string }[];
}

export interface PrInfo {
  owner: string;
  repo: string;
  number: number;
  title: string;
  body: string;
  baseRef: string;
  headSha: string;
  url: string;
}

export interface Coverage {
  totalLines: number;
  coveredLines: number;
  reviewedLines: number;
  /** 0..1, ile zmienionych linii jest na jakiejś rolce */
  generated: number;
  /** 0..1, ile zmienionych linii ma decyzję */
  reviewed: number;
}

export type SessionStatus = 'preparing' | 'ready' | 'error';

export type AiProvider = 'claude' | 'agy';
export type UiLang = 'en' | 'pl' | 'es';
export type ReviewTone = 'corporate' | 'sarcastic';

export interface AiModelOption {
  id: string;
  label: string;
  emoji?: string;
  group?: string;
}

export interface AiProviderInfo {
  id: AiProvider;
  label: string;
  emoji: string;
  available: boolean;
  models: AiModelOption[];
}

export interface ProvidersResponse {
  fakeMode: boolean;
  defaultProvider: AiProvider;
  providers: AiProviderInfo[];
}

export interface SessionOptions {
  skipTests: boolean;
  /** rolki wprowadzające (3–9) z samego opisu PR, pokazane zanim przyjdą rolki z kodem */
  intro?: boolean;
  provider?: AiProvider;
  model?: string;
  lang?: UiLang;
  tone?: ReviewTone;
}

export interface IntroFeedbackItem {
  reelId: string;
  headline: string;
  /** clear = kliknięto Got it (nie był skomplikowany); complicated = kliknięto Explain better */
  status: 'clear' | 'complicated';
  decidedAt: string;
}

export interface Session {
  id: string;
  pr: PrInfo;
  options: SessionOptions;
  status: SessionStatus;
  statusDetail?: string;
  prMap?: PrMap;
  currentRound: number;
  /** runda N+1 można odblokować, gdy wszystkie linie rundy 1 są zrecenzowane */
  canUnlockNext: boolean;
  generatingRound: number | null;
  reels: Reel[];
  /** tytuły pominiętych rolek — AI ma nie powtarzać tego ujęcia */
  skipped: { title: string; unsure?: boolean }[];
  /** pamięć z intro: które obszary były jasne (clear), a które skomplikowane (complicated) */
  introFeedback?: IntroFeedbackItem[];
  /** slajdy intro z AI jeszcze się generują (pierwsza paczka) */
  introPending?: boolean;
  /** trwa dogenerowywanie slajdów (Explain better / Explain more) */
  introExpanding?: boolean;
  /** rozsądny limit łącznej liczby slajdów intro w sesji */
  introMaxSlides?: number;
  /** opis PR „zaliczony": wszystkie slajdy intro przeczytane (Got it) */
  introDone?: boolean;
  /** ⚡ Faster: proste, szybkie rolki — szybszy model, prostszy prompt, bez czytania repo */
  fast?: boolean;
  /** rośnie przy każdym resecie; spóźnione wyniki AI ze starej generacji są odrzucane */
  generation: number;
  /** licznik do unikalnych id rolek (po Skip kolejność i długość listy się zmieniają) */
  reelSeq: number;
  decisions: Record<string, Decision>;
  coverage: Coverage;
  createdAt: string;
}

export interface SessionSummary {
  id: string;
  title: string;
  url: string;
  currentRound: number;
  reviewed: number;
  createdAt: string;
}

export interface InlineCommentSnippetLine {
  no: number;
  kind: 'add' | 'del' | 'ctx';
  text: string;
}

export interface PublishInlineComment {
  path: string;
  line: number;
  side: 'LEFT' | 'RIGHT';
  body: string;
  snippet?: InlineCommentSnippetLine[];
}

export interface PublishPreview {
  body: string;
  inline: PublishInlineComment[];
  /** komentarze do linii spoza diffu — lądują w treści review */
  folded: { file: string; line: number; body: string }[];
  /** gotowa komenda `gh api` do uruchomienia w konsoli */
  ghCommand?: string;
}

export type MyPrStateFilter = 'open' | 'merged' | 'closed' | 'all';

export type PrChecksState = 'SUCCESS' | 'FAILURE' | 'PENDING' | 'NONE';

export type PrReviewDecision = 'APPROVED' | 'CHANGES_REQUESTED' | 'REVIEW_REQUIRED' | 'NONE';

export type PrMergeStatus = 'MERGEABLE' | 'CONFLICTING' | 'UNKNOWN';

export type PrBoardStatus =
  | 'ready_to_merge'
  | 'changes_requested'
  | 'conflicts'
  | 'ci_failing'
  | 'ci_running'
  | 'awaiting_review'
  | 'draft'
  | 'merged'
  | 'closed';

export interface MyPrCheckSummary {
  state: PrChecksState;
  passed: number;
  failed: number;
  pending: number;
  skipped?: number;
  total: number;
}

export interface MyPrReviewer {
  login: string;
  avatarUrl?: string;
  state: 'APPROVED' | 'CHANGES_REQUESTED' | 'COMMENTED' | 'PENDING';
  isTeam?: boolean;
}

export interface MyPrLabel {
  name: string;
  color: string;
}

export interface MyPrItem {
  id: string;
  number: number;
  title: string;
  url: string;
  repo: string;
  owner: string;
  repoName: string;
  isPrivate: boolean;
  state: 'OPEN' | 'MERGED' | 'CLOSED';
  isDraft: boolean;
  boardStatus: PrBoardStatus;
  reviewDecision: PrReviewDecision;
  mergeable: PrMergeStatus;
  mergeStateStatus: string;
  checks: MyPrCheckSummary;
  reviewers: MyPrReviewer[];
  labels: MyPrLabel[];
  unresolvedThreads: number;
  totalComments: number;
  additions: number;
  deletions: number;
  changedFiles: number;
  headRefName: string;
  baseRefName: string;
  createdAt: string;
  updatedAt: string;
  mergedAt?: string;
}

export interface MyPrsResponse {
  viewer: {
    login: string;
    name?: string;
    avatarUrl?: string;
  };
  state: MyPrStateFilter;
  totalCount: number;
  fetchedAt: string;
  prs: MyPrItem[];
}

export type ReviewRadarStatus =
  | 're_review_needed'
  | 'review_requested'
  | 'reply_needed'
  | 'team_review'
  | 'waiting_author'
  | 'done'
  | 'draft'
  | 'merged'
  | 'closed';

export type ReviewReasonKind =
  | 're_requested'
  | 'new_commits'
  | 'author_replied'
  | 'direct_request'
  | 'team_request'
  | 'waiting_changes'
  | 'ci_failing'
  | 'draft'
  | 'approved_by_you'
  | 'already_approved'
  | 'merged'
  | 'closed';

export interface ReviewPrReason {
  kind: ReviewReasonKind;
  count?: number;
  teamName?: string;
}

export type MyReviewState = 'NONE' | 'APPROVED' | 'CHANGES_REQUESTED' | 'COMMENTED' | 'DISMISSED';

export interface GitHubTeamInfo {
  /** Pełny identyfikator org/slug używany w team-review-requested */
  combinedSlug: string;
  org: string;
  slug: string;
  name: string;
}

export interface ReviewPrItem extends MyPrItem {
  author: {
    login: string;
    avatarUrl?: string;
  };
  headSha: string;
  radarStatus: ReviewRadarStatus;
  radarReason: ReviewPrReason;
  needsMyAttention: boolean;
  isDirectlyRequested: boolean;
  requestedTeams: string[];
  matchedTeams: string[];
  myLastReviewState: MyReviewState;
  myLastReviewAt?: string;
  commitsSinceMyReview: number;
  myUnresolvedThreads: number;
  threadsAwaitingMyReply: number;
}

export interface ReviewPrsResponse {
  viewer: {
    login: string;
    name?: string;
    avatarUrl?: string;
  };
  state: MyPrStateFilter;
  selectedTeams: string[];
  myTeams: GitHubTeamInfo[];
  teamsError?: string;
  totalCount: number;
  attentionCount: number;
  fetchedAt: string;
  prs: ReviewPrItem[];
}

export type TerminalApp = 'terminal' | 'iterm';

export interface LocalEnvInfo {
  platform: string;
  terminals: { id: TerminalApp; label: string }[];
  defaultTerminal: TerminalApp;
  repos: Record<string, string>;
}

export interface LaunchTerminalRequest {
  cwd?: string;
  command: string;
  terminal?: TerminalApp;
}

export interface LaunchTerminalResponse {
  ok: true;
  terminal: TerminalApp;
  cwd: string;
}

export interface AppVersionInfo {
  version: string;
  branch: string | null;
  currentSha: string | null;
  currentShortSha: string | null;
  currentDate: string | null;
  currentSubject: string | null;
  upstream: string | null;
  remoteSha: string | null;
  remoteShortSha: string | null;
  remoteDate: string | null;
  remoteSubject: string | null;
  commitsBehind: number;
  commitsAhead: number;
  dirty: boolean;
  updateAvailable: boolean;
  canUpdate: boolean;
  blockedReason?: 'dirty' | 'diverged' | 'no-upstream' | 'demo';
  repoUrl?: string;
  managedService?: string | null;
  checkedAt: string;
  checkError?: string;
}

export type UpdatePhase = 'idle' | 'pulling' | 'installing' | 'building' | 'restarting' | 'done' | 'error';

export interface AppUpdateStatus {
  state: UpdatePhase;
  startedAt?: string;
  finishedAt?: string;
  fromSha?: string;
  toSha?: string;
  restarted?: boolean;
  error?: string;
}

export { GRID, defaultLayout } from './layout';
export {
  AI_STORY_STYLES,
  REEL_STYLES,
  STORY_SLIDE_CATALOG,
  REEL_STYLE_CATALOG,
  STORY_SLIDE_BY_ID,
  REEL_STYLE_BY_ID,
  formatStoryCatalogForAi,
  formatReelCatalogForAi,
  type StorySlideSpec,
  type ReelStyleSpec,
} from './catalog';
