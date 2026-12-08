import Fastify from 'fastify';
import cors from '@fastify/cors';
import { z } from 'zod';
import { AgyCliEngine } from './engine/agyEngine.js';
import { ClaudeCliEngine } from './engine/claudeEngine.js';
import { FakeEngine } from './engine/fakeEngine.js';
import { getProvidersInfo, resolveDefaultProvider, RouterEngine } from './engine/providers.js';
import { launchInTerminal, resolveLocalEnv } from './localAction.js';
import { fetchMyPrs } from './myPrs.js';
import { fetchReviewPrs } from './reviewPrs.js';
import { buildPreview, publishPending, toMarkdown } from './publish.js';
import { HttpError, SessionManager } from './sessions.js';
import { Store } from './store.js';
import { AppUpdater } from './updater.js';

const PORT = Number(process.env.DR_PORT ?? 4317);

const isFake = process.env.DR_ENGINE === 'fake';
const defaultProvider = resolveDefaultProvider();
const engineLabel = isFake ? 'fake' : defaultProvider === 'agy' ? 'agy-cli' : 'claude-cli';
const engine = isFake
  ? new FakeEngine()
  : new RouterEngine({ claude: new ClaudeCliEngine(), agy: new AgyCliEngine() }, defaultProvider);
const sessions = new SessionManager(new Store(), engine);
const updater = new AppUpdater();

const app = Fastify({ logger: { level: 'warn' } });
await app.register(cors, { origin: [/^http:\/\/localhost:\d+$/, /^http:\/\/127\.0\.0\.1:\d+$/] });

app.setErrorHandler((err: unknown, _req, reply) => {
  if (err instanceof HttpError) return reply.status(err.status).send({ error: err.message });
  if (err instanceof z.ZodError) return reply.status(400).send({ error: err.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ') });
  const message = err instanceof Error ? err.message : String(err);
  app.log.error(err);
  return reply.status(500).send({ error: message });
});

const ProviderSchema = z.enum(['claude', 'agy']);
const LangSchema = z.enum(['en', 'pl', 'es']);
const ToneSchema = z.enum(['corporate', 'sarcastic']);

app.get('/api/health', async () => ({ ok: true, engine: engineLabel }));
app.get('/api/providers', async () => getProvidersInfo());
app.get('/api/version', async (req) => {
  const query = z
    .object({ refresh: z.enum(['0', '1', 'true', 'false']).optional() })
    .parse(req.query ?? {});
  const forceRefresh = query.refresh === '1' || query.refresh === 'true';
  return updater.checkVersion(forceRefresh);
});
app.get('/api/update/status', async () => updater.getUpdateStatus());
app.post('/api/update', async () => {
  try {
    return await updater.startUpdate();
  } catch (e) {
    throw new HttpError(409, e instanceof Error ? e.message : String(e));
  }
});
app.get('/api/sessions', async () => sessions.list());

app.get('/api/github/my-prs', async (req) => {
  const query = z
    .object({
      state: z.enum(['open', 'merged', 'closed', 'all']).default('open'),
      refresh: z.enum(['0', '1', 'true', 'false']).optional(),
    })
    .parse(req.query ?? {});
  const forceRefresh = query.refresh === '1' || query.refresh === 'true';
  try {
    return await fetchMyPrs(query.state, forceRefresh);
  } catch (e) {
    throw new HttpError(502, e instanceof Error ? e.message : String(e));
  }
});

app.get('/api/github/review-prs', async (req) => {
  const query = z
    .object({
      state: z.enum(['open', 'merged', 'closed', 'all']).default('open'),
      refresh: z.enum(['0', '1', 'true', 'false']).optional(),
      teams: z.string().optional(),
    })
    .parse(req.query ?? {});
  const forceRefresh = query.refresh === '1' || query.refresh === 'true';
  const selectedTeams = query.teams
    ? query.teams
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    : [];
  try {
    return await fetchReviewPrs(query.state, forceRefresh, selectedTeams);
  } catch (e) {
    throw new HttpError(502, e instanceof Error ? e.message : String(e));
  }
});

app.post('/api/local/resolve-repos', async (req) => {
  const body = z.object({ repos: z.array(z.string()).max(100).default([]) }).parse(req.body ?? {});
  return resolveLocalEnv(body.repos);
});

app.post('/api/local/terminal', async (req) => {
  const body = z
    .object({
      cwd: z.string().optional(),
      command: z.string().max(16_000).default(''),
      terminal: z.enum(['terminal', 'iterm']).optional(),
    })
    .parse(req.body ?? {});
  try {
    return await launchInTerminal(body);
  } catch (e) {
    throw new HttpError(400, e instanceof Error ? e.message : String(e));
  }
});

app.post('/api/data/reset', async (req) => {
  const body = z.object({ confirm: z.literal(true), includeCache: z.boolean().default(false) }).parse(req.body);
  return sessions.resetAll(body.includeCache);
});

app.post('/api/sessions', async (req) => {
  const body = z
    .object({
      url: z.string().min(1),
      skipTests: z.boolean().default(false),
      intro: z.boolean().default(true),
      provider: ProviderSchema.optional(),
      model: z.string().optional(),
      lang: LangSchema.optional(),
      tone: ToneSchema.optional(),
    })
    .parse(req.body);
  try {
    return await sessions.create(body.url, {
      skipTests: body.skipTests,
      intro: body.intro,
      provider: body.provider,
      model: body.model,
      lang: body.lang,
      tone: body.tone,
    });
  } catch (e) {
    throw new HttpError(400, e instanceof Error ? e.message : String(e));
  }
});

const need = (id: string) => {
  const s = sessions.get(id);
  if (!s) throw new HttpError(404, 'No such session');
  return s;
};

app.get<{ Params: { id: string } }>('/api/sessions/:id', async (req) => need(req.params.id));

app.delete<{ Params: { id: string } }>('/api/sessions/:id', async (req) => {
  need(req.params.id);
  sessions.remove(req.params.id);
  return { ok: true };
});

// SSE: sygnał "sesja się zmieniła" — klient pobiera świeży stan
app.get<{ Params: { id: string } }>('/api/sessions/:id/events', (req, reply) => {
  const id = req.params.id;
  need(id);
  reply.hijack();
  reply.raw.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
    'Access-Control-Allow-Origin': req.headers.origin ?? '*',
  });
  const send = () => reply.raw.write(`data: ${Date.now()}\n\n`);
  sessions.events.on(id, send);
  const ping = setInterval(() => reply.raw.write(': ping\n\n'), 20_000);
  req.raw.on('close', () => {
    clearInterval(ping);
    sessions.events.off(id, send);
  });
  send();
});

const DecisionBody = z.object({
  verdict: z.enum(['ok', 'bad']),
  chosenSuggestionIds: z.array(z.string()).default([]),
  customComments: z
    .array(z.object({ id: z.string(), file: z.string(), line: z.number().int(), side: z.enum(['L', 'R']), body: z.string().min(1) }))
    .default([]),
});

app.put<{ Params: { id: string; reelId: string } }>('/api/sessions/:id/decisions/:reelId', async (req) => {
  need(req.params.id);
  return sessions.decide(req.params.id, req.params.reelId, DecisionBody.parse(req.body));
});

app.delete<{ Params: { id: string; reelId: string } }>('/api/sessions/:id/decisions/:reelId', async (req) => {
  need(req.params.id);
  return sessions.undo(req.params.id, req.params.reelId);
});

app.post<{ Params: { id: string } }>('/api/sessions/:id/faster', async (req) => {
  need(req.params.id);
  return sessions.faster(req.params.id);
});

app.post<{ Params: { id: string; reelId: string } }>('/api/sessions/:id/reels/:reelId/unsure', async (req) => {
  need(req.params.id);
  return sessions.unsure(req.params.id, req.params.reelId);
});

app.post<{ Params: { id: string } }>('/api/sessions/:id/reset', async (req) => {
  need(req.params.id);
  const body = z
    .object({
      provider: ProviderSchema.optional(),
      model: z.string().optional(),
      skipTests: z.boolean().optional(),
      lang: LangSchema.optional(),
      tone: ToneSchema.optional(),
    })
    .parse(req.body ?? {});
  return sessions.reset(req.params.id, body);
});

app.post<{ Params: { id: string; reelId: string } }>('/api/sessions/:id/reels/:reelId/skip', async (req) => {
  need(req.params.id);
  return sessions.skip(req.params.id, req.params.reelId);
});

app.post<{ Params: { id: string; reelId: string } }>('/api/sessions/:id/intro/:reelId/explain-better', async (req) => {
  need(req.params.id);
  return sessions.explainIntroBetter(req.params.id, req.params.reelId);
});

app.post<{ Params: { id: string } }>('/api/sessions/:id/intro/more', async (req) => {
  need(req.params.id);
  return sessions.explainIntroMore(req.params.id);
});

app.post<{ Params: { id: string } }>('/api/sessions/:id/rounds/next', async (req) => {
  need(req.params.id);
  return sessions.unlockNext(req.params.id);
});

app.get<{ Params: { id: string } }>('/api/sessions/:id/publish/preview', async (req) =>
  buildPreview(need(req.params.id), sessions.filesOf(req.params.id)),
);

app.post<{ Params: { id: string } }>('/api/sessions/:id/comments/generate', async (req) => {
  need(req.params.id);
  const body = z.object({ lang: LangSchema.optional() }).parse(req.body ?? {});
  return sessions.generateComments(req.params.id, body.lang);
});

app.get<{ Params: { id: string } }>('/api/sessions/:id/export.md', async (req, reply) => {
  const s = need(req.params.id);
  reply.type('text/markdown; charset=utf-8');
  return toMarkdown(s, buildPreview(s, sessions.filesOf(s.id)));
});

const PublishOverrideSchema = z.object({
  confirm: z.literal(true),
  body: z.string().optional(),
  inline: z
    .array(z.object({ path: z.string(), line: z.number().int(), side: z.enum(['LEFT', 'RIGHT']), body: z.string() }))
    .optional(),
});

app.post<{ Params: { id: string } }>('/api/sessions/:id/publish', async (req) => {
  const parsed = PublishOverrideSchema.parse(req.body); // jawne potwierdzenie z UI
  const s = need(req.params.id);
  const fallback = buildPreview(s, sessions.filesOf(s.id));
  const payload = {
    body: parsed.body ?? fallback.body,
    inline: parsed.inline ?? fallback.inline,
  };
  const url = await publishPending(s, payload);
  return { url };
});

await app.listen({ port: PORT, host: '127.0.0.1' });
console.log(`dopamine-coding API: http://127.0.0.1:${PORT} (engine: ${engineLabel})`);
