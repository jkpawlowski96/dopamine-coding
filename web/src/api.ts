import type {
  AiProvider,
  AppUpdateStatus,
  AppVersionInfo,
  CustomComment,
  LaunchTerminalRequest,
  LaunchTerminalResponse,
  LocalEnvInfo,
  MyPrStateFilter,
  MyPrsResponse,
  ProvidersResponse,
  PublishPreview,
  ReviewPrsResponse,
  ReviewTone,
  Session,
  SessionSummary,
  UiLang,
} from '@dr/shared';
import { DEMO_PR_URL, demoApi, setDemoSessionLang, subscribeDemo } from './demoApi';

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
  myPrs: (state: MyPrStateFilter = 'open', refresh = false) =>
    req<MyPrsResponse>('GET', `/api/github/my-prs?state=${encodeURIComponent(state)}${refresh ? '&refresh=1' : ''}`),
  reviewPrs: (state: MyPrStateFilter = 'open', refresh = false, teams: string[] = []) => {
    const params = new URLSearchParams({ state });
    if (refresh) params.set('refresh', '1');
    if (teams.length > 0) params.set('teams', teams.join(','));
    return req<ReviewPrsResponse>('GET', `/api/github/review-prs?${params.toString()}`);
  },
  resolveLocalEnv: (repos: string[]) => req<LocalEnvInfo>('POST', '/api/local/resolve-repos', { repos }),
  launchTerminal: (payload: LaunchTerminalRequest) => req<LaunchTerminalResponse>('POST', '/api/local/terminal', payload),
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
  unsure: (id: string, reelId: string) => req<Session>('POST', `/api/sessions/${id}/reels/${reelId}/unsure`),
  get: (id: string) => req<Session>('GET', `/api/sessions/${id}`),
  remove: (id: string) => req<{ ok: true }>('DELETE', `/api/sessions/${id}`),
  decide: (id: string, reelId: string, verdict: 'ok' | 'bad', chosenSuggestionIds: string[], customComments: CustomComment[]) =>
    req<Session>('PUT', `/api/sessions/${id}/decisions/${reelId}`, { verdict, chosenSuggestionIds, customComments }),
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
  publish: (id: string, payload?: { body?: string; inline?: { path: string; line: number; side: 'LEFT' | 'RIGHT'; body: string }[] }) =>
    req<{ url: string }>('POST', `/api/sessions/${id}/publish`, { confirm: true, ...payload }),
  exportUrl: (id: string) => `/api/sessions/${id}/export.md`,
};

export const api = IS_DEMO ? demoApi : httpApi;

/** Odświeżaj sesję, gdy backend zgłosi zmianę (SSE). Zwraca funkcję zamykającą. */
export function subscribe(id: string, onChange: () => void): () => void {
  if (IS_DEMO) return subscribeDemo(id, onChange);
  const es = new EventSource(`/api/sessions/${id}/events`);
  es.onmessage = onChange;
  return () => es.close();
}
