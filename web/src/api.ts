import type { CustomComment, PublishPreview, Session, SessionSummary } from '@dr/shared';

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

export const api = {
  health: () => req<{ ok: boolean; engine: 'fake' | 'claude-cli' }>('GET', '/api/health'),
  resetAll: (includeCache: boolean) => req<{ sessions: number }>('POST', '/api/data/reset', { confirm: true, includeCache }),
  list: () => req<SessionSummary[]>('GET', '/api/sessions'),
  create: (url: string, skipTests: boolean, model: string | undefined, intro: boolean) =>
    req<Session>('POST', '/api/sessions', { url, skipTests, intro, model: model || undefined }),
  faster: (id: string) => req<Session>('POST', `/api/sessions/${id}/faster`),
  unsure: (id: string, reelId: string) => req<Session>('POST', `/api/sessions/${id}/reels/${reelId}/unsure`),
  get: (id: string) => req<Session>('GET', `/api/sessions/${id}`),
  remove: (id: string) => req<{ ok: true }>('DELETE', `/api/sessions/${id}`),
  decide: (id: string, reelId: string, verdict: 'ok' | 'bad', chosenSuggestionIds: string[], customComments: CustomComment[]) =>
    req<Session>('PUT', `/api/sessions/${id}/decisions/${reelId}`, { verdict, chosenSuggestionIds, customComments }),
  undo: (id: string, reelId: string) => req<Session>('DELETE', `/api/sessions/${id}/decisions/${reelId}`),
  reset: (id: string) => req<Session>('POST', `/api/sessions/${id}/reset`, {}),
  skip: (id: string, reelId: string) => req<Session>('POST', `/api/sessions/${id}/reels/${reelId}/skip`),
  nextRound: (id: string) => req<Session>('POST', `/api/sessions/${id}/rounds/next`),
  preview: (id: string) => req<PublishPreview>('GET', `/api/sessions/${id}/publish/preview`),
  publish: (id: string) => req<{ url: string }>('POST', `/api/sessions/${id}/publish`, { confirm: true }),
  exportUrl: (id: string) => `/api/sessions/${id}/export.md`,
};

/** Odświeżaj sesję, gdy backend zgłosi zmianę (SSE). Zwraca funkcję zamykającą. */
export function subscribe(id: string, onChange: () => void): () => void {
  const es = new EventSource(`/api/sessions/${id}/events`);
  es.onmessage = onChange;
  return () => es.close();
}
