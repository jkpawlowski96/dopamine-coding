import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import type { z } from 'zod';
import { dcEnv } from '../env.js';
import { zodToJsonSchema } from './zodSchema.js';

/**
 * Wołamy binarkę wprost, nie funkcję zsh `claude` (ta dokłada --add-dir z innymi projektami).
 * Nadpisanie: DC_CLAUDE_BIN (legacy: DR_CLAUDE_BIN; używane też w testach z fake binarką).
 */
export function claudeBin(): string {
  const override = dcEnv('CLAUDE_BIN');
  if (override) return override;
  const local = path.join(homedir(), '.local', 'bin', 'claude');
  return existsSync(local) ? local : 'claude';
}

export interface ClaudeCall<T> {
  prompt: string;
  schema: z.ZodType<T>;
  cwd: string;
  model?: string;
  /** czytanie kodu repo (Read/Grep/Glob). false = czysta transformacja tekstu. */
  repoAccess: boolean;
  timeoutMs?: number;
  /** low | medium | high | xhigh | max — niżej = szybciej */
  effort?: string;
}

export interface ClaudeResult<T> {
  data: T;
  costUsd: number;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
}

export async function callClaude<T>(call: ClaudeCall<T>): Promise<ClaudeResult<T>> {
  const args = [
    '-p',
    '--output-format', 'json',
    '--json-schema', JSON.stringify(zodToJsonSchema(call.schema)),
    '--tools', call.repoAccess ? 'Read,Grep,Glob' : '',
    // Bez tego Claude Code ładuje definicje narzędzi MCP z konfiguracji użytkownika/enterprise:
    // ~160k tokenów narzutu na każde wywołanie zamiast ~5k.
    '--disallowedTools', 'mcp__*',
    '--setting-sources', '',
    '--disable-slash-commands',
    '--no-session-persistence',
    '--system-prompt', 'You are a precise, senior code review assistant. Answer only with the requested JSON.',
  ];
  if (call.model) args.push('--model', call.model);
  if (call.effort) args.push('--effort', call.effort);

  const raw = await new Promise<string>((resolve, reject) => {
    // ENABLE_CLAUDEAI_MCP_SERVERS=false: bez łączenia z konektorami claude.ai przy starcie (~1,4 s mniej)
    const env = { ...process.env, ENABLE_CLAUDEAI_MCP_SERVERS: 'false', DISABLE_AUTOUPDATER: '1' };
    const child = spawn(claudeBin(), args, { cwd: call.cwd, stdio: ['pipe', 'pipe', 'pipe'], env });
    let out = '';
    let err = '';
    let settled = false;
    const tSpawn = Date.now();
    const dbg = (m: string) => dcEnv('DEBUG') && console.warn(`[claude +${Date.now() - tSpawn}ms] ${m}`);
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      reject(new Error(`claude: timed out after ${(call.timeoutMs ?? 600_000) / 1000}s`));
    }, call.timeoutMs ?? 600_000);
    // Wynik jest gotowy ~2,5 s przed wyjściem procesu (CLI sprząta przy wyjściu): oddajemy go od razu,
    // gdy na stdout jest kompletny JSON, i kończymy proces.
    child.stdout.on('data', (d) => {
      if (!out) dbg('first stdout bytes');
      out += d;
      if (settled || !out.trimEnd().endsWith('}')) return;
      try {
        JSON.parse(out);
      } catch {
        return;
      }
      settled = true;
      clearTimeout(timer);
      dbg('result JSON complete');
      resolve(out);
      child.kill('SIGTERM');
    });
    child.stderr.on('data', (d) => (err += d));
    child.on('error', (e) => {
      clearTimeout(timer);
      reject(new Error(`Cannot start claude (${claudeBin()}): ${e.message}`));
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      dbg(`process closed (code ${code})`);
      if (settled) return;
      settled = true;
      if (code !== 0 && !out.trim()) reject(new Error(`claude exited with code ${code}: ${err.slice(0, 500)}`));
      else resolve(out);
    });
    child.stdin.end(call.prompt);
  });

  let envelope: any;
  try {
    envelope = JSON.parse(raw);
  } catch {
    throw new Error(`claude returned non-JSON: ${raw.slice(0, 300)}`);
  }
  if (dcEnv('DEBUG')) {
    const u = envelope.usage ?? {};
    console.warn(
      `[claude] total=${envelope.duration_ms}ms api=${envelope.duration_api_ms}ms ttft=${envelope.ttft_ms}ms turns=${envelope.num_turns} ` +
        `in=${u.input_tokens}+cache_w=${u.cache_creation_input_tokens}+cache_r=${u.cache_read_input_tokens} out=${u.output_tokens} ` +
        `thinking=${u.output_tokens_details?.thinking_tokens ?? '-'} model=${Object.keys(envelope.modelUsage ?? {}).join(',')}`,
    );
  }
  if (envelope.is_error) throw new Error(`claude error: ${String(envelope.result ?? envelope.subtype).slice(0, 500)}`);

  // structured_output to pole z --json-schema; fallback: spróbuj sparsować `result`
  let payload = envelope.structured_output;
  if (payload === undefined && typeof envelope.result === 'string') {
    try {
      payload = JSON.parse(envelope.result);
    } catch {
      /* obsłużone niżej */
    }
  }
  if (payload === undefined) throw new Error('claude returned no structured_output');

  const parsed = call.schema.safeParse(payload);
  if (!parsed.success) {
    throw new Error(`AI answer does not match the schema: ${parsed.error.issues.slice(0, 3).map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`);
  }
  const u = envelope.usage ?? {};
  const inputTokens = Number(u.input_tokens ?? 0) + Number(u.cache_creation_input_tokens ?? 0);
  const outputTokens = Number(u.output_tokens ?? 0);
  const cacheReadTokens = Number(u.cache_read_input_tokens ?? 0);
  return {
    data: parsed.data,
    costUsd: Number(envelope.total_cost_usd ?? 0),
    inputTokens,
    outputTokens,
    cacheReadTokens,
  };
}
