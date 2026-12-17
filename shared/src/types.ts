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

export type ReelKind = 'intro' | 'stage' | 'hunk' | 'cross' | 'context' | 'decision';
export type ReviewStage = 'pitch' | 'blueprint' | 'sabotage' | 'code';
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
  | 'timeline'
  | 'blueprint'
  | 'duel'
  | 'exploit'
  | 'filmstrip'
  | 'blast_radius';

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

export interface BlueprintNode {
  id: string;
  label: string;
  layer: 'client' | 'api' | 'logic' | 'storage' | 'shared';
  status: 'new' | 'modified' | 'existing';
  role: string;
}

export interface BlueprintEdge {
  from: string;
  to: string;
  label?: string;
}

export interface BlueprintDiagramData {
  nodes: BlueprintNode[];
  edges: BlueprintEdge[];
}

export interface DuelSideData {
  title: string;
  pros: string[];
  cons: string[];
}

export interface DuelData {
  chosen: DuelSideData;
  alternative: DuelSideData;
  verdict?: string;
}

export interface ExploitData {
  attack: string;
  target: string;
  impact: string;
  severity: 'blocker' | 'major' | 'minor';
  mitigation?: string;
}

export interface FilmstripFrame {
  step: string;
  actor: string;
  action: string;
  status: 'ok' | 'warn' | 'boom';
  detail?: string;
}

export interface BlastRadiusData {
  center: string;
  direct: { name: string; note: string }[];
  ripple: { name: string; note: string }[];
}

export interface StageSourceRef {
  file: string;
  line: number;
  side: Side;
  reason?: string;
  snippet?: InlineCommentSnippetLine[];
}

export interface ApprovedComponentRef {
  label: string;
  stage: 'blueprint' | 'sabotage';
  status: 'approved' | 'flagged';
  note?: string;
}

export interface EarlyExitInfo {
  stage: ReviewStage;
  reelId: string;
  headline: string;
  reason?: string;
  /** 'veto' = rejected high-level stage; 'leave_notes' = left mid-review to post current notes (no Approve) */
  mode?: 'veto' | 'leave_notes';
  /** blocks APPROVE verdict when exiting before full review */
  preventApprove?: boolean;
  exitedAt: string;
}

/** Slajd-czytanka (rolki intro oraz karty warstwowe Blueprint / Sabotaż). Styl decyduje o wyglądzie. */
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
  /** blueprint: interaktywna mapa warstw i zależności */
  blueprint?: BlueprintDiagramData;
  /** duel: pojedynek decyzji architektonicznych 1v1 */
  duel?: DuelData;
  /** exploit: scenariusz sabotażu / ataku / chaos monkey */
  exploit?: ExploitData;
  /** filmstrip: komiksowy pasek klatek przepływu lub UX */
  filmstrip?: { frames: FilmstripFrame[] };
  /** blast_radius: koncentryczne kręgi wpływu zmiany */
  blastRadius?: BlastRadiusData;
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
  /** warstwa / akt review: pitch (intro) → blueprint → sabotage → code */
  stage?: ReviewStage;
  /** nazwa klocka systemu, do którego nawiązuje ta karta (Blueprint → Code) */
  componentLabel?: string;
  /** ukryte kotwice w diffie dla kart wysokopoziomowych (Flip for proof + Early Exit → komentarze per-linia) */
  sourceRefs?: StageSourceRef[];
  /** nawiązanie na rolce z kodem do wcześniej zatwierdzonego/oflagowanego elementu z Blueprint/Sabotaż */
  approvedRef?: ApprovedComponentRef;
}

export interface CustomComment {
  id: string;
  file: string;
  line: number;
  side: Side;
  /** Opcjonalna linia początkowa dla komentarza wieloliniowego (startLine <= line). */
  startLine?: number;
  startSide?: Side;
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

export interface SessionAiUsage {
  costUsd: number;
  calls: number;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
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
  /** karty warstwowe (Blueprint / Sabotaż) jeszcze się generują */
  stagesPending?: boolean;
  /** reviewer zakończył review wcześniej na warstwie wysokiej (Pitch / Blueprint / Sabotaż) */
  earlyExit?: EarlyExitInfo;
  /** łączne zużycie i koszt AI dla tej sesji review */
  aiUsage?: SessionAiUsage;
  /** ⚡ Faster: proste, szybkie rolki — szybszy model, prostszy prompt, bez czytania repo */
  fast?: boolean;
  /** rośnie przy każdym resecie; spóźnione wyniki AI ze starej generacji są odrzucane */
  generation: number;
  /** licznik do unikalnych id rolek (po Skip kolejność i długość listy się zmieniają) */
  reelSeq: number;
  decisions: Record<string, Decision>;
  /** Zapisane robocze uwagi własne dla rolek, które nie mają jeszcze ostatecznej decyzji OK/Bad. */
  draftComments?: Record<string, CustomComment[]>;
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

export type GitHubReviewEvent = 'APPROVE' | 'COMMENT' | 'REQUEST_CHANGES';

export interface ReviewRecommendation {
  event: GitHubReviewEvent;
  severities: Record<Severity, number>;
  badReels: number;
  okReels: number;
  inlineCount: number;
  customCount: number;
  coveragePct: number;
}

export interface PublishInlineComment {
  path: string;
  line: number;
  side: 'LEFT' | 'RIGHT';
  /** Dla komentarzy wieloliniowych na GitHubie (start_line < line). */
  startLine?: number;
  startSide?: 'LEFT' | 'RIGHT';
  /** Opcjonalny poziom ważności (jeśli pochodzi z sugestii AI). */
  severity?: Severity;
  body: string;
  snippet?: InlineCommentSnippetLine[];
}

export interface GitHubMentionUser {
  login: string;
  name?: string;
  avatarUrl?: string;
  role?: 'author' | 'reviewer' | 'participant' | 'collaborator';
}

export interface GitHubMentionsResponse {
  repo: string;
  prNumber?: number;
  users: GitHubMentionUser[];
  fetchedAt: string;
}

export interface PrQualityCategory {
  id: 'style' | 'accuracy' | 'security' | 'reliability' | 'architecture';
  label: string;
  score: number;
  grade: 'A' | 'B' | 'C' | 'D' | 'F';
  note: string;
}

export interface PrQualityAssessment {
  overallScore: number;
  overallGrade: 'A' | 'B' | 'C' | 'D' | 'F';
  categories: PrQualityCategory[];
  risks: { level: 'high' | 'med' | 'low'; title: string; detail: string }[];
  reviewerTakeaways: string[];
}

export interface PublishPreview {
  body: string;
  inline: PublishInlineComment[];
  /** komentarze do linii spoza diffu — lądują w treści review */
  folded: { file: string; line: number; body: string }[];
  /** rekomendacja typu review (Approve / Comment / Request changes) z podziałem na severity */
  recommendation?: ReviewRecommendation;
  /** ocena jakości PR w kategoriach (styl, dokładność, bezpieczeństwo, niezawodność, architektura) + ryzyka */
  quality?: PrQualityAssessment;
  /** gotowa komenda `gh api` do uruchomienia w konsoli */
  ghCommand?: string;
}

export interface RewriteCommentRequest {
  kind: 'inline' | 'overall';
  currentBody: string;
  userPrompt?: string;
  lang?: UiLang;
  recommendedEvent?: GitHubReviewEvent;
  path?: string;
  line?: number;
  startLine?: number;
  side?: 'LEFT' | 'RIGHT';
  snippet?: InlineCommentSnippetLine[];
  inlineItems?: { path: string; line: number; body: string; severity?: Severity }[];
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

export interface WatchedPrItem extends MyPrItem {
  author: {
    login: string;
    avatarUrl?: string;
  };
  addedAt: string;
  note?: string;
  fetchError?: string;
}

export interface WatchedPrsResponse {
  totalCount: number;
  fetchedAt: string;
  prs: WatchedPrItem[];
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

export interface ChangelogEntry {
  version: string;
  date: string;
  title: Record<UiLang, string>;
  summary: Record<UiLang, string>;
  highlights: Record<UiLang, string[]>;
}

export interface ChangelogFile {
  latest: string;
  repo?: string;
  entries: ChangelogEntry[];
}

export interface AppVersionInfo {
  version: string;
  remoteVersion?: string | null;
  changelogBehindCount?: number;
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
  repoPath?: string;
  platform?: string;
  managedService?: string | null;
  localChangelog?: ChangelogEntry[];
  remoteChangelog?: ChangelogEntry[];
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

// ===== Dopamine Automations: harmonogram zadań w tle + komunikaty głosowe + cykliczne AI =====

export type AirflowJobId = 'my-prs-watch' | 'review-radar-watch';

export type AirflowVoiceMode = 'macos' | 'browser' | 'silent';

/** Zachowanie komunikatów głosowych, gdy wykryto aktywne spotkanie (Zoom, Meet, Teams, aktywny mikrofon itp.). */
export type AirflowMeetingPolicy = 'allow' | 'chime_only' | 'mute';

/** Tryb odtwarzania audio przypisany do pojedynczego zdarzenia (uwzględnia m.in. politykę spotkań). */
export type AirflowEventAudioMode = 'speak' | 'chime' | 'mute';

export interface AirflowMeetingSignal {
  source: 'manual' | 'zoom' | 'teams' | 'meet' | 'slack' | 'discord' | 'facetime' | 'webex' | 'microphone' | 'call';
  label: string;
}

export interface AirflowMeetingStatus {
  inMeeting: boolean;
  /** Czy wykrycie pochodzi z ręcznego przełącznika użytkownika */
  manual: boolean;
  /** Czy wykrycie pochodzi z automatycznego detektora systemu */
  detected: boolean;
  /** Czy na tej platformie działa automatyczna detekcja spotkań */
  supported: boolean;
  /** Lista wykrytych źródeł (np. Zoom, Mikrofon, Ręcznie) */
  signals: AirflowMeetingSignal[];
  checkedAt: string;
}

export type AirflowIntroSound =
  | 'none'
  | 'airport'
  | 'bell'
  | 'alarm'
  | 'sonar'
  | 'retro_arcade'
  | 'radio_beep'
  | 'custom';

export type AirflowJobStatus = 'idle' | 'running' | 'ok' | 'error';

export type AirflowEventSeverity = 'ok' | 'info' | 'warn' | 'bad';

export type AirflowEventKind =
  | 'pr_ready'
  | 'pr_conflicts'
  | 'pr_changes_requested'
  | 'pr_ci_failed'
  | 'pr_ci_passed'
  | 'pr_approved'
  | 'pr_comment'
  | 'pr_closed_or_merged'
  | 'review_new'
  | 'review_team_new'
  | 'review_rereview'
  | 'review_reply'
  | 'review_activity'
  | 'review_done'
  | 'ai_summary'
  | 'ai_task'
  | 'system_test';

/** Co ma robić AI w ramach podsumowania wykrytych zmian w PR-ach. */
export type AirflowAiSummaryPreset =
  | 'voice_brief'
  | 'action_plan'
  | 'risk_triage'
  | 'standup_note'
  | 'sarcastic_radio'
  | 'custom';

/** Co ma robić cykliczne zadanie AI. */
export type AirflowAiTaskPreset =
  | 'custom'
  | 'pr_digest'
  | 'review_queue'
  | 'repo_health'
  | 'standup_prep';

export interface AirflowAiSummaryConfig {
  enabled: boolean;
  provider: AiProvider;
  /** Konkretny model wybranego providera; pusty string = Default */
  model: string;
  preset: AirflowAiSummaryPreset;
  /** Własny prompt użytkownika (dodatkowa instrukcja do presetu lub pełny prompt dla `custom`) */
  customPrompt: string;
}

export interface AirflowCustomAiTaskConfig {
  id: string;
  name: string;
  enabled: boolean;
  /** Co ile sekund odpalać AI (np. 300 = 5m, 1800 = 30m, 3600 = 1h) */
  intervalSec: number;
  provider: AiProvider;
  /** Konkretny model wybranego providera; pusty string = Default */
  model: string;
  preset: AirflowAiTaskPreset;
  /** Własne polecenie / prompt dla AI */
  prompt: string;
  /** Opcjonalny katalog roboczy (np. lokalne repo), w którym odpalane jest AI */
  cwd?: string;
  /** Czy AI może czytać pliki w katalogu roboczym (Read/Grep/Glob); po pracy proces zawsze się zamyka */
  repoAccess: boolean;
  /** Czy przeczytać podsumowanie głosem po zakończeniu pracy AI */
  speakResult: boolean;
  /** Limit czasu pojedynczego uruchomienia w sekundach (domyślnie 120s) */
  timeoutSec: number;
}

export interface AirflowCustomAiTaskState extends AirflowCustomAiTaskConfig {
  status: AirflowJobStatus;
  runsCount: number;
  lastRunAt?: string;
  nextRunAt?: string;
  lastDurationMs?: number;
  lastOutput?: string;
  lastSpoken?: string;
  lastError?: string;
  lastCostUsd?: number;
}

export interface AirflowCustomAiTaskInput {
  name: string;
  enabled?: boolean;
  intervalSec?: number;
  provider?: AiProvider;
  model?: string;
  preset?: AirflowAiTaskPreset;
  prompt?: string;
  cwd?: string;
  repoAccess?: boolean;
  speakResult?: boolean;
  timeoutSec?: number;
}

export interface AirflowJobConfig {
  id: AirflowJobId;
  enabled: boolean;
  /** Co ile sekund uruchamiać zadanie (domyślnie np. 120s) */
  intervalSec: number;
  /** Czy ten konkretny job ma przetwarzać wykryte zdarzenia przez AI (podsumowanie / treść komunikatu) */
  useAi: boolean;
  /** Czy ten konkretny job ma ogłaszać nowe zdarzenia komunikatem głosowym */
  voiceEnabled: boolean;
  /** Opcjonalny dodatkowy prompt AI specyficzny dla tego konkretnego taska */
  aiPrompt?: string;
}

export interface AirflowJobState extends AirflowJobConfig {
  status: AirflowJobStatus;
  hasBaseline: boolean;
  trackedCount: number;
  runsCount: number;
  lastRunAt?: string;
  nextRunAt?: string;
  lastDurationMs?: number;
  lastError?: string;
}

export interface AirflowEvent {
  id: string;
  jobId: AirflowJobId | string;
  kind: AirflowEventKind;
  severity: AirflowEventSeverity;
  repo: string;
  prNumber?: number;
  prTitle?: string;
  prUrl?: string;
  /** Krótki tytuł wyświetlany w panelu i toaście */
  title: string;
  /** Naturalne zdanie do przeczytania głosem */
  spokenText: string;
  /** Opcjonalna dłuższa treść (np. podsumowanie lub raport wygenerowany przez AI) */
  detail?: string;
  /** Informacja o silniku/modelu AI, jeśli zdarzenie wygenerowało AI */
  aiProvider?: AiProvider;
  aiModel?: string;
  /** Czy automatycznie odczytać zdarzenie głosem (domyślnie true; false = cichy wpis w feedzie) */
  autoSpeak?: boolean;
  /** Faktyczny tryb audio wyznaczony w momencie zdarzenia (np. 'chime' lub 'mute' podczas spotkania) */
  audioMode?: AirflowEventAudioMode;
  createdAt: string;
}

export interface AirflowVoiceOption {
  name: string;
  locale: string;
  sample?: string;
}

export interface AirflowConfig {
  enabled: boolean;
  voiceMode: AirflowVoiceMode;
  lang: UiLang;
  /** Konkretny głos systemowy / przeglądarkowy; brak lub pusty = automatyczny dla wybranego języka */
  voice?: string;
  /** Dźwięk rozpoczynający każdy komunikat głosowy */
  introSound: AirflowIntroSound;
  /** Nazwa wgranego pliku audio dla introSound === 'custom' */
  customIntroSoundName?: string;
  /** Znacznik czasu wgrania własnego dźwięku (cache-busting dla przeglądarki) */
  customIntroSoundUpdatedAt?: string;
  /** Co robić z komunikatami głosowymi podczas wykrytego spotkania (Zoom, Meet, Teams, aktywny mikrofon) */
  meetingPolicy: AirflowMeetingPolicy;
  /** Ręczny przełącznik „W spotkaniu” (wymusza politykę spotkań niezależnie od detektora) */
  meetingManualActive: boolean;
  selectedTeams: string[];
  jobs: Record<AirflowJobId, AirflowJobConfig>;
  aiSummary: AirflowAiSummaryConfig;
  prStatusOptions: AirflowPrStatusOptions;
  customAiTasks: AirflowCustomAiTaskConfig[];
}

export interface AirflowSpeechState {
  id: string;
  text: string;
  phase: 'intro' | 'speaking';
  source: 'macos' | 'browser' | 'message';
  startedAt: string;
}

export interface AirflowSnapshot {
  config: AirflowConfig;
  platform: string;
  macosSpeechAvailable: boolean;
  systemVoices: AirflowVoiceOption[];
  meetingStatus: AirflowMeetingStatus;
  jobs: AirflowJobState[];
  customAiTasks: AirflowCustomAiTaskState[];
  events: AirflowEvent[];
}

export interface AirflowPatchRequest {
  enabled?: boolean;
  voiceMode?: AirflowVoiceMode;
  lang?: UiLang;
  voice?: string;
  introSound?: AirflowIntroSound;
  meetingPolicy?: AirflowMeetingPolicy;
  meetingManualActive?: boolean;
  selectedTeams?: string[];
  jobs?: Partial<Record<AirflowJobId, Partial<Pick<AirflowJobConfig, 'enabled' | 'intervalSec' | 'useAi' | 'voiceEnabled' | 'aiPrompt'>>>>;
  aiSummary?: Partial<AirflowAiSummaryConfig>;
  prStatusOptions?: Partial<AirflowPrStatusOptions>;
}

export type AirflowPrStatusFocus = 'auto' | 'action_needed' | 'discussion' | 'ci_and_risks' | 'quick_tldr';

export interface AirflowPrStatusOptions {
  focus: AirflowPrStatusFocus;
  includeComments: boolean;
  includeChecks: boolean;
  includeCommits: boolean;
  speakResult: boolean;
  customPrompt: string;
}

export interface AirflowPrStatusRequest {
  prUrl: string;
  options?: Partial<AirflowPrStatusOptions>;
}

export interface AirflowPrStatusSummaryMeta {
  repo: string;
  number: number;
  title: string;
  url: string;
  author: string;
  viewerRole: 'author' | 'reviewer' | 'observer';
  state: 'OPEN' | 'MERGED' | 'CLOSED';
  isDraft: boolean;
  mergeable: string;
  reviewDecision: string;
  unresolvedThreads: number;
  failedChecks: string[];
  pendingChecks: number;
}

export interface AirflowPrStatusResponse {
  event: AirflowEvent;
  pr: AirflowPrStatusSummaryMeta;
  actionRequired: boolean;
  durationMs: number;
  fetchedAt: string;
}

export type AirflowBriefingScope = 'all' | 'my_prs' | 'to_review';

export interface AirflowBriefingRequest {
  scope?: AirflowBriefingScope;
  extraPrompt?: string;
}

export interface AirflowBriefingStats {
  myOpenPrs: number;
  myReadyToMerge: number;
  myBlockers: number;
  myDrafts: number;
  reviewTotal: number;
  reviewUrgent: number;
  reviewReReviews: number;
  reviewReplies: number;
}

export interface AirflowBriefingResponse {
  event: AirflowEvent;
  stats: AirflowBriefingStats;
  durationMs: number;
  fetchedAt: string;
}

/** ===== AI Terminals (Live PTY Sessions for Claude, Antigravity & Shell) ===== */

export type AiTerminalProvider = 'agy' | 'claude' | 'shell';

export type AiTerminalStatus = 'running' | 'idle' | 'exited';

export interface DiscoveredRepo {
  name: string;
  path: string;
  slug?: string;
}

export interface AiTerminalSession {
  id: string;
  title: string;
  /** Live nazwa sesji wykryta z CLI (np. `/rename` lub tytuł okna OSC 0/2 z Claude Code / Antigravity). */
  sessionName?: string;
  provider: AiTerminalProvider;
  cwd: string;
  command: string;
  model?: string;
  prRef?: string;
  prUrl?: string;
  tmuxSession?: string;
  status: AiTerminalStatus;
  exitCode?: number | null;
  pid?: number;
  cols: number;
  rows: number;
  createdAt: string;
  lastActivityAt: string;
  /** Czas zakończenia procesu (jeśli `status === 'exited'`) — zatrzymuje licznik czasu pracy. */
  endedAt?: string;
  /** Koszt sesji AI w USD (dla providerów `claude` i `agy`). */
  costUsd?: number;
  /** 'exact' gdy odczytane bezpośrednio z CLI, 'estimated' gdy oszacowane z tokenów I/O. */
  costSource?: 'exact' | 'estimated';
  /** Wykryta lub szacunkowa liczba przetworzonych tokenów w sesji AI. */
  tokensTotal?: number;
  /** Aktualne zużycie okna kontekstowego (tokeny aktywne w bieżącej konwersacji; spada po `/compact`). */
  contextUsed?: number;
  /** Maksymalny rozmiar okna kontekstowego modelu (np. 200_000 lub 1_000_000). */
  contextLimit?: number;
  /** Procent zajętości okna kontekstowego (0–100). */
  contextPercent?: number;
  /** 'exact' gdy odczytane z CLI / logów sesji, 'estimated' gdy oszacowane z I/O. */
  contextSource?: 'exact' | 'estimated';
  /** Liczba wykrytych operacji `/compact` (lub auto-compact) w tej sesji. */
  compactedCount?: number;
  /** ID historycznej sesji CLI, z której wznowiono ten terminal (`--resume`). */
  resumedFromId?: string;
  /** Czy terminal AI (`claude` / `agy`) oczekuje na odpowiedź lub potwierdzenie użytkownika. */
  awaitingInput?: boolean;
  /** Rodzaj oczekiwanej interakcji (`permission` = pytanie o zgodę, `prompt` = gotowy na kolejną wiadomość). */
  awaitingKind?: 'prompt' | 'permission';
}

export interface HistoricalAiSession {
  id: string;
  provider: 'claude' | 'agy';
  title: string;
  cwd: string;
  repoName: string;
  updatedAt: string;
  model?: string;
  contextUsed?: number;
  contextLimit?: number;
  messageCount?: number;
}

export interface HistoricalAiSessionsResponse {
  sessions: HistoricalAiSession[];
  fetchedAt: string;
}

export interface CreateAiTerminalRequest {
  provider: AiTerminalProvider;
  cwd?: string;
  title?: string;
  model?: string;
  prompt?: string;
  continueLast?: boolean;
  /** ID konkretnej historycznej sesji do wznowienia (`claude --resume <id>` / `agy --resume <id>`). */
  resumeSessionId?: string;
  /** Opcjonalna pełna komenda shellowa (np. z PR Fix Modal: `gh pr checkout 204 && agy -i '...'`). */
  command?: string;
  prRef?: string;
  prUrl?: string;
  cols?: number;
  rows?: number;
  useTmux?: boolean;
  /** Aktualny motyw UI (`dark` | `light`) do ustawienia `COLORFGBG` przy starcie PTY. */
  theme?: 'dark' | 'light';
}

export interface AiTerminalsSnapshot {
  sessions: AiTerminalSession[];
  tmuxAvailable: boolean;
  ptyAvailable: boolean;
  discoveredRepos: DiscoveredRepo[];
  defaultCwd: string;
}

/** Szczegółowy podgląd PR do dynamicznego okna podglądu w aplikacji (zasilany z `gh api graphql` + `gh pr diff`). */
export interface PrDetailComment {
  id: string;
  author: string;
  avatarUrl?: string;
  body: string;
  createdAt: string;
  url?: string;
}

export interface PrDetailReviewThread {
  id: string;
  path: string;
  line: number | null;
  startLine?: number | null;
  diffSide: 'LEFT' | 'RIGHT';
  isResolved: boolean;
  isOutdated: boolean;
  diffHunk?: string;
  comments: PrDetailComment[];
}

export interface PrDetailCheck {
  name: string;
  status: 'passed' | 'failed' | 'running' | 'skipped';
  conclusion?: string;
  url?: string;
}

export interface PrDetailDiffLine {
  kind: 'add' | 'del' | 'ctx';
  oldLine: number | null;
  newLine: number | null;
  text: string;
}

export interface PrDetailDiffHunk {
  header: string;
  lines: PrDetailDiffLine[];
}

export interface PrDetailFile {
  path: string;
  oldPath?: string;
  additions: number;
  deletions: number;
  changeType: 'ADDED' | 'MODIFIED' | 'DELETED' | 'RENAMED' | 'COPIED' | 'CHANGED';
  binary?: boolean;
  truncated?: boolean;
  hunks?: PrDetailDiffHunk[];
}

export interface PrDetailCommit {
  oid: string;
  shortOid: string;
  messageHeadline: string;
  author: string;
  committedDate: string;
  url?: string;
}

export interface PrDetailPreview {
  url: string;
  owner: string;
  repo: string;
  repoName: string;
  number: number;
  title: string;
  body: string;
  state: 'OPEN' | 'MERGED' | 'CLOSED';
  isDraft: boolean;
  author: string;
  authorAvatarUrl?: string;
  createdAt: string;
  updatedAt: string;
  mergedAt?: string;
  headRef: string;
  baseRef: string;
  mergeable: 'MERGEABLE' | 'CONFLICTING' | 'UNKNOWN';
  mergeStateStatus?: string;
  reviewDecision?: PrReviewDecision;
  additions: number;
  deletions: number;
  changedFiles: number;
  labels: MyPrLabel[];
  reviewers: MyPrReviewer[];
  checksState: PrChecksState;
  checks: PrDetailCheck[];
  comments: PrDetailComment[];
  reviewThreads: PrDetailReviewThread[];
  files: PrDetailFile[];
  commits: PrDetailCommit[];
  fetchedAt: string;
}

/** ===== GitHub CLI (gh) Diagnostics ===== */

export interface GitHubCliStatus {
  installed: boolean;
  version?: string;
  authenticated: boolean;
  login?: string;
  host?: string;
  scopes?: string[];
  platform: string;
  rawStatus?: string;
  error?: string;
  checkedAt: string;
}

/** ===== Jira CLI (acli) Read-Only Integration ===== */

export type JiraStatusCategory = 'todo' | 'in_progress' | 'done' | 'unknown';

export type JiraIssueScope = 'open' | 'space_all' | 'assigned' | 'reported' | 'recent' | 'epics' | 'backlog' | 'custom';

export interface JiraCliStatus {
  installed: boolean;
  version?: string;
  authenticated: boolean;
  site?: string;
  siteUrl?: string;
  email?: string;
  authType?: string;
  platform: string;
  rawStatus?: string;
  error?: string;
  checkedAt: string;
}

export interface JiraUser {
  displayName: string;
  email?: string;
  avatarUrl?: string;
}

export interface JiraIssueItem {
  key: string;
  summary: string;
  status: string;
  statusCategory: JiraStatusCategory;
  priority: string;
  issueType: string;
  projectKey: string;
  projectName?: string;
  assignee?: JiraUser | null;
  reporter?: JiraUser | null;
  labels: string[];
  parentKey?: string;
  parentSummary?: string;
  createdAt?: string;
  updatedAt?: string;
  url: string;
}

export interface JiraIssuesCounts {
  total: number;
  todo: number;
  inProgress: number;
  done: number;
  highPriority: number;
}

export interface JiraIssuesResponse {
  scope: JiraIssueScope;
  jql: string;
  site?: string;
  siteUrl?: string;
  items: JiraIssueItem[];
  counts: JiraIssuesCounts;
  projects: string[];
  statuses: string[];
  fetchedAt: string;
}

export interface JiraProjectItem {
  id?: string;
  key: string;
  name: string;
  projectTypeKey?: string;
  avatarUrl?: string;
  url: string;
}

export interface JiraProjectsResponse {
  site?: string;
  siteUrl?: string;
  projects: JiraProjectItem[];
  fetchedAt: string;
}

export interface JiraBoardItem {
  id: number;
  name: string;
  type: 'scrum' | 'kanban' | 'simple' | string;
  projectKey?: string;
  projectName?: string;
  url: string;
}

export interface JiraBoardsResponse {
  site?: string;
  siteUrl?: string;
  boards: JiraBoardItem[];
  fetchedAt: string;
}

export interface JiraSprintItem {
  id: number;
  name: string;
  state: 'active' | 'future' | 'closed' | string;
  startDate?: string;
  endDate?: string;
  goal?: string;
}

export interface JiraBoardItemsResponse {
  board: JiraBoardItem;
  sprints: JiraSprintItem[];
  selectedSprintId?: number;
  source: 'sprint' | 'project_jql';
  jql?: string;
  items: JiraIssueItem[];
  counts: JiraIssuesCounts;
  statuses: string[];
  fetchedAt: string;
}

export interface JiraIssueComment {
  id?: string;
  author: string;
  avatarUrl?: string;
  body: string;
  createdAt?: string;
}

export interface JiraIssueDetail extends JiraIssueItem {
  description: string;
  comments: JiraIssueComment[];
  fetchedAt: string;
}

export { GRID, defaultLayout } from './layout';
export { compareSemver, parseChangelogFile, entriesFromCurrentVersion, newerEntriesThan } from './changelog';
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
