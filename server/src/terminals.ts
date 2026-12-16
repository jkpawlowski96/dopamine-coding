import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { StringDecoder } from 'node:string_decoder';
import { fileURLToPath } from 'node:url';
import type {
  AiTerminalProvider,
  AiTerminalSession,
  AiTerminalsSnapshot,
  CreateAiTerminalRequest,
  DiscoveredRepo,
  HistoricalAiSession,
  HistoricalAiSessionsResponse,
  LaunchTerminalResponse,
  TerminalApp,
} from '@dr/shared';
import { dcEnv } from './env.js';
import { expandHome, extractGithubReposFromGitConfig, launchInTerminal, shellQuote } from './localAction.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PTY_BRIDGE_PATH = path.join(__dirname, 'ptyBridge.py');

/** Maksymalny rozmiar ring-buffera scrollbacku na jedną sesję (bajty UTF-8). */
const MAX_SCROLLBACK_BYTES = 262_144;
/** Po tylu ms ciszy na wyjściu sesja Shell przechodzi ze statusu `running` w `idle`. */
const IDLE_AFTER_MS = 4_500;
/** Po tylu ms ciszy na wyjściu sesja AI (`claude` / `agy`) przechodzi w `idle` (gotowy na input). */
const AI_IDLE_AFTER_MS = 2_200;
/** Okno po `resize` (SIGWINCH), w którym przerysowanie ekranu TUI nie może wybudzać stanu `Busy`. */
const RESIZE_REDRAW_GRACE_MS = 2_500;
/** Jak długo terminal AI mruga po zakończeniu pracy / prośbie o wybór, zanim sam przestanie. */
const ATTENTION_BLINK_MS = 5_000;
/** Minimalny odstęp między eventami SSE wywołanymi samą zmianą szacunkowego kosztu. */
const COST_EMIT_THROTTLE_MS = 1_500;
/** Minimalny odstęp między odczytami pliku JSONL Claude Code dla dokładnego zużycia kontekstu. */
const CLAUDE_JSONL_POLL_MS = 4_000;

/** Zwraca domyślny limit okna kontekstowego (w tokenach) dla providera i modelu (w tym modele 1M). */
export function contextLimitForModel(provider: AiTerminalProvider, model?: string): number {
  const m = (model ?? '').toLowerCase();
  if (/(?:\[1m\]|\b1m\b|1000k|1_000_000|1000000)/i.test(m)) return 1_000_000;
  if (provider === 'agy') {
    if (m.includes('claude') && !m.includes('1m')) return 200_000;
    // Gemini 4 (Neon / Carbon / Hydrogen) i domyślny Antigravity = 1M kontekstu
    return 1_000_000;
  }
  if (provider === 'claude') {
    // Claude Code: standardowo 200k, warianty 1M wykryte wyżej
    return 200_000;
  }
  return 200_000;
}

export interface ParsedCliContext {
  contextUsed?: number;
  contextLimit?: number;
  contextPercent?: number;
  compacted?: boolean;
  detectedModel?: string;
}

function parseTokenCount(numStr: string, unit?: string): number | undefined {
  const base = Number.parseFloat(numStr.replace(/,/g, ''));
  if (!Number.isFinite(base) || base < 0) return undefined;
  const u = (unit ?? '').toLowerCase();
  const mult = u === 'm' ? 1_000_000 : u === 'k' ? 1_000 : 1;
  const val = Math.round(base * mult);
  return val >= 0 && val <= 10_000_000 ? val : undefined;
}

/**
 * Parsuje zużycie okna kontekstowego, limit modelu (np. 200k / 1M), procent pozostały do
 * auto-compact oraz zdarzenia `/compact` z tekstu wyjściowego Claude Code i Antigravity CLI.
 */
export function parseCliContextFromText(cleanText: string): ParsedCliContext {
  let contextUsed: number | undefined;
  let contextLimit: number | undefined;
  let contextPercent: number | undefined;
  let compacted = false;
  let detectedModel: string | undefined;

  // 1. Jawny ułamek np. `142k/200k`, `310.5k / 1M`, `42,000 / 200,000 tokens`
  const ratioRe = /(\d+(?:,\d{3})*(?:\.\d+)?)\s*([kKmM])?\s*\/\s*(\d+(?:,\d{3})*(?:\.\d+)?)\s*([kKmM])\b(?:\s*(?:tokens?|tok|ctx|context))?/gi;
  let rm: RegExpExecArray | null;
  while ((rm = ratioRe.exec(cleanText)) !== null) {
    const used = parseTokenCount(rm[1], rm[2] ?? (rm[4]?.toLowerCase() === 'k' && Number.parseFloat(rm[1]) < 1000 ? undefined : undefined));
    const limit = parseTokenCount(rm[3], rm[4]);
    if (used !== undefined && limit !== undefined && limit >= 16_000 && limit <= 2_500_000 && used <= limit * 1.15) {
      contextUsed = used;
      contextLimit = limit;
      contextPercent = Math.min(100, Math.max(0, Math.round((used / limit) * 100)));
    }
  }

  // 2. Procent pozostały do auto-compact (Claude Code: "Context left until auto-compact: 14%" / "18% context left")
  const leftPatterns = [
    /context\s+(?:left|remaining)\s*(?:until\s+(?:auto-?)?compact)?\s*[:=]?\s*(\d{1,3}(?:\.\d+)?)\s*%/gi,
    /(\d{1,3}(?:\.\d+)?)\s*%\s*(?:of\s+)?context\s+(?:left|remaining)(?:\s+until\s+(?:auto-?)?compact)?/gi,
  ];
  for (const re of leftPatterns) {
    let lm: RegExpExecArray | null;
    while ((lm = re.exec(cleanText)) !== null) {
      const left = Number.parseFloat(lm[1]);
      if (Number.isFinite(left) && left >= 0 && left <= 100) {
        contextPercent = Math.min(100, Math.max(0, Math.round(100 - left)));
      }
    }
  }

  // 3. Jawny procent zużycia kontekstu (np. "context: 68%", "ctx 72%", "64% context used")
  const usedPctPatterns = [
    /(?:context|ctx)\s*(?:window|usage|used)?\s*[:=]\s*(\d{1,3}(?:\.\d+)?)\s*%/gi,
    /(?:context|ctx)\s+(\d{1,3}(?:\.\d+)?)\s*%/gi,
    /(\d{1,3}(?:\.\d+)?)\s*%\s*(?:of\s+)?(?:context|ctx)\s*(?:used|window|full)?/gi,
  ];
  for (const re of usedPctPatterns) {
    let pm: RegExpExecArray | null;
    while ((pm = re.exec(cleanText)) !== null) {
      const pct = Number.parseFloat(pm[1]);
      if (Number.isFinite(pct) && pct >= 0 && pct <= 100) {
        contextPercent = Math.round(pct);
      }
    }
  }

  // 4. Wykrycie operacji `/compact` / auto-compact
  if (/(?:compacted\s+(?:conversation|context|history)|conversation\s+compacted|context\s+compacted|auto-?compact(?:ing|ed)\s+conversation|summary\s+compacted)/i.test(cleanText)) {
    compacted = true;
  }

  // 5. Wykrycie aktywnego modelu z banera lub `/model` (w tym `[1m]`)
  const modelRe = /\b((?:claude-(?:opus|sonnet|haiku)-[0-9a-z.-]+(?:\[1m\])?)|(?:gemini-[0-9a-z.-]+)|(?:(?:opus|sonnet|haiku)\s+\d(?:\.\d)?(?:\s*\(1M(?:\s+context)?\))?))\b/gi;
  let mm: RegExpExecArray | null;
  while ((mm = modelRe.exec(cleanText)) !== null) {
    detectedModel = mm[1].trim();
  }

  return { contextUsed, contextLimit, contextPercent, compacted, detectedModel };
}

/**
 * Ocenia, czy chunk wyjścia PTY z terminala AI (`claude` / `agy`) reprezentuje realną pracę AI,
 * czy jedynie niewidoczny szum TUI (miganie kursora, focus events, puste ramki, echo pisania użytkownika).
 */
export function isMeaningfulAiActivity(
  rawText: string,
  opts: { isCurrentlyRunning: boolean; aiTurns: number; sinceUserSubmitMs: number; sinceResizeMs?: number },
): boolean {
  // Przerysowanie TUI po zmianie rozmiaru okna / układu siatki (SIGWINCH) to nie praca AI
  if (opts.sinceResizeMs !== undefined && opts.sinceResizeMs < RESIZE_REDRAW_GRACE_MS) {
    return false;
  }

  const clean = stripAnsi(rawText).replace(/[\x00-\x1f\x7f]/g, '');
  const meaningful = clean.replace(/[\s─━│┃╭╮╰╯┌┐└┘├┤┬┴┼❯›>]+/g, '');
  // Czyste sekwencje ANSI / kursory / puste ramki — nigdy nie są aktywnością AI
  if (meaningful.length === 0) return false;

  // Świeży terminal bez żadnego wysłanego promptu — nigdy nie udaje `Busy`
  if (opts.aiTurns === 0) return false;

  // Gdy terminal właśnie pracuje: wystarczy dowolny widoczny tekst (nie tylko ANSI), żeby podtrzymać `running`
  if (opts.isCurrentlyRunning) return meaningful.length >= 2;

  // Gdy terminal jest `idle`:
  // 1) Zaraz po Enterze użytkownika (do 4s) wyjście z PTY budzi `running`
  if (opts.sinceUserSubmitMs <= 4_000) return meaningful.length >= 2;

  // 2) Bez świeżego Entera budź `running` WYŁĄCZNIE dla jawnego spinnera pracy (nigdy dla zwykłego przerysowania ekranu)
  if (/[⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏]\s*[A-Za-zÀ-ž]{2,}/.test(clean)) return true;
  return false;
}

/** Wykrywa w czystym wyjściu CLI, czy Claude Code / Antigravity pyta użytkownika o zgodę / interakcję. */
export function detectCliPermissionPrompt(cleanText: string): boolean {
  return /(?:do\s+you\s+want\s+to\s+(?:proceed|continue|run|allow|make\s+this\s+edit)|allow\s+(?:once|for\s+this\s+session|always)|yes,\s*allow|esc\s+to\s+cancel|enter\s+to\s+confirm|press\s+enter\s+to\s+continue|approve\s+(?:this|command|tool)|confirm\s+(?:action|execution)|\[[yY]\/[nN]\]|\([yY]\/[nN]\)|waiting\s+for\s+(?:your\s+)?(?:input|approval|confirmation))/i.test(
    cleanText,
  );
}

/** Usuwa sekwencje sterujące ANSI/OSC z outputu PTY do lekkiego parsowania kosztu/tokenów. */
export function stripAnsi(input: string): string {
  return input
    .replace(/\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g, '')
    .replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, '')
    .replace(/\x1b[@-Z\\-_]/g, '');
}

/**
 * Wyciąga dokładny koszt (USD) i/lub liczbę tokenów, jeśli CLI (Claude Code / Antigravity)
 * wypisało je na ekranie (np. pasek statusu, `/cost`, podsumowanie tury).
 */
export function parseCliCostFromText(cleanText: string): { costUsd?: number; tokensTotal?: number } {
  let costUsd: number | undefined;
  let tokensTotal: number | undefined;

  const costPatterns = [
    /(?:total\s+cost|session\s+cost|cost)\s*[:=]\s*\$(\d+(?:\.\d{1,5})?)/gi,
    /\$(\d+\.\d{2,5})\s*(?:usd|cost|spent)/gi,
  ];
  for (const re of costPatterns) {
    let m: RegExpExecArray | null;
    while ((m = re.exec(cleanText)) !== null) {
      const val = Number.parseFloat(m[1]);
      if (Number.isFinite(val) && val >= 0 && val < 500) {
        costUsd = Math.max(costUsd ?? 0, val);
      }
    }
  }

  const tokRe = /(\d+(?:\.\d+)?)\s*([kKmM])?\s*(?:tokens?|tok\b)/gi;
  let tm: RegExpExecArray | null;
  while ((tm = tokRe.exec(cleanText)) !== null) {
    const base = Number.parseFloat(tm[1]);
    const mult = tm[2]?.toLowerCase() === 'm' ? 1_000_000 : tm[2]?.toLowerCase() === 'k' ? 1_000 : 1;
    const total = Math.round(base * mult);
    if (Number.isFinite(total) && total > 0 && total < 50_000_000) {
      tokensTotal = Math.max(tokensTotal ?? 0, total);
    }
  }

  return { costUsd, tokensTotal };
}

const GENERIC_SESSION_NAMES = new Set([
  'claude',
  'claude code',
  'antigravity',
  'antigravity cli',
  'agy',
  'terminal',
  'shell',
  'zsh',
  'bash',
  'sh',
  'fish',
  'node',
  'tmux',
  'new session',
  'new conversation',
  'untitled',
  'untitled session',
  'loading',
  'loading...',
  'thinking',
  'thinking...',
]);

/** Czyści i waliduje nazwę sesji wyciągniętą z OSC 0/2 lub tekstu CLI (Claude Code / Antigravity). */
export function normalizeCliSessionName(raw: string): string | undefined {
  let s = raw
    // Usuń znaki kontrolne i ramki TUI na końcach
    .replace(/[\x00-\x1f\x7f]/g, ' ')
    // Usuń początkowe ikony spinnerów Braille'a, gwiazdki Claude Code (✳ ✦ ⠐ ⠋) i symbole statusu
    .replace(/^[\s\u2800-\u28ff✳✦✧✶✷✸✹✺✻✽●◉○◆◇▸▶❯🤖✨⚡🪄•·—–\-:|]+/u, '')
    // Usuń prefiks nazwy narzędzia (np. "Claude Code: ...", "Antigravity — ...", "agy · ...")
    .replace(/^(?:claude\s*code|claude|antigravity\s*cli|antigravity|agy)\s*[:—–\-|·•]\s*/i, '')
    // Usuń sufiks nazwy narzędzia (np. "... — Claude Code", "... | Antigravity")
    .replace(/\s*[:—–\-|·•]\s*(?:claude\s*code|claude|antigravity\s*cli|antigravity|agy)$/i, '')
    // Usuń okalające cudzysłowy oraz końcowe znaki ramek / myślniki
    .replace(/^["'“”«»`]+|["'“”«»`]+$/g, '')
    .replace(/[\s─━│┃╭╮╰╯┌┐└┘├┤┬┴┼]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (s.length < 2 || s.length > 120) return undefined;
  const lower = s.toLowerCase();
  if (GENERIC_SESSION_NAMES.has(lower)) return undefined;
  // Ignoruj surowe ścieżki katalogów, prompt user@host:path oraz same numery wersji
  if (/^(?:\/|~\/|\.\/|[a-zA-Z]:\\)/.test(s)) return undefined;
  if (/^[\w.-]+@[\w.-]+\s*:/.test(s)) return undefined;
  if (/^v?\d+\.\d+(?:\.\d+)?$/.test(s)) return undefined;
  return s;
}

/** Wyciąga ostatnią sensowną nazwę sesji z sekwencji tytułu okna terminala (OSC 0 / OSC 2). */
export function parseCliSessionNameFromRaw(rawText: string): string | undefined {
  const re = /\x1b\](?:0|2);([^\x07\x1b]*)(?:\x07|\x1b\\)/g;
  let last: string | undefined;
  let m: RegExpExecArray | null;
  while ((m = re.exec(rawText)) !== null) {
    const cleaned = normalizeCliSessionName(m[1]);
    if (cleaned) last = cleaned;
  }
  return last;
}

/** Wyciąga nazwę sesji z jawnych komunikatów tekstowych CLI (np. `/rename`, `/resume`). */
export function parseCliSessionNameFromText(cleanText: string): string | undefined {
  const patterns = [
    /(?:session|conversation|chat)\s+renamed\s+to\s*:\s*([^\r\n]+)/gi,
    /renamed\s+(?:session|conversation|chat)\s+to\s*:?\s*([^\r\n]+)/gi,
    /resum(?:ing|ed)\s+(?:session|conversation)\s*:\s*([^\r\n]+)/gi,
    /(?:conversation|session)\s+(?:title|name)\s*:\s*([^\r\n]+)/gi,
  ];
  let last: string | undefined;
  for (const re of patterns) {
    let m: RegExpExecArray | null;
    while ((m = re.exec(cleanText)) !== null) {
      const cleaned = normalizeCliSessionName(m[1]);
      if (cleaned) last = cleaned;
    }
  }
  return last;
}

/** Szacunkowa stawka za 1M tokenów (USD) dobrana wg providera i modelu. */
function ratePerMillionTokens(provider: AiTerminalProvider, model?: string): { input: number; output: number } {
  const m = (model ?? '').toLowerCase();
  if (provider === 'claude') {
    if (m.includes('opus')) return { input: 15, output: 75 };
    if (m.includes('haiku')) return { input: 0.8, output: 4 };
    return { input: 3, output: 15 }; // Sonnet default
  }
  // Antigravity (Gemini / Claude routed)
  if (m.includes('opus')) return { input: 15, output: 75 };
  if (m.includes('sonnet')) return { input: 3, output: 15 };
  if (m.includes('carbon') || m.includes('flash')) return { input: 0.5, output: 2 };
  return { input: 1.25, output: 10 }; // Gemini Pro/Neon default
}

interface LiveTerminal {
  session: AiTerminalSession;
  proc: ChildProcess | null;
  scrollback: string;
  idleTimer: ReturnType<typeof setTimeout> | null;
  attentionTimer: ReturnType<typeof setTimeout> | null;
  /** Numer tury (`aiTurns`), dla której alert 5s został już pokazany (żeby nie mrugał ponownie dla tej samej tury). */
  attentionNotifiedTurn: number;
  /** Timestamp ostatniego zatwierdzenia promptu przez użytkownika (Enter) — odróżnia realną pracę AI od szumu TUI/echa. */
  lastUserSubmitAt: number;
  /** Timestamp ostatniego `resize` (SIGWINCH) — ignoruje przerysowanie ekranu przy zmianie układu 1×1 / 2×2. */
  lastResizeAt: number;
  lineBuf: string;
  /** Zapamiętane żądanie startowe (używane przy Restart). */
  originReq: CreateAiTerminalRequest;
  /** Liczniki aktywności AI do szacowania kosztu przed wypisaniem dokładnego $ przez CLI. */
  aiInputChars: number;
  aiOutputChars: number;
  aiTurns: number;
  lastCostEmitAt: number;
  lastClaudeJsonlCheckAt: number;
  lastCompactedAt: number;
  /** Wyłączne ID pliku sesji CLI (`claude` uuid / `agy` brain uuid) przypisane 1-do-1 do tego terminala. */
  boundSessionId?: string;
  /** Zbiór ID sesji CLI obecnych na dysku PRZED uruchomieniem tego terminala (zapobiega podkradaniu cudzych sesji). */
  knownIdsBeforeSpawn: Set<string>;
  /** Małe bufory ogonowe do parsowania sekwencji OSC 0/2 i linii `/rename` rozdzielonych między chunki PTY. */
  oscTail: string;
  cleanTail: string;
}

function resolvePythonBin(): string | null {
  for (const bin of ['/usr/bin/python3', 'python3']) {
    try {
      const res = spawnSync(bin, ['-c', 'import pty, termios, select'], { stdio: 'ignore', timeout: 3000 });
      if (res.status === 0) return bin;
    } catch {
      /* spróbuj kolejny */
    }
  }
  return null;
}

function detectTmux(): boolean {
  try {
    const res = spawnSync('tmux', ['-V'], { stdio: 'ignore', timeout: 2500 });
    return res.status === 0;
  } catch {
    return false;
  }
}

export function discoverLocalRepos(): DiscoveredRepo[] {
  const home = homedir();
  const extra = (dcEnv('REPOS_DIR') ?? '')
    .split(/[:,]/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map(expandHome);

  const roots = [
    ...extra,
    path.dirname(process.cwd()),
    path.join(home, 'workspace'),
    path.join(home, 'work'),
    path.join(home, 'src'),
    path.join(home, 'code'),
    path.join(home, 'dev'),
    path.join(home, 'projects'),
    path.join(home, 'repos'),
  ];

  const seenRoots = new Set<string>();
  const seenPaths = new Set<string>();
  const repos: DiscoveredRepo[] = [];

  for (const rawRoot of roots) {
    const root = path.resolve(rawRoot);
    if (seenRoots.has(root)) continue;
    seenRoots.add(root);
    let entries;
    try {
      if (!existsSync(root) || !statSync(root).isDirectory()) continue;
      entries = readdirSync(root, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const ent of entries) {
      if (!ent.isDirectory() || ent.name.startsWith('.')) continue;
      const dirPath = path.join(root, ent.name);
      if (seenPaths.has(dirPath)) continue;
      const gitConfig = path.join(dirPath, '.git', 'config');
      if (!existsSync(gitConfig)) continue;
      seenPaths.add(dirPath);
      let slug: string | undefined;
      try {
        const cfg = readFileSync(gitConfig, 'utf8');
        slug = extractGithubReposFromGitConfig(cfg)[0];
      } catch {
        /* ignore */
      }
      repos.push({ name: ent.name, path: dirPath, slug });
    }
  }

  return repos.sort((a, b) => a.name.localeCompare(b.name));
}

/** Koduje ścieżkę projektu dokładnie tak jak Claude Code (`~/.claude/projects/<encoded>`). */
function encodeClaudeProjectDir(cwd: string): string {
  return cwd.replace(/[^a-zA-Z0-9-]/g, '-');
}

function cleanHistoryTitle(raw?: string): string | undefined {
  if (!raw) return undefined;
  const s = raw
    .replace(/<[^>]+>/g, ' ')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (s.length < 2) return undefined;
  return s.length > 96 ? `${s.slice(0, 93)}…` : s;
}

function extractTextFromMessageContent(content: unknown): string | undefined {
  if (typeof content === 'string') return cleanHistoryTitle(content);
  if (Array.isArray(content)) {
    for (const part of content) {
      if (part && typeof part === 'object' && 'type' in part && (part as { type?: string }).type === 'text' && 'text' in part) {
        const text = cleanHistoryTitle(String((part as { text?: unknown }).text ?? ''));
        if (text) return text;
      }
    }
  }
  return undefined;
}

function parseClaudeJsonlMeta(filePath: string): {
  cwd?: string;
  title?: string;
  model?: string;
  contextUsed?: number;
  contextLimit?: number;
  messageCount: number;
} {
  let raw: string;
  try {
    const st = statSync(filePath);
    if (st.size === 0) return { messageCount: 0 };
    // Czytamy początek (tytuł, cwd) + końcówkę (ostatnie zużycie tokenów i ewentualny summary)
    const full = readFileSync(filePath, 'utf8');
    raw = full.length > 512_000 ? `${full.slice(0, 64_000)}\n${full.slice(-192_000)}` : full;
  } catch {
    return { messageCount: 0 };
  }

  let cwd: string | undefined;
  let customTitle: string | undefined;
  let summaryTitle: string | undefined;
  let firstUserTitle: string | undefined;
  let model: string | undefined;
  let contextUsed: number | undefined;
  let messageCount = 0;

  for (const line of raw.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || !trimmed.startsWith('{')) continue;
    let obj: Record<string, unknown>;
    try {
      obj = JSON.parse(trimmed) as Record<string, unknown>;
    } catch {
      continue;
    }
    if (!cwd && typeof obj.cwd === 'string' && obj.cwd.trim()) {
      cwd = obj.cwd.trim();
    }
    if (obj.type === 'custom-title' && typeof obj.customTitle === 'string') {
      customTitle = cleanHistoryTitle(obj.customTitle) ?? customTitle;
    }
    if (obj.type === 'summary' && typeof obj.summary === 'string') {
      summaryTitle = cleanHistoryTitle(obj.summary) ?? summaryTitle;
    }
    if (obj.type === 'user') {
      messageCount++;
      if (!firstUserTitle && obj.message && typeof obj.message === 'object') {
        const msg = obj.message as Record<string, unknown>;
        const t = extractTextFromMessageContent(msg.content);
        if (t && !t.startsWith('Caveat:') && !t.startsWith('[Request interrupted')) {
          firstUserTitle = t;
        }
      }
    } else if (obj.type === 'assistant' && obj.message && typeof obj.message === 'object') {
      messageCount++;
      const msg = obj.message as Record<string, unknown>;
      if (typeof msg.model === 'string' && msg.model.trim()) {
        model = msg.model.trim();
      }
      if (msg.usage && typeof msg.usage === 'object') {
        const u = msg.usage as Record<string, unknown>;
        const inp = typeof u.input_tokens === 'number' ? u.input_tokens : 0;
        const cacheRead = typeof u.cache_read_input_tokens === 'number' ? u.cache_read_input_tokens : 0;
        const cacheCreate = typeof u.cache_creation_input_tokens === 'number' ? u.cache_creation_input_tokens : 0;
        const out = typeof u.output_tokens === 'number' ? u.output_tokens : 0;
        const totalCtx = inp + cacheRead + cacheCreate + out;
        if (totalCtx > 0) contextUsed = totalCtx;
      }
    }
  }

  const contextLimit = contextUsed !== undefined ? contextLimitForModel('claude', model) : undefined;
  return {
    cwd,
    title: customTitle ?? summaryTitle ?? firstUserTitle,
    model,
    contextUsed,
    contextLimit,
    messageCount,
  };
}

/** Zwraca zbiór istniejących ID sesji CLI na dysku dla danego providera (snapshot przed startem terminala). */
export function snapshotExistingCliSessionIds(
  provider: AiTerminalProvider,
  cwd: string,
  opts: { claudeProjectsRoot?: string; agyBrainDirs?: string[] } = {},
): Set<string> {
  const ids = new Set<string>();
  const home = homedir();
  if (provider === 'claude') {
    const root = opts.claudeProjectsRoot ?? path.join(home, '.claude', 'projects');
    const projectDir = path.join(root, encodeClaudeProjectDir(cwd));
    try {
      if (existsSync(projectDir) && statSync(projectDir).isDirectory()) {
        for (const f of readdirSync(projectDir)) {
          if (f.endsWith('.jsonl') && !f.startsWith('agent-')) {
            ids.add(f.slice(0, -6));
          }
        }
      }
    } catch {
      /* ignore */
    }
  } else if (provider === 'agy') {
    const roots = opts.agyBrainDirs ?? [
      path.join(home, '.gemini', 'antigravity-cli', 'brain'),
      path.join(home, '.gemini', 'antigravity', 'brain'),
    ];
    for (const root of roots) {
      try {
        if (!existsSync(root) || !statSync(root).isDirectory()) continue;
        for (const ent of readdirSync(root, { withFileTypes: true })) {
          if (ent.isDirectory() && !ent.name.startsWith('.')) {
            ids.add(ent.name);
          }
        }
      } catch {
        /* ignore */
      }
    }
  }
  return ids;
}

/**
 * Odczytuje realne zużycie kontekstu z pliku JSONL Claude Code przypisanego 1-do-1 do tego terminala.
 * - Jeśli `boundSessionId` jest ustawione — czyta WYŁĄCZNIE ten plik.
 * - Jeśli nie — szuka wyłącznie NOWEGO pliku utworzonego po starcie terminala (nieobecnego w `knownIdsBeforeSpawn`
 *   i nieprzypisanego do innego terminala w `excludeIds`), chyba że `allowContinueExisting` jest `true`.
 */
export function readLatestClaudeContextUsage(
  cwd: string,
  opts: {
    createdAfterMs?: number;
    boundSessionId?: string;
    knownIdsBeforeSpawn?: Set<string>;
    excludeIds?: Set<string>;
    allowContinueExisting?: boolean;
    projectsRoot?: string;
  } = {},
): { sessionId: string; contextUsed: number; contextLimit: number; model?: string } | null {
  const root = opts.projectsRoot ?? path.join(homedir(), '.claude', 'projects');
  const projectDir = path.join(root, encodeClaudeProjectDir(cwd));
  try {
    if (!existsSync(projectDir) || !statSync(projectDir).isDirectory()) return null;
    if (opts.boundSessionId) {
      const target = path.join(projectDir, `${opts.boundSessionId}.jsonl`);
      if (!existsSync(target)) return null;
      const meta = parseClaudeJsonlMeta(target);
      if (meta.contextUsed !== undefined && meta.contextLimit !== undefined) {
        return {
          sessionId: opts.boundSessionId,
          contextUsed: meta.contextUsed,
          contextLimit: meta.contextLimit,
          model: meta.model,
        };
      }
      return null;
    }

    const files = readdirSync(projectDir)
      .filter((f) => f.endsWith('.jsonl') && !f.startsWith('agent-'))
      .map((f) => {
        const sid = f.slice(0, -6);
        const full = path.join(projectDir, f);
        try {
          return { sid, full, mtimeMs: statSync(full).mtimeMs };
        } catch {
          return null;
        }
      })
      .filter((x): x is { sid: string; full: string; mtimeMs: number } => Boolean(x))
      .filter((x) => !opts.excludeIds?.has(x.sid))
      .sort((a, b) => b.mtimeMs - a.mtimeMs);

    // 1. Preferuj wyłącznie NOWO utworzony plik po starcie tego terminala
    const brandNew = files.find(
      (f) =>
        (!opts.knownIdsBeforeSpawn || !opts.knownIdsBeforeSpawn.has(f.sid)) &&
        (!opts.createdAfterMs || f.mtimeMs >= opts.createdAfterMs - 2_000),
    );
    const chosen =
      brandNew ??
      (opts.allowContinueExisting
        ? files.find((f) => !opts.createdAfterMs || f.mtimeMs >= opts.createdAfterMs)
        : undefined);
    if (!chosen) return null;

    const meta = parseClaudeJsonlMeta(chosen.full);
    if (meta.contextUsed !== undefined && meta.contextLimit !== undefined) {
      return {
        sessionId: chosen.sid,
        contextUsed: meta.contextUsed,
        contextLimit: meta.contextLimit,
        model: meta.model,
      };
    }
  } catch {
    /* ignore */
  }
  return null;
}

function parseAgyTranscriptMeta(
  filePath: string,
  knownRepoPaths: string[] = [],
): {
  cwd?: string;
  title?: string;
  model?: string;
  contextUsed?: number;
  contextLimit?: number;
  messageCount: number;
} {
  let raw: string;
  try {
    const st = statSync(filePath);
    if (st.size === 0) return { messageCount: 0 };
    const full = readFileSync(filePath, 'utf8');
    raw = full.length > 512_000 ? `${full.slice(0, 64_000)}\n${full.slice(-192_000)}` : full;
  } catch {
    return { messageCount: 0 };
  }

  let cwd: string | undefined;
  let title: string | undefined;
  let model: string | undefined;
  let contextUsed: number | undefined;
  let messageCount = 0;

  const detectCwdInText = (text: string): string | undefined => {
    for (const repoPath of knownRepoPaths) {
      if (text.includes(repoPath)) return repoPath;
    }
    const wsMatch = text.match(/\/(?:Users|home)\/[^/\s"'`]+\/(?:workspace|work|src|code|dev|projects|repos)\/([a-zA-Z0-9._-]+)/);
    if (wsMatch?.[0]) return wsMatch[0];
    return undefined;
  };

  for (const line of raw.split('\n')) {
    const t = line.trim();
    if (!t || !t.startsWith('{')) continue;
    let obj: Record<string, unknown>;
    try {
      obj = JSON.parse(t) as Record<string, unknown>;
    } catch {
      continue;
    }

    if (!cwd) {
      const maybeCwd =
        (typeof obj.cwd === 'string' && obj.cwd) ||
        (typeof obj.workspace === 'string' && obj.workspace) ||
        (Array.isArray(obj.workspaces) && typeof obj.workspaces[0] === 'string' && obj.workspaces[0]);
      if (maybeCwd) cwd = maybeCwd;
    }

    if (typeof obj.model === 'string' && obj.model.trim()) {
      model = obj.model.trim();
    }

    const type = typeof obj.type === 'string' ? obj.type : '';
    const role = typeof obj.role === 'string' ? obj.role : '';

    if (type === 'USER_INPUT' || role === 'user' || role === 'human') {
      messageCount++;
      if (!title) {
        const rawContent = typeof obj.content === 'string' ? obj.content : '';
        const reqMatch = rawContent.match(/<USER_REQUEST>\s*([\s\S]*?)\s*<\/USER_REQUEST>/i);
        const candidate = reqMatch?.[1]
          ? cleanHistoryTitle(reqMatch[1])
          : extractTextFromMessageContent(obj.content) ??
            extractTextFromMessageContent(obj.text) ??
            extractTextFromMessageContent(obj.message);
        if (candidate) title = candidate;
      }
    } else if (type === 'PLANNER_RESPONSE' || role === 'assistant' || role === 'model') {
      messageCount++;
      const inp = typeof obj.input_tokens === 'number' ? obj.input_tokens : 0;
      const cacheRead = typeof obj.cache_read_tokens === 'number' ? obj.cache_read_tokens : 0;
      const out = typeof obj.output_tokens === 'number' ? obj.output_tokens : 0;
      const total = inp + cacheRead + out;
      if (total > 0) contextUsed = total;
      if (!cwd && Array.isArray(obj.tool_calls)) {
        const found = detectCwdInText(JSON.stringify(obj.tool_calls));
        if (found) cwd = found;
      }
    }
  }

  if (!cwd) {
    const wsMatch = raw.match(/Active Workspaces:\s*\n\s*-\s*(\/[^\n\r]+)/);
    if (wsMatch?.[1]) cwd = wsMatch[1].trim();
    else cwd = detectCwdInText(raw);
  }

  const contextLimit = contextLimitForModel('agy', model);
  return { cwd, title, model, contextUsed, contextLimit, messageCount };
}

/**
 * Odczytuje realne zużycie kontekstu z pliku `transcript.jsonl` Antigravity CLI przypisanego 1-do-1 do terminala.
 * Nie podkrada cudzych ani wcześniej istniejących sesji z tego samego repo.
 */
export function readLatestAgyContextUsage(
  cwd: string,
  opts: {
    createdAfterMs?: number;
    boundSessionId?: string;
    knownIdsBeforeSpawn?: Set<string>;
    excludeIds?: Set<string>;
    allowContinueExisting?: boolean;
    brainDirs?: string[];
  } = {},
): { sessionId: string; contextUsed: number; contextLimit: number; model?: string } | null {
  const home = homedir();
  const roots = opts.brainDirs ?? [
    path.join(home, '.gemini', 'antigravity-cli', 'brain'),
    path.join(home, '.gemini', 'antigravity', 'brain'),
  ];
  for (const root of roots) {
    try {
      if (!existsSync(root) || !statSync(root).isDirectory()) continue;
      if (opts.boundSessionId) {
        const tp = path.join(root, opts.boundSessionId, '.system_generated', 'logs', 'transcript.jsonl');
        if (!existsSync(tp)) continue;
        const meta = parseAgyTranscriptMeta(tp, [cwd]);
        if (meta.contextUsed !== undefined && meta.contextLimit !== undefined) {
          return {
            sessionId: opts.boundSessionId,
            contextUsed: meta.contextUsed,
            contextLimit: meta.contextLimit,
            model: meta.model,
          };
        }
        return null;
      }

      const candidates = readdirSync(root, { withFileTypes: true })
        .filter((ent) => ent.isDirectory() && !ent.name.startsWith('.') && !opts.excludeIds?.has(ent.name))
        .map((ent) => {
          const tp = path.join(root, ent.name, '.system_generated', 'logs', 'transcript.jsonl');
          if (!existsSync(tp)) return null;
          try {
            return { sid: ent.name, tp, mtimeMs: statSync(tp).mtimeMs };
          } catch {
            return null;
          }
        })
        .filter((x): x is { sid: string; tp: string; mtimeMs: number } => Boolean(x))
        .sort((a, b) => b.mtimeMs - a.mtimeMs);

      const eligible = candidates.filter((cand) => {
        const isBrandNew = !opts.knownIdsBeforeSpawn || !opts.knownIdsBeforeSpawn.has(cand.sid);
        if (isBrandNew) {
          return !opts.createdAfterMs || cand.mtimeMs >= opts.createdAfterMs - 2_000;
        }
        return Boolean(opts.allowContinueExisting && (!opts.createdAfterMs || cand.mtimeMs >= opts.createdAfterMs));
      });

      for (const cand of eligible.slice(0, 4)) {
        const meta = parseAgyTranscriptMeta(cand.tp, [cwd]);
        if (meta.cwd && meta.cwd !== cwd) continue;
        if (meta.contextUsed !== undefined && meta.contextLimit !== undefined) {
          return {
            sessionId: cand.sid,
            contextUsed: meta.contextUsed,
            contextLimit: meta.contextLimit,
            model: meta.model,
          };
        }
      }
    } catch {
      /* ignore */
    }
  }
  return null;
}

/** Skanuje lokalne historyczne sesje Claude Code (`~/.claude/projects`) i Antigravity CLI (`~/.gemini/antigravity-cli/brain`). */
export function discoverHistoricalAiSessions(opts: {
  limit?: number;
  /** Ile dni wstecz pokazywać sesje (domyślnie 7; 0 = bez limitu czasu). */
  days?: number;
  claudeProjectsDir?: string;
  agyBrainDirs?: string[];
} = {}): HistoricalAiSessionsResponse {
  const limit = Math.max(1, Math.min(200, opts.limit ?? 80));
  const days = opts.days !== undefined && Number.isFinite(opts.days) ? Math.max(0, opts.days) : 7;
  const cutoffMs = days > 0 ? Date.now() - days * 86_400_000 : 0;
  const home = homedir();
  const knownRepos = discoverLocalRepos();
  const knownRepoPaths = knownRepos.map((r) => r.path);
  const claudeDirToRepoPath = new Map<string, string>(
    knownRepos.map((r) => [encodeClaudeProjectDir(r.path), r.path]),
  );
  const collected: HistoricalAiSession[] = [];

  // 1. Claude Code sessions (~/.claude/projects/<encoded>/<uuid>.jsonl)
  const claudeRoot = opts.claudeProjectsDir ?? path.join(home, '.claude', 'projects');
  try {
    if (existsSync(claudeRoot) && statSync(claudeRoot).isDirectory()) {
      const candidates: { full: string; id: string; mtimeMs: number; dirName: string }[] = [];
      for (const proj of readdirSync(claudeRoot, { withFileTypes: true })) {
        if (!proj.isDirectory()) continue;
        const projPath = path.join(claudeRoot, proj.name);
        let files: string[];
        try {
          files = readdirSync(projPath);
        } catch {
          continue;
        }
        for (const f of files) {
          if (!f.endsWith('.jsonl') || f.startsWith('agent-')) continue;
          const id = f.slice(0, -6);
          if (id.length < 8) continue;
          const full = path.join(projPath, f);
          try {
            const st = statSync(full);
            if (st.size < 64) continue;
            if (cutoffMs > 0 && st.mtimeMs < cutoffMs) continue;
            candidates.push({ full, id, mtimeMs: st.mtimeMs, dirName: proj.name });
          } catch {
            continue;
          }
        }
      }
      candidates.sort((a, b) => b.mtimeMs - a.mtimeMs);
      for (const cand of candidates.slice(0, limit)) {
        const meta = parseClaudeJsonlMeta(cand.full);
        const cwd = meta.cwd || claudeDirToRepoPath.get(cand.dirName) || home;
        const repoName = path.basename(cwd) || cwd;
        const title = meta.title || `Claude · ${repoName}`;
        collected.push({
          id: cand.id,
          provider: 'claude',
          title,
          cwd,
          repoName,
          updatedAt: new Date(cand.mtimeMs).toISOString(),
          model: meta.model,
          contextUsed: meta.contextUsed,
          contextLimit: meta.contextLimit,
          messageCount: meta.messageCount || undefined,
        });
      }
    }
  } catch {
    /* ignore */
  }

  // 2. Antigravity CLI sessions (~/.gemini/antigravity-cli/brain/<uuid>/.system_generated/logs/transcript.jsonl)
  const agyRoots = opts.agyBrainDirs ?? [
    path.join(home, '.gemini', 'antigravity-cli', 'brain'),
    path.join(home, '.gemini', 'antigravity', 'brain'),
  ];
  const seenAgy = new Set<string>();
  for (const agyRoot of agyRoots) {
    try {
      if (!existsSync(agyRoot) || !statSync(agyRoot).isDirectory()) continue;
      const dirs: { id: string; dirPath: string; transcriptPath: string; mtimeMs: number }[] = [];
      for (const ent of readdirSync(agyRoot, { withFileTypes: true })) {
        if (!ent.isDirectory() || ent.name.startsWith('.') || seenAgy.has(ent.name)) continue;
        const dirPath = path.join(agyRoot, ent.name);
        const transcriptPath = path.join(dirPath, '.system_generated', 'logs', 'transcript.jsonl');
        if (!existsSync(transcriptPath)) continue;
        try {
          const st = statSync(transcriptPath);
          if (st.size < 32) continue;
          if (cutoffMs > 0 && st.mtimeMs < cutoffMs) continue;
          dirs.push({ id: ent.name, dirPath, transcriptPath, mtimeMs: st.mtimeMs });
        } catch {
          continue;
        }
      }
      dirs.sort((a, b) => b.mtimeMs - a.mtimeMs);
      for (const item of dirs.slice(0, limit)) {
        seenAgy.add(item.id);
        const meta = parseAgyTranscriptMeta(item.transcriptPath, knownRepoPaths);
        const resolvedCwd = meta.cwd || process.cwd();
        const repoName = path.basename(resolvedCwd) || resolvedCwd;
        collected.push({
          id: item.id,
          provider: 'agy',
          title: meta.title || `Antigravity · ${repoName}`,
          cwd: resolvedCwd,
          repoName,
          updatedAt: new Date(item.mtimeMs).toISOString(),
          model: meta.model,
          contextUsed: meta.contextUsed,
          contextLimit: meta.contextLimit ?? contextLimitForModel('agy', meta.model),
          messageCount: meta.messageCount || undefined,
        });
      }
    } catch {
      /* ignore */
    }
  }

  collected.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  return {
    sessions: collected.slice(0, limit),
    fetchedAt: new Date().toISOString(),
  };
}

export function buildTerminalArgv(
  req: CreateAiTerminalRequest,
  opts: { tmuxSession?: string; shellBin?: string } = {},
): { argv: string[]; displayCommand: string } {
  const shellBin = opts.shellBin ?? process.env.SHELL ?? '/bin/zsh';
  const rawCmd = req.command?.trim();

  let baseArgv: string[];
  let displayCommand: string;

  if (rawCmd) {
    // Złożona komenda (np. z PR Fix Modal: `gh pr checkout 204 && agy -i '...'`)
    baseArgv = [shellBin, '-ic', `${rawCmd}; exec ${shellQuote(shellBin)} -i`];
    displayCommand = rawCmd;
  } else if (req.provider === 'agy') {
    const bin = dcEnv('AGY_BIN') ?? 'agy';
    const args: string[] = [bin];
    if (req.resumeSessionId?.trim()) {
      args.push('--resume', req.resumeSessionId.trim());
    } else {
      if (req.model?.trim()) args.push('--model', req.model.trim());
      if (req.continueLast) args.push('--continue');
    }
    if (req.prompt?.trim()) args.push('-i', req.prompt.trim());
    baseArgv = args;
    displayCommand = args.map((a, i) => (i === 0 ? a : a.includes(' ') ? shellQuote(a) : a)).join(' ');
  } else if (req.provider === 'claude') {
    const bin = dcEnv('CLAUDE_BIN') ?? 'claude';
    const args: string[] = [bin];
    if (req.resumeSessionId?.trim()) {
      args.push('--resume', req.resumeSessionId.trim());
    } else {
      if (req.model?.trim()) args.push('--model', req.model.trim());
      if (req.continueLast) args.push('--continue');
    }
    if (req.prompt?.trim()) args.push(req.prompt.trim());
    baseArgv = args;
    displayCommand = args.map((a, i) => (i === 0 ? a : a.includes(' ') ? shellQuote(a) : a)).join(' ');
  } else {
    baseArgv = [shellBin, '-i'];
    displayCommand = shellBin;
  }

  if (opts.tmuxSession) {
    const cwd = req.cwd?.trim() ? path.resolve(expandHome(req.cwd.trim())) : process.cwd();
    return {
      argv: ['tmux', 'new-session', '-A', '-s', opts.tmuxSession, '-c', cwd, '--', ...baseArgv],
      displayCommand,
    };
  }

  return { argv: baseArgv, displayCommand };
}

export class AiTerminalManager {
  private live = new Map<string, LiveTerminal>();
  private pythonBin: string | null;
  private tmuxAvailable: boolean;
  readonly events = new EventEmitter();

  constructor(opts: { pythonBin?: string | null; tmuxAvailable?: boolean } = {}) {
    this.pythonBin = opts.pythonBin !== undefined ? opts.pythonBin : resolvePythonBin();
    this.tmuxAvailable = opts.tmuxAvailable !== undefined ? opts.tmuxAvailable : detectTmux();
    this.events.setMaxListeners(100);
  }

  private defaultCwd(): string {
    const cwd = process.cwd();
    return existsSync(cwd) ? cwd : homedir();
  }

  snapshot(): AiTerminalsSnapshot {
    const sessions = [...this.live.values()]
      .map((entry) => ({ ...entry.session }))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return {
      sessions,
      tmuxAvailable: this.tmuxAvailable,
      ptyAvailable: this.pythonBin !== null,
      discoveredRepos: discoverLocalRepos(),
      defaultCwd: this.defaultCwd(),
    };
  }

  get(id: string): AiTerminalSession | undefined {
    const entry = this.live.get(id);
    return entry ? { ...entry.session } : undefined;
  }

  getScrollback(id: string): string {
    return this.live.get(id)?.scrollback ?? '';
  }

  private emitChange(): void {
    this.events.emit('change');
  }

  private resolveCwd(raw?: string): string {
    const candidate = raw?.trim() ? path.resolve(expandHome(raw.trim())) : this.defaultCwd();
    if (!existsSync(candidate) || !statSync(candidate).isDirectory()) {
      throw new Error(`Directory does not exist: ${candidate}`);
    }
    return candidate;
  }

  create(req: CreateAiTerminalRequest): AiTerminalSession {
    if (!this.pythonBin) {
      throw new Error('Python 3 with POSIX pty module is required to launch interactive terminals.');
    }

    const cwd = this.resolveCwd(req.cwd);
    const id = randomUUID();
    const shortId = id.slice(0, 8);
    const cols = Math.max(20, Math.min(400, Math.round(req.cols ?? 116)));
    const rows = Math.max(6, Math.min(200, Math.round(req.rows ?? 34)));
    const useTmux = Boolean(req.useTmux && this.tmuxAvailable);
    const tmuxSession = useTmux ? `dc-${shortId}` : undefined;

    const { argv, displayCommand } = buildTerminalArgv({ ...req, cwd }, { tmuxSession });
    const folderName = path.basename(cwd) || cwd;
    const providerLabel =
      req.provider === 'agy' ? 'Antigravity' : req.provider === 'claude' ? 'Claude' : 'Shell';
    const title = req.title?.trim() || (req.prRef ? `${providerLabel} · ${req.prRef}` : `${providerLabel} · ${folderName}`);
    const now = new Date().toISOString();

    const isAi = req.provider !== 'shell';
    const resumedId = req.resumeSessionId?.trim() || undefined;
    const knownIdsBeforeSpawn = isAi ? snapshotExistingCliSessionIds(req.provider, cwd) : new Set<string>();
    const initialContextLimit = isAi ? contextLimitForModel(req.provider, req.model) : undefined;
    // Jeśli wznawiamy konkretną sesję (`--resume`), od razu odczytaj jej dokładny kontekst 1-do-1
    const resumedInitialUsage =
      isAi && resumedId
        ? req.provider === 'claude'
          ? readLatestClaudeContextUsage(cwd, { boundSessionId: resumedId })
          : readLatestAgyContextUsage(cwd, { boundSessionId: resumedId })
        : null;
    const initLimit = resumedInitialUsage?.contextLimit ?? initialContextLimit;
    const initUsed = resumedInitialUsage?.contextUsed ?? 0;
    const initPct =
      initLimit && initUsed > 0 ? Math.min(100, Math.max(0, Math.round((initUsed / initLimit) * 100))) : 0;

    const hasInitialWork = Boolean(req.prompt?.trim());
    const initialStatus: AiTerminalSession['status'] = !isAi || hasInitialWork ? 'running' : 'idle';
    const session: AiTerminalSession = {
      id,
      title,
      provider: req.provider,
      cwd,
      command: displayCommand,
      model: req.model?.trim() || resumedInitialUsage?.model || undefined,
      prRef: req.prRef?.trim() || undefined,
      prUrl: req.prUrl?.trim() || undefined,
      tmuxSession,
      status: initialStatus,
      exitCode: null,
      cols,
      rows,
      createdAt: now,
      lastActivityAt: now,
      resumedFromId: resumedId,
      ...(isAi
        ? {
            costUsd: 0,
            costSource: 'estimated' as const,
            tokensTotal: initUsed,
            contextUsed: initUsed,
            contextLimit: initLimit,
            contextPercent: initPct,
            contextSource: resumedInitialUsage ? ('exact' as const) : ('estimated' as const),
            compactedCount: 0,
          }
        : {}),
    };

    const entry: LiveTerminal = {
      session,
      proc: null,
      scrollback: '',
      idleTimer: null,
      attentionTimer: null,
      attentionNotifiedTurn: 0,
      lastUserSubmitAt: req.prompt?.trim() ? Date.now() : 0,
      lastResizeAt: 0,
      lineBuf: '',
      originReq: { ...req, cwd },
      aiInputChars: req.prompt?.length ?? 0,
      aiOutputChars: 0,
      aiTurns: req.prompt?.trim() ? 1 : 0,
      lastCostEmitAt: 0,
      lastClaudeJsonlCheckAt: 0,
      lastCompactedAt: 0,
      boundSessionId: resumedId,
      knownIdsBeforeSpawn,
      oscTail: '',
      cleanTail: '',
    };

    this.live.set(id, entry);
    this.spawnBridge(entry, argv);
    this.emitChange();
    return { ...session };
  }

  private spawnBridge(entry: LiveTerminal, argv: string[]): void {
    if (!this.pythonBin) return;
    const { session } = entry;
    // Zapewnij sensowny PATH dla lokalnie zainstalowanych CLI (agy, claude, gh, homebrew)
    const home = homedir();
    const extraPath = [
      path.join(home, '.local', 'bin'),
      '/opt/homebrew/bin',
      '/usr/local/bin',
      path.join(home, '.nvm', 'current', 'bin'),
    ];
    const mergedPath = [...extraPath, process.env.PATH ?? ''].filter(Boolean).join(':');

    const isLight = entry.originReq.theme === 'light';
    const proc = spawn(
      this.pythonBin,
      ['-u', PTY_BRIDGE_PATH, String(session.cols), String(session.rows), session.cwd, ...argv],
      {
        cwd: session.cwd,
        env: {
          ...process.env,
          PATH: mergedPath,
          COLORFGBG: isLight ? '0;15' : '15;0',
        },
        stdio: ['pipe', 'pipe', 'pipe'],
      },
    );

    entry.proc = proc;
    const isAi = session.provider !== 'shell';
    const hasInitialWork = Boolean(entry.originReq.prompt?.trim());
    session.status = !isAi || hasInitialWork ? 'running' : 'idle';
    session.exitCode = null;
    session.endedAt = undefined;
    session.lastActivityAt = new Date().toISOString();

    if (session.tmuxSession) {
      const target = session.tmuxSession;
      setTimeout(() => {
        try {
          spawn(
            'tmux',
            [
              'set-option', '-t', target, 'status', 'off', ';',
              'set-option', '-t', target, 'window-size', 'latest', ';',
              'set-option', '-g', 'focus-events', 'on',
            ],
            { stdio: 'ignore' },
          ).unref();
        } catch {
          /* ignore */
        }
      }, 350);
    }

    const clearAttention = () => {
      if (entry.attentionTimer) {
        clearTimeout(entry.attentionTimer);
        entry.attentionTimer = null;
      }
      if (entry.session.awaitingInput) {
        entry.session.awaitingInput = false;
        entry.session.awaitingKind = undefined;
        this.emitChange();
      }
    };

    const triggerAttention = (kind: 'prompt' | 'permission'): boolean => {
      if (entry.session.provider === 'shell' || entry.session.status === 'exited') return false;
      if (entry.aiTurns <= 0) return false;
      // Dla tej samej tury mrugamy tylko raz (chyba że przechodzimy z `prompt` na pilniejsze `permission`)
      if (entry.attentionNotifiedTurn >= entry.aiTurns && !(kind === 'permission' && entry.session.awaitingKind !== 'permission')) {
        return false;
      }
      entry.attentionNotifiedTurn = entry.aiTurns;
      entry.session.awaitingInput = true;
      entry.session.awaitingKind = kind;
      if (entry.attentionTimer) clearTimeout(entry.attentionTimer);
      entry.attentionTimer = setTimeout(() => {
        entry.attentionTimer = null;
        if (entry.session.awaitingInput) {
          entry.session.awaitingInput = false;
          entry.session.awaitingKind = undefined;
          this.emitChange();
        }
      }, ATTENTION_BLINK_MS);
      return true;
    };

    const idleTimeoutMs = session.provider === 'shell' ? IDLE_AFTER_MS : AI_IDLE_AFTER_MS;
    const bumpIdleTimer = (forceRunning = false) => {
      if (entry.idleTimer) clearTimeout(entry.idleTimer);
      if (session.status === 'exited') return;
      if (forceRunning && session.status !== 'running') {
        session.status = 'running';
        this.emitChange();
      }
      entry.idleTimer = setTimeout(() => {
        if (entry.session.status === 'running') {
          entry.session.status = 'idle';
          // Mrugaj przez 5s TYLKO jeśli AI faktycznie coś robiło i skończyło turę
          triggerAttention('prompt');
          this.emitChange();
        }
      }, idleTimeoutMs);
    };

    void clearAttention;

    const updateAiMetadata = (chunkText: string) => {
      if (session.provider === 'shell') return;

      // 1. Wykryj nazwę sesji z tytułu okna OSC 0/2 (Claude Code / Antigravity) lub komunikatu `/rename` / `/resume`
      const rawScan = entry.oscTail + chunkText;
      const lastOscStart = rawScan.lastIndexOf('\x1b]');
      if (lastOscStart >= 0) {
        const tailAfterOsc = rawScan.slice(lastOscStart);
        // Jeśli sekwencja OSC jest jeszcze niedomknięta, zachowaj ją do następnego chunka
        const terminated = /\x07|\x1b\\/.test(tailAfterOsc.slice(2));
        entry.oscTail = terminated ? '' : tailAfterOsc.slice(-256);
      } else {
        entry.oscTail = rawScan.endsWith('\x1b') ? '\x1b' : '';
      }

      const clean = stripAnsi(chunkText).replace(/\r/g, '');
      const cleanScan = entry.cleanTail + clean;
      const lastNl = cleanScan.lastIndexOf('\n');
      entry.cleanTail = (lastNl >= 0 ? cleanScan.slice(lastNl + 1) : cleanScan).slice(-256);

      const oscName = parseCliSessionNameFromRaw(rawScan);
      const textName = parseCliSessionNameFromText(cleanScan);
      const detectedName = oscName ?? textName;
      let nameChanged = false;
      if (detectedName && detectedName !== session.sessionName) {
        session.sessionName = detectedName;
        nameChanged = true;
        // Po dopasowaniu jawnej nazwy wyczyść ogon, żeby starszy komunikat nie nadpisał późniejszej nazwy
        if (textName) entry.cleanTail = '';
      }

      // 1b. Wykryj natychmiastowe pytanie o zgodę / interakcję w wyjściu CLI (mruga przez 5s)
      let attentionChanged = false;
      if (entry.aiTurns > 0 && detectCliPermissionPrompt(cleanScan)) {
        if (triggerAttention('permission')) {
          attentionChanged = true;
        }
      }

      // 2. Śledzenie kosztu, tokenów i okna kontekstowego sesji AI (Claude + Agy)
      const meaningful = clean.replace(/[\s─━│┃╭╮╰╯┌┐└┘├┤┬┴┼⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏]+/g, '');
      const parsed = parseCliCostFromText(clean);
      const parsedCtx = parseCliContextFromText(clean);
      let costChanged = false;
      let ctxChanged = false;
      const nowMs = Date.now();

      if (parsedCtx.detectedModel && parsedCtx.detectedModel !== session.model) {
        session.model = parsedCtx.detectedModel;
        const modelLimit = contextLimitForModel(session.provider, session.model);
        if (session.contextSource !== 'exact' || !session.contextLimit) {
          session.contextLimit = modelLimit;
        }
        ctxChanged = true;
      }

      if (parsedCtx.compacted && nowMs - entry.lastCompactedAt > 5_000) {
        entry.lastCompactedAt = nowMs;
        session.compactedCount = (session.compactedCount ?? 0) + 1;
        // Po `/compact` aktywne okno kontekstowe drastycznie spada (zachowujemy ~30% jako podsumowanie)
        if (session.contextUsed && session.contextUsed > 0) {
          session.contextUsed = Math.round(session.contextUsed * 0.3);
          const lim = session.contextLimit || contextLimitForModel(session.provider, session.model);
          session.contextPercent = Math.min(100, Math.round((session.contextUsed / lim) * 100));
        } else if (session.contextPercent && session.contextPercent > 20) {
          session.contextPercent = Math.round(session.contextPercent * 0.3);
        }
        ctxChanged = true;
      }

      if (parsedCtx.contextLimit !== undefined && parsedCtx.contextLimit !== session.contextLimit) {
        session.contextLimit = parsedCtx.contextLimit;
        ctxChanged = true;
      }
      if (parsedCtx.contextUsed !== undefined) {
        const lim = session.contextLimit || contextLimitForModel(session.provider, session.model);
        const pct = Math.min(100, Math.max(0, Math.round((parsedCtx.contextUsed / lim) * 100)));
        if (session.contextUsed !== parsedCtx.contextUsed || session.contextPercent !== pct || session.contextSource !== 'exact') {
          session.contextUsed = parsedCtx.contextUsed;
          session.contextLimit = lim;
          session.contextPercent = pct;
          session.contextSource = 'exact';
          ctxChanged = true;
        }
      } else if (parsedCtx.contextPercent !== undefined) {
        const lim = session.contextLimit || contextLimitForModel(session.provider, session.model);
        const derivedUsed = Math.round((parsedCtx.contextPercent / 100) * lim);
        if (session.contextPercent !== parsedCtx.contextPercent || session.contextSource !== 'exact') {
          session.contextPercent = parsedCtx.contextPercent;
          session.contextLimit = lim;
          session.contextUsed = derivedUsed;
          session.contextSource = 'exact';
          ctxChanged = true;
        }
      }

      // Dla Claude Code i Antigravity CLI odczytujemy dokładny `usage` WYŁĄCZNIE z pliku sesji przypisanego 1-do-1 do tego terminala
      if ((session.provider === 'claude' || session.provider === 'agy') && nowMs - entry.lastClaudeJsonlCheckAt >= CLAUDE_JSONL_POLL_MS) {
        entry.lastClaudeJsonlCheckAt = nowMs;
        const excludeIds = new Set<string>();
        for (const [otherId, otherEntry] of this.live.entries()) {
          if (otherId !== session.id && otherEntry.session.provider === session.provider && otherEntry.boundSessionId) {
            excludeIds.add(otherEntry.boundSessionId);
          }
        }
        const pollOpts = {
          createdAfterMs: new Date(session.createdAt).getTime(),
          boundSessionId: entry.boundSessionId,
          knownIdsBeforeSpawn: entry.knownIdsBeforeSpawn,
          excludeIds,
          allowContinueExisting: Boolean(entry.originReq.continueLast),
        };
        const jsonlUsage =
          session.provider === 'claude'
            ? readLatestClaudeContextUsage(session.cwd, pollOpts)
            : readLatestAgyContextUsage(session.cwd, pollOpts);
        if (jsonlUsage) {
          // Zablokuj ten plik sesji 1-do-1 dla tego konkretnego terminala
          if (!entry.boundSessionId) {
            entry.boundSessionId = jsonlUsage.sessionId;
          }
          const pct = Math.min(100, Math.max(0, Math.round((jsonlUsage.contextUsed / jsonlUsage.contextLimit) * 100)));
          if (jsonlUsage.model && !session.model) session.model = jsonlUsage.model;
          if (
            session.contextUsed !== jsonlUsage.contextUsed ||
            session.contextLimit !== jsonlUsage.contextLimit ||
            session.contextPercent !== pct ||
            session.contextSource !== 'exact'
          ) {
            session.contextUsed = jsonlUsage.contextUsed;
            session.contextLimit = jsonlUsage.contextLimit;
            session.contextPercent = pct;
            session.contextSource = 'exact';
            ctxChanged = true;
          }
        }
      }

      if (parsed.costUsd !== undefined) {
        if (session.costSource !== 'exact' || parsed.costUsd > (session.costUsd ?? 0)) {
          session.costUsd = Number(parsed.costUsd.toFixed(5));
          session.costSource = 'exact';
          costChanged = true;
        }
      }
      if (parsed.tokensTotal !== undefined && parsed.tokensTotal > (session.tokensTotal ?? 0)) {
        session.tokensTotal = parsed.tokensTotal;
        costChanged = true;
      }

      if (meaningful.length > 0 && entry.aiTurns > 0) {
        entry.aiOutputChars += meaningful.length;
        const estInputTokens = Math.round(entry.aiInputChars / 4 + entry.aiTurns * 2_400);
        const estOutputTokens = Math.round(entry.aiOutputChars / 4);
        const totalTok = Math.max(session.tokensTotal ?? 0, estInputTokens + estOutputTokens);

        if (session.costSource !== 'exact') {
          const rates = ratePerMillionTokens(session.provider, session.model);
          const estUsd = (estInputTokens * rates.input + estOutputTokens * rates.output) / 1_000_000;
          const rounded = Number(estUsd.toFixed(4));
          if (rounded !== session.costUsd || totalTok !== session.tokensTotal) {
            session.costUsd = rounded;
            session.costSource = 'estimated';
            session.tokensTotal = totalTok;
            costChanged = true;
          }
        }

        if (session.contextSource !== 'exact') {
          const lim = session.contextLimit || contextLimitForModel(session.provider, session.model);
          // Okno kontekstowe rośnie wolniej niż suma kumulatywna (system prompt + bieżąca konwersacja)
          const baseCtx = Math.round(6_500 + entry.aiInputChars / 4 + entry.aiOutputChars / 3.5 + entry.aiTurns * 1_800);
          const afterCompacts = session.compactedCount ? Math.round(baseCtx * Math.pow(0.42, session.compactedCount)) : baseCtx;
          const clampedUsed = Math.min(lim, Math.max(session.contextUsed ?? 0, afterCompacts));
          const pct = Math.min(100, Math.max(0, Math.round((clampedUsed / lim) * 100)));
          if (clampedUsed !== session.contextUsed || pct !== session.contextPercent) {
            session.contextUsed = clampedUsed;
            session.contextLimit = lim;
            session.contextPercent = pct;
            session.contextSource = 'estimated';
            ctxChanged = true;
          }
        }
      }

      if (
        nameChanged ||
        attentionChanged ||
        ((costChanged || ctxChanged) &&
          (parsed.costUsd !== undefined ||
            parsedCtx.contextUsed !== undefined ||
            parsedCtx.contextPercent !== undefined ||
            parsedCtx.compacted ||
            nowMs - entry.lastCostEmitAt >= COST_EMIT_THROTTLE_MS))
      ) {
        if (costChanged || ctxChanged) entry.lastCostEmitAt = nowMs;
        this.emitChange();
      }
    };

    const utf8Decoder = new StringDecoder('utf8');

    const appendOutput = (text: string) => {
      if (!text) return;
      entry.scrollback += text;
      if (entry.scrollback.length > MAX_SCROLLBACK_BYTES) {
        entry.scrollback = entry.scrollback.slice(entry.scrollback.length - MAX_SCROLLBACK_BYTES);
      }
      session.lastActivityAt = new Date().toISOString();
      updateAiMetadata(text);
      if (session.provider === 'shell') {
        bumpIdleTimer(true);
      } else {
        const active = isMeaningfulAiActivity(text, {
          isCurrentlyRunning: session.status === 'running',
          aiTurns: entry.aiTurns,
          sinceUserSubmitMs: entry.lastUserSubmitAt ? Date.now() - entry.lastUserSubmitAt : Number.POSITIVE_INFINITY,
          sinceResizeMs: entry.lastResizeAt ? Date.now() - entry.lastResizeAt : Number.POSITIVE_INFINITY,
        });
        if (active) {
          bumpIdleTimer(true);
        }
      }
      this.events.emit(`data:${session.id}`, text);
    };

    proc.stdout?.on('data', (chunk: Buffer) => {
      entry.lineBuf += chunk.toString('utf8');
      let nl = entry.lineBuf.indexOf('\n');
      while (nl !== -1) {
        const rawLine = entry.lineBuf.slice(0, nl).trim();
        entry.lineBuf = entry.lineBuf.slice(nl + 1);
        nl = entry.lineBuf.indexOf('\n');
        if (!rawLine) continue;
        try {
          const msg = JSON.parse(rawLine) as { type: string; b64?: string; code?: number; pid?: number };
          if (msg.type === 'ready' && typeof msg.pid === 'number') {
            session.pid = msg.pid;
            this.emitChange();
          } else if (msg.type === 'data' && typeof msg.b64 === 'string') {
            const decoded = utf8Decoder.write(Buffer.from(msg.b64, 'base64'));
            if (decoded) appendOutput(decoded);
          } else if (msg.type === 'exit') {
            const tail = utf8Decoder.end();
            if (tail) appendOutput(tail);
            this.markExited(entry, typeof msg.code === 'number' ? msg.code : 0);
          }
        } catch {
          /* ignoruj zniekształcone linie */
        }
      }
    });

    proc.stderr?.on('data', (chunk: Buffer) => {
      const text = chunk.toString('utf8');
      if (text) appendOutput(text);
    });

    proc.on('close', (code) => {
      this.markExited(entry, code ?? 0);
    });

    proc.on('error', (err) => {
      appendOutput(`\r\n\x1b[31m[pty error] ${err.message}\x1b[0m\r\n`);
      this.markExited(entry, 1);
    });

    if (session.status === 'running') {
      bumpIdleTimer();
    }
  }

  private markExited(entry: LiveTerminal, code: number): void {
    if (entry.session.status === 'exited') return;
    if (entry.idleTimer) {
      clearTimeout(entry.idleTimer);
      entry.idleTimer = null;
    }
    if (entry.attentionTimer) {
      clearTimeout(entry.attentionTimer);
      entry.attentionTimer = null;
    }
    entry.proc = null;
    entry.session.status = 'exited';
    entry.session.awaitingInput = false;
    entry.session.awaitingKind = undefined;
    entry.session.exitCode = code;
    const nowIso = new Date().toISOString();
    entry.session.endedAt = nowIso;
    entry.session.lastActivityAt = nowIso;
    this.events.emit(`exit:${entry.session.id}`, code);
    this.emitChange();
  }

  private sendBridge(entry: LiveTerminal, payload: Record<string, unknown>): boolean {
    const stdin = entry.proc?.stdin;
    if (!stdin || stdin.destroyed || !stdin.writable) return false;
    try {
      stdin.write(`${JSON.stringify(payload)}\n`);
      return true;
    } catch {
      return false;
    }
  }

  write(id: string, data: string): boolean {
    const entry = this.live.get(id);
    if (!entry || entry.session.status === 'exited') return false;
    if (entry.session.provider !== 'shell') {
      entry.aiInputChars += data.length;
      if (data.includes('\r') || data.includes('\n')) {
        entry.aiTurns += 1;
        entry.lastUserSubmitAt = Date.now();
        // Po zatwierdzeniu promptu Enterem natychmiast przełącz na `running` i uzbrój timer idle
        if (entry.session.status !== 'running') {
          entry.session.status = 'running';
          this.emitChange();
        }
        if (entry.idleTimer) clearTimeout(entry.idleTimer);
        entry.idleTimer = setTimeout(() => {
          if (entry.session.status === 'running') {
            entry.session.status = 'idle';
            this.emitChange();
          }
        }, AI_IDLE_AFTER_MS);
      }
      if (entry.attentionTimer) {
        clearTimeout(entry.attentionTimer);
        entry.attentionTimer = null;
      }
      if (entry.session.awaitingInput) {
        entry.session.awaitingInput = false;
        entry.session.awaitingKind = undefined;
        this.emitChange();
      }
    }
    return this.sendBridge(entry, { type: 'input', data });
  }

  /** Wysyła komendę `/compact` bezpośrednio do aktywnej sesji AI (Claude Code / Antigravity CLI). */
  compact(id: string): boolean {
    const entry = this.live.get(id);
    if (!entry || entry.session.status === 'exited' || entry.session.provider === 'shell') return false;
    return this.write(id, '/compact\r');
  }

  /** Zwraca ostatnie historyczne sesje Claude Code i Antigravity CLI z dysku do wznowienia w 1 klik. */
  history(opts: { limit?: number; days?: number } = {}): HistoricalAiSessionsResponse {
    return discoverHistoricalAiSessions(opts);
  }

  resize(id: string, cols: number, rows: number): boolean {
    const entry = this.live.get(id);
    if (!entry) return false;
    const c = Math.max(20, Math.min(400, Math.round(cols)));
    const r = Math.max(6, Math.min(200, Math.round(rows)));
    if (entry.session.cols === c && entry.session.rows === r) return true;
    entry.session.cols = c;
    entry.session.rows = r;
    entry.lastResizeAt = Date.now();
    if (entry.session.status === 'exited') return false;
    return this.sendBridge(entry, { type: 'resize', cols: c, rows: r });
  }

  kill(id: string): AiTerminalSession {
    const entry = this.live.get(id);
    if (!entry) throw new Error('No such terminal session');
    if (entry.proc) {
      this.sendBridge(entry, { type: 'signal', sig: 'SIGTERM' });
      const proc = entry.proc;
      setTimeout(() => {
        try {
          if (!proc.killed) proc.kill('SIGKILL');
        } catch {
          /* ignore */
        }
      }, 600);
    }
    if (entry.session.tmuxSession) {
      try {
        spawnSync('tmux', ['kill-session', '-t', entry.session.tmuxSession], { stdio: 'ignore', timeout: 2000 });
      } catch {
        /* ignore */
      }
    }
    this.markExited(entry, 130);
    return { ...entry.session };
  }

  restart(id: string): AiTerminalSession {
    const entry = this.live.get(id);
    if (!entry) throw new Error('No such terminal session');
    if (entry.session.status !== 'exited') {
      this.kill(id);
    }
    entry.scrollback += `\r\n\x1b[36m─── Restarted session ───\x1b[0m\r\n`;
    entry.lineBuf = '';
    entry.oscTail = '';
    entry.cleanTail = '';
    entry.session.sessionName = undefined;
    const { argv } = buildTerminalArgv(entry.originReq, { tmuxSession: entry.session.tmuxSession });
    this.spawnBridge(entry, argv);
    this.emitChange();
    return { ...entry.session };
  }

  remove(id: string): void {
    const entry = this.live.get(id);
    if (!entry) return;
    if (entry.session.status !== 'exited') {
      this.kill(id);
    }
    this.live.delete(id);
    this.emitChange();
  }

  async popOutToNativeTerminal(id: string, terminal?: TerminalApp): Promise<LaunchTerminalResponse> {
    const entry = this.live.get(id);
    if (!entry) throw new Error('No such terminal session');
    const s = entry.session;
    let command: string;
    if (s.tmuxSession && this.tmuxAvailable && s.status !== 'exited') {
      command = `tmux attach-session -t ${shellQuote(s.tmuxSession)}`;
    } else if (s.provider === 'agy') {
      command = `${dcEnv('AGY_BIN') ?? 'agy'} --continue`;
    } else if (s.provider === 'claude') {
      command = `${dcEnv('CLAUDE_BIN') ?? 'claude'} --continue`;
    } else {
      command = '';
    }
    return launchInTerminal({ cwd: s.cwd, command, terminal });
  }

  dispose(): void {
    for (const id of [...this.live.keys()]) {
      try {
        const entry = this.live.get(id);
        if (entry?.proc) {
          entry.proc.kill('SIGTERM');
        }
      } catch {
        /* ignore */
      }
    }
    this.live.clear();
  }
}
