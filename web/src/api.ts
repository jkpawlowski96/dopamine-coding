import type {
  AiProvider,
  AiTerminalSession,
  AiTerminalsSnapshot,
  AirflowBriefingRequest,
  AirflowBriefingResponse,
  AirflowCustomAiTaskInput,
  AirflowEvent,
  AirflowJobId,
  AirflowPatchRequest,
  AirflowPrStatusRequest,
  AirflowPrStatusResponse,
  AirflowSnapshot,
  AirflowSpeechState,
  AppUpdateStatus,
  AppVersionInfo,
  BookmarkPriority,
  CreateBookmarkRequest,
  CustomComment,
  CreateAiTerminalRequest,
  GitHubCliStatus,
  GitHubMentionsResponse,
  GitHubReviewEvent,
  HistoricalAiSessionsResponse,
  JiraBoardItemsResponse,
  JiraBoardsResponse,
  JiraCliStatus,
  JiraIssueDetail,
  JiraIssueScope,
  JiraIssuesResponse,
  JiraProjectsResponse,
  LaunchTerminalRequest,
  LaunchTerminalResponse,
  LocalEnvInfo,
  MyPrStateFilter,
  MyPrsResponse,
  PrDetailPreview,
  ProvidersResponse,
  PublishPreview,
  ReviewBookmark,
  ReviewPrsResponse,
  ReviewTone,
  RewriteCommentRequest,
  Session,
  SessionBookmarksResponse,
  SessionSummary,
  TerminalApp,
  UiLang,
  WatchedPrsResponse,
} from '@dr/shared';
import {
  DEMO_PR_URL,
  demoApi,
  getDemoCustomIntroSoundUrl,
  setDemoSessionLang,
  subscribeDemo,
  subscribeDemoAirflow,
  subscribeDemoTerminals,
} from './demoApi';

export const IS_DEMO = import.meta.env.VITE_DEMO === '1';
export { DEMO_PR_URL };

export function setDemoLang(id: string, lang: UiLang): void {
  if (IS_DEMO) setDemoSessionLang(id, lang);
}

async function req<T>(method: string, url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method,
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) {
    let msg = res.statusText;
    try {
      msg = (await res.json()).error ?? msg;
    } catch {
      /* brak JSON */
    }
    throw new Error(msg);
  }
  return res.json() as Promise<T>;
}

const httpApi = {
  health: () => req<{ ok: boolean; engine: 'fake' | 'claude-cli' | 'agy-cli' }>('GET', '/api/health'),
  providers: () => req<ProvidersResponse>('GET', '/api/providers'),
  version: (refresh = false) => req<AppVersionInfo>('GET', `/api/version${refresh ? '?refresh=1' : ''}`),
  updateStatus: () => req<AppUpdateStatus>('GET', '/api/update/status'),
  startUpdate: () => req<AppUpdateStatus>('POST', '/api/update'),
  airflow: () => req<AirflowSnapshot>('GET', '/api/airflow'),
  airflowPatch: (patch: AirflowPatchRequest) => req<AirflowSnapshot>('PATCH', '/api/airflow', patch),
  airflowRunJob: (jobId: AirflowJobId) => req<AirflowSnapshot>('POST', `/api/airflow/jobs/${encodeURIComponent(jobId)}/run`),
  airflowTestAiSummary: () => req<AirflowEvent>('POST', '/api/airflow/ai-summary/test', {}),
  airflowRunBriefing: (payload: AirflowBriefingRequest = {}) =>
    req<AirflowBriefingResponse>('POST', '/api/airflow/ai-briefing', payload),
  airflowPrStatus: (payload: AirflowPrStatusRequest) =>
    req<AirflowPrStatusResponse>('POST', '/api/airflow/pr-status', payload),
  airflowCreateAiTask: (input: AirflowCustomAiTaskInput) => req<AirflowSnapshot>('POST', '/api/airflow/ai-tasks', input),
  airflowUpdateAiTask: (taskId: string, patch: Partial<AirflowCustomAiTaskInput>) =>
    req<AirflowSnapshot>('PATCH', `/api/airflow/ai-tasks/${encodeURIComponent(taskId)}`, patch),
  airflowDeleteAiTask: (taskId: string) =>
    req<AirflowSnapshot>('DELETE', `/api/airflow/ai-tasks/${encodeURIComponent(taskId)}`),
  airflowRunAiTask: (taskId: string) =>
    req<AirflowSnapshot>('POST', `/api/airflow/ai-tasks/${encodeURIComponent(taskId)}/run`),
  airflowTestVoice: (text?: string) => req<AirflowEvent>('POST', '/api/airflow/test-voice', text ? { text } : {}),
  airflowCheckMeeting: () => req<AirflowSnapshot>('POST', '/api/airflow/meeting/check'),
  airflowUploadIntroSound: (filename: string, mimeType: string, dataBase64: string) =>
    req<AirflowSnapshot>('POST', '/api/airflow/intro-sound/custom', { filename, mimeType, dataBase64 }),
  airflowDeleteIntroSound: () => req<AirflowSnapshot>('DELETE', '/api/airflow/intro-sound/custom'),
  airflowClearEvents: () => req<AirflowSnapshot>('DELETE', '/api/airflow/events'),
  myPrs: (state: MyPrStateFilter = 'open', refresh = false) =>
    req<MyPrsResponse>('GET', `/api/github/my-prs?state=${encodeURIComponent(state)}${refresh ? '&refresh=1' : ''}`),
  reviewPrs: (state: MyPrStateFilter = 'open', refresh = false, teams: string[] = []) => {
    const params = new URLSearchParams({ state });
    if (refresh) params.set('refresh', '1');
    if (teams.length > 0) params.set('teams', teams.join(','));
    return req<ReviewPrsResponse>('GET', `/api/github/review-prs?${params.toString()}`);
  },
  watchedPrs: (refresh = false) =>
    req<WatchedPrsResponse>('GET', `/api/github/watched-prs${refresh ? '?refresh=1' : ''}`),
  githubStatus: (refresh = false) =>
    req<GitHubCliStatus>('GET', `/api/github/status${refresh ? '?refresh=1' : ''}`),
  jiraStatus: (refresh = false) =>
    req<JiraCliStatus>('GET', `/api/jira/status${refresh ? '?refresh=1' : ''}`),
  jiraProjects: (refresh = false) =>
    req<JiraProjectsResponse>('GET', `/api/jira/projects${refresh ? '?refresh=1' : ''}`),
  jiraIssues: (opts: { scope?: JiraIssueScope; jql?: string; project?: string; limit?: number; refresh?: boolean } = {}) => {
    const params = new URLSearchParams();
    if (opts.scope) params.set('scope', opts.scope);
    if (opts.jql?.trim()) params.set('jql', opts.jql.trim());
    if (opts.project?.trim()) params.set('project', opts.project.trim());
    if (opts.limit) params.set('limit', String(opts.limit));
    if (opts.refresh) params.set('refresh', '1');
    const qs = params.toString();
    return req<JiraIssuesResponse>('GET', `/api/jira/issues${qs ? `?${qs}` : ''}`);
  },
  jiraIssueDetail: (key: string, refresh = false) =>
    req<JiraIssueDetail>('GET', `/api/jira/issues/${encodeURIComponent(key)}${refresh ? '?refresh=1' : ''}`),
  jiraBoards: (opts: { name?: string; project?: string; projects?: string[]; type?: string; refresh?: boolean } = {}) => {
    const params = new URLSearchParams();
    if (opts.name?.trim()) params.set('name', opts.name.trim());
    if (opts.project?.trim()) params.set('project', opts.project.trim());
    if (opts.projects?.length) params.set('projects', opts.projects.join(','));
    if (opts.type?.trim()) params.set('type', opts.type.trim());
    if (opts.refresh) params.set('refresh', '1');
    const qs = params.toString();
    return req<JiraBoardsResponse>('GET', `/api/jira/boards${qs ? `?${qs}` : ''}`);
  },
  jiraBoardItems: (
    boardId: number,
    opts: { sprintId?: number; projectKey?: string; boardName?: string; boardType?: string; refresh?: boolean } = {},
  ) => {
    const params = new URLSearchParams();
    if (opts.sprintId) params.set('sprintId', String(opts.sprintId));
    if (opts.projectKey?.trim()) params.set('projectKey', opts.projectKey.trim());
    if (opts.boardName?.trim()) params.set('boardName', opts.boardName.trim());
    if (opts.boardType?.trim()) params.set('boardType', opts.boardType.trim());
    if (opts.refresh) params.set('refresh', '1');
    const qs = params.toString();
    return req<JiraBoardItemsResponse>('GET', `/api/jira/boards/${boardId}/items${qs ? `?${qs}` : ''}`);
  },
  prDetails: (url: string, refresh = false) => {
    const params = new URLSearchParams({ url });
    if (refresh) params.set('refresh', '1');
    return req<PrDetailPreview>('GET', `/api/github/pr-details?${params.toString()}`);
  },
  mentionUsers: (owner: string, repo: string, prNumber?: number, q?: string) => {
    const params = new URLSearchParams({ owner, repo });
    if (prNumber) params.set('pr', String(prNumber));
    if (q?.trim()) params.set('q', q.trim());
    return req<GitHubMentionsResponse>('GET', `/api/github/mention-users?${params.toString()}`);
  },
  watchPr: (url: string, note?: string) =>
    req<WatchedPrsResponse>('POST', '/api/github/watched-prs', { url, ...(note?.trim() ? { note: note.trim() } : {}) }),
  unwatchPr: (url: string) => req<WatchedPrsResponse>('DELETE', '/api/github/watched-prs', { url }),
  resolveLocalEnv: (repos: string[]) => req<LocalEnvInfo>('POST', '/api/local/resolve-repos', { repos }),
  launchTerminal: (payload: LaunchTerminalRequest) => req<LaunchTerminalResponse>('POST', '/api/local/terminal', payload),
  pickDirectory: (defaultPath?: string, prompt?: string) =>
    req<{ cancelled: boolean; path?: string }>('POST', '/api/local/pick-directory', {
      ...(defaultPath?.trim() ? { defaultPath: defaultPath.trim() } : {}),
      ...(prompt?.trim() ? { prompt: prompt.trim() } : {}),
    }),
  terminals: () => req<AiTerminalsSnapshot>('GET', '/api/terminals'),
  terminalHistory: (days = 7, limit = 80) =>
    req<HistoricalAiSessionsResponse>(
      'GET',
      `/api/terminals/history?days=${encodeURIComponent(String(days))}&limit=${encodeURIComponent(String(limit))}`,
    ),
  createTerminal: (payload: CreateAiTerminalRequest) =>
    req<AiTerminalSession>('POST', '/api/terminals', {
      theme:
        document.documentElement.dataset.vibe === 'hacker'
          ? 'dark'
          : document.documentElement.dataset.theme === 'light'
            ? 'light'
            : 'dark',
      ...payload,
    }),
  killTerminal: (id: string) => req<AiTerminalSession>('POST', `/api/terminals/${encodeURIComponent(id)}/kill`),
  restartTerminal: (id: string) => req<AiTerminalSession>('POST', `/api/terminals/${encodeURIComponent(id)}/restart`),
  compactTerminal: (id: string) => req<{ ok: boolean }>('POST', `/api/terminals/${encodeURIComponent(id)}/compact`),
  popOutTerminal: (id: string, terminal?: TerminalApp) =>
    req<LaunchTerminalResponse>('POST', `/api/terminals/${encodeURIComponent(id)}/popout`, terminal ? { terminal } : {}),
  removeTerminal: (id: string) => req<{ ok: true }>('DELETE', `/api/terminals/${encodeURIComponent(id)}`),
  resetAll: (includeCache: boolean) => req<{ sessions: number }>('POST', '/api/data/reset', { confirm: true, includeCache }),
  list: () => req<SessionSummary[]>('GET', '/api/sessions'),
  create: (
    url: string,
    skipTests: boolean,
    provider: AiProvider | undefined,
    model: string | undefined,
    intro: boolean,
    lang?: UiLang,
    tone?: ReviewTone,
  ) => req<Session>('POST', '/api/sessions', { url, skipTests, intro, provider, model: model || undefined, lang, tone }),
  faster: (id: string) => req<Session>('POST', `/api/sessions/${id}/faster`),
  stopGenerating: (id: string) => req<Session>('POST', `/api/sessions/${id}/stop-generating`),
  unsure: (id: string, reelId: string) => req<Session>('POST', `/api/sessions/${id}/reels/${reelId}/unsure`),
  get: (id: string) => req<Session>('GET', `/api/sessions/${id}`),
  remove: (id: string) => req<{ ok: true }>('DELETE', `/api/sessions/${id}`),
  decide: (id: string, reelId: string, verdict: 'ok' | 'bad', chosenSuggestionIds: string[], customComments: CustomComment[]) =>
    req<Session>('PUT', `/api/sessions/${id}/decisions/${reelId}`, { verdict, chosenSuggestionIds, customComments }),
  setComments: (id: string, reelId: string, customComments: CustomComment[]) =>
    req<Session>('PUT', `/api/sessions/${id}/reels/${reelId}/comments`, { customComments }),
  undo: (id: string, reelId: string) => req<Session>('DELETE', `/api/sessions/${id}/decisions/${reelId}`),
  reset: (id: string, overrides?: { provider?: AiProvider; model?: string; skipTests?: boolean; lang?: UiLang; tone?: ReviewTone }) =>
    req<Session>('POST', `/api/sessions/${id}/reset`, overrides ?? {}),
  skip: (id: string, reelId: string) => req<Session>('POST', `/api/sessions/${id}/reels/${reelId}/skip`),
  explainIntroBetter: (id: string, reelId: string) =>
    req<Session>('POST', `/api/sessions/${id}/intro/${reelId}/explain-better`),
  explainIntroMore: (id: string) => req<Session>('POST', `/api/sessions/${id}/intro/more`),
  nextRound: (id: string) => req<Session>('POST', `/api/sessions/${id}/rounds/next`),
  preview: (id: string) => req<PublishPreview>('GET', `/api/sessions/${id}/publish/preview`),
  generateComments: (id: string, lang?: UiLang) =>
    req<PublishPreview>('POST', `/api/sessions/${id}/comments/generate`, { lang }),
  rewriteComment: (id: string, payload: RewriteCommentRequest) =>
    req<{ body: string }>('POST', `/api/sessions/${id}/comments/rewrite`, payload),
  publish: (
    id: string,
    payload?: {
      event?: GitHubReviewEvent;
      body?: string;
      inline?: { path: string; line: number; side: 'LEFT' | 'RIGHT'; startLine?: number; startSide?: 'LEFT' | 'RIGHT'; body: string }[];
    },
  ) =>
    req<{ url: string }>('POST', `/api/sessions/${id}/publish`, { confirm: true, ...payload }),
  exportUrl: (id: string) => `/api/sessions/${id}/export.md`,
};

export const api = IS_DEMO ? demoApi : httpApi;

/** URL do odtworzenia wgranego własnego dźwięku intro w przeglądarce. */
export function customIntroSoundUrl(updatedAt?: string): string | undefined {
  if (IS_DEMO) return getDemoCustomIntroSoundUrl();
  if (!updatedAt) return undefined;
  return `/api/airflow/intro-sound/custom?v=${encodeURIComponent(updatedAt)}`;
}

/** Odświeżaj sesję, gdy backend zgłosi zmianę (SSE). Zwraca funkcję zamykającą. */
export function subscribe(id: string, onChange: () => void): () => void {
  if (IS_DEMO) return subscribeDemo(id, onChange);
  const es = new EventSource(`/api/sessions/${id}/events`);
  es.onmessage = onChange;
  return () => es.close();
}

export type AirflowStreamMessage =
  | { type: 'state'; snapshot: AirflowSnapshot }
  | { type: 'events'; events: AirflowEvent[] }
  | { type: 'speech'; speech: AirflowSpeechState | null };

/** Subskrypcja zdarzeń Dopamine Airflow w czasie rzeczywistym (SSE). */
export function subscribeAirflow(onMessage: (msg: AirflowStreamMessage) => void): () => void {
  if (IS_DEMO) return subscribeDemoAirflow(onMessage);
  const es = new EventSource('/api/airflow/events');
  es.onmessage = (ev) => {
    try {
      onMessage(JSON.parse(ev.data) as AirflowStreamMessage);
    } catch {
      /* ignore invalid JSON */
    }
  };
  return () => es.close();
}

export function subscribeTerminals(onChange: () => void): () => void {
  if (IS_DEMO) return subscribeDemoTerminals(onChange);
  const es = new EventSource('/api/terminals/events');
  es.onmessage = onChange;
  return () => es.close();
}

export function terminalWsUrl(id: string): string {
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${location.host}/api/terminals/${encodeURIComponent(id)}/ws`;
}

export async function uploadTerminalFile(id: string, file: Blob, name: string): Promise<string> {
  const res = await fetch(`/api/terminals/${encodeURIComponent(id)}/upload?name=${encodeURIComponent(name)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/octet-stream' },
    body: file,
  });
  if (!res.ok) throw new Error(`Upload failed (${res.status})`);
  return ((await res.json()) as { path: string }).path;
}

/** Escape a path for pasting into a shell / Claude Code (backslash-escapes special chars like iTerm). */
export function quotePathForTerminal(p: string): string {
  return p.replace(/([^\w@%+=:,./-])/g, '\\$1');
}

export async function fetchSessionBookmarks(
  sessionId: string,
  opts?: { priority?: BookmarkPriority; onlyUnresolved?: boolean },
): Promise<SessionBookmarksResponse> {
  const params = new URLSearchParams();
  if (opts?.priority) params.set('priority', opts.priority);
  if (opts?.onlyUnresolved) params.set('unresolved', '1');
  const qs = params.toString();
  return req<SessionBookmarksResponse>(
    'GET',
    `/api/sessions/${encodeURIComponent(sessionId)}/bookmarks${qs ? `?${qs}` : ''}`,
  );
}

export async function createSessionBookmark(
  sessionId: string,
  payload: CreateBookmarkRequest,
): Promise<ReviewBookmark> {
  return req<ReviewBookmark>('POST', `/api/sessions/${encodeURIComponent(sessionId)}/bookmarks`, payload);
}

export async function toggleSessionBookmark(sessionId: string, bookmarkId: string): Promise<ReviewBookmark> {
  return req<ReviewBookmark>(
    'PATCH',
    `/api/sessions/${encodeURIComponent(sessionId)}/bookmarks/${encodeURIComponent(bookmarkId)}/toggle`,
  );
}

export async function deleteSessionBookmark(sessionId: string, bookmarkId: string): Promise<{ ok: boolean }> {
  return req<{ ok: boolean }>(
    'DELETE',
    `/api/sessions/${encodeURIComponent(sessionId)}/bookmarks/${encodeURIComponent(bookmarkId)}`,
  );
}
