import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import type { AiModelOption } from '@dr/shared';
import type { z } from 'zod';
import { dcEnv } from '../env.js';
import { zodToJsonSchema } from './zodSchema.js';

/**
 * Ścieżka do binarki `agy` (Antigravity CLI).
 * Nadpisanie: DC_AGY_BIN (legacy: DR_AGY_BIN; używane też w testach z fake binarką).
 */
export function agyBin(): string {
  const override = dcEnv('AGY_BIN');
  if (override) return override;
  const local = path.join(homedir(), '.local', 'bin', 'agy');
  return existsSync(local) ? local : 'agy';
}

export interface AgyCall<T> {
  prompt: string;
  schema: z.ZodType<T>;
  cwd: string;
  model?: string;
  /** czytanie kodu repo. false = szybka transformacja tekstu bez wywoływania narzędzi. */
  repoAccess: boolean;
  timeoutMs?: number;
  /** low | medium | high | xhigh | max — niżej = szybciej */
  effort?: string;
}

export interface AgyResult<T> {
  data: T;
  costUsd: number;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
}

function parseJsonEnvelope(raw: string): any {
  const trimmed = raw.trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    const lines = trimmed.split(/\r?\n/);
    for (let i = lines.length - 1; i >= 0; i--) {
      const line = lines[i].trim();
      if (line.startsWith('{') && line.endsWith('}')) {
        try {
          return JSON.parse(line);
        } catch {
          /* spróbuj wcześniejszą linię */
        }
      }
    }
    throw new Error(`agy returned non-JSON: ${trimmed.slice(0, 300)}`);
  }
}

function extractFallbackJson(text: string): unknown {
  const trimmed = text.trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    /* szukaj bloku ```json ... ``` albo obiektu JSON na końcu tekstu */
  }
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced) {
    try {
      return JSON.parse(fenced[1].trim());
    } catch {
      /* spróbuj niżej */
    }
  }
  const start = trimmed.indexOf('{');
  const end = trimmed.lastIndexOf('}');
  if (start !== -1 && end > start) {
    try {
      return JSON.parse(trimmed.slice(start, end + 1));
    } catch {
      /* brak poprawnego JSON */
    }
  }
  return undefined;
}

export async function callAgy<T>(call: AgyCall<T>): Promise<AgyResult<T>> {
  const preamble = call.repoAccess
    ? 'You are a precise, senior code review assistant. Answer only with the requested JSON.'
    : 'You are a precise, senior code review assistant. Do not call any tools or read files; answer directly from the prompt below using only the requested JSON.';
  const fullPrompt = `${preamble}\n\n${call.prompt}`;

  const args = [
    '--output-format', 'json',
    '--json-schema', JSON.stringify(zodToJsonSchema(call.schema)),
    '--disable-slash-commands',
  ];
  if (call.model) args.push('--model', call.model);
  if (call.effort) args.push('--effort', call.effort);
  args.push(`--print=${fullPrompt}`);

  const raw = await new Promise<string>((resolve, reject) => {
    const child = spawn(agyBin(), args, { cwd: call.cwd, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    let err = '';
    let settled = false;
    const tSpawn = Date.now();
    const dbg = (m: string) => dcEnv('DEBUG') && console.warn(`[agy +${Date.now() - tSpawn}ms] ${m}`);
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      child.kill('SIGKILL');
      reject(new Error(`agy: timed out after ${(call.timeoutMs ?? 600_000) / 1000}s`));
    }, call.timeoutMs ?? 600_000);

    child.stdout.on('data', (d) => {
      if (!out) dbg('first stdout bytes');
      out += d;
    });
    child.stderr.on('data', (d) => (err += d));
    child.on('error', (e) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(new Error(`Cannot start agy (${agyBin()}): ${e.message}`));
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      dbg(`process closed (code ${code})`);
      if (settled) return;
      settled = true;
      if (code !== 0 && !out.trim()) reject(new Error(`agy exited with code ${code}: ${err.slice(0, 500)}`));
      else resolve(out);
    });
  });

  const envelope = parseJsonEnvelope(raw);
  if (dcEnv('DEBUG')) {
    const u = envelope.usage ?? {};
    console.warn(
      `[agy] total=${Math.round(Number(envelope.duration_seconds ?? 0) * 1000)}ms turns=${envelope.num_turns ?? '-'} ` +
        `in=${u.input_tokens ?? '-'} cache_r=${u.cache_read_tokens ?? '-'} out=${u.output_tokens ?? '-'} ` +
        `thinking=${u.thinking_tokens ?? '-'} model=${call.model ?? 'default'}`,
    );
  }
  if (envelope.status === 'ERROR' || envelope.is_error || envelope.error) {
    throw new Error(`agy error: ${String(envelope.error ?? envelope.response ?? envelope.status).slice(0, 500)}`);
  }

  let payload = envelope.structured_output;
  if (payload === undefined && typeof envelope.response === 'string') {
    payload = extractFallbackJson(envelope.response);
  }
  if (payload === undefined) throw new Error('agy returned no structured_output');

  const parsed = call.schema.safeParse(payload);
  if (!parsed.success) {
    throw new Error(`AI answer does not match the schema: ${parsed.error.issues.slice(0, 3).map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`);
  }
  const u = envelope.usage ?? {};
  const inputTokens = Number(u.input_tokens ?? 0);
  const outputTokens = Number(u.output_tokens ?? 0);
  const cacheReadTokens = Number(u.cache_read_tokens ?? u.cache_read_input_tokens ?? 0);
  return {
    data: parsed.data,
    costUsd: Number(envelope.total_cost_usd ?? 0),
    inputTokens,
    outputTokens,
    cacheReadTokens,
  };
}

function classifyAgyModel(id: string): { group: string; emoji: string } {
  const lower = id.toLowerCase();
  const effortEmoji = lower.includes('xhigh') || lower.includes('high') || lower.includes('opus')
    ? '🧠'
    : lower.includes('low') || lower.includes('haiku')
      ? '⚡'
      : '🎯';
  if (lower.startsWith('gemini-4-neon')) return { group: 'Gemini 4 Neon', emoji: effortEmoji };
  if (lower.startsWith('gemini-4-carbon')) return { group: 'Gemini 4 Carbon', emoji: effortEmoji };
  if (lower.startsWith('gemini-4-hydrogen')) return { group: 'Gemini 4 Hydrogen', emoji: effortEmoji };
  if (lower.includes('orchestrator')) return { group: 'Orchestrator', emoji: '🎼' };
  if (lower.startsWith('claude-')) return { group: 'Claude (via Antigravity)', emoji: effortEmoji };
  if (lower.startsWith('gemini-')) return { group: 'Gemini', emoji: effortEmoji };
  return { group: 'Other', emoji: '✨' };
}

/** Parsuje wyjście `agy models` (łącznie ze spinnerem z \r i kodami ANSI). */
export function parseAgyModels(raw: string): AiModelOption[] {
  const clean = raw.replace(/\x1b\[[0-9;?]*[a-zA-Z]/g, '');
  const seen = new Set<string>();
  const out: AiModelOption[] = [];
  for (const rawLine of clean.split('\n')) {
    const line = (rawLine.split('\r').pop() ?? '').trim();
    const m = line.match(/^([a-z0-9][a-z0-9._-]+)\s{2,}(.+)$/i);
    if (!m) continue;
    const [, id, label] = m;
    if (seen.has(id)) continue;
    seen.add(id);
    const { group, emoji } = classifyAgyModel(id);
    out.push({ id, label: label.trim(), emoji, group });
  }
  return out;
}

const MODEL_CACHE_TTL_MS = 5 * 60_000;
let modelCache: { bin: string; at: number; models: AiModelOption[] } | null = null;

/** Pobiera listę modeli dostępnych w lokalnym `agy` (z krótkim cache w pamięci). */
export async function listAgyModels(timeoutMs = 12_000): Promise<AiModelOption[]> {
  const bin = agyBin();
  if (modelCache && modelCache.bin === bin && Date.now() - modelCache.at < MODEL_CACHE_TTL_MS) {
    return modelCache.models;
  }
  const raw = await new Promise<string>((resolve, reject) => {
    const child = spawn(bin, ['models'], { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    let err = '';
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      child.kill('SIGKILL');
      reject(new Error('agy models timed out'));
    }, timeoutMs);
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (err += d));
    child.on('error', (e) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(e);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (settled) return;
      settled = true;
      if (code !== 0 && !out.trim()) reject(new Error(err || `agy models exited with code ${code}`));
      else resolve(out);
    });
  });
  const models = parseAgyModels(raw);
  if (models.length) modelCache = { bin, at: Date.now(), models };
  return models;
}
