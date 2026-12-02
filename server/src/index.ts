import Fastify from 'fastify';
import cors from '@fastify/cors';
import { z } from 'zod';
import { ClaudeCliEngine } from './engine/claudeEngine.js';
import { FakeEngine } from './engine/fakeEngine.js';
import { buildPreview, publishPending, toMarkdown } from './publish.js';
import { HttpError, SessionManager } from './sessions.js';
import { Store } from './store.js';

const PORT = Number(process.env.DR_PORT ?? 4317);

const engine = process.env.DR_ENGINE === 'fake' ? new FakeEngine() : new ClaudeCliEngine();
const sessions = new SessionManager(new Store(), engine);

const app = Fastify({ logger: { level: 'warn' } });
await app.register(cors, { origin: [/^http:\/\/localhost:\d+$/, /^http:\/\/127\.0\.0\.1:\d+$/] });

app.setErrorHandler((err: unknown, _req, reply) => {
  if (err instanceof HttpError) return reply.status(err.status).send({ error: err.message });
  if (err instanceof z.ZodError) return reply.status(400).send({ error: err.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ') });
  const message = err instanceof Error ? err.message : String(err);
  app.log.error(err);
  return reply.status(500).send({ error: message });
});

app.get('/api/health', async () => ({ ok: true, engine: process.env.DR_ENGINE === 'fake' ? 'fake' : 'claude-cli' }));
app.get('/api/sessions', async () => sessions.list());

app.post('/api/data/reset', async (req) => {
  const body = z.object({ confirm: z.literal(true), includeCache: z.boolean().default(false) }).parse(req.body);
  return sessions.resetAll(body.includeCache);
});

app.post('/api/sessions', async (req) => {
  const body = z
    .object({ url: z.string().min(1), skipTests: z.boolean().default(false), intro: z.boolean().default(true), model: z.string().optional() })
    .parse(req.body);
  try {
    return await sessions.create(body.url, { skipTests: body.skipTests, intro: body.intro, model: body.model });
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
  const body = z.object({ model: z.string().optional(), skipTests: z.boolean().optional() }).parse(req.body ?? {});
  return sessions.reset(req.params.id, body);
});

app.post<{ Params: { id: string; reelId: string } }>('/api/sessions/:id/reels/:reelId/skip', async (req) => {
  need(req.params.id);
  return sessions.skip(req.params.id, req.params.reelId);
});

app.post<{ Params: { id: string } }>('/api/sessions/:id/rounds/next', async (req) => {
  need(req.params.id);
  return sessions.unlockNext(req.params.id);
});

app.get<{ Params: { id: string } }>('/api/sessions/:id/publish/preview', async (req) =>
  buildPreview(need(req.params.id), sessions.filesOf(req.params.id)),
);

app.get<{ Params: { id: string } }>('/api/sessions/:id/export.md', async (req, reply) => {
  const s = need(req.params.id);
  reply.type('text/markdown; charset=utf-8');
  return toMarkdown(s, buildPreview(s, sessions.filesOf(s.id)));
});

app.post<{ Params: { id: string } }>('/api/sessions/:id/publish', async (req) => {
  z.object({ confirm: z.literal(true) }).parse(req.body); // jawne potwierdzenie z UI
  const s = need(req.params.id);
  const url = await publishPending(s, buildPreview(s, sessions.filesOf(s.id)));
  return { url };
});

await app.listen({ port: PORT, host: '127.0.0.1' });
console.log(`dopamine-review API: http://127.0.0.1:${PORT} (engine: ${process.env.DR_ENGINE === 'fake' ? 'fake' : 'claude-cli'})`);
