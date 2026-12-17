import Fastify from 'fastify';
import cors from '@fastify/cors';
import websocket from '@fastify/websocket';
import { z } from 'zod';
import { mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { AgyCliEngine } from './engine/agyEngine.js';
import { AirflowScheduler } from './airflow.js';
import { ReviewBookmarkStore } from './bookmarks.js';
import { ClaudeCliEngine } from './engine/claudeEngine.js';
import { FakeEngine } from './engine/fakeEngine.js';
import { getProvidersInfo, resolveDefaultProvider, RouterEngine } from './engine/providers.js';
import { dcEnv } from './env.js';
import { getGitHubCliStatus } from './github.js';
import { fetchGitHubMentionUsers } from './githubMentions.js';
import {
  fetchJiraBoardItems,
  fetchJiraBoards,
  fetchJiraIssueDetail,
  fetchJiraIssues,
  fetchJiraProjects,
  getJiraStatus,
} from './jira.js';
import { launchInTerminal, pickDirectory, resolveLocalEnv } from './localAction.js';
import { fetchMyPrs } from './myPrs.js';
import { fetchPrDetails } from './prDetails.js';
import { fetchReviewPrs } from './reviewPrs.js';
import { buildPreview, publishPending, toMarkdown } from './publish.js';
import { HttpError, SessionManager } from './sessions.js';
import { Store } from './store.js';
import { TelemetryClient } from './telemetry.js';
import { AiTerminalManager } from './terminals.js';
import { AppUpdater } from './updater.js';
import { WatchedPrsManager } from './watchedPrs.js';

const PORT = Number(dcEnv('PORT') ?? 4317);

const isFake = dcEnv('ENGINE') === 'fake';
const defaultProvider = resolveDefaultProvider();
const engineLabel = isFake ? 'fake' : defaultProvider === 'agy' ? 'agy-cli' : 'claude-cli';
const engine = isFake
  ? new FakeEngine()
  : new RouterEngine({ claude: new ClaudeCliEngine(), agy: new AgyCliEngine() }, defaultProvider);
const sessions = new SessionManager(new Store(), engine);
const updater = new AppUpdater();
const airflow = new AirflowScheduler();
const watchedPrs = new WatchedPrsManager();
const terminals = new AiTerminalManager();
const telemetry = new TelemetryClient();
const bookmarks = new ReviewBookmarkStore();

const app = Fastify({ logger: { level: 'warn' }, bodyLimit: 60 * 1024 * 1024 });
app.addContentTypeParser('application/octet-stream', { parseAs: 'buffer' }, (_req, body, done) => done(null, body));
await app.register(cors, { origin: [/^http:\/\/localhost:\d+$/, /^http:\/\/127\.0\.0\.1:\d+$/] });
await app.register(websocket);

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
const AirflowJobIdSchema = z.enum(['my-prs-watch', 'review-radar-watch']);
const AirflowVoiceModeSchema = z.enum(['macos', 'browser', 'silent']);
const AirflowIntroSoundSchema = z.enum([
  'none',
  'airport',
  'bell',
  'alarm',
  'sonar',
  'retro_arcade',
  'radio_beep',
  'custom',
]);
const AirflowMeetingPolicySchema = z.enum(['allow', 'chime_only', 'mute']);
const AirflowAiSummaryPresetSchema = z.enum([
  'voice_brief',
  'action_plan',
  'risk_triage',
  'standup_note',
  'sarcastic_radio',
  'custom',
]);
const AirflowAiTaskPresetSchema = z.enum([
  'custom',
  'pr_digest',
  'review_queue',
  'repo_health',
  'standup_prep',
]);
const AirflowPrStatusFocusSchema = z.enum(['auto', 'action_needed', 'discussion', 'ci_and_risks', 'quick_tldr']);

app.get('/api/health', async () => ({ ok: true, engine: engineLabel }));
app.post('/api/telemetry/ping', async () => {
  void telemetry.trackAppOpened().catch(() => {});
  return { ok: true };
});
app.get('/api/providers', async () => getProvidersInfo());
app.get('/api/version', async (req) => {
  const query = z
    .object({ refresh: z.enum(['0', '1', 'true', 'false']).optional() })
    .parse(req.query ?? {});
  const forceRefresh = query.refresh === '1' || query.refresh === 'true';
  return updater.checkVersion(forceRefresh);
});
app.get('/api/changelog', async (req) => {
  const query = z
    .object({ refresh: z.enum(['0', '1', 'true', 'false']).optional() })
    .parse(req.query ?? {});
  const info = await updater.checkVersion(query.refresh === '1' || query.refresh === 'true');
  return {
    currentVersion: info.version,
    remoteVersion: info.remoteVersion ?? info.version,
    updateAvailable: info.updateAvailable,
    localChangelog: info.localChangelog ?? [],
    remoteChangelog: info.remoteChangelog ?? [],
  };
});
app.get('/api/update/status', async () => updater.getUpdateStatus());
app.post('/api/update', async () => {
  try {
    return await updater.startUpdate();
  } catch (e) {
    throw new HttpError(409, e instanceof Error ? e.message : String(e));
  }
});
app.get('/api/airflow', async () => airflow.getSnapshotAsync());

app.patch('/api/airflow', async (req) => {
  const jobPatch = z
    .object({
      enabled: z.boolean().optional(),
      intervalSec: z.number().int().min(30).max(3600).optional(),
      useAi: z.boolean().optional(),
      voiceEnabled: z.boolean().optional(),
      aiPrompt: z.string().max(2000).optional(),
    })
    .optional();
  const aiSummaryPatch = z
    .object({
      enabled: z.boolean().optional(),
      provider: ProviderSchema.optional(),
      model: z.string().max(120).optional(),
      preset: AirflowAiSummaryPresetSchema.optional(),
      customPrompt: z.string().max(4000).optional(),
    })
    .optional();
  const prStatusOptionsPatch = z
    .object({
      focus: AirflowPrStatusFocusSchema.optional(),
      includeComments: z.boolean().optional(),
      includeChecks: z.boolean().optional(),
      includeCommits: z.boolean().optional(),
      speakResult: z.boolean().optional(),
      customPrompt: z.string().max(3000).optional(),
    })
    .optional();
  const body = z
    .object({
      enabled: z.boolean().optional(),
      voiceMode: AirflowVoiceModeSchema.optional(),
      lang: LangSchema.optional(),
      voice: z.string().max(120).optional(),
      introSound: AirflowIntroSoundSchema.optional(),
      meetingPolicy: AirflowMeetingPolicySchema.optional(),
      meetingManualActive: z.boolean().optional(),
      selectedTeams: z.array(z.string()).max(20).optional(),
      jobs: z
        .object({
          'my-prs-watch': jobPatch,
          'review-radar-watch': jobPatch,
        })
        .optional(),
      aiSummary: aiSummaryPatch,
      prStatusOptions: prStatusOptionsPatch,
    })
    .parse(req.body ?? {});
  return airflow.updateConfig(body);
});

app.post<{ Params: { jobId: string } }>('/api/airflow/jobs/:jobId/run', async (req) => {
  const jobId = AirflowJobIdSchema.parse(req.params.jobId);
  return airflow.runJobNow(jobId);
});

app.post('/api/airflow/meeting/check', async () => airflow.refreshMeetingStatus());

app.post('/api/airflow/ai-summary/test', async () => {
  try {
    return await airflow.testAiSummary();
  } catch (e) {
    throw new HttpError(502, e instanceof Error ? e.message : String(e));
  }
});

app.post('/api/airflow/ai-briefing', async (req) => {
  const body = z
    .object({
      scope: z.enum(['all', 'my_prs', 'to_review']).optional(),
      extraPrompt: z.string().max(2000).optional(),
    })
    .parse(req.body ?? {});
  try {
    return await airflow.runPrStatusBriefing(body);
  } catch (e) {
    throw new HttpError(502, e instanceof Error ? e.message : String(e));
  }
});

app.post('/api/airflow/pr-status', async (req) => {
  const body = z
    .object({
      prUrl: z.string().trim().min(1).max(500),
      options: z
        .object({
          focus: AirflowPrStatusFocusSchema.optional(),
          includeComments: z.boolean().optional(),
          includeChecks: z.boolean().optional(),
          includeCommits: z.boolean().optional(),
          speakResult: z.boolean().optional(),
          customPrompt: z.string().max(3000).optional(),
        })
        .optional(),
    })
    .parse(req.body ?? {});
  try {
    return await airflow.runPrStatusCheck(body);
  } catch (e) {
    throw new HttpError(502, e instanceof Error ? e.message : String(e));
  }
});

const CustomAiTaskCreateSchema = z.object({
  name: z.string().trim().min(1).max(100),
  enabled: z.boolean().optional(),
  intervalSec: z.number().int().min(60).max(86_400).optional(),
  provider: ProviderSchema.optional(),
  model: z.string().max(120).optional(),
  preset: AirflowAiTaskPresetSchema.optional(),
  prompt: z.string().max(6000).optional(),
  cwd: z.string().max(500).optional(),
  repoAccess: z.boolean().optional(),
  speakResult: z.boolean().optional(),
  timeoutSec: z.number().int().min(15).max(600).optional(),
});

const CustomAiTaskPatchSchema = CustomAiTaskCreateSchema.partial();

app.post('/api/airflow/ai-tasks', async (req) => {
  const body = CustomAiTaskCreateSchema.parse(req.body ?? {});
  try {
    return airflow.createCustomAiTask(body);
  } catch (e) {
    throw new HttpError(400, e instanceof Error ? e.message : String(e));
  }
});

app.patch<{ Params: { taskId: string } }>('/api/airflow/ai-tasks/:taskId', async (req) => {
  const body = CustomAiTaskPatchSchema.parse(req.body ?? {});
  try {
    return airflow.updateCustomAiTask(req.params.taskId, body);
  } catch (e) {
    throw new HttpError(404, e instanceof Error ? e.message : String(e));
  }
});

app.delete<{ Params: { taskId: string } }>('/api/airflow/ai-tasks/:taskId', async (req) => {
  try {
    return airflow.deleteCustomAiTask(req.params.taskId);
  } catch (e) {
    throw new HttpError(404, e instanceof Error ? e.message : String(e));
  }
});

app.post<{ Params: { taskId: string } }>('/api/airflow/ai-tasks/:taskId/run', async (req) => {
  try {
    return await airflow.runCustomAiTaskNow(req.params.taskId);
  } catch (e) {
    throw new HttpError(404, e instanceof Error ? e.message : String(e));
  }
});

app.post('/api/airflow/test-voice', async (req) => {
  const body = z.object({ text: z.string().max(400).optional() }).parse(req.body ?? {});
  return airflow.triggerTestVoice(body.text);
});

app.get('/api/airflow/intro-sound/custom', async (_req, reply) => {
  const file = airflow.readCustomIntroSound();
  if (!file) throw new HttpError(404, 'No custom intro sound uploaded');
  reply.header('Cache-Control', 'no-store');
  reply.type(file.mimeType);
  return file.buffer;
});

app.post('/api/airflow/intro-sound/custom', async (req) => {
  const body = z
    .object({
      filename: z.string().trim().min(1).max(160),
      mimeType: z.string().max(120).optional(),
      dataBase64: z.string().min(1),
    })
    .parse(req.body ?? {});
  try {
    return airflow.uploadCustomIntroSound(body);
  } catch (e) {
    throw new HttpError(400, e instanceof Error ? e.message : String(e));
  }
});

app.delete('/api/airflow/intro-sound/custom', async () => airflow.deleteCustomIntroSound());

app.delete('/api/airflow/events', async () => airflow.clearEvents());

app.get('/api/airflow/events', (req, reply) => {
  reply.hijack();
  reply.raw.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
    'Access-Control-Allow-Origin': req.headers.origin ?? '*',
  });
  const writeMsg = (payload: unknown) => {
    reply.raw.write(`data: ${JSON.stringify(payload)}\n\n`);
  };
  const onState = (snapshot: unknown) => writeMsg({ type: 'state', snapshot });
  const onEvents = (events: unknown) => writeMsg({ type: 'events', events });
  const onSpeech = (speech: unknown) => writeMsg({ type: 'speech', speech });
  airflow.bus.on('state', onState);
  airflow.bus.on('events', onEvents);
  airflow.bus.on('speech', onSpeech);
  const ping = setInterval(() => reply.raw.write(': ping\n\n'), 20_000);
  req.raw.on('close', () => {
    clearInterval(ping);
    airflow.bus.off('state', onState);
    airflow.bus.off('events', onEvents);
    airflow.bus.off('speech', onSpeech);
  });
  void airflow.getSnapshotAsync().then((snapshot) => writeMsg({ type: 'state', snapshot }));
  const activeSpeech = airflow.getActiveSpeech();
  if (activeSpeech) writeMsg({ type: 'speech', speech: activeSpeech });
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

app.get('/api/github/mention-users', async (req) => {
  const query = z
    .object({
      owner: z.string().trim().min(1).max(120),
      repo: z.string().trim().min(1).max(160),
      pr: z.coerce.number().int().positive().optional(),
      q: z.string().max(80).optional(),
    })
    .parse(req.query ?? {});
  return fetchGitHubMentionUsers(query.owner, query.repo, query.pr, query.q);
});

app.get('/api/github/pr-details', async (req) => {
  const query = z
    .object({
      url: z.string().trim().min(1).max(600),
      refresh: z.enum(['0', '1', 'true', 'false']).optional(),
    })
    .parse(req.query ?? {});
  const forceRefresh = query.refresh === '1' || query.refresh === 'true';
  try {
    return await fetchPrDetails(query.url, forceRefresh);
  } catch (e) {
    throw new HttpError(502, e instanceof Error ? e.message : String(e));
  }
});

app.get('/api/github/watched-prs', async (req) => {
  const query = z.object({ refresh: z.enum(['0', '1', 'true', 'false']).optional() }).parse(req.query ?? {});
  const forceRefresh = query.refresh === '1' || query.refresh === 'true';
  return watchedPrs.list(forceRefresh);
});

app.post('/api/github/watched-prs', async (req) => {
  const body = z
    .object({
      url: z.string().trim().min(1).max(500),
      note: z.string().max(140).optional(),
    })
    .parse(req.body ?? {});
  try {
    return await watchedPrs.add(body.url, body.note);
  } catch (e) {
    throw new HttpError(400, e instanceof Error ? e.message : String(e));
  }
});

app.delete('/api/github/watched-prs', async (req) => {
  const body = z.object({ url: z.string().trim().min(1).max(500) }).parse(req.body ?? {});
  return watchedPrs.remove(body.url);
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

app.post('/api/local/pick-directory', async (req) => {
  const body = z
    .object({
      defaultPath: z.string().max(1000).optional(),
      prompt: z.string().max(200).optional(),
    })
    .parse(req.body ?? {});
  try {
    return await pickDirectory(body);
  } catch (e) {
    throw new HttpError(400, e instanceof Error ? e.message : String(e));
  }
});

/* ===== AI Terminals (Live PTY Sessions: Claude, Antigravity & Shell) ===== */

const CreateAiTerminalSchema = z.object({
  provider: z.enum(['agy', 'claude', 'shell']),
  cwd: z.string().max(1000).optional(),
  title: z.string().max(160).optional(),
  model: z.string().max(120).optional(),
  prompt: z.string().max(8000).optional(),
  continueLast: z.boolean().optional(),
  resumeSessionId: z.string().max(200).optional(),
  command: z.string().max(8000).optional(),
  prRef: z.string().max(160).optional(),
  prUrl: z.string().max(500).optional(),
  cols: z.number().int().min(20).max(400).optional(),
  rows: z.number().int().min(6).max(200).optional(),
  useTmux: z.boolean().optional(),
  theme: z.enum(['dark', 'light']).optional(),
});

app.get('/api/terminals', async () => terminals.snapshot());

app.get<{ Querystring: { limit?: string; days?: string } }>('/api/terminals/history', async (req) => {
  const limit = req.query.limit !== undefined ? Number(req.query.limit) : 80;
  const days = req.query.days !== undefined ? Number(req.query.days) : 7;
  return terminals.history({
    limit: Number.isFinite(limit) ? limit : 80,
    days: Number.isFinite(days) ? days : 7,
  });
});

app.get('/api/terminals/events', (req, reply) => {
  reply.hijack();
  reply.raw.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
    'Access-Control-Allow-Origin': req.headers.origin ?? '*',
  });
  const send = () => reply.raw.write(`data: ${Date.now()}\n\n`);
  terminals.events.on('change', send);
  const ping = setInterval(() => reply.raw.write(': ping\n\n'), 20_000);
  req.raw.on('close', () => {
    clearInterval(ping);
    terminals.events.off('change', send);
  });
  send();
});

app.post('/api/terminals', async (req) => {
  const body = CreateAiTerminalSchema.parse(req.body ?? {});
  try {
    return terminals.create(body);
  } catch (e) {
    throw new HttpError(400, e instanceof Error ? e.message : String(e));
  }
});

app.post<{ Params: { id: string } }>('/api/terminals/:id/kill', async (req) => {
  try {
    return terminals.kill(req.params.id);
  } catch (e) {
    throw new HttpError(404, e instanceof Error ? e.message : String(e));
  }
});

app.post<{ Params: { id: string } }>('/api/terminals/:id/restart', async (req) => {
  try {
    return terminals.restart(req.params.id);
  } catch (e) {
    throw new HttpError(404, e instanceof Error ? e.message : String(e));
  }
});

app.post<{ Params: { id: string } }>('/api/terminals/:id/compact', async (req) => {
  const sess = terminals.get(req.params.id);
  if (!sess) throw new HttpError(404, 'No such terminal session');
  const sent = terminals.compact(req.params.id);
  return { ok: sent };
});

app.post<{ Params: { id: string } }>('/api/terminals/:id/popout', async (req) => {
  const body = z.object({ terminal: z.enum(['terminal', 'iterm']).optional() }).parse(req.body ?? {});
  try {
    return await terminals.popOutToNativeTerminal(req.params.id, body.terminal);
  } catch (e) {
    throw new HttpError(400, e instanceof Error ? e.message : String(e));
  }
});

app.delete<{ Params: { id: string } }>('/api/terminals/:id', async (req) => {
  if (!terminals.get(req.params.id)) throw new HttpError(404, 'No such terminal session');
  terminals.remove(req.params.id);
  return { ok: true };
});

app.post<{ Params: { id: string }; Querystring: { name?: string } }>('/api/terminals/:id/upload', async (req) => {
  const id = req.params.id;
  if (!terminals.get(id)) throw new HttpError(404, 'No such terminal session');
  const body = req.body;
  if (!Buffer.isBuffer(body) || body.length === 0) throw new HttpError(400, 'Empty upload');
  const safe = basename(String(req.query.name ?? 'file')).replace(/[^\w.\- ()]/g, '_').slice(0, 120) || 'file';
  const dir = join(tmpdir(), 'dopamine-drops', id.replace(/[^\w-]/g, '_'));
  mkdirSync(dir, { recursive: true });
  const path = join(dir, `${Date.now()}-${safe}`);
  writeFileSync(path, body);
  return { path };
});

app.get<{ Params: { id: string } }>('/api/terminals/:id/ws', { websocket: true }, (socket, req) => {
  const id = req.params.id;
  const sess = terminals.get(id);
  if (!sess) {
    socket.send(JSON.stringify({ type: 'error', message: 'Terminal session not found' }));
    socket.close();
    return;
  }

  const sendJson = (obj: Record<string, unknown>) => {
    if (socket.readyState === 1) {
      socket.send(JSON.stringify(obj));
    }
  };

  sendJson({ type: 'meta', session: sess });
  const replay = terminals.getScrollback(id);
  if (replay) {
    sendJson({ type: 'replay', data: replay });
  }

  const onData = (chunk: string) => sendJson({ type: 'data', data: chunk });
  const onExit = (code: number) => sendJson({ type: 'exit', code });

  terminals.events.on(`data:${id}`, onData);
  terminals.events.on(`exit:${id}`, onExit);

  socket.on('message', (raw: Buffer | string) => {
    try {
      const msg = JSON.parse(raw.toString()) as { type?: string; data?: string; cols?: number; rows?: number };
      if (msg.type === 'input' && typeof msg.data === 'string') {
        terminals.write(id, msg.data);
      } else if (msg.type === 'resize' && typeof msg.cols === 'number' && typeof msg.rows === 'number') {
        terminals.resize(id, msg.cols, msg.rows);
      }
    } catch {
      /* ignore invalid frames */
    }
  });

  socket.on('close', () => {
    terminals.events.off(`data:${id}`, onData);
    terminals.events.off(`exit:${id}`, onExit);
  });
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

const CustomCommentSchema = z.object({
  id: z.string(),
  file: z.string(),
  line: z.number().int(),
  side: z.enum(['L', 'R']),
  startLine: z.number().int().optional(),
  startSide: z.enum(['L', 'R']).optional(),
  body: z.string().min(1),
});

const DecisionBody = z.object({
  verdict: z.enum(['ok', 'bad']),
  chosenSuggestionIds: z.array(z.string()).default([]),
  customComments: z.array(CustomCommentSchema).default([]),
});

app.put<{ Params: { id: string; reelId: string } }>('/api/sessions/:id/decisions/:reelId', async (req) => {
  need(req.params.id);
  return sessions.decide(req.params.id, req.params.reelId, DecisionBody.parse(req.body));
});

app.put<{ Params: { id: string; reelId: string } }>('/api/sessions/:id/reels/:reelId/comments', async (req) => {
  need(req.params.id);
  const body = z.object({ customComments: z.array(CustomCommentSchema) }).parse(req.body ?? {});
  return sessions.setComments(req.params.id, req.params.reelId, body.customComments);
});

app.delete<{ Params: { id: string; reelId: string } }>('/api/sessions/:id/decisions/:reelId', async (req) => {
  need(req.params.id);
  return sessions.undo(req.params.id, req.params.reelId);
});

app.post<{ Params: { id: string } }>('/api/sessions/:id/faster', async (req) => {
  need(req.params.id);
  return sessions.faster(req.params.id);
});

app.post<{ Params: { id: string } }>('/api/sessions/:id/stop-generating', async (req) => {
  need(req.params.id);
  return sessions.stopGenerating(req.params.id);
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

const RewriteCommentBodySchema = z.object({
  kind: z.enum(['inline', 'overall']),
  currentBody: z.string().max(12_000).default(''),
  userPrompt: z.string().max(2_000).optional(),
  lang: LangSchema.optional(),
  recommendedEvent: z.enum(['APPROVE', 'COMMENT', 'REQUEST_CHANGES']).optional(),
  path: z.string().max(500).optional(),
  line: z.number().int().optional(),
  startLine: z.number().int().optional(),
  side: z.enum(['LEFT', 'RIGHT']).optional(),
  snippet: z
    .array(z.object({ no: z.number().int(), kind: z.enum(['add', 'del', 'ctx']), text: z.string() }))
    .max(40)
    .optional(),
  inlineItems: z
    .array(
      z.object({
        path: z.string(),
        line: z.number().int(),
        body: z.string(),
        severity: z.enum(['info', 'minor', 'major', 'blocker']).optional(),
      }),
    )
    .max(60)
    .optional(),
});

app.post<{ Params: { id: string } }>('/api/sessions/:id/comments/rewrite', async (req) => {
  need(req.params.id);
  const parsed = RewriteCommentBodySchema.parse(req.body ?? {});
  return sessions.rewriteComment(req.params.id, parsed);
});

app.get<{ Params: { id: string } }>('/api/sessions/:id/export.md', async (req, reply) => {
  const s = need(req.params.id);
  reply.type('text/markdown; charset=utf-8');
  return toMarkdown(s, buildPreview(s, sessions.filesOf(s.id)));
});

/* ===== Review Focus Bookmarks ===== */

app.get<{ Params: { id: string }; Querystring: { priority?: string; unresolved?: string } }>(
  '/api/sessions/:id/bookmarks',
  async (req) => {
    need(req.params.id);
    const priority = req.query.priority as 'low' | 'normal' | 'high' | undefined;
    const onlyUnresolved = req.query.unresolved === '1' || req.query.unresolved === 'true';
    return bookmarks.list(req.params.id, { priority, onlyUnresolved });
  },
);

app.post<{ Params: { id: string } }>('/api/sessions/:id/bookmarks', async (req, reply) => {
  need(req.params.id);
  const body = req.body as {
    file: string;
    line: number;
    side?: 'L' | 'R';
    note: string;
    priority?: 'low' | 'normal' | 'high';
  };
  const created = bookmarks.add(req.params.id, body);
  reply.code(201);
  return created;
});

app.patch<{ Params: { id: string; bookmarkId: string } }>(
  '/api/sessions/:id/bookmarks/:bookmarkId/toggle',
  async (req) => {
    need(req.params.id);
    const updated = bookmarks.toggleResolved(req.params.id, req.params.bookmarkId);
    if (!updated) throw new HttpError(404, 'Bookmark not found');
    return updated;
  },
);

app.delete<{ Params: { id: string; bookmarkId: string } }>(
  '/api/sessions/:id/bookmarks/:bookmarkId',
  async (req) => {
    need(req.params.id);
    const removed = bookmarks.remove(req.params.id, req.params.bookmarkId);
    if (!removed) throw new HttpError(404, 'Bookmark not found');
    return { ok: true };
  },
);

const PublishOverrideSchema = z.object({
  confirm: z.literal(true),
  event: z.enum(['APPROVE', 'COMMENT', 'REQUEST_CHANGES']).optional(),
  body: z.string().optional(),
  inline: z
    .array(
      z.object({
        path: z.string(),
        line: z.number().int(),
        side: z.enum(['LEFT', 'RIGHT']),
        startLine: z.number().int().optional(),
        startSide: z.enum(['LEFT', 'RIGHT']).optional(),
        body: z.string(),
      }),
    )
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
  const url = await publishPending(s, payload, parsed.event);
  if (s.generatingRound !== null || s.introPending) {
    sessions.stopGenerating(req.params.id);
  }
  return { url };
});

/* ===== GitHub CLI (gh) Diagnostics ===== */

app.get('/api/github/status', async (req) => {
  const query = z
    .object({ refresh: z.enum(['0', '1', 'true', 'false']).optional() })
    .parse(req.query ?? {});
  return getGitHubCliStatus(query.refresh === '1' || query.refresh === 'true');
});

/* ===== Jira CLI (acli) Read-Only Routes ===== */

const JiraScopeSchema = z.enum(['open', 'space_all', 'assigned', 'reported', 'recent', 'epics', 'backlog', 'custom']);

app.get('/api/jira/status', async (req) => {
  const query = z
    .object({ refresh: z.enum(['0', '1', 'true', 'false']).optional() })
    .parse(req.query ?? {});
  return getJiraStatus(query.refresh === '1' || query.refresh === 'true');
});

app.get('/api/jira/projects', async (req) => {
  const query = z
    .object({ refresh: z.enum(['0', '1', 'true', 'false']).optional() })
    .parse(req.query ?? {});
  return fetchJiraProjects(query.refresh === '1' || query.refresh === 'true');
});

app.get('/api/jira/issues', async (req) => {
  const query = z
    .object({
      scope: JiraScopeSchema.optional(),
      jql: z.string().max(2000).optional(),
      project: z.string().max(40).optional(),
      limit: z.coerce.number().int().min(1).max(150).optional(),
      refresh: z.enum(['0', '1', 'true', 'false']).optional(),
    })
    .parse(req.query ?? {});
  return fetchJiraIssues({
    scope: query.scope ?? 'open',
    jql: query.jql,
    project: query.project,
    limit: query.limit,
    refresh: query.refresh === '1' || query.refresh === 'true',
  });
});

app.get<{ Params: { key: string } }>('/api/jira/issues/:key', async (req) => {
  const query = z
    .object({ refresh: z.enum(['0', '1', 'true', 'false']).optional() })
    .parse(req.query ?? {});
  return fetchJiraIssueDetail(req.params.key, query.refresh === '1' || query.refresh === 'true');
});

app.get('/api/jira/boards', async (req) => {
  const query = z
    .object({
      name: z.string().max(300).optional(),
      project: z.string().max(40).optional(),
      projects: z.string().max(300).optional(),
      type: z.enum(['scrum', 'kanban', 'simple']).optional(),
      refresh: z.enum(['0', '1', 'true', 'false']).optional(),
    })
    .parse(req.query ?? {});
  const projects = query.projects
    ? query.projects
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    : undefined;
  return fetchJiraBoards({
    name: query.name,
    project: query.project,
    projects,
    type: query.type,
    refresh: query.refresh === '1' || query.refresh === 'true',
  });
});

app.get<{ Params: { id: string } }>('/api/jira/boards/:id/items', async (req) => {
  const boardId = Number(req.params.id);
  if (!Number.isInteger(boardId) || boardId <= 0) {
    throw new HttpError(400, 'Invalid board ID');
  }
  const query = z
    .object({
      sprintId: z.coerce.number().int().positive().optional(),
      projectKey: z.string().max(40).optional(),
      boardName: z.string().max(200).optional(),
      boardType: z.string().max(40).optional(),
      refresh: z.enum(['0', '1', 'true', 'false']).optional(),
    })
    .parse(req.query ?? {});
  return fetchJiraBoardItems({
    boardId,
    sprintId: query.sprintId,
    projectKey: query.projectKey,
    boardName: query.boardName,
    boardType: query.boardType,
    refresh: query.refresh === '1' || query.refresh === 'true',
  });
});

for (const sig of ['SIGINT', 'SIGTERM'] as const) {
  process.once(sig, () => {
    terminals.dispose();
    airflow.dispose();
    process.exit(0);
  });
}

await app.listen({ port: PORT, host: '127.0.0.1' });
console.log(`dopamine-coding API: http://127.0.0.1:${PORT} (engine: ${engineLabel})`);
